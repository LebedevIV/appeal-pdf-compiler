/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import express from 'express';
import dns from 'node:dns/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  extractHtmlTitle,
  isBlockedHostname,
  isPrivateOrBlockedIp,
  normalizeWebDocUrl,
} from './src/lib/webDocUtils.ts';
import type { WebExportFormat } from './src/lib/webDocUtils.ts';
import { getStandaloneCompilerHtml } from './src/server/standaloneHtmlBuilder.ts';

import type { AppLocale } from './src/i18n/locale.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 20_000;
const MAX_DOC_BYTES = 25 * 1024 * 1024; // 25 MB hard cap

function resolveRequestLocale(rawLocale: unknown, acceptLangHeader?: string): AppLocale {
  if (rawLocale === 'en' || rawLocale === 'ru') return rawLocale;
  if (typeof acceptLangHeader === 'string' && /^en\b/i.test(acceptLangHeader.trim())) {
    return 'en';
  }
  return 'ru';
}

async function assertPublicDestination(targetUrl: string, locale: AppLocale = 'ru'): Promise<URL> {
  const isEn = locale === 'en';
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new Error(isEn ? 'Invalid document URL.' : 'Некорректный адрес документа.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      isEn
        ? 'Only public http:// and https:// URLs are allowed.'
        : 'Разрешены только публичные адреса http:// и https://.',
    );
  }

  if (parsed.username || parsed.password) {
    throw new Error(
      isEn
        ? 'URLs containing embedded credentials are not supported.'
        : 'Ссылки с логином или паролем в URL не поддерживаются.',
    );
  }

  const hostname = parsed.hostname;
  if (isBlockedHostname(hostname)) {
    throw new Error(
      isEn
        ? 'Access to local and internal hostnames is forbidden.'
        : 'Доступ к локальным и служебным адресам запрещён.',
    );
  }

  // If hostname itself is an IP literal, validate directly
  const bareHost = hostname.replace(/^\[|\]$/g, '');
  if (/^[0-9.]+$/.test(bareHost) || bareHost.includes(':')) {
    if (isPrivateOrBlockedIp(bareHost)) {
      throw new Error(
        isEn
          ? 'Access to private and local IP addresses is forbidden.'
          : 'Доступ к приватным и локальным IP-адресам запрещён.',
      );
    }
    return parsed;
  }

  // Resolve DNS and verify every returned IP address is public
  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(
      isEn
        ? `Failed to resolve domain "${hostname}". Please check the URL.`
        : `Не удалось разрешить домен «${hostname}». Проверьте ссылку.`,
    );
  }

  if (!records || records.length === 0) {
    throw new Error(
      isEn
        ? `Domain "${hostname}" returned no IP addresses.`
        : `Домен «${hostname}» не вернул IP-адресов.`,
    );
  }

  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw new Error(
        isEn
          ? 'Request blocked: domain resolves to a private or local address.'
          : 'Запрос заблокирован: домен указывает на приватный или локальный адрес.',
      );
    }
  }

  return parsed;
}

async function readStreamWithLimit(
  response: Response,
  maxBytes: number,
  locale: AppLocale = 'ru',
): Promise<Uint8Array> {
  const isEn = locale === 'en';
  const maxMb = Math.round(maxBytes / (1024 * 1024));
  const limitError = () =>
    new Error(
      isEn
        ? `Document exceeds maximum allowed size (${maxMb} MB).`
        : `Документ превышает допустимый размер (${maxMb} МБ).`,
    );

  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (!Number.isNaN(declared) && declared > maxBytes) {
      throw limitError();
    }
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw limitError();
    }
    return new Uint8Array(ab);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancellation error
      }
      throw limitError();
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function detectDocumentKind(
  bytes: Uint8Array,
  contentType: string,
  finalUrl: string,
): 'pdf' | 'docx' | 'html' | 'text' {
  // Check PDF magic bytes: %PDF-
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'pdf';
  }

  const ct = contentType.toLowerCase();
  const lowerUrl = finalUrl.toLowerCase();

  // Check DOCX (ZIP magic PK\x03\x04 + docx MIME or extension)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04 &&
    (ct.includes('wordprocessingml') || lowerUrl.includes('.docx'))
  ) {
    return 'docx';
  }

  if (ct.includes('application/pdf')) {
    return 'pdf';
  }

  const headPreview = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, 1024))
    .trimStart()
    .toLowerCase();

  if (
    ct.includes('text/html') ||
    ct.includes('application/xhtml') ||
    headPreview.startsWith('<!doctype html') ||
    headPreview.startsWith('<html')
  ) {
    return 'html';
  }

  return 'text';
}

