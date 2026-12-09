/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRedactionsSignature,
  countTotalRedactions,
  getRedactionsForPage,
  mapNormalizedRectToCanvasPixels,
  normalizeRedactionList,
  normalizeRedactionRect,
  sanitizeRedactionsForPublicTemplate,
} from './pdfRedaction';

test('normalizeRedactionRect normalizes reverse drag coordinates and rejects tiny clicks', () => {
  const rect = normalizeRedactionRect({
    id: 'r1',
    page: 2,
    x1: 0.85,
    y1: 0.4,
    x2: 0.55,
    y2: 0.15,
    label: '  ФИО и адрес  ',
  });
  assert.ok(rect);
  assert.equal(rect.page, 2);
  assert.equal(rect.x, 0.55);
  assert.equal(rect.y, 0.15);
  assert.equal(rect.w, 0.3);
  assert.equal(rect.h, 0.25);
  assert.equal(rect.label, 'ФИО и адрес');

  const tooSmall = normalizeRedactionRect({
    page: 1,
    x1: 0.5,
    y1: 0.5,
    x2: 0.502,
    y2: 0.502,
  });
  assert.equal(tooSmall, null);
});

test('mapNormalizedRectToCanvasPixels clamps bleed safely within canvas dimensions', () => {
  const px = mapNormalizedRectToCanvasPixels(
    { x: 0.1, y: 0.2, w: 0.3, h: 0.25 },
    1000,
    2000,
    2,
  );
  assert.deepEqual(px, { x: 98, y: 398, w: 304, h: 504 });

  const edge = mapNormalizedRectToCanvasPixels(
    { x: 0, y: 0, w: 1, h: 1 },
    800,
    600,
    4,
  );
  assert.deepEqual(edge, { x: 0, y: 0, w: 800, h: 600 });
});

test('sanitizeRedactionsForPublicTemplate strips labels while preserving coordinates', () => {
  const input = normalizeRedactionList([
    { id: 'a', page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.1, label: 'Иванов И.И.' },
    { invalid: true },
  ]);
  assert.equal(input.length, 1);
  const sanitized = sanitizeRedactionsForPublicTemplate(input);
  assert.ok(sanitized);
  assert.equal(sanitized.length, 1);
  assert.equal('label' in sanitized[0], false);
  assert.equal(sanitized[0].x, 0.1);
});

test('getRedactionsForPage, countTotalRedactions, and computeRedactionsSignature work deterministically', () => {
  const r1 = normalizeRedactionRect({ id: '1', page: 1, x1: 0.1, y1: 0.1, x2: 0.3, y2: 0.2 })!;
  const r2 = normalizeRedactionRect({ id: '2', page: 3, x1: 0.2, y1: 0.2, x2: 0.4, y2: 0.3 })!;
  assert.equal(getRedactionsForPage([r1, r2], 1).length, 1);
  assert.equal(getRedactionsForPage([r1, r2], 2).length, 0);

  const counts = countTotalRedactions([
    {
      excluded: false,
      sources: [
        { excluded: false, redactions: [r1, r2] } as never,
        { excluded: true, redactions: [r1] } as never,
      ],
    },
  ]);
  assert.deepEqual(counts, { totalBoxes: 2, redactedSources: 1, redactedPages: 2 });

  assert.equal(
    computeRedactionsSignature([r1, r2]),
    computeRedactionsSignature([r2, r1]),
  );
});
