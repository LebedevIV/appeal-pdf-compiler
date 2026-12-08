/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';

export type WebDocProvider =
  | 'google_docs'
  | 'google_docs_pub'
  | 'google_sheets'
  | 'google_slides'
  | 'google_drive'
  | 'github_raw'
  | 'web_url';

export type WebExportFormat = 'pdf' | 'html' | 'txt';

export interface NormalizedWebDocUrl {
  originalUrl: string;
  fetchUrl: string;
  provider: WebDocProvider;
  providerLabel: string;
  supportsFormatSwitch: boolean;
  supportedExportFormats: WebExportFormat[];
  defaultFileName: string;
}

export function normalizeWebDocUrl(
  rawUrl: string,
  preferredFormat: WebExportFormat = 'pdf',
  locale: AppLocale = 'ru',
): NormalizedWebDocUrl {
  const isEn = locale === 'en';
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error(
      isEn
        ? 'Enter a document URL (https://...).'
        : 'Укажите ссылку на документ (https://...).',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      isEn
        ? 'Invalid URL format. The link must start with https:// or http://.'
        : 'Некорректный формат URL. Ссылка должна начинаться с https:// или http://.',
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      isEn
        ? 'Only public http:// and https:// web URLs are supported.'
        : 'Поддерживаются только публичные веб-ссылки http:// и https://.',
    );
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // 1. Google Docs (published to web: /document/d/e/<pubId>/pub)
  if (host === 'docs.google.com' && /\/document\/d\/e\/[a-zA-Z0-9_-]+/.test(path)) {
    return {
      originalUrl: parsed.toString(),
      fetchUrl: parsed.toString(),
      provider: 'google_docs_pub',
      providerLabel: isEn ? 'Google Doc (published)' : 'Google Документ (опубликованный)',
      supportsFormatSwitch: false,
      supportedExportFormats: [],
      defaultFileName: 'Google_Document_Published.html',
    };
  }

  // 2. Google Docs standard URL (/document/d/<id>/...)
  if (host === 'docs.google.com') {
    const docMatch = path.match(/\/document\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
    if (docMatch) {
      const id = docMatch[1];
      const fmt: WebExportFormat =
        preferredFormat === 'txt' ? 'txt' : preferredFormat === 'html' ? 'html' : 'pdf';
      return {
        originalUrl: parsed.toString(),
        fetchUrl: `https://docs.google.com/document/d/${id}/export?format=${fmt}`,
        provider: 'google_docs',
        providerLabel: isEn ? 'Google Doc' : 'Google Документ',
        supportsFormatSwitch: true,
        supportedExportFormats: ['pdf', 'html', 'txt'],
        defaultFileName: `Google_Doc_${id.slice(0, 8)}.${fmt}`,
      };
    }

    // 3. Google Sheets (/spreadsheets/d/<id>/...)
    const sheetMatch = path.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
    if (sheetMatch) {
      const id = sheetMatch[1];
      const gid = parsed.searchParams.get('gid') || parsed.hash.match(/gid=(\d+)/)?.[1];
      const gidQuery = gid ? `&gid=${encodeURIComponent(gid)}` : '';
      const isTxt = preferredFormat === 'txt';
      return {
        originalUrl: parsed.toString(),
        fetchUrl: isTxt
          ? `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gidQuery}`
          : `https://docs.google.com/spreadsheets/d/${id}/export?format=pdf&portrait=false&fitw=true${gidQuery}`,
        provider: 'google_sheets',
        providerLabel: isEn ? 'Google Sheet' : 'Google Таблица',
        supportsFormatSwitch: true,
        supportedExportFormats: ['pdf', 'txt'],
        defaultFileName: `Google_Sheet_${id.slice(0, 8)}.${isTxt ? 'csv' : 'pdf'}`,
      };
    }

    // 4. Google Slides (/presentation/d/<id>/...)
    const slideMatch = path.match(/\/presentation\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
    if (slideMatch) {
      const id = slideMatch[1];
      const fmt = preferredFormat === 'txt' ? 'txt' : 'pdf';
      return {
        originalUrl: parsed.toString(),
        fetchUrl: `https://docs.google.com/presentation/d/${id}/export/${fmt}`,
        provider: 'google_slides',
        providerLabel: isEn ? 'Google Slides' : 'Google Презентация',
        supportsFormatSwitch: true,
        supportedExportFormats: ['pdf', 'txt'],
        defaultFileName: `Google_Slides_${id.slice(0, 8)}.${fmt}`,
      };
    }
  }

  // 5. Google Drive file (/file/d/<id>/... or ?id=<id>)
  if (host === 'drive.google.com') {
    const fileMatch = path.match(/\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
    const id = fileMatch?.[1] || parsed.searchParams.get('id');
    if (id && /^[a-zA-Z0-9_-]+$/.test(id)) {
      return {
        originalUrl: parsed.toString(),
        fetchUrl: `https://drive.google.com/uc?export=download&id=${id}`,
        provider: 'google_drive',
        providerLabel: isEn ? 'Google Drive' : 'Google Диск',
        supportsFormatSwitch: false,
        supportedExportFormats: [],
        defaultFileName: `Google_Drive_${id.slice(0, 8)}.pdf`,
      };
    }
  }

  // 6. GitHub blob URL -> raw.githubusercontent.com
  if (host === 'github.com') {
    const ghMatch = path.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
    if (ghMatch) {
      const [, owner, repo, rest] = ghMatch;
      const tail = rest.split('/').pop() || 'document.md';
      return {
        originalUrl: parsed.toString(),
        fetchUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${rest}`,
        provider: 'github_raw',
        providerLabel: 'GitHub (raw)',
        supportsFormatSwitch: false,
        supportedExportFormats: [],
        defaultFileName: decodeURIComponent(tail),
      };
    }
  }

  // 7. Generic web URL
  const lastSeg = path.split('/').filter(Boolean).pop();
  const safeName = lastSeg ? decodeURIComponent(lastSeg).slice(0, 80) : `${host}.html`;
  return {
    originalUrl: parsed.toString(),
    fetchUrl: parsed.toString(),
    provider: 'web_url',
    providerLabel: isEn ? 'Web Document' : 'Веб-документ',
    supportsFormatSwitch: false,
    supportedExportFormats: [],
    defaultFileName: safeName,
  };
}

export function extractHtmlTitle(html: string): string {
  const match = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return '';
  return match[1]
    .replace(/\s+/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&amp;/g, '&')
    .trim();
}

export function isBlockedHostname(hostname: string): boolean {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal' ||
    h === 'metadata'
  ) {
    return true;
  }
  return false;
}

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const oct = Number(p);
    if (oct < 0 || oct > 255) return null;
    num = (num << 8) | oct;
  }
  return num >>> 0;
}

function isBlockedIpv4Int(num: number): boolean {
  const a = (num >>> 24) & 255;
  const b = (num >>> 16) & 255;
  // 0.0.0.0/8 (current network)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24, 192.0.2.0/24
  if (a === 192 && b === 0) return true;
  // 192.168.0.0/16 (RFC1918 private)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved/broadcast)
  if (a >= 224) return true;
  return false;
}

export function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = String(ip || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;

  // IPv4 direct
  const v4 = parseIpv4ToInt(clean);
  if (v4 !== null) {
    return isBlockedIpv4Int(v4);
  }

  // IPv6 loopback / unspecified
  if (clean === '::1' || clean === '::' || clean === '0:0:0:0:0:0:0:1' || clean === '0:0:0:0:0:0:0:0') {
    return true;
  }

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (clean.startsWith('::ffff:')) {
    const tail = clean.slice(7);
    const mappedV4 = parseIpv4ToInt(tail);
    if (mappedV4 !== null) {
      return isBlockedIpv4Int(mappedV4);
    }
    const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const combined = (((hi & 0xffff) << 16) | (lo & 0xffff)) >>> 0;
      return isBlockedIpv4Int(combined);
    }
    return true;
  }

  // Unique local fc00::/7 (fc.. or fd..), link-local fe80::/10 (fe8..feb), multicast ff00::/8
  if (/^(fc|fd|fe[89ab]|ff)/i.test(clean)) {
    return true;
  }

  return false;
}

/**
 * Validates and normalizes an optional user-configured CORS proxy URL
 * (e.g., local Express server `http://127.0.0.1:3000/api/fetch-web-doc`
 * or a personal HTTPS Cloudflare Worker `https://my-proxy.workers.dev`).
 *
 * Security rules:
 * - Empty string returns `""` (disabled — 100% browser-local mode).
 * - `https://` is accepted for any valid host.
 * - Plain `http://` is restricted strictly to loopback (`localhost`, `127.0.0.1`, `[::1]`)
 *   so users never accidentally leak document URLs over unencrypted public HTTP.
 */
export function normalizeCustomProxyUrl(raw: string | undefined | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }

  const proto = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (proto === 'https:') {
    return parsed.toString().replace(/\/+$/, '');
  }

  if (proto === 'http:' && (host === 'localhost' || host === '127.0.0.1' || host === '::1')) {
    return parsed.toString().replace(/\/+$/, '');
  }

  return '';
}

export interface CustomProxyRequest {
  url: string;
  init: RequestInit;
  mode: 'appeal_api' | 'query_proxy';
}

/**
 * Builds the fetch request for a validated custom CORS proxy URL:
 * - If the URL targets our local/self-hosted `/api/fetch-web-doc` endpoint,
 *   sends a JSON POST matching `server.ts`.
 * - Otherwise (e.g. a personal Cloudflare Worker), appends `?url=<encoded fetchUrl>`
 *   (or `&url=...` if query params already exist) using a simple GET request.
 */
export function buildCustomProxyRequest(
  rawProxyUrl: string,
  normalizedDoc: NormalizedWebDocUrl,
  preferredFormat: WebExportFormat = 'pdf',
  locale: AppLocale = 'ru',
): CustomProxyRequest | null {
  const cleanProxy = normalizeCustomProxyUrl(rawProxyUrl);
  if (!cleanProxy) return null;

  const parsed = new URL(cleanProxy);
  if (/\/api\/fetch-web-doc\/?$/i.test(parsed.pathname)) {
    return {
      url: cleanProxy,
      mode: 'appeal_api',
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: normalizedDoc.originalUrl,
          preferredFormat,
          locale,
        }),
      },
    };
  }

  const sep = cleanProxy.includes('?') ? '&' : '?';
  return {
    url: `${cleanProxy}${sep}url=${encodeURIComponent(normalizedDoc.fetchUrl)}`,
    mode: 'query_proxy',
    init: {
      method: 'GET',
      mode: 'cors',
    },
  };
}

