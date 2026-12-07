/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  adjustColWidthsForMinWords,
  computeTableColWeights,
  detectHtmlOrientation,
  parseCssColorToRgb,
  parseHtmlToPdfBlocks,
  parseInlineRunsFromHtmlFragment,
  wrapInlineRunsWithMeasurer,
  wrapTextWithMeasurer,
} from './htmlPdfLayout';

test('detectHtmlOrientation detects CSS @page landscape, portrait, explicit dimensions, and wide-table fallback', () => {
  assert.equal(
    detectHtmlOrientation('<style>@page { size: A4 landscape; margin: 12mm; }</style><body></body>'),
    'landscape',
  );
  assert.equal(
    detectHtmlOrientation('<style>@page { size: A4 portrait; }</style><body></body>'),
    'portrait',
  );
  assert.equal(
    detectHtmlOrientation('<style>@page { size: 297mm 210mm; }</style><body></body>'),
    'landscape',
  );
  assert.equal(
    detectHtmlOrientation('<style>@page { size: 210mm 297mm; }</style><body></body>'),
    'portrait',
  );
  assert.equal(
    detectHtmlOrientation('<style>@page { size: 11in 8.5in; }</style><body></body>'),
    'landscape',
  );
  // Commented-out @page landscape should be ignored
  assert.equal(
    detectHtmlOrientation('<style>/* @page { size: landscape; } */ body { font-size: 12px; }</style><p>Текст</p>'),
    'portrait',
  );
  // Wide container (297mm) with 5-column table falls back to landscape
  assert.equal(
    detectHtmlOrientation(
      '<style>.sheet { max-width: 297mm; }</style><body><table><tr><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th></tr></table></body>',
    ),
    'landscape',
  );
  // Plain HTML document without @page defaults to portrait
  assert.equal(
    detectHtmlOrientation('<html><body><h1>Обращение</h1><p>Обычный текст.</p></body></html>'),
    'portrait',
  );
});

test('detectHtmlOrientation and parseHtmlToPdfBlocks parse templates/appendix-table-landscape.html accurately', () => {
  const htmlPath = resolve(process.cwd(), 'templates/appendix-table-landscape.html');
  const rawHtml = readFileSync(htmlPath, 'utf-8');

  assert.equal(detectHtmlOrientation(rawHtml), 'landscape');

  const blocks = parseHtmlToPdfBlocks(rawHtml);
  assert.ok(blocks.length >= 4, 'Expected headings, lead paragraph, table, and summary box');

  // Verify print-hidden .toolbar was stripped (no print button text in PDF blocks)
  const serialized = JSON.stringify(blocks);
  assert.equal(serialized.includes('Печать / Сохранить в векторный PDF'), false);

  // Verify heading & table extraction
  const h1 = blocks.find((b) => b.kind === 'heading' && b.level === 1);
  assert.ok(h1 && h1.kind === 'heading');
  assert.match(h1.text, /Приложение\s+\[А.*аналитического приложения/i);

  const table = blocks.find((b) => b.kind === 'table');
  assert.ok(table && table.kind === 'table');
  assert.equal(table.headers.length, 1);
  assert.equal(table.headers[0].length, 5);
  assert.equal(table.headers[0][0].text, 'Код');
  assert.equal(table.rows.length, 3);
  assert.equal(table.rows[0][0].text, '[Ж-1]');
  assert.equal(table.rows[0][0].isBold, true);
  assert.ok(
    table.rows[0][4].links.some((u) => u.startsWith('http://pravo.gov.ru')),
    'Expected clickable HTTP URL extracted from row 1 cell',
  );
  assert.ok(
    table.rows[2][4].links.some((u) => u.startsWith('https://regulation.gov.ru')),
    'Expected clickable HTTPS URL extracted from row 3 cell',
  );

  // Column weights sum to 1 and narrow "Код" column is smaller than description column
  const weightSum = table.colWeights.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(weightSum - 1) < 1e-6);
  assert.ok(
    table.colWeights[0] < table.colWeights[3],
    `Expected narrow Код col (${table.colWeights[0]}) < description col (${table.colWeights[3]})`,
  );

  // Summary box extracted cleanly as boxed paragraph
  const summaryBox = blocks.find((b) => b.kind === 'paragraph' && b.isBox);
  assert.ok(summaryBox && summaryBox.kind === 'paragraph');
  assert.match(summaryBox.text, /Краткий проверяемый вывод/i);
});

