/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');

interface CachedBundle {
  signature: string;
  html: string;
}

let cachedBundle: CachedBundle | null = null;
let inFlightBuild: Promise<string> | null = null;

const BUILDER_VERSION = 'v4-prod-jsx-wasm';

async function computeSourceSignature(dirs: string[]): Promise<string> {
  let latestMtime = 0;
  let fileCount = 0;

  async function walk(current: string) {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (
        /\.(ts|tsx|css|html|md|ttf)$/i.test(entry.name) &&
        !entry.name.endsWith('.test.ts')
      ) {
        fileCount += 1;
        const stat = await fs.stat(full);
        if (stat.mtimeMs > latestMtime) {
          latestMtime = stat.mtimeMs;
        }
      }
    }
  }

  for (const dir of dirs) {
    await walk(dir);
  }
  return `${BUILDER_VERSION}:${fileCount}:${Math.round(latestMtime)}`;
}

export function escapeInlineScript(code: string): string {
  return code
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '\\x3c!--');
}

export function escapeInlineStyle(css: string): string {
  return css.replace(/<\/(style)/gi, '<\\/$1');
}

async function generateStandaloneHtmlInternal(): Promise<string> {
  const entryFile = path.resolve(PROJECT_ROOT, 'src/main.tsx');
  const fontRegPath = path.resolve(PROJECT_ROOT, 'public/fonts/DejaVuSans.ttf');
  const fontBoldPath = path.resolve(PROJECT_ROOT, 'public/fonts/DejaVuSans-Bold.ttf');
  const pdfWorkerPath = path.resolve(
    PROJECT_ROOT,
    'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
  );
  const jbig2WasmPath = path.resolve(
    PROJECT_ROOT,
    'node_modules/pdfjs-dist/wasm/jbig2.wasm',
  );
  const openjpegWasmPath = path.resolve(
    PROJECT_ROOT,
    'node_modules/pdfjs-dist/wasm/openjpeg.wasm',
  );

  // Force production NODE_ENV while Vite + @vitejs/plugin-react transform JSX so
  // react/jsx-runtime (jsx/jsxs) is emitted instead of dev-only jsxDEV.
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  let buildResult;
  let fontRegBuf: Buffer;
  let fontBoldBuf: Buffer;
  let pdfWorkerBuf: Buffer;
  let jbig2WasmBuf: Buffer;
  let openjpegWasmBuf: Buffer;
  try {
    [buildResult, fontRegBuf, fontBoldBuf, pdfWorkerBuf, jbig2WasmBuf, openjpegWasmBuf] =
      await Promise.all([
        viteBuild({
          configFile: false,
          mode: 'production',
          root: PROJECT_ROOT,
          logLevel: 'silent',
          define: {
            'process.env.NODE_ENV': JSON.stringify('production'),
          },
          plugins: [react({ jsxRuntime: 'automatic' }), tailwindcss()],
          resolve: {
            alias: {
              '@': PROJECT_ROOT,
            },
          },
          build: {
            write: false,
            cssCodeSplit: false,
            sourcemap: false,
            minify: true,
            assetsInlineLimit: 0,
            rolldownOptions: {
              input: entryFile,
              output: {
                format: 'iife',
                name: 'AppealPdfCompilerApp',
                codeSplitting: false,
              },
            },
          },
        }),
        fs.readFile(fontRegPath),
        fs.readFile(fontBoldPath),
        fs.readFile(pdfWorkerPath),
        fs.readFile(jbig2WasmPath),
        fs.readFile(openjpegWasmPath),
      ]);
  } finally {
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
  }

  const outputs = Array.isArray(buildResult) ? buildResult : [buildResult];
  let jsCode = '';
  const cssParts: string[] = [];

  for (const out of outputs) {
    if (!('output' in out) || !Array.isArray(out.output)) continue;
    for (const item of out.output) {
      if (item.type === 'chunk' && item.isEntry) {
        jsCode = item.code;
      } else if (item.type === 'asset' && item.fileName.endsWith('.css')) {
        cssParts.push(
          typeof item.source === 'string'
            ? item.source
            : Buffer.from(item.source).toString('utf-8'),
        );
      }
    }
  }

  if (!jsCode) {
    throw new Error('Не удалось собрать JS-бандл для автономной HTML-версии.');
  }

  if (/\bjsxDEV\b/.test(jsCode)) {
    throw new Error(
      'Собранный бандл автономного HTML содержит dev-вызовы jsxDEV, несовместимые с production React.',
    );
  }

  const embeddedAssetsPayload = JSON.stringify({
    isStandaloneHtml: true,
    fontRegularBase64: fontRegBuf.toString('base64'),
    fontBoldBase64: fontBoldBuf.toString('base64'),
    pdfWorkerBase64: pdfWorkerBuf.toString('base64'),
    pdfWasmBase64: {
      'jbig2.wasm': jbig2WasmBuf.toString('base64'),
      'openjpeg.wasm': openjpegWasmBuf.toString('base64'),
    },
  });

  const combinedCss = escapeInlineStyle(cssParts.join('\n'));
  const safeJs = escapeInlineScript(jsCode);
  const builtDateIso = new Date().toISOString();

  return [
    '<!doctype html>',
    '<!--',
    '  SPDX-License-Identifier: MIT',
    '  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini',
    '-->',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '  <title>Appeal PDF Compiler — Standalone Offline Edition</title>',
    `  <meta name="generator" content="Appeal PDF Compiler Standalone Builder (${builtDateIso})" />`,
    '  <meta name="description" content="Self-contained offline bilingual (EN/RU) PDF compiler for civic petitions and evidence packages (100% local, embedded DejaVu Sans vector fonts, MIT)." />',
    '  <meta name="keywords" content="local-first, offline-html, single-file-html, ai-native-web-app, webmcp, browser-ai-agent, civic-tech, pdf-compiler, pii-redaction, sha256, privacy-first" />',
    '  <script type="application/ld+json">',
    JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'Appeal PDF Compiler (Standalone Offline Edition)',
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Web Browser (100% Offline Single-File HTML)',
        isAccessibleForFree: true,
        license: 'https://opensource.org/licenses/MIT',
        author: {
          '@type': 'Person',
          name: 'Lebedev Igor Viktorovich + Gemini',
        },
        inLanguage: ['en', 'ru'],
        keywords:
          'local-first, offline-html, single-file-html, ai-native-web-app, webmcp, browser-ai-agent, civic-tech, pdf-compiler, pii-redaction, sha256, privacy-first',
        description:
          'Self-contained offline bilingual (EN/RU) PDF compiler for civic petitions and evidence packages under strict 2 MB / 5 MB / 10 MB portal limits, featuring vector HTML/DOCX rendering, 1-bit B&W Flate scan compression, Smart Compress, visual PII redaction, Release ZIP packaging, local SHA-256 PDF verifier, WebMCP (navigator.modelContext), window.__APPEAL_COMPILER_API__, and privacy-safe #appeal-agent-live-state JSON.',
        featureList: [
          '100% offline single-file HTML execution (zero Node.js, zero server, zero uploads)',
          'Browser-Native AI Layer: JSON-LD passport + privacy-safe #appeal-agent-live-state JSON',
          'Progressive WebMCP (navigator.modelContext, 45 tools — 100% UI parity) + 5 optional advisory offline civic playbooks (appeal_get_playbook, incl. drafting appeals from user evidence) + window.__APPEAL_COMPILER_API__ v1.10.0 (52 methods incl. blind local PII text auto-masking via scanAndMaskTextPii, local PII string masking via setPiiMaskPhrases, local PII auto-detection, Review Queue Showcase & #review=... deep links, opt-in scan inspection, autonomous dossier assembly via addFiles/mergeSections/extractSource/updateSource/autoAssembleDossier, cloud mirrors, single-section PDF, scoped visual redaction on any PDF/image/Google Doc PDF, standalone redacted PDF export, AI signature-sheet prefill & portal web-form helper)',
          'Vector HTML/DOCX rendering, high-DPI 1-bit B&W Flate scans, Smart Compress, local PII string masking (piiMaskPhrases) & scoped visual redaction (resizable boxes, local PII auto-detect, public-only / all builds, redactionStyle burn-in stamps & leak-proof searchable text layer), Release ZIP, and local SHA-256 verifier',
        ],
      },
      null,
      2,
    ),
    '  </script>',
    '  <style>',
    combinedCss,
    '  </style>',
    '</head>',
    '<body>',
    '  <div id="root"></div>',
    '  <noscript><div style="padding:24px;font-family:system-ui,sans-serif;color:#0f172a">JavaScript must be enabled to run Appeal PDF Compiler offline. / Для работы автономного компилятора Appeal PDF Compiler необходимо включить JavaScript в браузере.</div></noscript>',
    '  <script>',
    `    window.__APPEAL_EMBEDDED_ASSETS__ = ${embeddedAssetsPayload};`,
    '  </script>',
    '  <script>',
    safeJs,
    '  </script>',
    '</body>',
    '</html>',
  ].join('\n');
}

export async function getStandaloneCompilerHtml(): Promise<string> {
  const sig = await computeSourceSignature([
    path.resolve(PROJECT_ROOT, 'src'),
    path.resolve(PROJECT_ROOT, 'templates'),
    path.resolve(PROJECT_ROOT, 'methodology'),
    path.resolve(PROJECT_ROOT, 'public/fonts'),
  ]);
  if (cachedBundle && cachedBundle.signature === sig) {
    return cachedBundle.html;
  }
  if (!inFlightBuild) {
    inFlightBuild = generateStandaloneHtmlInternal()
      .then((html) => {
        cachedBundle = { signature: sig, html };
        return html;
      })
      .finally(() => {
        inFlightBuild = null;
      });
  }
  return inFlightBuild;
}
