/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEB_FORM_TEXT_LIMIT_PRESETS,
  buildDualBundleFilenames,
  buildPortalWebFormReport,
  htmlToPortalPlainText,
  normalizePortalPlainText,
  resolveWebFormTextLimit,
  selectDefaultWebFormSectionId,
} from './portalWebForm';
import type { SectionItem } from '../types/compiler';

function makeSection(overrides: Partial<SectionItem> & { id: number; title: string }): SectionItem {
  return {
    printTitleInBanner: false,
    headerMode: 'none',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [],
    ...overrides,
  };
}

test('htmlToPortalPlainText preserves headings, bullets, tables, links, and strips scripts/styles', () => {
  const rawHtml = `<!DOCTYPE html>
  <html>
    <head><title>Ignored</title><style>body { color: red; }</style></head>
    <body>
      <script>alert('xss')</script>
      <h1>Коллективное обращение</h1>
      <p>Просим рассмотреть <a href="https://example.org/report">отчёт &laquo;2026&raquo;</a>.</p>
      <ul>
        <li>Пункт 1 &mdash; факты</li>
        <li>Пункт 2</li>
      </ul>
      <table>
        <tr><th>№</th><th>Показатель</th></tr>
        <tr><td>1</td><td>100%</td></tr>
      </table>
    </body>
  </html>`;

  const plain = htmlToPortalPlainText(rawHtml);
  assert.doesNotMatch(plain, /alert|color:\s*red|<script|<table/i);
  assert.match(plain, /Коллективное обращение/);
  assert.match(plain, /отчёт «2026» \(https:\/\/example\.org\/report\)/);
  assert.match(plain, /• Пункт 1 — факты/);
  assert.match(plain, /№ \| Показатель/);
  assert.match(plain, /1 \| 100%/);
});

test('normalizePortalPlainText collapses excessive blank lines and trailing spaces', () => {
  const input = 'Line 1   \r\n\r\n\r\n\r\nLine 2\u00a0\t  extra   spaces\r\n';
  assert.equal(normalizePortalPlainText(input), 'Line 1\n\nLine 2 extra spaces');
});

test('selectDefaultWebFormSectionId skips chapters, excluded sections, and signature sheets', () => {
  const sections: SectionItem[] = [
    makeSection({ id: 1, title: 'Раздел I', sectionKind: 'chapter_divider' }),
    makeSection({
      id: 2,
      title: 'Подписные листы граждан',
      sources: [
        {
          id: 10,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'sig.pdf',
          fileSizeKB: 100,
          fileType: 'pdf',
          mode: 'compress_all',
          bwScan: true,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: { rawBuffer: null, pdfJsDoc: null, extractedText: null, renderedWidth: 0, renderedBw: null, canvases: {}, viewports: {} },
        },
      ],
    }),
    makeSection({
      id: 3,
      title: 'Основное обращение (исключено)',
      excluded: true,
      sources: [
        {
          id: 11,
          kind: 'inline_text',
          file: null,
          fileHandle: null,
          fileName: 'Text',
          fileSizeKB: 2,
          fileType: 'inline_text',
          mode: 'vector_text',
          bwScan: false,
          pageRange: '',
          inlineHeading: 'Excluded',
          inlineText: 'Body',
          cache: { rawBuffer: null, pdfJsDoc: null, extractedText: null, renderedWidth: 0, renderedBw: null, canvases: {}, viewports: {} },
        },
      ],
    }),
    makeSection({
      id: 4,
      title: 'Коллективное обращение в Госдуму',
      sources: [
        {
          id: 12,
          kind: 'inline_text',
          file: null,
          fileHandle: null,
          fileName: 'Text',
          fileSizeKB: 5,
          fileType: 'inline_text',
          mode: 'vector_text',
          bwScan: false,
          pageRange: '',
          inlineHeading: 'Обращение',
          inlineText: 'Текст обращения',
          cache: { rawBuffer: null, pdfJsDoc: null, extractedText: null, renderedWidth: 0, renderedBw: null, canvases: {}, viewports: {} },
        },
      ],
    }),
  ];

  assert.equal(selectDefaultWebFormSectionId(sections), 4);
});