test('parseHtmlToPdfBlocks handles colspan, <br> inside cells, entities, and tables without <thead>', () => {
  const html = `
    <html>
      <body>
        <div class="no-print"><button>Скрытая кнопка</button></div>
        <h2>Сводная таблица</h2>
        <table>
          <tr><th>№</th><th>Показатель</th><th>Значение &mdash; примечание</th></tr>
          <tr><td>1</td><td>Скорость<br/>на тротуаре</td><td>20 &laquo;км/ч&raquo;</td></tr>
          <tr><td colspan="2">Итого</td><td>100%</td></tr>
        </table>
        <ul><li>Пункт первый</li><li>Пункт второй</li></ul>
      </body>
    </html>
  `;
  const blocks = parseHtmlToPdfBlocks(html);
  assert.equal(JSON.stringify(blocks).includes('Скрытая кнопка'), false);

  const table = blocks.find((b) => b.kind === 'table');
  assert.ok(table && table.kind === 'table');
  assert.equal(table.headers.length, 1);
  assert.equal(table.headers[0][2].text, 'Значение — примечание');
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[0][1].text, 'Скорость\nна тротуаре');
  assert.equal(table.rows[0][2].text, '20 «км/ч»');
  assert.equal(table.rows[1].length, 3);
  assert.equal(table.rows[1][0].text, 'Итого');
  assert.equal(table.rows[1][2].text, '100%');

  const listItems = blocks.filter((b) => b.kind === 'list_item');
  assert.equal(listItems.length, 2);
  assert.equal(listItems[0].text, 'Пункт первый');

  // Column weights sanity check
  const weights = computeTableColWeights(table.headers, table.rows);
  assert.equal(weights.length, 3);
  assert.ok(weights[0] < weights[2]);
});

test('parseHtmlToPdfBlocks unwraps Google Docs redirect links (google.com/url?q=...) inside paragraphs and table cells', () => {
  const gdocHtml = `
    <html>
      <body>
        <h1><span>Коллективное обращение</span></h1>
        <p><span>Источник: </span><a href="https://www.google.com/url?q=https%3A%2F%2Fsozd.duma.gov.ru%2Fbill%2F12345&amp;sa=D&amp;source=editors">Законопроект</a></p>
        <table>
          <tr><td><p><span>Документ</span></p></td><td><p><span>Ссылка</span></p></td></tr>
          <tr><td><p><span>ФЗ № 59-ФЗ</span></p></td><td><p><a href="https://www.google.com/url?q=http%3A%2F%2Fpravo.gov.ru%2Fproxy%2Fips%2F&amp;sa=D">pravo.gov.ru</a></p></td></tr>
        </table>
      </body>
    </html>
  `;
  const blocks = parseHtmlToPdfBlocks(gdocHtml);
  const para = blocks.find((b) => b.kind === 'paragraph');
  assert.ok(para && para.kind === 'paragraph');
  assert.deepEqual(para.links, ['https://sozd.duma.gov.ru/bill/12345']);

  const table = blocks.find((b) => b.kind === 'table');
  assert.ok(table && table.kind === 'table');
  assert.equal(table.rows[0][0].text, 'Документ');
  assert.equal(table.rows[1][0].text, 'ФЗ № 59-ФЗ');
  assert.deepEqual(table.rows[1][1].links, ['http://pravo.gov.ru/proxy/ips/']);
});

test('parseCssColorToRgb parses #rrggbb, #rgb, rgb(), rgba(), and !important cleanly', () => {
  const green = parseCssColorToRgb('#d9ead3 !important');
  assert.ok(green);
  assert.ok(Math.abs(green[0] - 0xd9 / 255) < 1e-4);
  assert.ok(Math.abs(green[1] - 0xea / 255) < 1e-4);
  assert.ok(Math.abs(green[2] - 0xd3 / 255) < 1e-4);

  const whiteShort = parseCssColorToRgb('#fff');
  assert.deepEqual(whiteShort, [1, 1, 1]);

  const rgbParsed = parseCssColorToRgb('rgb(255, 128, 0)');
  assert.ok(rgbParsed);
  assert.ok(Math.abs(rgbParsed[0] - 1) < 1e-4);
  assert.ok(Math.abs(rgbParsed[1] - 128 / 255) < 1e-4);
  assert.ok(Math.abs(rgbParsed[2] - 0) < 1e-4);

  assert.equal(parseCssColorToRgb('transparent'), null);
});

