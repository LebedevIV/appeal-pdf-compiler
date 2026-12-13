/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFRawStream, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import {
  drawInvisibleTextLayerOnPage,
  extractNormalizedPdfTextItems,
  filterTextItemsOutsideRedactions,
  type RawPdfJsTextItemLike,
} from './pdfRedactionTextLayer';
import type { RedactionRect } from '../types/compiler';

// Standard portrait A4 viewport transform at scale=1.0: [1, 0, 0, -1, 0, 842]
const A4_VP_TRANSFORM = [1, 0, 0, -1, 0, 842] as const;

test('extractNormalizedPdfTextItems maps PDF.js text runs to top-left [0..1] coords across 0/90/180/270 rotations', () => {
  // Single line near top-left of A4 (x=60, pdfY=742 -> visualY=100, fontSize=12, width=180)
  const rawItems: RawPdfJsTextItemLike[] = [
    {
      str: 'Appeal Header Line',
      transform: [12, 0, 0, 12, 60, 742],
      width: 180,
      height: 12,
    },
    { str: '   ', transform: [12, 0, 0, 12, 10, 10], width: 5, height: 12 }, // whitespace skipped
  ];

  const rot0 = extractNormalizedPdfTextItems({
    items: rawItems,
    viewportTransform: A4_VP_TRANSFORM,
    viewportWidth: 595,
    viewportHeight: 842,
    userRotationCw: 0,
  });
  assert.equal(rot0.length, 1);
  assert.equal(rot0[0].text, 'Appeal Header Line');
  assert.ok(Math.abs(rot0[0].x - 60 / 595) < 0.01, `Expected x ~ 0.10, got ${rot0[0].x}`);
  assert.ok(rot0[0].y < 100 / 842 && rot0[0].y > 80 / 842, `Expected top edge above baseline, got ${rot0[0].y}`);
  assert.ok(Math.abs(rot0[0].w - 180 / 595) < 0.01, `Expected w ~ 0.30, got ${rot0[0].w}`);

  // 90° clockwise rotation maps top-left corner to top-right region (x near 1 - y, y near x)
  const rot90 = extractNormalizedPdfTextItems({
    items: rawItems,
    viewportTransform: A4_VP_TRANSFORM,
    viewportWidth: 595,
    viewportHeight: 842,
    userRotationCw: 90,
  });
  assert.equal(rot90.length, 1);
  assert.ok(rot90[0].x > 0.85, `Expected rotated-90 item near right edge, got x=${rot90[0].x}`);
  assert.ok(rot90[0].y < 0.15, `Expected rotated-90 item near top edge, got y=${rot90[0].y}`);

  // 180° rotation maps top-left to bottom-right
  const rot180 = extractNormalizedPdfTextItems({
    items: rawItems,
    viewportTransform: A4_VP_TRANSFORM,
    viewportWidth: 595,
    viewportHeight: 842,
    userRotationCw: 180,
  });
  assert.equal(rot180.length, 1);
  assert.ok(rot180[0].x > 0.55, `Expected rotated-180 item on right side, got x=${rot180[0].x}`);
  assert.ok(rot180[0].y > 0.85, `Expected rotated-180 item near bottom, got y=${rot180[0].y}`);

  // 270° clockwise rotation maps top-left to bottom-left
  const rot270 = extractNormalizedPdfTextItems({
    items: rawItems,
    viewportTransform: A4_VP_TRANSFORM,
    viewportWidth: 595,
    viewportHeight: 842,
    userRotationCw: 270,
  });
  assert.equal(rot270.length, 1);
  assert.ok(rot270[0].x < 0.15, `Expected rotated-270 item near left edge, got x=${rot270[0].x}`);
  assert.ok(rot270[0].y > 0.55, `Expected rotated-270 item in lower half, got y=${rot270[0].y}`);
});