test('buildPortalWebFormReport computes ok, near_limit, over_limit, and deduplicates SHA-256 summary', () => {
  const summary = 'Приложение: PDF (SHA-256: abcdef123456)';

  const okRep = buildPortalWebFormReport({
    bodyText: 'Основной текст обращения.',
    summaryText: summary,
    includeSummary: true,
    maxTextChars: 55000,
    locale: 'ru',
  });
  assert.equal(okRep.status, 'ok');
  assert.match(okRep.combinedText, /Основной текст обращения\.\n\nПриложение: PDF/);
  assert.equal(okRep.limitChars, 55000);
  assert.equal(okRep.remainingChars, 55000 - okRep.combinedText.length);

  // Deduplication if summary already pasted inside body
  const dedupRep = buildPortalWebFormReport({
    bodyText: `Текст.\n\n${summary}`,
    summaryText: summary,
    includeSummary: true,
    maxTextChars: 55000,
  });
  assert.equal(dedupRep.summaryCharCount, 0);
  assert.equal(dedupRep.combinedText.split(summary).length - 1, 1);

  // Near limit (>= 85%)
  const nearRep = buildPortalWebFormReport({
    bodyText: 'А'.repeat(4500),
    includeSummary: false,
    maxTextChars: 5000,
  });
  assert.equal(nearRep.status, 'near_limit');
  assert.equal(nearRep.remainingChars, 500);

  // Over limit (> 100%)
  const overRep = buildPortalWebFormReport({
    bodyText: 'B'.repeat(5120),
    includeSummary: false,
    maxTextChars: 5000,
  });
  assert.equal(overRep.status, 'over_limit');
  assert.equal(overRep.remainingChars, -120);
});

test('buildDualBundleFilenames generates distinct official and public No-PII filenames', () => {
  const compressed = buildDualBundleFilenames('Обращение по СИМ', false, 'ru');
  assert.equal(compressed.officialFileName, 'Обращение_по_СИМ.pdf');
  assert.equal(compressed.publicFileName, 'Обращение_по_СИМ_PUBLIC_NO_PII.pdf');

  const master = buildDualBundleFilenames('Urban Safety Petition', true, 'en');
  assert.equal(master.officialFileName, 'Urban_Safety_Petition_ORIGINAL.pdf');
  assert.equal(master.publicFileName, 'Urban_Safety_Petition_PUBLIC_NO_PII_ORIGINAL.pdf');
});

test('WEB_FORM_TEXT_LIMIT_PRESETS and resolveWebFormTextLimit support 4,000-char POS Gosuslugi, 5,000, 55,000, auto, and none', () => {
  const posPreset = WEB_FORM_TEXT_LIMIT_PRESETS.find((p) => p.id === 'pos_4000');
  assert.ok(posPreset, 'expected pos_4000 preset');
  assert.equal(posPreset?.maxTextChars, 4000);

  const posResolvedRu = resolveWebFormTextLimit({
    overrideId: 'pos_4000',
    portalPresetMaxChars: 55000,
    portalPresetShortLabel: 'Госдума РФ · 2 МБ',
    locale: 'ru',
  });
  assert.equal(posResolvedRu.maxTextChars, 4000);
  assert.match(posResolvedRu.label, /ПОС Госуслуги/i);

  const autoResolved = resolveWebFormTextLimit({
    overrideId: 'auto',
    portalPresetMaxChars: 4000,
    portalPresetShortLabel: 'ПОС Госуслуги / СФ РФ',
    locale: 'ru',
  });
  assert.equal(autoResolved.maxTextChars, 4000);
  assert.equal(autoResolved.label, 'ПОС Госуслуги / СФ РФ');

  const noCap = resolveWebFormTextLimit({
    overrideId: 'none',
    portalPresetMaxChars: 55000,
    locale: 'en',
  });
  assert.equal(noCap.maxTextChars, null);
});

test('buildPortalWebFormReport masks piiMaskPhrases in bodyText for Public (No-PII) web-form export', () => {
  const repRu = buildPortalWebFormReport({
    bodyText: 'От заявителя (г. Москва, ул. Примерная, д. 5, кв. 10, citizen@example.ru). Просим принять меры.',
    includeSummary: false,
    locale: 'ru',
    piiMaskPhrases: ['г. Москва, ул. Примерная, д. 5, кв. 10', 'citizen@example.ru'],
  });
  assert.ok(!repRu.combinedText.includes('Примерная'));
  assert.ok(!repRu.combinedText.includes('citizen@example.ru'));
  assert.ok(repRu.combinedText.includes('[ПДн скрыты]'));
  assert.ok(repRu.combinedText.includes('Просим принять меры.'));

  const repEn = buildPortalWebFormReport({
    bodyText: 'Contact: applicant@example.org regarding road safety.',
    includeSummary: false,
    locale: 'en',
    piiMaskPhrases: ['applicant@example.org'],
  });
  assert.ok(!repEn.combinedText.includes('applicant@example.org'));
  assert.ok(repEn.combinedText.includes('[PII redacted]'));
});
