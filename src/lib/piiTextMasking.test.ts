/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePiiMaskPhrasesSignature,
  detectCustomPhraseRectsOnPdfPage,
  extractSuggestedPiiPhrasesFromText,
  maskPiiInHtml,
  maskPiiInPlainText,
  normalizePiiMaskPhrases,
  summarizeBlindPiiScan,
} from './piiTextMasking';
import type { NormalizedPdfTextItem } from './pdfRedactionTextLayer';

test('normalizePiiMaskPhrases trims, splits newlines, drops <3-char entries, and deduplicates case-insensitively', () => {
  const res = normalizePiiMaskPhrases([
    '  ivan.petrov@example.com  ',
    'IVAN.PETROV@example.com\nг. Екатеринбург,   ул. Ленина, д. 10, кв. 5',
    'ab',
    '   ',
  ]);
  assert.deepEqual(res, [
    'ivan.petrov@example.com',
    'г. Екатеринбург, ул. Ленина, д. 10, кв. 5',
  ]);
});

test('computePiiMaskPhrasesSignature is deterministic, order-independent, and never leaks raw PII', () => {
  const sig1 = computePiiMaskPhrasesSignature(['ivan@example.com', 'ул. Ленина, д. 10']);
  const sig2 = computePiiMaskPhrasesSignature(['УЛ. ЛЕНИНА, Д. 10', 'ivan@example.com']);
  assert.equal(sig1, sig2);
  assert.ok(sig1.startsWith('m2:'));
  assert.ok(!sig1.includes('ivan'));
  assert.ok(!sig1.includes('Ленина'));
  assert.equal(computePiiMaskPhrasesSignature([]), '');
});

test('maskPiiInPlainText masks case-insensitively across flexible whitespace (longest-first)', () => {
  const input =
    'Заявитель проживает по адресу: г. Екатеринбург,\n  ул. Ленина, д. 10, кв. 5.\nСвязь: IVAN.PETROV@example.com';
  const res = maskPiiInPlainText(
    input,
    ['ул. Ленина, д. 10', 'г. Екатеринбург, ул. Ленина, д. 10, кв. 5', 'ivan.petrov@example.com'],
    'ru',
  );
  assert.equal(res.replacements, 2);
  assert.ok(!res.text.includes('Ленина'));
  assert.ok(!res.text.includes('IVAN.PETROV'));
  assert.ok(res.text.includes('[ПДн скрыты]'));

  const resEn = maskPiiInPlainText('Email: user@example.org', ['user@example.org'], 'en');
  assert.equal(resEn.text, 'Email: [PII redacted]');
  assert.equal(resEn.replacements, 1);
});

test('maskPiiInHtml preserves HTML tags/tables while masking text nodes, &nbsp; whitespace, and mailto/tel hrefs', () => {
  const html =
    '<div class="address-box"><p>Адрес: ул.&nbsp;Ленина, д. 10, кв. 5</p><p>E-mail: <a href="mailto:ivan.petrov@example.com">ivan.petrov@example.com</a></p></div>';
  const res = maskPiiInHtml(html, ['ул. Ленина, д. 10, кв. 5', 'ivan.petrov@example.com'], 'ru');
  assert.ok(res.html.includes('<div class="address-box">'));
  assert.ok(!res.html.includes('Ленина'));
  assert.ok(!res.html.includes('ivan.petrov@example.com'));
  assert.ok(res.html.includes('href="#pii-redacted"'));
  assert.equal(res.replacements, 3);
});

test('detectCustomPhraseRectsOnPdfPage tracks single-line and 2-line wrapped phrases dynamically without leaking raw PII', () => {
  const items: NormalizedPdfTextItem[] = [
    { text: 'От: заявителя', x: 0.1, y: 0.12, w: 0.25, h: 0.018, baselineY: 0.135 },
    { text: 'Адрес: 620000, г. Екатеринбург,', x: 0.1, y: 0.16, w: 0.45, h: 0.018, baselineY: 0.175 },
    { text: 'ул. Ленина, д. 10, кв. 5', x: 0.1, y: 0.185, w: 0.35, h: 0.018, baselineY: 0.2 },
    { text: 'E-mail: citizen.demo@example.com', x: 0.1, y: 0.22, w: 0.42, h: 0.018, baselineY: 0.235 },
  ];

  const rects = detectCustomPhraseRectsOnPdfPage({
    page: 1,
    items,
    phrases: ['620000, г. Екатеринбург, ул. Ленина, д. 10, кв. 5', 'citizen.demo@example.com'],
    locale: 'ru',
    idPrefix: 'mask-test',
  });

  // 1 rect for email + 2 rects for the 2-line wrapped address = 3 rects
  assert.equal(rects.length, 3);
  for (const r of rects) {
    assert.equal(r.page, 1);
    assert.equal(r.scope ?? 'public_only', 'public_only');
    assert.equal(r.reviewStatus, 'approved');
    assert.ok(!String(r.label || '').includes('citizen.demo'));
    assert.ok(!String(r.reason || '').includes('Ленина'));
  }
});

