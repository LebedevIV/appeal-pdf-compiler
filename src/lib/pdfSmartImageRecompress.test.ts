/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {
  classifyPdfLayerDiagnostics,
  computeSmartImageMaxDimension,
  detectJpegComponentCount,
  findRecompressibleImageCandidates,
  recommendModeFromPdfDiagnostics,
  recompressPdfEmbeddedImages,
  unapplyPngPredictor,
} from './pdfSmartImageRecompress';

function makeSyntheticJpeg(totalBytes: number, components: 1 | 3 = 3): Uint8Array {
  const out = new Uint8Array(Math.max(32, totalBytes));
  // SOI
  out[0] = 0xff;
  out[1] = 0xd8;
  // SOF0 marker (length 11 + (components - 1) * 3)
  const sofLen = 8 + components * 3;
  out[2] = 0xff;
  out[3] = 0xc0;
  out[4] = (sofLen >> 8) & 0xff;
  out[5] = sofLen & 0xff;
  out[6] = 8; // precision
  out[7] = 0x01; // height high
  out[8] = 0x00; // height low (256)
  out[9] = 0x01; // width high
  out[10] = 0x00; // width low (256)
  out[11] = components;
  // EOI at end
  out[out.length - 2] = 0xff;
  out[out.length - 1] = 0xd9;
  return out;
}

test('computeSmartImageMaxDimension keeps full width for single-image pages and scales phototables', () => {
  // Single full-page image: keep 100% of targetWidth
  assert.equal(computeSmartImageMaxDimension(1200, 1, 1), 1200);
  assert.equal(computeSmartImageMaxDimension(1200, 3, 2), 1200);

  // Phototable (127 photos across 25 pages ~= 5.08 photos/page): 1200 / sqrt(5.08) ~= 532
  const photoTableDim = computeSmartImageMaxDimension(1200, 127, 25);
  assert.ok(photoTableDim >= 520 && photoTableDim <= 545, `Expected ~532, got ${photoTableDim}`);

  // Extreme density at 900px respects the 340px legibility floor
  assert.equal(computeSmartImageMaxDimension(900, 200, 4), 340);

  // When auto-tune drops targetWidth to 600px, phototable floor scales proportionally to 240px
  assert.equal(computeSmartImageMaxDimension(600, 200, 4), 240);
});

test('unapplyPngPredictor reverses PNG filter types 0..4 for RGB and Grayscale rows', () => {
  // 2x5 RGB image (rowBytes = 6), one row per PNG filter type 0..4
  const width = 2;
  const height = 5;
  const comps = 3 as const;
  const rowBytes = width * comps;

  const expected = new Uint8Array([
    10, 20, 30, 40, 50, 60,       // row 0 (None)
    15, 25, 35, 55, 75, 95,       // row 1 (Sub)
    20, 40, 60, 80, 100, 120,     // row 2 (Up)
    30, 50, 70, 90, 110, 130,     // row 3 (Average)
    42, 62, 82, 102, 122, 142,    // row 4 (Paeth)
  ]);

  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  // Encode each row with filterType = row (0..4)
  const encoded = new Uint8Array((rowBytes + 1) * height);
  for (let row = 0; row < height; row++) {
    const filterType = row;
    encoded[row * (rowBytes + 1)] = filterType;
    for (let x = 0; x < rowBytes; x++) {
      const cur = expected[row * rowBytes + x];
      const left = x >= comps ? expected[row * rowBytes + x - comps] : 0;
      const up = row > 0 ? expected[(row - 1) * rowBytes + x] : 0;
      const upLeft = row > 0 && x >= comps ? expected[(row - 1) * rowBytes + x - comps] : 0;
      let pred = 0;
      if (filterType === 1) pred = left;
      else if (filterType === 2) pred = up;
      else if (filterType === 3) pred = (left + up) >> 1;
      else if (filterType === 4) pred = paeth(left, up, upLeft);
      encoded[row * (rowBytes + 1) + 1 + x] = (cur - pred) & 0xff;
    }
  }

  const decoded = unapplyPngPredictor(encoded, width, height, comps);
  assert.ok(decoded);
  assert.deepEqual(Array.from(decoded), Array.from(expected));

  // Invalid filter byte returns null
  const invalid = new Uint8Array(encoded);
  invalid[0] = 9;
  assert.equal(unapplyPngPredictor(invalid, width, height, comps), null);

  // Truncated buffer returns null
  assert.equal(unapplyPngPredictor(encoded.slice(0, 5), width, height, comps), null);
});