test('parseHtmlToPdfBlocks extracts embedded images, page breaks, side-by-side table pairs, cell bgColors, and strips .no-print', () => {
  const sampleJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';
  const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          .cat-read { background: #d9ead3 !important; }
          .cat-part { background: #fff2cc !important; }
          .cat-none { background: #f4cccc !important; }
          tr.total-row td { background: #e8eef5 !important; font-weight: bold; }
          .tables-grid { display: flex; gap: 10px; }
          .page-sheet { page-break-before: always; }
          .first-page { page-break-before: avoid; }
          @media print {
            .no-print { display: none !important; }
            .screen-toolbar { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="no-print"><button>Скрытая панель печати</button></div>
        <div class="screen-toolbar">Скрытая панель</div>

        <div class="page-sheet first-page">
          <div class="sheet-title">Сводная статистика фототаблицы</div>
          <table>
            <thead><tr><th>№</th><th>Показатель</th><th>Итого</th></tr></thead>
            <tbody>
              <tr><td>1</td><td>Читаемые номера</td><td class="cat-read">12</td></tr>
              <tr class="total-row"><td>Итого</td><td>Всего</td><td>12</td></tr>
            </tbody>
          </table>
          <div class="footnote">Методическое примечание к таблице.</div>
        </div>

        <div class="page-sheet">
          <div class="frame-title">Кадр 01. Проверка читаемости номеров</div>
          <div class="photo-box"><img src="${sampleJpeg}" alt="Фото кадра 1" /></div>
          <div class="tables-grid">
            <table>
              <thead><tr><th>Поз.</th><th>Статус</th></tr></thead>
              <tbody><tr><td>1</td><td class="cat-read">Читается</td></tr></tbody>
            </table>
            <table>
              <thead><tr><th>Поз.</th><th>Статус</th></tr></thead>
              <tbody><tr><td>2</td><td class="cat-none">Не читается</td></tr></tbody>
            </table>
          </div>
          <p><span>Дополнительная иллюстрация из Google Docs:</span><span><img src="${samplePng}" alt="Google Doc PNG" /></span></p>
        </div>
      </body>
    </html>
  `;

  assert.equal(detectHtmlOrientation(html), 'landscape');
  const blocks = parseHtmlToPdfBlocks(html);
  const serialized = JSON.stringify(blocks);

  // Print-hidden elements are stripped completely
  assert.equal(serialized.includes('Скрытая панель'), false);

  // First sheet has .first-page (avoid break), second .page-sheet emits a page_break
  const breaks = blocks.filter((b) => b.kind === 'page_break');
  assert.equal(breaks.length, 1);

  // Titles & footnote parsed cleanly
  const headings = blocks.filter((b) => b.kind === 'heading');
  assert.ok(headings.some((h) => h.kind === 'heading' && h.text.includes('Сводная статистика')));
  assert.ok(headings.some((h) => h.kind === 'heading' && h.text.includes('Кадр 01')));

  const footnote = blocks.find((b) => b.kind === 'paragraph' && b.isFootnote);
  assert.ok(footnote && footnote.kind === 'paragraph');
  assert.match(footnote.text, /Методическое примечание/);

  // Summary table preserves .cat-read color and tr.total-row bold + background color
  const summaryTbl = blocks.find((b) => b.kind === 'table');
  assert.ok(summaryTbl && summaryTbl.kind === 'table');
  assert.ok(summaryTbl.rows[0][2].bgColor, 'Expected .cat-read background color');
  assert.ok(Math.abs(summaryTbl.rows[0][2].bgColor![0] - 0xd9 / 255) < 1e-4);
  assert.equal(summaryTbl.rows[1][0].isBold, true);
  assert.ok(summaryTbl.rows[1][0].bgColor, 'Expected tr.total-row background color');

  // Side-by-side .tables-grid parsed as table_pair with cell tint colors
  const pair = blocks.find((b) => b.kind === 'table_pair');
  assert.ok(pair && pair.kind === 'table_pair');
  assert.equal(pair.left.rows[0][1].text, 'Читается');
  assert.ok(pair.left.rows[0][1].bgColor);
  assert.equal(pair.right.rows[0][1].text, 'Не читается');
  assert.ok(pair.right.rows[0][1].bgColor);
  assert.ok(Math.abs(pair.right.rows[0][1].bgColor![0] - 0xf4 / 255) < 1e-4);

  // Both standalone photo-box JPEG and Google Docs <p><span><img></span></p> PNG extracted
  const images = blocks.filter((b) => b.kind === 'image');
  assert.equal(images.length, 2);
  assert.equal(images[0].kind === 'image' && images[0].dataUrl, sampleJpeg);
  assert.equal(images[1].kind === 'image' && images[1].dataUrl, samplePng);
});

test('parseHtmlToPdfBlocks preserves colspan merged section-row headers, CSS textColor, explicit column percentages, and ignores merged rows in content weights', () => {
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          @page { size: A4 landscape; margin: 12mm; }
          .section-row td {
            background: #dce4f0;
            font-weight: 700;
            color: #142d4c;
          }
        </style>
      </head>
      <body>
        <table>
          <thead>
            <tr>
              <th style="width: 6%;">Код</th>
              <th style="width: 26%;">Документ</th>
              <th style="width: 10%;">Дата</th>
              <th style="width: 34%;">Ключевые положения</th>
              <th style="width: 24%;">Источник</th>
            </tr>
          </thead>
          <tbody>
            <tr class="section-row">
              <td colspan="5">I. Федеральное законодательство и действующие акты</td>
            </tr>
            <tr>
              <td>[Ж-1]</td>
              <td>Федеральный закон № 196-ФЗ</td>
              <td>10.12.1995</td>
              <td>Приоритет жизни и здоровья граждан на пешеходных зонах.</td>
              <td><a href="http://pravo.gov.ru/proxy/ips/">pravo.gov.ru</a></td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  `;

  const blocks = parseHtmlToPdfBlocks(html);
  const table = blocks.find((b) => b.kind === 'table');
  assert.ok(table && table.kind === 'table');

  // Explicit percentages preserved accurately (6/26/10/34/24)
  assert.equal(table.colWeights.length, 5);
  assert.ok(Math.abs(table.colWeights[0] - 0.06) < 0.005);
  assert.ok(Math.abs(table.colWeights[1] - 0.26) < 0.005);
  assert.ok(Math.abs(table.colWeights[2] - 0.10) < 0.005);
  assert.ok(Math.abs(table.colWeights[3] - 0.34) < 0.005);
  assert.ok(Math.abs(table.colWeights[4] - 0.24) < 0.005);

  // Merged section-row metadata preserved on master cell + continuation placeholders
  const sectionRow = table.rows[0];
  assert.equal(sectionRow.length, 5);
  assert.equal(sectionRow[0].text, 'I. Федеральное законодательство и действующие акты');
  assert.equal(sectionRow[0].colSpan, 5);
  assert.equal(sectionRow[0].isBold, true);
  assert.ok(sectionRow[0].bgColor, 'Expected #dce4f0 background color on section-row');
  assert.ok(Math.abs(sectionRow[0].bgColor![0] - 0xdc / 255) < 1e-4);
  assert.ok(sectionRow[0].textColor, 'Expected #142d4c text color on section-row');
  assert.ok(Math.abs(sectionRow[0].textColor![0] - 0x14 / 255) < 1e-4);
  for (let c = 1; c < 5; c++) {
    assert.equal(sectionRow[c].isMergedContinuation, true);
    assert.equal(sectionRow[c].text, '');
  }

  // Even without explicit widths, content-based computeTableColWeights must ignore colSpan > 1 banners
  const contentWeights = computeTableColWeights(table.headers, table.rows);
  assert.ok(
    contentWeights[0] < contentWeights[3],
    `Expected Код weight (${contentWeights[0]}) to stay narrow and not be inflated by colspan=5 banner`,
  );
});

test('wrapTextWithMeasurer wraps whole words cleanly, splits hyphenated/URL tokens at natural delimiters, and avoids 1-char orphan tails', () => {
  const mono = (s: string) => s.length * 6;

  // Normal words fit cleanly on separate lines without mid-word breaks
  const simple = wrapTextWithMeasurer('Приоритет жизни и здоровья', 70, mono);
  assert.deepEqual(simple, ['Приоритет', 'жизни и', 'здоровья']);

  // Hyphenated / en-dash range wraps cleanly right after the dash rather than stranding 1 letter
  const dashed = wrapTextWithMeasurer('Август–октябрь 2025', 60, mono);
  assert.deepEqual(dashed, ['Август–', 'октябрь', '2025']);

  // Long URL splits at slash/dot boundaries cleanly
  const urlLines = wrapTextWithMeasurer('https://sozd.duma.gov.ru/bill/604809-8', 155, mono);
  assert.deepEqual(urlLines, ['https://sozd.duma.gov.ru/', 'bill/604809-8']);
  const narrowUrlLines = wrapTextWithMeasurer('https://sozd.duma.gov.ru/bill/604809-8', 110, mono);
  assert.ok(narrowUrlLines[0].endsWith('.'), `Expected narrow URL line 1 to break at dot, got: ${narrowUrlLines[0]}`);
  assert.equal(narrowUrlLines.join(''), 'https://sozd.duma.gov.ru/bill/604809-8');

  // Opaque oversized token balances last line to avoid a stray 1-character orphan
  const opaque = wrapTextWithMeasurer('АБВГДЕЖЗИКЛМН', 72, mono); // 13 chars, max 12 per line -> should not leave 1-char "Н"
  assert.equal(opaque.length, 2);
  assert.ok(opaque[1].length >= 2, `Expected anti-orphan last chunk >= 2 chars, got "${opaque[1]}"`);
  assert.equal(opaque.join(''), 'АБВГДЕЖЗИКЛМН');
});

test('adjustColWidthsForMinWords widens tight narrow columns for intact codes/words while preserving total table width', () => {
  const tableW = 780;
  const baseWidths = [0.05 * tableW, 0.27 * tableW, 0.10 * tableW, 0.34 * tableW, 0.24 * tableW];
  const headers = [
    [
      { text: 'Код', isBold: true, links: [] },
      { text: 'Документ', isBold: true, links: [] },
      { text: 'Дата', isBold: true, links: [] },
      { text: 'Описание', isBold: true, links: [] },
      { text: 'Ссылка', isBold: true, links: [] },
    ],
  ];
  const rows = [
    [
      { text: 'I. Раздел с объединённым заголовком на всю ширину', isBold: true, colSpan: 5, links: [] },
      { text: '', isMergedContinuation: true, links: [] },
      { text: '', isMergedContinuation: true, links: [] },
      { text: '', isMergedContinuation: true, links: [] },
      { text: '', isMergedContinuation: true, links: [] },
    ],
    [
      { text: '[Ж-38]', isBold: true, links: [] },
      { text: 'Постановление Правительства РФ', links: [] },
      { text: 'сентябрь 2025', links: [] },
      { text: 'Развёрнутый текст описания нормативного акта и его последствий.', links: [] },
      { text: 'https://example.org/very-long-url-path/document/1234567890', links: [] },
    ],
  ];

  // Simulate DejaVu Sans Bold width (~6.2pt/char for bold, ~5.5pt/char for regular)
  const measure = (word: string, isBold: boolean) => word.length * (isBold ? 6.2 : 5.5);
  const cellPadX = 5.5;

  const adjusted = adjustColWidthsForMinWords(baseWidths, headers, rows, cellPadX, measure);
  const sum = adjusted.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - tableW) < 1e-6, `Expected total width ${tableW}, got ${sum}`);

  // Column 0 base was 39pt, needed [Ж-38] = 6*6.2 + 11 + 2.5 = 50.7pt -> must widen to fit without breaking!
  const codeWordWidth = measure('[Ж-38]', true) + cellPadX * 2;
  assert.ok(
    adjusted[0] >= codeWordWidth,
    `Expected column 0 (${adjusted[0].toFixed(1)}pt) >= [Ж-38] width (${codeWordWidth.toFixed(1)}pt)`,
  );

  // Column 0 must NOT be blown up by the colSpan=5 banner
  assert.ok(adjusted[0] < 90, `Expected column 0 to stay compact, got ${adjusted[0].toFixed(1)}pt`);
});

test('parseInlineRunsFromHtmlFragment & wrapInlineRunsWithMeasurer keep plain text non-clickable and give multiple links distinct rects', () => {
  const mono = (s: string) => s.length * 5;

  // Case 1: Mixed plain text prefix + single hyperlink
  const mixedRuns = parseInlineRunsFromHtmlFragment(
    'Росстандарт (ГОСТ Р 50577-2018); <a href="https://www.kommersant.ru/doc/8860152">https://www.kommersant.ru/doc/8860152</a>',
  );
  assert.equal(mixedRuns.length, 2);
  assert.equal(mixedRuns[0].text, 'Росстандарт (ГОСТ Р 50577-2018); ');
  assert.equal(mixedRuns[0].href, undefined);
  assert.equal(mixedRuns[1].text, 'https://www.kommersant.ru/doc/8860152');
  assert.equal(mixedRuns[1].href, 'https://www.kommersant.ru/doc/8860152');

  const mixedLines = wrapInlineRunsWithMeasurer(mixedRuns, 195, mono);
  assert.equal(mixedLines.length, 2);
  // Line 1 is strictly plain text (no href)
  assert.equal(mixedLines[0].every((seg) => seg.href === undefined), true);
  assert.equal(mixedLines[0].map((s) => s.text).join(''), 'Росстандарт (ГОСТ Р 50577-2018);');
  // Line 2 is strictly the link
  assert.equal(mixedLines[1].length, 1);
  assert.equal(mixedLines[1][0].href, 'https://www.kommersant.ru/doc/8860152');
  assert.equal(mixedLines[1][0].xOffset, 0);

  // Case 2: Three distinct hyperlinks separated by plain " ; " inside one cell
  const multiHtml =
    '<a href="https://example.org/a/1">https://example.org/a/1</a> ; ' +
    '<a href="https://example.org/b/2">https://example.org/b/2</a> ; ' +
    '<a href="https://example.org/c/3/long-article-slug-title">https://example.org/c/3/long-article-slug-title</a>';
  const multiRuns = parseInlineRunsFromHtmlFragment(multiHtml);
  assert.equal(multiRuns.length, 5);
  assert.equal(multiRuns[0].href, 'https://example.org/a/1');
  assert.equal(multiRuns[1].href, undefined);
  assert.equal(multiRuns[1].text, ' ; ');
  assert.equal(multiRuns[2].href, 'https://example.org/b/2');
  assert.equal(multiRuns[3].href, undefined);
  assert.equal(multiRuns[4].href, 'https://example.org/c/3/long-article-slug-title');

  const multiLines = wrapInlineRunsWithMeasurer(multiRuns, 150, mono);
  const linkedHrefs = Array.from(
    new Set(multiLines.flat().map((s) => s.href).filter(Boolean)),
  );
  assert.deepEqual(linkedHrefs, [
    'https://example.org/a/1',
    'https://example.org/b/2',
    'https://example.org/c/3/long-article-slug-title',
  ]);
  // Every ';' separator segment must have href === undefined
  const semicolonSegs = multiLines.flat().filter((s) => s.text.includes(';'));
  assert.ok(semicolonSegs.length >= 2);
  assert.equal(semicolonSegs.every((s) => s.href === undefined), true);

  // Case 3: Inline named multi-word links on the same line keep non-overlapping exact xOffsets
  const namedRuns = parseInlineRunsFromHtmlFragment(
    'Архив: <a href="https://drive.example/1">Облако 1</a> ; <a href="https://disk.example/2">Облако 2</a>',
  );
  const namedLines = wrapInlineRunsWithMeasurer(namedRuns, 300, mono);
  assert.equal(namedLines.length, 1);
  const segs = namedLines[0];
  assert.equal(segs.length, 4);
  assert.equal(segs[0].text, 'Архив: ');
  assert.equal(segs[0].href, undefined);
  assert.equal(segs[1].text, 'Облако 1');
  assert.equal(segs[1].href, 'https://drive.example/1');
  assert.equal(segs[1].xOffset, segs[0].width);
  assert.equal(segs[2].text, ' ; ');
  assert.equal(segs[2].href, undefined);
  assert.equal(segs[3].text, 'Облако 2');
  assert.equal(segs[3].href, 'https://disk.example/2');
  assert.equal(segs[3].xOffset, segs[0].width + segs[1].width + segs[2].width);
});

test('parseHtmlToPdfBlocks & wrapInlineRunsWithMeasurer preserve inline bold, colors, and links in callouts, paragraphs, lists, and mixed table cells', () => {
  const html = `<!doctype html>
  <html>
    <head>
      <style>
        .summary-box { background: #eff6ff; border-left: 3px solid #1d4ed8; }
        .accent-red { color: #b91c1c; font-weight: 700; }
      </style>
    </head>
    <body>
      <table>
        <thead>
          <tr><th>Код</th><th>Описание</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>[В-1]</strong></td>
            <td><strong>Нарушение:</strong> <span class="accent-red">критично</span> — см. <a href="https://example.org/evidence">реестр</a></td>
          </tr>
        </tbody>
      </table>
      <div class="summary-box">
        <strong>Выводы:</strong> из <b>12</b> эпизодов <span style="color: #b91c1c">9 подтверждены</span> фотофиксацией (<a href="https://example.org/photos">архив</a>).
      </div>
      <ul>
        <li>Пункт <strong>первый</strong> со <span style="color:#0f766e">ссылкой</span></li>
      </ul>
    </body>
  </html>`;

  const blocks = parseHtmlToPdfBlocks(html);
  const tableBlock = blocks.find((b) => b.kind === 'table');
  assert.ok(tableBlock && tableBlock.kind === 'table');
  // Cell 0 is purely bold -> cell.isBold === true
  assert.equal(tableBlock.rows[0][0].isBold, true);
  // Cell 1 is mixed bold + regular + colored bold + link -> cell.isBold must be false so regular text stays regular
  const mixedCell = tableBlock.rows[0][1];
  assert.equal(mixedCell.isBold, false);
  assert.ok(mixedCell.runs && mixedCell.runs.length >= 4);
  assert.equal(mixedCell.runs[0].text, 'Нарушение:');
  assert.equal(mixedCell.runs[0].isBold, true);
  const redRun = mixedCell.runs.find((r) => r.text.includes('критично'));
  assert.ok(redRun);
  assert.equal(redRun.isBold, true);
  assert.ok(redRun.color && redRun.color[0] > 0.7 && redRun.color[1] < 0.2);
  const linkRun = mixedCell.runs.find((r) => r.href === 'https://example.org/evidence');
  assert.ok(linkRun);

  // Summary box ("Выводы") keeps bold runs, inline red color, and clickable link
  const boxBlock = blocks.find((b) => b.kind === 'paragraph' && b.isBox === true);
  assert.ok(boxBlock && boxBlock.kind === 'paragraph');
  assert.ok(boxBlock.runs && boxBlock.runs.length >= 5);
  assert.equal(boxBlock.runs.some((r) => r.text.includes('Выводы:') && r.isBold === true), true);
  assert.equal(boxBlock.runs.some((r) => r.text === '12' && r.isBold === true), true);
  assert.equal(
    boxBlock.runs.some((r) => r.text.includes('9 подтверждены') && Boolean(r.color) && r.color![0] > 0.7),
    true,
  );
  assert.equal(
    boxBlock.runs.some((r) => r.text === 'архив' && r.href === 'https://example.org/photos'),
    true,
  );

  // List item keeps bold and teal color
  const liBlock = blocks.find((b) => b.kind === 'list_item');
  assert.ok(liBlock && liBlock.kind === 'list_item');
  assert.equal(liBlock.runs?.some((r) => r.text === 'первый' && r.isBold === true), true);
  assert.equal(liBlock.runs?.some((r) => r.text === 'ссылкой' && Boolean(r.color)), true);

  // Dual-font wrapping uses bold measurer widths and propagates isBold & color onto segments
  const dualMeasure = (s: string, isBold?: boolean) => s.length * (isBold ? 8 : 5);
  const wrapped = wrapInlineRunsWithMeasurer(boxBlock.runs, 1000, dualMeasure);
  assert.equal(wrapped.length, 1);
  const firstSeg = wrapped[0][0];
  assert.equal(firstSeg.isBold, true);
  assert.equal(firstSeg.width, firstSeg.text.length * 8);
  const secondSeg = wrapped[0][1];
  assert.equal(secondSeg.xOffset, firstSeg.width);
  assert.equal(secondSeg.isBold, undefined);
});




