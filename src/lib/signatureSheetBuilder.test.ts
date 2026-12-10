/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCustomizedSignatureSheetHtml,
  countFilledSignatureRows,
  formatSignatureDateParts,
  parseBulkSignatoriesInput,
} from './signatureSheetBuilder';
import { PORTAL_PRESETS, PORTAL_PRESETS_EN } from './compilerLogic';

test('formatSignatureDateParts formats month+year (handwritten day), full date, and blank dates for RU & EN', () => {
  const ruMonthYear = formatSignatureDateParts(
    { year: '2026', signingMonth: '12', signingDay: '' },
    'ru',
  );
  assert.equal(ruMonthYear.rowDatePlaceholder, '__.12.2026');
  assert.equal(ruMonthYear.footerDateText, '«_____» декабря 2026 г.');

  const ruFull = formatSignatureDateParts(
    { year: '2026', signingMonth: '5', signingDay: '9' },
    'ru',
  );
  assert.equal(ruFull.rowDatePlaceholder, '09.05.2026');
  assert.equal(ruFull.footerDateText, '«09» мая 2026 г.');

  const enMonthYear = formatSignatureDateParts(
    { year: '2026', signingMonth: '12', signingDay: '' },
    'en',
  );
  assert.equal(enMonthYear.rowDatePlaceholder, '2026-12-__');
  assert.equal(enMonthYear.footerDateText, 'Date: 2026-12-_____');

  const enFull = formatSignatureDateParts(
    { year: '2026', signingMonth: '04', signingDay: '18' },
    'en',
  );
  assert.equal(enFull.rowDatePlaceholder, '2026-04-18');
  assert.equal(enFull.footerDateText, 'Date: 2026-04-18');
});

test('parseBulkSignatoriesInput parses Excel TSV, semicolon, and pipe lists while skipping headers and leading row indices', () => {
  const tsvInput = [
    '№\tФИО\tНаселённый пункт и контакт\tДата',
    '1\tПетров Пётр Петрович\tг. Екатеринбург, petrov@example.ru\t10.12.2026',
    '2\tСидорова Анна Олеговна\tг. Екатеринбург, ул. Примерная, 10',
  ].join('\n');

  const parsedTsv = parseBulkSignatoriesInput(tsvInput);
  assert.equal(parsedTsv.length, 2);
  assert.deepEqual(parsedTsv[0], {
    fullName: 'Петров Пётр Петрович',
    contact: 'г. Екатеринбург, petrov@example.ru',
    date: '10.12.2026',
  });
  assert.deepEqual(parsedTsv[1], {
    fullName: 'Сидорова Анна Олеговна',
    contact: 'г. Екатеринбург, ул. Примерная, 10',
  });

  const semiInput = [
    'Full Name ; City & Contact ; Date',
    'John Smith ; Springfield, john@example.org ; 2026-12-10',
    'Mary Johnson | Springfield, 10 Main St',
    'Single Name Only',
  ].join('\n');
  const parsedSemi = parseBulkSignatoriesInput(semiInput);
  assert.equal(parsedSemi.length, 3);
  assert.equal(parsedSemi[0].fullName, 'John Smith');
  assert.equal(parsedSemi[0].date, '2026-12-10');
  assert.equal(parsedSemi[1].contact, 'Springfield, 10 Main St');
  assert.equal(parsedSemi[2].fullName, 'Single Name Only');
  assert.equal(countFilledSignatureRows(parsedSemi), 3);
  assert.equal(countFilledSignatureRows([{ fullName: '  ', contact: '' }]), 0);
});