test('detectJpegComponentCount reads SOF0 channel count accurately', () => {
  assert.equal(detectJpegComponentCount(makeSyntheticJpeg(64, 3)), 3);
  assert.equal(detectJpegComponentCount(makeSyntheticJpeg(64, 1)), 1);
  assert.equal(detectJpegComponentCount(new Uint8Array([1, 2, 3, 4])), null);
});

test('recompressPdfEmbeddedImages shrinks JPEG & Flate images in-place while preserving vector text, SMasks & skipping icons/CMYK', async () => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fontBytes = fs.readFileSync(path.resolve('public/fonts/DejaVuSans.ttf'));
  const font = await doc.embedFont(fontBytes, { subset: true });

  const page = doc.addPage([595, 842]);
  page.drawText('Приложение Г. Подсчёт задних номеров СИМ — векторный текст', {
    x: 40,
    y: 780,
    size: 12,
    font,
  });

  // 1. Large RGB JPEG candidate (40 KB)
  const bigJpegBytes = makeSyntheticJpeg(40 * 1024, 3);
  const jpegDict = doc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: 1600,
    Height: 1200,
    BitsPerComponent: 8,
    ColorSpace: 'DeviceRGB',
    Filter: 'DCTDecode',
    Length: bigJpegBytes.byteLength,
  });
  const jpegRef = doc.context.register(PDFRawStream.of(jpegDict, bigJpegBytes));

  // 2. SMask stream (20 KB) referenced by Flate image — MUST NOT be recompressed
  const smaskBytes = new Uint8Array(20 * 1024).fill(0x88);
  const smaskDict = doc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: 600,
    Height: 400,
    BitsPerComponent: 8,
    ColorSpace: 'DeviceGray',
    Filter: 'FlateDecode',
    Length: smaskBytes.byteLength,
  });
  const smaskRef = doc.context.register(PDFRawStream.of(smaskDict, smaskBytes));

  // 3. Large FlateDecode RGB candidate with DecodeParms + SMask (28 KB)
  const flateBytes = new Uint8Array(28 * 1024).fill(0x44);
  const flateDict = doc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: 600,
    Height: 400,
    BitsPerComponent: 8,
    ColorSpace: 'DeviceRGB',
    Filter: 'FlateDecode',
    DecodeParms: { Predictor: 12, Colors: 3, Columns: 600 },
    SMask: smaskRef,
    Length: flateBytes.byteLength,
  });
  const flateRef = doc.context.register(PDFRawStream.of(flateDict, flateBytes));

  // 4. Tiny icon (24x24, 8 KB) — MUST be skipped
  const tinyBytes = makeSyntheticJpeg(8 * 1024, 3);
  const tinyDict = doc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: 24,
    Height: 24,
    BitsPerComponent: 8,
    ColorSpace: 'DeviceRGB',
    Filter: 'DCTDecode',
    Length: tinyBytes.byteLength,
  });
  doc.context.register(PDFRawStream.of(tinyDict, tinyBytes));

  // 5. CMYK JPEG (30 KB) — MUST be skipped
  const cmykBytes = makeSyntheticJpeg(30 * 1024, 3);
  const cmykDict = doc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: 800,
    Height: 600,
    BitsPerComponent: 8,
    ColorSpace: 'DeviceCMYK',
    Filter: 'DCTDecode',
    Length: cmykBytes.byteLength,
  });
  doc.context.register(PDFRawStream.of(cmykDict, cmykBytes));

  const beforeBytes = await doc.save({ useObjectStreams: false });

  // Verify candidate discovery
  const { candidates } = findRecompressibleImageCandidates(doc);
  assert.equal(candidates.length, 2);
  const kinds = candidates.map((c) => c.encoding.kind).sort();
  assert.deepEqual(kinds, ['flate', 'jpeg']);

  // Recompress both candidates down to ~4 KB 3-channel JPEG
  const stats = await recompressPdfEmbeddedImages(doc, {
    targetWidth: 1000,
    pageCount: 1,
    reencodeImage: async (cand, _effectiveMaxDim, wantPreview) => ({
      jpegBytes: makeSyntheticJpeg(4 * 1024, 3),
      width: Math.min(cand.width, 800),
      height: Math.min(cand.height, 600),
      // Even if caller mistakenly passes isGrayscale=true on a 3-channel JPEG, SOF guard forces DeviceRGB
      isGrayscale: true,
      previewDataUrl: wantPreview ? 'data:image/jpeg;base64,AAAA' : undefined,
    }),
  });

  assert.equal(stats.candidateCount, 2);
  assert.equal(stats.recompressedCount, 2);
  assert.equal(stats.skippedCount, 0);
  assert.equal(stats.samplePreviews.length, 2);
  assert.ok(stats.savedBytes > 55 * 1024);

  // Verify Flate image stream was upgraded in-place to DCTDecode, DecodeParms removed, SMask preserved, ColorSpace=DeviceRGB
  const updatedFlate = doc.context.lookup(flateRef);
  assert.ok(updatedFlate instanceof PDFRawStream);
  assert.equal(
    (updatedFlate.dict.lookup(PDFName.of('Filter')) as PDFName).decodeText(),
    'DCTDecode',
  );
  assert.equal(
    (updatedFlate.dict.lookup(PDFName.of('ColorSpace')) as PDFName).decodeText(),
    'DeviceRGB',
  );
  assert.equal(updatedFlate.dict.get(PDFName.of('DecodeParms')), undefined);
  assert.equal(updatedFlate.dict.get(PDFName.of('SMask')), smaskRef);

  // Verify SMask stream was NEVER touched
  const untouchedSmask = doc.context.lookup(smaskRef);
  assert.ok(untouchedSmask instanceof PDFRawStream);
  assert.equal(
    (untouchedSmask.dict.lookup(PDFName.of('Filter')) as PDFName).decodeText(),
    'FlateDecode',
  );
  assert.equal(untouchedSmask.getContents().byteLength, 20 * 1024);

  // Verify JPEG stream width/height updated
  const updatedJpeg = doc.context.lookup(jpegRef);
  assert.ok(updatedJpeg instanceof PDFRawStream);
  assert.equal((updatedJpeg.dict.lookup(PDFName.of('Width')) as PDFNumber).asNumber(), 800);

  // Verify resulting saved PDF is substantially smaller and still valid + loadable
  const afterBytes = await doc.save({ useObjectStreams: false });
  assert.ok(
    afterBytes.byteLength < beforeBytes.byteLength - 50 * 1024,
    `Expected >50KB savings: before=${beforeBytes.byteLength}, after=${afterBytes.byteLength}`,
  );
  const reloaded = await PDFDocument.load(afterBytes);
  assert.equal(reloaded.getPageCount(), 1);
});