test('filterTextItemsOutsideRedactions strictly drops overlapping AND bleed-adjacent PII runs without partial slicing', () => {
  const items = extractNormalizedPdfTextItems({
    items: [
      { str: 'Official Committee Heading', transform: [14, 0, 0, 14, 80, 760], width: 220, height: 14 },
      { str: 'ul. Lenina 102, Secret Apt 42', transform: [12, 0, 0, 12, 320, 620], width: 190, height: 12 },
      // Adjacent run just 2px (0.0033 norm) to the left of the redaction box -> caught by safety bleed!
      { str: 'Apt:', transform: [12, 0, 0, 12, 298, 620], width: 20, height: 12 },
      { str: 'Body paragraph remains searchable and copyable.', transform: [12, 0, 0, 12, 60, 480], width: 320, height: 12 },
    ],
    viewportTransform: A4_VP_TRANSFORM,
    viewportWidth: 595,
    viewportHeight: 842,
  });

  // Redaction box covers the address line (visual x: 320/595..510/595, visual y: (842-632)/842..(842-616)/842)
  const redaction: RedactionRect = {
    id: 'r-addr',
    page: 1,
    x: 320 / 595,
    y: 210 / 842,
    w: 190 / 595,
    h: 18 / 842,
    scope: 'all_builds',
  };

  const kept = filterTextItemsOutsideRedactions(items, [redaction]);
  const keptTexts = kept.map((k) => k.text);
  assert.deepEqual(keptTexts, [
    'Official Committee Heading',
    'Body paragraph remains searchable and copyable.',
  ]);
  assert.equal(keptTexts.some((t) => /Lenina|Secret|Apt/i.test(t)), false);
});

test('drawInvisibleTextLayerOnPage embeds ISO 32000 3 Tr invisible text operators with safe text only', async () => {
  const rawItems: RawPdfJsTextItemLike[] = [
    { str: 'PUBLIC_HEADER_VISIBLE', transform: [14, 0, 0, 14, 60, 750], width: 200, height: 14 },
    { str: 'SECRET_HOME_ADDRESS_999', transform: [12, 0, 0, 12, 300, 650], width: 210, height: 12 },
    { str: 'BODY_COPYABLE_TEXT_OK', transform: [12, 0, 0, 12, 60, 500], width: 240, height: 12 },
  ];

  const normalized = extractNormalizedPdfTextItems({
    items: rawItems,
    viewportTransform: A4_VP_TRANSFORM,
    viewportWidth: 595,
    viewportHeight: 842,
  });
  const redactions: RedactionRect[] = [
    {
      id: 'r1',
      page: 1,
      x: 295 / 595,
      y: 175 / 842,
      w: 220 / 595,
      h: 24 / 842,
      scope: 'all_builds',
    },
  ];
  const safeItems = filterTextItemsOutsideRedactions(normalized, redactions);
  assert.equal(safeItems.length, 2);

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);

  const drawnCount = drawInvisibleTextLayerOnPage({
    page,
    font,
    items: safeItems,
    drawRect: { x: 0, y: 0, width: 595, height: 842 },
  });
  assert.equal(drawnCount, 2);

  // Reload saved PDF and decode all content streams (FlateDecode) to verify exact PDF operators
  const savedBytes = await doc.save({ useObjectStreams: false });
  const reloaded = await PDFDocument.load(savedBytes);
  const decodedParts: string[] = [];
  for (const [, obj] of reloaded.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      try {
        const bytes = decodePDFRawStream(obj).decode();
        decodedParts.push(Buffer.from(bytes).toString('latin1'));
      } catch {
        decodedParts.push(Buffer.from(obj.contents).toString('latin1'));
      }
    }
  }
  const allDecodedStreams = decodedParts.join('\n');
  const extractedHexText = Array.from(allDecodedStreams.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g))
    .map((m) => Buffer.from(m[1], 'hex').toString('latin1'))
    .join(' ');
  const combinedText = `${allDecodedStreams}\n${extractedHexText}`;

  assert.ok(allDecodedStreams.includes('3 Tr'), 'Expected ISO 32000 invisible text rendering mode (3 Tr)');
  assert.ok(combinedText.includes('PUBLIC_HEADER_VISIBLE'), 'Expected non-redacted header in text layer');
  assert.ok(combinedText.includes('BODY_COPYABLE_TEXT_OK'), 'Expected non-redacted body in text layer');
  assert.equal(
    combinedText.includes('SECRET_HOME_ADDRESS_999'),
    false,
    'Redacted PII string must NEVER appear in any decoded PDF content stream',
  );
  assert.equal(
    Buffer.from(savedBytes).toString('latin1').includes('SECRET_HOME_ADDRESS_999'),
    false,
    'Redacted PII string must NEVER appear anywhere in raw saved PDF bytes',
  );
});