test('buildCustomizedSignatureSheetHtml generates RU & EN two-tier interactive forms with editable table cells, non-editable signature column, XSS escaping, white table headers, date controls, blank mode, Z-rule, and studio embed flag', () => {
  const ruHtml = buildCustomizedSignatureSheetHtml(
    {
      addressees: 'Государственную Думу <script>alert(1)</script>',
      initiator: 'Иванов И.И., г. Екатеринбург',
      initiatorShort: 'Иванов И.И.',
      subject: 'О принятии федерального закона & мерах контроля',
      sheetNumber: '',
      rowCount: 14,
      registryRowCount: 15,
      blankMode: false,
      showZRuleFromRow: 7,
      year: '2026',
      signingMonth: '12',
      signingDay: '',
      prefilledRows: [
        {
          fullName: 'Петров <Пётр> Петрович',
          contact: 'г. Екатеринбург, petrov@example.ru',
          date: '10.12.2026',
        },
        {
          fullName: 'Сидорова Анна Олеговна',
          contact: 'г. Екатеринбург, ул. Примерная, 10',
        },
      ],
      prefilledRegistryRows: [
        {
          datePeriod: '10.12.2026',
          countText: '14 (четырнадцать)',
          note: 'г. Екатеринбург',
        },
      ],
    },
    'ru',
    { hideEmbeddedToolbar: true },
  );

  assert.ok(ruHtml.includes('font-family: Arial, sans-serif !important;'));
  assert.ok(ruHtml.includes('class="studio-embed"'));
  assert.ok(ruHtml.includes('ПОДПИСНОЙ ЛИСТ № _______'));
  assert.ok(ruHtml.includes('СВОДНЫЙ РЕЕСТР (ОПИСЬ) ПОДПИСНЫХ ЛИСТОВ ГРАЖДАН'));
  assert.ok(ruHtml.includes('contenteditable="true"'));
  assert.ok(ruHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(ruHtml.includes('<script>alert(1)</script>'), false);
  assert.ok(ruHtml.includes('Лист № 15'));
  assert.ok(ruHtml.includes('class="z-overlay"'));
  assert.ok(ruHtml.includes('--row-height: 13.5mm;'));
  assert.ok(ruHtml.includes('--row-height: 11.4mm;'));
  // Row 1 has escaped prefilled name + explicit custom date flag
  assert.ok(
    ruHtml.includes(
      '<td class="fio-col editable-cell" contenteditable="true" data-col="fio" data-row="1">Петров &lt;Пётр&gt; Петрович</td>',
    ),
  );
  assert.ok(
    ruHtml.includes(
      '<td class="date-col editable-cell" contenteditable="true" data-col="date" data-row="1" data-custom-date="true">10.12.2026</td>',
    ),
  );
  // Row 2 has no custom date -> uses global __.12.2026 placeholder
  assert.ok(
    ruHtml.includes(
      '<td class="date-col editable-cell" contenteditable="true" data-col="date" data-row="2">__.12.2026</td>',
    ),
  );
  // Signature column must remain strictly non-editable (wet-ink only)
  assert.ok(ruHtml.includes('<td class="sign-col"></td>'));
  assert.equal(ruHtml.includes('class="sign-col editable-cell"'), false);
  // Summary registry row 1 prefilled & editable
  assert.ok(ruHtml.includes('data-reg-col="countText" data-row="1">14 (четырнадцать)</td>'));
  assert.ok(ruHtml.includes('«_____» декабря 2026 г.'));
  // Table headers must use plain black text on pure white background (zero dark fill)
  assert.match(ruHtml, /table\.sig-table th\s*\{[^}]*background-color:\s*#ffffff;[^}]*color:\s*#000000;/);
  // Print CSS removes interactive hover/focus background on editable cells while preserving black grid borders
  assert.match(
    ruHtml,
    /@media print[\s\S]*table\.sig-table td\.editable-cell\s*\{[^}]*background-color:\s*transparent !important;/,
  );

  const enBlankHtml = buildCustomizedSignatureSheetHtml(
    {
      addressees: 'Parliamentary Committee',
      initiator: 'Jane Doe',
      initiatorShort: 'Jane Doe',
      subject: 'Safety legislation',
      sheetNumber: '3',
      rowCount: 15,
      registryRowCount: 20,
      blankMode: true,
      showZRuleFromRow: 0,
      year: '2026',
      signingMonth: '07',
      signingDay: '14',
    },
    'en',
    { hideEmbeddedToolbar: false },
  );

  assert.ok(enBlankHtml.includes('<html lang="en">'));
  assert.ok(enBlankHtml.includes('class="blank-mode"'));
  assert.ok(enBlankHtml.includes('SIGNATURE SHEET No. 3'));
  assert.ok(enBlankHtml.includes('SUMMARY REGISTRY (INVENTORY) OF CITIZEN SIGNATURE SHEETS'));
  assert.ok(enBlankHtml.includes('Sheet #20'));
  assert.ok(enBlankHtml.includes('--row-height: 11mm;'));
  assert.ok(enBlankHtml.includes('--row-height: 7.8mm;'));
  assert.ok(
    enBlankHtml.includes(
      '<td class="date-col editable-cell" contenteditable="true" data-col="date" data-row="1">2026-07-14</td>',
    ),
  );
  assert.ok(enBlankHtml.includes('Date: 2026-07-14'));
  assert.equal(enBlankHtml.includes('class="studio-embed"'), false);
  assert.equal(enBlankHtml.includes('class="z-overlay"'), false);
  // Blank mode replaces filled text with full-width CSS ruled handwriting lines (6.5mm tall, never wraps unevenly)
  assert.equal(enBlankHtml.includes('>Parliamentary Committee<'), false);
  assert.ok(enBlankHtml.includes('class="blank-full-line"'));
  assert.ok(enBlankHtml.includes('height: 6.5mm;'));
});

test('standalone universal_signature_sheets.html files (RU & EN) are offline, MIT-licensed, use white table headers, and expose editable cells plus interactive date & print controls', () => {
  const ruPath = path.resolve('templates/universal_signature_sheets.html');
  const enPath = path.resolve('templates/en/universal_signature_sheets.html');

  for (const [label, filePath] of [
    ['RU', ruPath],
    ['EN', enPath],
  ] as const) {
    const html = fs.readFileSync(filePath, 'utf-8');
    assert.ok(html.includes('SPDX-License-Identifier: MIT'), `${label} missing SPDX`);
    assert.ok(html.includes('font-family: Arial, sans-serif !important;'), `${label} missing Arial`);
    assert.ok(html.includes('contenteditable="true"'), `${label} missing contenteditable`);
    assert.ok(html.includes('class="fio-col editable-cell"'), `${label} missing editable fio cell`);
    assert.ok(html.includes('<td class="sign-col"></td>'), `${label} signature column must stay non-editable`);
    assert.ok(html.includes('clearTableRows()'), `${label} missing clearTableRows`);
    assert.ok(html.includes('setBlankMode()'), `${label} missing setBlankMode`);
    assert.ok(html.includes('setSampleMode()'), `${label} missing setSampleMode`);
    assert.ok(html.includes('updateDatePlaceholders()'), `${label} missing updateDatePlaceholders`);
    assert.match(
      html,
      /table\.sig-table th\s*\{[^}]*background-color:\s*#ffffff;[^}]*color:\s*#000000;/,
      `${label} table header should be black text on white background`,
    );
    assert.ok(html.includes("printMode('only-sheet')"), `${label} missing only-sheet print`);
    assert.ok(html.includes("printMode('only-registry')"), `${label} missing only-registry print`);
    assert.ok(html.includes("printMode('both')"), `${label} missing both print`);
    assert.equal(/https?:\/\//i.test(html), false, `${label} must not depend on external URLs`);
  }
});

test('State Duma portal presets document the 55,000-character web-form text limit in RU and EN', () => {
  const ruDuma = PORTAL_PRESETS.find((p) => p.id === '1945');
  const enDuma = PORTAL_PRESETS_EN.find((p) => p.id === '1945');
  assert.ok(ruDuma?.note.includes('55 000'));
  assert.ok(enDuma?.note.includes('55,000'));
});
