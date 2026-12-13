/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import {
  binarizeRgbaTo1Bit,
  computeDocumentInkLuminance,
  computeEffective1BitWidth,
  deflateBytesForPdf,
  drawImageXObjectOnPage,
  register1BitFlateImageXObject,
  shouldPrefer1BitFlateOverJpeg,
} from './bw1BitEncoder';

test('computeDocumentInkLuminance preserves blue stamps and blue pen strokes without darkening gray/warm paper', () => {
  const white = computeDocumentInkLuminance(255, 255, 255);
  assert.equal(white, 255);

  const neutralShadow = computeDocumentInkLuminance(175, 175, 175);
  assert.equal(neutralShadow, 175);

  const warmPaper = computeDocumentInkLuminance(240, 232, 210);
  assert.ok(warmPaper >= 225, `Warm paper should remain light, got ${warmPaper}`);

  // Blue official stamp on paper: noticeably darker than standard Rec.601 luma (~165)
  const blueStamp = computeDocumentInkLuminance(135, 165, 230);
  assert.ok(blueStamp < 120, `Blue stamp ink should darken for crisp binarization, got ${blueStamp}`);
});

test('binarizeRgbaTo1Bit handles uneven page shadow lighting, preserves blue ink, and packs MSB-first row-padded bits', () => {
  // 100x40 synthetic scan: left half bright paper (245), right half shadowed paper (165),
  // with dark text stroke on left and blue-ink signature stroke on shaded right.
  const w = 100;
  const h = 40;
  const rgba = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const bg = x < 50 ? 245 : 165;
      rgba[idx] = bg;
      rgba[idx + 1] = bg;
      rgba[idx + 2] = bg;
      rgba[idx + 3] = 255;
    }
  }

  // Draw black text stroke on bright left half (x=15..20, y=15..25)
  for (let y = 15; y <= 25; y++) {
    for (let x = 15; x <= 20; x++) {
      const idx = (y * w + x) * 4;
      rgba[idx] = 25;
      rgba[idx + 1] = 25;
      rgba[idx + 2] = 25;
    }
  }

  // Draw blue pen signature stroke on shaded right half (x=70..75, y=15..25)
  for (let y = 15; y <= 25; y++) {
    for (let x = 70; x <= 75; x++) {
      const idx = (y * w + x) * 4;
      rgba[idx] = 85;
      rgba[idx + 1] = 110;
      rgba[idx + 2] = 165;
    }
  }

  const res = binarizeRgbaTo1Bit(rgba, w, h, { windowRadius: 12 });
  // 100 pixels wide -> Math.ceil(100 / 8) = 13 bytes per row
  assert.equal(res.bytesPerRow, 13);
  assert.equal(res.packedBytes.byteLength, 13 * h);

  const bitAt = (x: number, y: number): number => {
    const b = res.packedBytes[y * res.bytesPerRow + (x >> 3)];
    return (b >> (7 - (x & 7))) & 1;
  };

  // Both bright background (x=5) and shaded background (x=88) must become white (bit 1)
  assert.equal(bitAt(5, 20), 1, 'Bright paper background must be white');
  assert.equal(bitAt(88, 20), 1, 'Shadowed paper background must also be white');

  // Both black ink on left (x=17) and blue signature on shadowed right (x=72) must be black (bit 0)
  assert.equal(bitAt(17, 20), 0, 'Black ink on bright half must be black');
  assert.equal(bitAt(72, 20), 0, 'Blue ink on shadowed half must be preserved as black');

  // Preview RGBA matches bit values
  const previewLeftInk = res.previewRgba[(20 * w + 17) * 4];
  const previewShadowBg = res.previewRgba[(20 * w + 88) * 4];
  assert.equal(previewLeftInk, 0);
  assert.equal(previewShadowBg, 255);
});

test('deflateBytesForPdf + register1BitFlateImageXObject embeds compact valid 1-bit FlateDecode PDF image', async () => {
  // Simulate an A4-like scan (800x1100) with crisp horizontal lines of text
  const w = 800;
  const h = 1100;
  const rgba = new Uint8ClampedArray(w * h * 4);
  rgba.fill(255);
  for (let y = 80; y < 1000; y += 28) {
    for (let dy = 0; dy < 4; dy++) {
      for (let x = 60; x < 740; x++) {
        if ((x % 13) < 8) {
          const idx = ((y + dy) * w + x) * 4;
          rgba[idx] = 20;
          rgba[idx + 1] = 20;
          rgba[idx + 2] = 20;
        }
      }
    }
  }

  const bin = binarizeRgbaTo1Bit(rgba, w, h);
  const deflated = await deflateBytesForPdf(bin.packedBytes);
  assert.ok(deflated && deflated.byteLength > 0, 'Expected non-empty zlib deflated stream');
  // Uncompressed 1-bit is 110 KB; deflated scan page should be tiny (< 10 KB for clean text lines)
  assert.ok(
    deflated.byteLength < 10 * 1024,
    `Expected highly compressed 1-bit scan (<10KB), got ${deflated.byteLength} bytes`,
  );

  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const ref = register1BitFlateImageXObject(doc, deflated, w, h);
  drawImageXObjectOnPage(page, ref, { x: 0, y: 0, width: 595, height: 842 });

  const saved = await doc.save({ useObjectStreams: false });
  assert.ok(saved.byteLength < 15 * 1024, `Expected tiny PDF (<15KB), got ${saved.byteLength}`);

  // Reload and inspect the embedded Image XObject metadata
  const reloaded = await PDFDocument.load(saved);
  assert.equal(reloaded.getPageCount(), 1);
  let found1Bit = false;
  for (const [, obj] of reloaded.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const subtype = obj.dict.lookup(PDFName.of('Subtype'));
    if (subtype instanceof PDFName && subtype.decodeText() === 'Image') {
      const bpc = obj.dict.lookup(PDFName.of('BitsPerComponent'));
      const cs = obj.dict.lookup(PDFName.of('ColorSpace'));
      const filter = obj.dict.lookup(PDFName.of('Filter'));
      assert.equal((bpc as PDFNumber).asNumber(), 1);
      assert.equal((cs as PDFName).decodeText(), 'DeviceGray');
      assert.equal((filter as PDFName).decodeText(), 'FlateDecode');
      found1Bit = true;
    }
  }
  assert.equal(found1Bit, true, 'Expected 1-bit DeviceGray FlateDecode Image XObject in saved PDF');
});

