/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { NormalizedPdfTextItem } from './pdfRedactionTextLayer';
import {
  detectPiiCandidatesAcrossPages,
  detectPiiCandidatesOnPage,
} from './piiAutoDetector';

function mkItem(
  text: string,
  x: number,
  y: number,
  w = 0.25,
  h = 0.018,
): NormalizedPdfTextItem {
  return { text, x, y, w, h, baselineY: y + h * 0.8 };
}

test('detectPiiCandidatesOnPage flags citizen address + email while skipping agency letterhead address', () => {
  const items: NormalizedPdfTextItem[] = [
    // Official agency letterhead at top
    mkItem('ФЕДЕРАЛЬНОЕ СОБРАНИЕ РОССИЙСКОЙ ФЕДЕРАЦИИ', 0.15, 0.05, 0.7, 0.022),
    mkItem('АППАРАТ КОМИТЕТА СОВЕТА ФЕДЕРАЦИИ', 0.2, 0.08, 0.6, 0.02),
    mkItem('ул. Б. Дмитровка, д. 26, Москва, 103426', 0.08, 0.15, 0.35, 0.014),
    // Citizen addressee block on right side (synthetic fixture data)
    mkItem('ИВАНОВУ И.И.', 0.55, 0.24, 0.2, 0.018),
    mkItem('ул. Цветочная, д. 15, кв. 42, г. Тестоград,', 0.55, 0.28, 0.36, 0.018),
    mkItem('Тестовая область, 600001', 0.55, 0.302, 0.28, 0.018),
    mkItem('citizen.demo@mail.ru', 0.55, 0.34, 0.22, 0.018),
    // Agency official contact email (should be ignored)
    mkItem('office@council.gov.ru', 0.1, 0.92, 0.22, 0.014),
  ];

  const found = detectPiiCandidatesOnPage({
    page: 1,
    items,
    locale: 'ru',
    scope: 'public_only',
  });

  const categories = found.map((c) => c.category).sort();
  assert.deepEqual(categories, ['address', 'email']);

  const addrHit = found.find((c) => c.category === 'address')!;
  const emailHit = found.find((c) => c.category === 'email')!;

  // Multi-line citizen address merged into one box covering both lines (y ~ 0.28..0.32)
  assert.ok(addrHit.rect.x >= 0.5, 'Citizen address should be on right half');
  assert.ok(addrHit.rect.y >= 0.26 && addrHit.rect.y <= 0.29);
  assert.ok(addrHit.rect.y + addrHit.rect.h >= 0.315, 'Should cover continuation line too');
  assert.equal(addrHit.rect.origin, 'ai_suggested');
  assert.equal(addrHit.rect.reviewStatus, 'pending');

  // Verify zero raw PII leaked into reason
  assert.ok(!addrHit.reason.includes('Цветочная'));
  assert.ok(!emailHit.reason.includes('citizen.demo'));
});

test('detectPiiCandidatesOnPage detects personal phones, SNILS, passport, and skips existing overlapping boxes', () => {
  const items: NormalizedPdfTextItem[] = [
    mkItem('Тел. приемной: +7 (495) 000-00-01', 0.08, 0.12, 0.34, 0.016),
    mkItem('Контакт заявителя: +7 (900) 123-45-67', 0.1, 0.45, 0.42, 0.018),
    mkItem('СНИЛС 123-456-789 00', 0.1, 0.52, 0.28, 0.018),
    mkItem('Паспорт серия 12 34 № 567890', 0.1, 0.58, 0.34, 0.018),
  ];

  const firstRun = detectPiiCandidatesOnPage({
    page: 2,
    items,
    locale: 'en',
  });

  assert.equal(firstRun.length, 3);
  assert.deepEqual(
    firstRun.map((c) => c.category).sort(),
    ['id_number', 'id_number', 'phone'],
  );
  // Ensure hotline in "Тел. приемной" was skipped
  assert.ok(firstRun.every((c) => c.rect.y > 0.4));

  // Re-running with existing boxes produces 0 duplicates
  const secondRun = detectPiiCandidatesOnPage({
    page: 2,
    items,
    existingRedactions: firstRun.map((c) => c.rect),
    locale: 'en',
  });
  assert.equal(secondRun.length, 0);
});

test('detectPiiCandidatesAcrossPages counts pages with and without text layer for scanned PDFs', () => {
  const res = detectPiiCandidatesAcrossPages({
    pages: [
      { page: 1, items: [mkItem('user.test@gmail.com', 0.5, 0.3, 0.25, 0.02)] },
      { page: 2, items: [] },
      { page: 3, items: [] },
    ],
    locale: 'en',
  });

  assert.equal(res.pagesWithText, 1);
  assert.equal(res.pagesWithoutText, 2);
  assert.equal(res.candidates.length, 1);
  assert.equal(res.candidates[0].page, 1);
});

test('detectPiiCandidatesOnPage detects left-aligned citizen address & phone after Заявителю: below agency header', () => {
  const items: NormalizedPdfTextItem[] = [
    mkItem('ФЕДЕРАЛЬНОЕ СОБРАНИЕ РОССИЙСКОЙ ФЕДЕРАЦИИ', 0.08, 0.05, 0.65, 0.02),
    mkItem('ул. Б. Дмитровка, д. 26, Москва, 103426', 0.08, 0.08, 0.42, 0.015),
    mkItem('Заявителю: Иванову И.И.', 0.08, 0.12, 0.3, 0.016),
    mkItem('Адрес: ул. Ленина, д. 102, кв. 15, г. Свердловск, 624162', 0.08, 0.145, 0.56, 0.016),
    mkItem('E-mail: citizen.test@example.com', 0.08, 0.168, 0.38, 0.016),
    mkItem('Телефон: +7 (900) 123-45-67', 0.08, 0.19, 0.34, 0.016),
    mkItem('СНИЛС: 123-456-789 01', 0.08, 0.212, 0.28, 0.016),
  ];

  const found = detectPiiCandidatesOnPage({
    page: 1,
    items,
    locale: 'ru',
  });

  assert.deepEqual(
    found.map((c) => c.category).sort(),
    ['address', 'email', 'id_number', 'phone'],
  );
  // Agency letterhead line at y=0.08 must NOT be flagged
  assert.ok(found.every((c) => c.rect.y > 0.12));
});

