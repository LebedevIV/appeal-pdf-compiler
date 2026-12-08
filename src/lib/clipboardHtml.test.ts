/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClipboardDocument,
  hasMeaningfulHtmlMarkup,
  sanitizeClipboardHtml,
} from './clipboardHtml';

test('sanitizeClipboardHtml unwraps Google Docs docs-internal-guid bold wrapper and strips scripts/XSS', () => {
  const gdocsPaste = `<!--StartFragment--><b style="font-weight:normal;" id="docs-internal-guid-abc123"><h1>Collective Petition</h1><p onclick="alert(1)">Main <b>important</b> argument with <a href="javascript:evil()">bad link</a> and <a href="https://example.org/doc">good link</a>.</p><script>alert("xss")</script></b><!--EndFragment-->`;

  const clean = sanitizeClipboardHtml(gdocsPaste);
  assert.ok(!clean.includes('docs-internal-guid'), 'Google Docs root <b> wrapper should be unwrapped');
  assert.ok(!clean.includes('<script'), 'script tags must be stripped');
  assert.ok(!clean.includes('onclick='), 'event handlers must be stripped');
  assert.ok(!clean.includes('javascript:evil'), 'javascript: URLs must be neutralized');
  assert.ok(clean.includes('<b>important</b>'), 'real inner bold tags must be preserved');
  assert.ok(clean.includes('https://example.org/doc'), 'valid https links must be preserved');
  assert.equal(hasMeaningfulHtmlMarkup(clean), true);
});

test('buildClipboardDocument creates a vector HTML document for rich Google Docs/Word clipboard content', () => {
  const doc = buildClipboardDocument({
    html: '<html><head><style>body{color:red}</style></head><body><h2>Приложение А. Сводная таблица</h2><table><tr><th>Пункт</th><th>Факт</th></tr><tr><td>1</td><td>Подтверждено</td></tr></table></body></html>',
    plainText: 'Приложение А. Сводная таблица\nПункт Факт\n1 Подтверждено',
    locale: 'ru',
  });

  assert.ok(doc);
  assert.equal(doc.kind, 'html');
  assert.equal(doc.suggestedTitle, 'Приложение А. Сводная таблица');
  assert.ok(doc.fileName.endsWith('.html'));
  assert.ok(doc.htmlDocument?.includes('<!DOCTYPE html>'));
  assert.ok(doc.htmlDocument?.includes('<table>'));
  assert.ok(!doc.htmlDocument?.includes('<style>'));
});

test('buildClipboardDocument falls back to plain text when clipboard has no HTML markup', () => {
  const doc = buildClipboardDocument({
    html: '',
    plainText: 'Petition Draft\nSecond line of text.',
    locale: 'en',
  });

  assert.ok(doc);
  assert.equal(doc.kind, 'text');
  assert.equal(doc.suggestedTitle, 'Petition Draft');
  assert.equal(doc.plainText, 'Petition Draft\nSecond line of text.');
  assert.equal(doc.htmlDocument, undefined);
});

test('buildClipboardDocument returns null for empty clipboard', () => {
  assert.equal(buildClipboardDocument({ html: '   ', plainText: '  ', locale: 'en' }), null);
});
