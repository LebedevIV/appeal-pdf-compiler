/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeInlineScript,
  escapeInlineStyle,
  getStandaloneCompilerHtml,
} from './standaloneHtmlBuilder';

test('escapeInlineScript neutralizes </script and <!-- sequences without breaking JS syntax', () => {
  const sample = 'const a = "</script>"; const b = "<!-- comment --><script>";';
  const escaped = escapeInlineScript(sample);
  assert.equal(/<\/script/i.test(escaped), false);
  assert.equal(escaped.includes('<!--'), false);
  // Must remain valid executable JS producing exact original strings
  const fn = new Function(`${escaped} return [a, b];`);
  assert.deepEqual(fn(), ['</script>', '<!-- comment --><script>']);

  assert.equal(escapeInlineStyle('body::after{content:"</style>"}').includes('</style'), false);
});

test('getStandaloneCompilerHtml produces a valid production-mode single-file HTML bundle without jsxDEV', async () => {
  // Simulate dev-server host environment where NODE_ENV is "development"
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  let html = '';
  try {
    html = await getStandaloneCompilerHtml();
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }

  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('<div id="root"></div>'));
  assert.ok(html.includes('window.__APPEAL_EMBEDDED_ASSETS__'));

  // Extract inline <script> blocks cleanly (since </script is escaped inside JS)
  const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scriptMatches.length, 2, 'Expected exactly 2 inline <script> blocks');

  const assetsScript = scriptMatches[0][1];
  const appScript = scriptMatches[1][1];

  // Ensure neither script contains unescaped HTML comment openers or dev-only jsxDEV calls
  assert.equal(appScript.includes('<!--'), false, 'Inline JS must not contain raw <!--');
  assert.equal(/\bjsxDEV\b/.test(appScript), false, 'Production standalone bundle must not reference jsxDEV');

  // Verify both inline scripts parse cleanly as JavaScript
  assert.doesNotThrow(() => new Function(assetsScript));
  assert.doesNotThrow(() => new Function(appScript));

  // Verify embedded assets payload contains both DejaVu Sans fonts and pdf.worker.min.mjs
  const fakeWin: { __APPEAL_EMBEDDED_ASSETS__?: Record<string, unknown> } = {};
  const runAssets = new Function('window', assetsScript);
  runAssets(fakeWin);
  const assets = fakeWin.__APPEAL_EMBEDDED_ASSETS__;
  assert.ok(assets, 'window.__APPEAL_EMBEDDED_ASSETS__ must be populated');
  assert.equal(assets.isStandaloneHtml, true);
  assert.ok(typeof assets.fontRegularBase64 === 'string' && assets.fontRegularBase64.length > 100_000);
  assert.ok(typeof assets.fontBoldBase64 === 'string' && assets.fontBoldBase64.length > 100_000);
  assert.ok(typeof assets.pdfWorkerBase64 === 'string' && assets.pdfWorkerBase64.length > 100_000);
  const wasmMap = assets.pdfWasmBase64 as Record<string, unknown> | undefined;
  assert.ok(wasmMap && typeof wasmMap === 'object', 'pdfWasmBase64 map must be embedded');
  assert.ok(typeof wasmMap['jbig2.wasm'] === 'string' && wasmMap['jbig2.wasm'].length > 50_000);
  assert.ok(typeof wasmMap['openjpeg.wasm'] === 'string' && wasmMap['openjpeg.wasm'].length > 100_000);

  // Verify the single-file offline studio bundles the interactive signature sheets & methodology
  assert.ok(
    appScript.includes('universal_signature_sheets'),
    'Standalone offline HTML must include bundled universal signature sheets template',
  );

  // Verify embedded JSON-LD SoftwareApplication passport for browser AI agents
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'Standalone offline HTML must include application/ld+json passport');
  const ldJson = JSON.parse(ldMatch[1]) as { '@type'?: string; name?: string };
  assert.equal(ldJson['@type'], 'SoftwareApplication');
  assert.ok(ldJson.name?.includes('Appeal PDF Compiler'));
});

