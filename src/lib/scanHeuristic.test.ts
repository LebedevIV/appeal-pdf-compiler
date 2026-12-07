/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeImageForDocumentScan } from './scanHeuristic';

function makeSolidImage(w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

test('analyzeImageForDocumentScan detects a scanned page with printed text and a blue official stamp', () => {
  const w = 100;
  const h = 100;
  // Slightly warm gray scanned paper background
  const img = makeSolidImage(w, h, 232, 230, 224);

  // Add dark printed text lines (~8% of pixels)
  for (let y = 10; y < 50; y += 5) {
    for (let x = 10; x < 90; x++) {
      const idx = (y * w + x) * 4;
      img[idx] = 28;
      img[idx + 1] = 30;
      img[idx + 2] = 34;
    }
  }

  // Add a blue wet-ink stamp & signature block (~3% of pixels)
  for (let y = 65; y < 80; y++) {
    for (let x = 55; x < 75; x++) {
      const idx = (y * w + x) * 4;
      img[idx] = 45;
      img[idx + 1] = 85;
      img[idx + 2] = 185;
    }
  }

  const res = analyzeImageForDocumentScan(img, w, h);
  assert.equal(res.isLikelyDocumentScan, true);
  assert.equal(res.hasBlueStamp, true);
  assert.ok(res.confidence >= 0.75, `expected high confidence, got ${res.confidence}`);
});

test('analyzeImageForDocumentScan does NOT flag vivid outdoor color photos as 1-bit scans', () => {
  const w = 100;
  const h = 100;
  const img = makeSolidImage(w, h, 65, 145, 70); // green grass / foliage
  // Warm sunset / street elements
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      img[idx] = 220;
      img[idx + 1] = 120;
      img[idx + 2] = 45;
    }
  }
  const res = analyzeImageForDocumentScan(img, w, h);
  assert.equal(res.isLikelyDocumentScan, false);
  assert.equal(res.hasBlueStamp, false);
});