function parseFilenameFromDisposition(headerVal: string | null): string {
  if (!headerVal) return '';
  const utf8Match = headerVal.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = headerVal.match(/filename\s*=\s*"?([^";]+)"?/i);
  return plainMatch ? plainMatch[1].trim() : '';
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/export-standalone-html', async (req, res) => {
    const reqLocale = resolveRequestLocale(req.query?.lang, req.headers['accept-language']);
    try {
      const html = await getStandaloneCompilerHtml();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="Appeal_Compiler_Local.html"; filename*=UTF-8\'\'Appeal_Compiler_Local.html',
      );
      res.status(200).send(html);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : reqLocale === 'en'
            ? 'Failed to build the standalone offline HTML compiler.'
            : 'Не удалось собрать автономную HTML-страницу компилятора.';
      res.status(500).json({ error: msg });
    }
  });

  const isAllowedLocalCorsOrigin = (origin: string | undefined): boolean => {
    if (!origin) return false;
    if (origin === 'null') return true; // Local file:// standalone HTML
    return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);
  };

  const applyLocalWebDocCors = (req: express.Request, res: express.Response): void => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!isAllowedLocalCorsOrigin(origin)) return;
    res.setHeader('Access-Control-Allow-Origin', origin!);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'X-Doc-Kind, X-Doc-Title, X-Resolved-Url');
  };

  app.options('/api/fetch-web-doc', (req, res) => {
    applyLocalWebDocCors(req, res);
    res.status(204).end();
  });

  app.post('/api/fetch-web-doc', async (req, res) => {
    applyLocalWebDocCors(req, res);
    const reqLocale = resolveRequestLocale(req.body?.locale, req.headers['accept-language']);
    const isEn = reqLocale === 'en';
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
      const preferredFormat: WebExportFormat =
        req.body?.preferredFormat === 'txt'
          ? 'txt'
          : req.body?.preferredFormat === 'html'
            ? 'html'
            : 'pdf';

      const normalized = normalizeWebDocUrl(rawUrl, preferredFormat, reqLocale);
      let currentUrl = normalized.fetchUrl;
      let response: Response | null = null;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      try {
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
          const safeUrl = await assertPublicDestination(currentUrl, reqLocale);
          if (safeUrl.hostname.toLowerCase() === 'accounts.google.com') {
            res.status(403).json({
              error: isEn
                ? 'Document is not publicly readable. In Google Docs, open Share -> "Anyone with the link: Viewer" and try again.'
                : 'Документ закрыт для публичного чтения. В Google Документах откройте «Настройки доступа» → «Все, у кого есть ссылка: Читатель» и повторите загрузку.',
            });
            return;
          }

          response = await fetch(safeUrl.toString(), {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              'User-Agent': 'AppealPDFCompiler/1.0 (Public Document Reader)',
              Accept:
                'application/pdf, text/plain;q=0.9, text/markdown;q=0.9, text/html;q=0.8, application/vnd.openxmlformats-officedocument.wordprocessingml.document;q=0.8, */*;q=0.5',
              'Accept-Language': isEn ? 'en-US,en;q=0.9,ru;q=0.5' : 'ru-RU,ru;q=0.9,en;q=0.6',
            },
          });

          if (response.status >= 300 && response.status < 400) {
            const loc = response.headers.get('location');
            if (!loc) {
              throw new Error(
                isEn
                  ? 'Remote server returned a redirect without a target URL.'
                  : 'Сервер вернул перенаправление без адреса.',
              );
            }
            currentUrl = new URL(loc, safeUrl).toString();
            if (hop === MAX_REDIRECTS) {
              throw new Error(
                isEn
                  ? 'Too many redirects while fetching the document.'
                  : 'Слишком много перенаправлений при загрузке документа.',
              );
            }
            continue;
          }
          break;
        }
      } finally {
        clearTimeout(timeoutId);
      }

      if (!response) {
        res.status(502).json({
          error: isEn
            ? 'Failed to receive a response from the remote server.'
            : 'Не удалось получить ответ от удалённого сервера.',
        });
        return;
      }

      if (response.status === 401 || response.status === 403) {
        res.status(403).json({
          error: isEn
            ? `No read access to document (HTTP ${response.status}). Ensure link sharing is enabled for anyone with the link.`
            : `Нет доступа на чтение документа (HTTP ${response.status}). Проверьте, что ссылка открыта для чтения всем, у кого есть ссылка.`,
        });
        return;
      }

      if (!response.ok) {
        res.status(502).json({
          error: isEn
            ? `Remote server returned HTTP ${response.status}. Check the link and document availability.`
            : `Удалённый сервер вернул ошибку HTTP ${response.status}. Проверьте корректность ссылки и доступность документа.`,
        });
        return;
      }

      const bytes = await readStreamWithLimit(response, MAX_DOC_BYTES, reqLocale);
      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      const docKind = detectDocumentKind(bytes, contentType, currentUrl);

      // Catch Google login wall served with HTTP 200 HTML
      if (docKind === 'html') {
        const htmlText = new TextDecoder('utf-8', { fatal: false }).decode(
          bytes.subarray(0, Math.min(bytes.byteLength, 32768)),
        );
        if (
          /accounts\.google\.com\/ServiceLogin/i.test(htmlText) ||
          /name="Email"[^>]*id="Email"/i.test(htmlText) ||
          (normalized.provider.startsWith('google_') &&
            /Sign in - Google Accounts|Вход\s*[—–-]\s*Google/i.test(htmlText))
        ) {
          res.status(403).json({
            error: isEn
              ? 'This Google document is not publicly readable. Set access to "Anyone with the link: Viewer" and try again.'
              : 'Документ Google закрыт от публичного чтения. Включите доступ «Все, у кого есть ссылка: Читатель» и повторите попытку.',
          });
          return;
        }
      }

      let docTitle = parseFilenameFromDisposition(response.headers.get('content-disposition'));
      if (!docTitle && docKind === 'html') {
        const htmlSample = new TextDecoder('utf-8', { fatal: false }).decode(
          bytes.subarray(0, Math.min(bytes.byteLength, 65536)),
        );
        docTitle = extractHtmlTitle(htmlSample);
      }
      if (!docTitle) {
        docTitle = normalized.defaultFileName;
      }

      const outContentType =
        docKind === 'pdf'
          ? 'application/pdf'
          : docKind === 'docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : docKind === 'html'
              ? 'text/html; charset=utf-8'
              : 'text/plain; charset=utf-8';

      res.setHeader('Content-Type', outContentType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Doc-Kind', docKind);
      res.setHeader('X-Doc-Title', encodeURIComponent(docTitle.slice(0, 140)));
      res.setHeader('X-Resolved-Url', encodeURIComponent(currentUrl));
      res.status(200).send(Buffer.from(bytes));
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? isEn
            ? 'Timed out while fetching document (20 sec).'
            : 'Превышено время ожидания загрузки документа (20 сек).'
          : err instanceof Error
            ? err.message
            : isEn
              ? 'Failed to fetch web document.'
              : 'Не удалось загрузить веб-документ.';
      const isValidation =
        /Некорректный|Разрешены только|запрещён|логином|Укажите ссылку|Invalid|Only public|forbidden|credentials|Enter a document URL/i.test(
          message,
        );
      res.status(isValidation ? 400 : 502).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');
    for (const subDir of ['wasm', 'standard_fonts', 'cmaps', 'iccs'] as const) {
      app.use(
        `/pdfjs/${subDir}`,
        express.static(path.join(pdfjsRoot, subDir), { maxAge: '1d' }),
      );
    }
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : { server: httpServer },
      },
      plugins: disableHmr
        ? [
            {
              name: 'disable-hmr-websocket-client',
              enforce: 'post',
              transform(code: string, id: string) {
                const normalizedId = id.replace(/\\/g, '/');
                if (normalizedId.endsWith('/vite/dist/client/client.mjs')) {
                  return code.replace(
                    /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
                    'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });',
                  );
                }
                return null;
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Appeal PDF Compiler server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    httpServer.closeAllConnections?.();
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

void createApp();
