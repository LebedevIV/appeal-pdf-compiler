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

const BUILDER_VERSION = 'v3-prod-jsx';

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

  // Force production NODE_ENV while Vite + @vitejs/plugin-react transform JSX so
  // react/jsx-runtime (jsx/jsxs) is emitted instead of dev-only jsxDEV.
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  let buildResult;
  let fontRegBuf: Buffer;
  let fontBoldBuf: Buffer;
  let pdfWorkerBuf: Buffer;
  try {
    [buildResult, fontRegBuf, fontBoldBuf, pdfWorkerBuf] = await Promise.all([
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
          minify: 'esbuild',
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