test('recompressPdfEmbeddedImages skips replacement when re-encoded JPEG is not smaller', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const origJpeg = makeSyntheticJpeg(12 * 1024, 3);
  const dict = doc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: 500,
    Height: 400,
    BitsPerComponent: 8,
    ColorSpace: 'DeviceRGB',
    Filter: 'DCTDecode',
    Length: origJpeg.byteLength,
  });
  const ref = doc.context.register(PDFRawStream.of(dict, origJpeg));

  const stats = await recompressPdfEmbeddedImages(doc, {
    targetWidth: 1000,
    pageCount: 1,
    reencodeImage: async () => ({
      jpegBytes: makeSyntheticJpeg(15 * 1024, 3), // Larger than original!
      width: 500,
      height: 400,
      isGrayscale: false,
    }),
  });

  assert.equal(stats.candidateCount, 1);
  assert.equal(stats.recompressedCount, 0);
  assert.equal(stats.skippedCount, 1);
  assert.equal(stats.savedBytes, 0);

  const unchanged = doc.context.lookup(ref);
  assert.ok(unchanged instanceof PDFRawStream);
  assert.equal(unchanged.getContents().byteLength, 12 * 1024);
});

test('classifyPdfLayerDiagnostics classifies pure vector, vector+photos, and scanned image PDFs accurately', () => {
  const pureVector = classifyPdfLayerDiagnostics({
    pageCount: 3,
    textCharsSampled: 1800,
    imageCount: 0,
    recompressibleImageCount: 0,
    totalImageBytes: 0,
  });
  assert.equal(pureVector.kind, 'vector_text');
  assert.equal(pureVector.hasSelectableText, true);

  const vectorWithPhotos = classifyPdfLayerDiagnostics({
    pageCount: 10,
    textCharsSampled: 950,
    imageCount: 14,
    recompressibleImageCount: 12,
    totalImageBytes: 4200 * 1024,
  });
  assert.equal(vectorWithPhotos.kind, 'vector_with_photos');
  assert.equal(vectorWithPhotos.hasSelectableText, true);
  assert.equal(vectorWithPhotos.imageBytesKB, 4200);

  const scannedImage = classifyPdfLayerDiagnostics({
    pageCount: 4,
    textCharsSampled: 0,
    imageCount: 4,
    recompressibleImageCount: 4,
    totalImageBytes: 2400 * 1024,
  });
  assert.equal(scannedImage.kind, 'scanned_image');
  assert.equal(scannedImage.hasSelectableText, false);
});