test('shouldPrefer1BitFlateOverJpeg chooses 1-bit for compact scans and falls back to JPEG on noisy photos', () => {
  assert.equal(shouldPrefer1BitFlateOverJpeg(18_000, 95_000), true);
  assert.equal(shouldPrefer1BitFlateOverJpeg(55_000, 50_000), true); // within 15% margin for razor-sharp text
  assert.equal(shouldPrefer1BitFlateOverJpeg(180_000, 45_000), false); // noisy photo -> prefer JPEG
});

test('computeEffective1BitWidth protects high-DPI clarity normally and scales smoothly under extreme Auto-Fit', () => {
  // Normal portal widths (1000..2100 px) stay crisp at >= 2100 px (~255 DPI)
  assert.equal(computeEffective1BitWidth(1200, false), 2100);
  assert.equal(computeEffective1BitWidth(1375, false), 2100);
  assert.equal(computeEffective1BitWidth(2300, false), 2300);
  assert.equal(computeEffective1BitWidth(3000, false), 2400);

  // Extreme Auto-Fit (< 1000 px) scales smoothly between 1450 and 2050 px
  assert.equal(computeEffective1BitWidth(480, false), 1450);
  const mid = computeEffective1BitWidth(740, false);
  assert.ok(mid >= 1700 && mid <= 1800, `Expected smooth midpoint around 1750, got ${mid}`);

  // Uncompressed archive mode enforces >= 2200 px
  assert.equal(computeEffective1BitWidth(1400, true), 2200);
  assert.equal(computeEffective1BitWidth(2600, true), 2600);
});

test('binarizeRgbaTo1Bit preserves thin anti-aliased serif strokes and removes isolated 1px dust on clean white paper', () => {
  // 80x60 clean white-paper rendered PDF / office scan (>95% bright paper pixels)
  const w = 80;
  const h = 60;
  const rgba = new Uint8ClampedArray(w * h * 4);
  rgba.fill(255);

  // Draw a horizontal thin anti-aliased serif stroke (gray luminance 138, 1px tall, 12px wide)
  // Previously lost with blackCeiling=92; preserved cleanly on white paper with blackCeiling=148!
  for (let x = 20; x < 32; x++) {
    const idx = (25 * w + x) * 4;
    rgba[idx] = 138;
    rgba[idx + 1] = 138;
    rgba[idx + 2] = 138;
  }

  // Place a single isolated 1px scanner dust speck at (60, 45) with dark gray (40)
  const dustIdx = (45 * w + 60) * 4;
  rgba[dustIdx] = 40;
  rgba[dustIdx + 1] = 40;
  rgba[dustIdx + 2] = 40;

  const res = binarizeRgbaTo1Bit(rgba, w, h);
  const bitAt = (x: number, y: number): number => {
    const b = res.packedBytes[y * res.bytesPerRow + (x >> 3)];
    return (b >> (7 - (x & 7))) & 1;
  };

  // Thin serif stroke pixels remain solid black (bit 0)
  assert.equal(bitAt(22, 25), 0, 'Thin anti-aliased serif stroke should stay black on clean white paper');
  assert.equal(bitAt(26, 25), 0, 'Center of serif stroke should stay black');
  assert.equal(bitAt(30, 25), 0, 'End of serif stroke should stay black');

  // Isolated 1px dust speck with zero black neighbors is despeckled back to white (bit 1)
  assert.equal(bitAt(60, 45), 1, 'Isolated 1px scanner dust speck should be removed on clean white paper');

  // Caller can opt out of despeckling explicitly
  const noDespeckle = binarizeRgbaTo1Bit(rgba, w, h, { despeckle: false });
  const rawBitAt = (x: number, y: number): number => {
    const b = noDespeckle.packedBytes[y * noDespeckle.bytesPerRow + (x >> 3)];
    return (b >> (7 - (x & 7))) & 1;
  };
  assert.equal(rawBitAt(60, 45), 0, 'When despeckle:false, isolated pixel stays black');
});