test('extractSuggestedPiiPhrasesFromText detects personal email, phone, and home address while filtering official agency contacts', () => {
  const text = [
    'В Государственную Думу ФС РФ',
    '103265, Москва, ул. Охотный Ряд, д. 1',
    'Приёмная: +7 (495) 692-80-00, stateduma@duma.gov.ru',
    '',
    'От заявителя:',
    'Почтовый адрес: 620075, г. Екатеринбург, ул. Малышева, д. 42, кв. 17',
    'E-mail: personal.user@example.com',
    'Телефон: +7 (912) 555-44-33',
  ].join('\n');

  const suggestions = extractSuggestedPiiPhrasesFromText(text);
  const values = suggestions.map((s) => s.value);
  assert.ok(values.includes('personal.user@example.com'));
  assert.ok(values.some((v) => v.includes('912')));
  assert.ok(values.some((v) => v.includes('Малышева')));
  assert.ok(!values.includes('stateduma@duma.gov.ru'));
  assert.ok(!values.some((v) => v.includes('692-80-00')));
  assert.ok(!values.some((v) => v.includes('Охотный Ряд')));

  // Single-line sentence containing address + email + phone must split cleanly into 3 separate suggestions
  const oneLine =
    'Домашний адрес: г. Екатеринбург, ул. Примерная, д. 12, кв. 34. Email: citizen.demo@example.org. Телефон: +7 (900) 123-45-67.';
  const oneLineSuggestions = extractSuggestedPiiPhrasesFromText(oneLine);
  const oneLineVals = oneLineSuggestions.map((s) => s.value);
  assert.equal(oneLineVals.length, 3);
  assert.ok(oneLineVals.includes('г. Екатеринбург, ул. Примерная, д. 12, кв. 34'));
  assert.ok(oneLineVals.includes('citizen.demo@example.org'));
  assert.ok(oneLineVals.includes('+7 (900) 123-45-67'));
});

test('summarizeBlindPiiScan merges unique suggestions locally while returning strictly PII-free summary', () => {
  const suggested = [
    { value: 'citizen.demo@example.org', category: 'email' as const },
    { value: 'г. Екатеринбург, ул. Примерная, д. 12, кв. 34', category: 'address' as const },
    { value: '+7 (900) 123-45-67', category: 'phone' as const },
    { value: 'CITIZEN.DEMO@example.org', category: 'email' as const },
  ];

  const appliedRes = summarizeBlindPiiScan({
    suggested,
    existingPhrases: ['citizen.demo@example.org'],
    autoApply: true,
  });

  assert.equal(appliedRes.nextPhrases.length, 3);
  assert.equal(appliedRes.summary.ok, true);
  assert.equal(appliedRes.summary.foundCount, 3);
  assert.equal(appliedRes.summary.addedCount, 2);
  assert.equal(appliedRes.summary.totalConfiguredCount, 3);
  assert.equal(appliedRes.summary.applied, true);
  assert.deepEqual(appliedRes.summary.byCategory, { email: 1, address: 1, phone: 1 });

  const serializedSummary = JSON.stringify(appliedRes.summary);
  assert.ok(!serializedSummary.includes('citizen.demo'));
  assert.ok(!serializedSummary.includes('Примерная'));
  assert.ok(!serializedSummary.includes('123-45-67'));

  const dryRunRes = summarizeBlindPiiScan({
    suggested,
    existingPhrases: ['citizen.demo@example.org'],
    autoApply: false,
  });
  assert.equal(dryRunRes.nextPhrases.length, 1);
  assert.equal(dryRunRes.summary.addedCount, 0);
  assert.equal(dryRunRes.summary.applied, false);
  assert.equal(dryRunRes.summary.foundCount, 3);
});