test('recommendModeFromPdfDiagnostics selects smart_images for heavy vector+photos, compress_all for scans, and vector for lightweight/text PDFs', () => {
  const heavyPhototable = classifyPdfLayerDiagnostics({
    pageCount: 8,
    textCharsSampled: 1200,
    imageCount: 16,
    recompressibleImageCount: 16,
    totalImageBytes: 3800 * 1024,
  });
  assert.deepEqual(
    recommendModeFromPdfDiagnostics(heavyPhototable, 'Приложение Г.pdf', 4100 * 1024),
    { mode: 'smart_images', bwScan: false },
  );

  const lightVectorPhotos = classifyPdfLayerDiagnostics({
    pageCount: 2,
    textCharsSampled: 800,
    imageCount: 1,
    recompressibleImageCount: 1,
    totalImageBytes: 120 * 1024,
  });
  assert.deepEqual(
    recommendModeFromPdfDiagnostics(lightVectorPhotos, 'Приложение А.pdf', 220 * 1024),
    { mode: 'vector', bwScan: false },
  );

  const scannedMultiPage = classifyPdfLayerDiagnostics({
    pageCount: 3,
    textCharsSampled: 4,
    imageCount: 3,
    recompressibleImageCount: 3,
    totalImageBytes: 1800 * 1024,
  });
  assert.deepEqual(
    recommendModeFromPdfDiagnostics(scannedMultiPage, 'Ответ ведомства.pdf', 1900 * 1024),
    { mode: 'compress_all', bwScan: true },
  );

  const pureVector = classifyPdfLayerDiagnostics({
    pageCount: 12,
    textCharsSampled: 5400,
    imageCount: 0,
    recompressibleImageCount: 0,
    totalImageBytes: 0,
  });
  assert.deepEqual(
    recommendModeFromPdfDiagnostics(pureVector, 'Текст обращения.pdf', 650 * 1024),
    { mode: 'vector', bwScan: false },
  );
});

test('recompressPdfEmbeddedImages supports in-place 1-bit DeviceGray FlateDecode replacement for B&W scans', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const origJpeg = makeSyntheticJpeg(48 * 1024, 3);
  const dict = doc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: 1200,
    Height: 1600,
    BitsPerComponent: 8,
    ColorSpace: 'DeviceRGB',
    Filter: 'DCTDecode',
    Length: origJpeg.byteLength,
  });
  const ref = doc.context.register(PDFRawStream.of(dict, origJpeg));

  const fake1BitFlate = new Uint8Array(9 * 1024).fill(0x78);
  const stats = await recompressPdfEmbeddedImages(doc, {
    targetWidth: 1200,
    pageCount: 1,
    reencodeImage: async () => ({
      jpegBytes: new Uint8Array(0),
      flate1BitBytes: fake1BitFlate,
      width: 1200,
      height: 1600,
      isGrayscale: true,
    }),
  });

  assert.equal(stats.recompressedCount, 1);
  assert.ok(stats.savedBytes >= 38 * 1024);

  const replaced = doc.context.lookup(ref);
  assert.ok(replaced instanceof PDFRawStream);
  assert.equal((replaced.dict.lookup(PDFName.of('Filter')) as PDFName).decodeText(), 'FlateDecode');
  assert.equal((replaced.dict.lookup(PDFName.of('ColorSpace')) as PDFName).decodeText(), 'DeviceGray');
  assert.equal((replaced.dict.lookup(PDFName.of('BitsPerComponent')) as PDFNumber).asNumber(), 1);
});


