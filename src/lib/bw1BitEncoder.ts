/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import {
  PDFDocument,
  PDFName,
  PDFPage,
  PDFRawStream,
  PDFRef,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
} from 'pdf-lib';

export interface Binarize1BitOptions {
  /** Relative local darkness threshold (0.05..0.30). Default 0.11 preserves thin pen strokes & stamps. */
  sensitivity?: number;
  /** Half-window radius in pixels for Bradley-Roth local mean. Auto-scaled from dimensions when omitted. */
  windowRadius?: number;
  /** Pixels brighter than this ink luminance are always treated as white paper (prevents margin speckles). */
  whiteFloor?: number;
  /** Pixels darker than this absolute ink luminance are always black (preserves solid fills / bold headers). */
  blackCeiling?: number;
  /** Boost factor for blue ink / blue stamps where B > R (0..1). Default 0.55. */
  blueInkBoost?: number;
}

export interface Binarized1BitResult {
  /** ISO 32000-1 MSB-first 1-bit packed scanlines (1 = white, 0 = black), padded to byte boundary per row. */
  packedBytes: Uint8Array;
  /** Row stride in bytes: Math.ceil(width / 8). */
  bytesPerRow: number;
  /** Fraction of black pixels (0..1). */
  blackPixelRatio: number;
  /** Crisp 1-bit RGBA preview buffer (0 or 255) for visual quality control in the browser. */
  previewRgba: Uint8ClampedArray;
}

/**
 * Computes document "ink luminance" (0 = dark ink, 255 = clean white paper) from sRGB pixels.
 * Standard Rec.601 luminance makes blue stamps and blue ballpoint pen signatures look pale;
 * subtracting a bounded fraction of `(B - R)+` preserves blue ink/stamps crisply without affecting
 * neutral gray shadows or warm yellowish paper.
 */
export function computeDocumentInkLuminance(
  r: number,
  g: number,
  b: number,
  blueInkBoost = 0.55,
): number {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const blueExcess = b > r ? (b - r) * blueInkBoost : 0;
  return Math.max(0, Math.min(255, Math.round(luma - blueExcess)));
}

/**
 * Pure Bradley-Roth integral-image adaptive binarizer for scanned documents & signature sheets.
 * Handles uneven phone-camera lighting / page shadows while preserving blue stamps and fine handwriting,
 * packing pixels into ISO 32000-1 1-bit DeviceGray format (MSB-first, 1 = white, 0 = black).
 */
export function binarizeRgbaTo1Bit(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: Binarize1BitOptions = {},
): Binarized1BitResult {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const sensitivity = options.sensitivity ?? 0.11;
  const whiteFloor = options.whiteFloor ?? 228;
  const blackCeiling = options.blackCeiling ?? 48;
  const blueInkBoost = options.blueInkBoost ?? 0.55;
  const autoRadius = Math.max(10, Math.min(32, Math.round(Math.min(safeW, safeH) / 48)));
  const radius = Math.max(2, Math.floor(options.windowRadius ?? autoRadius));

  const pixelCount = safeW * safeH;
  const lum = new Uint8Array(pixelCount);

  // Build summed-area table (Float64Array avoids 32-bit overflow even on huge scans)
  const stride = safeW + 1;
  const integral = new Float64Array(stride * (safeH + 1));

  for (let y = 0; y < safeH; y++) {
    let rowSum = 0;
    const rowOff = y * safeW;
    const intRowOff = (y + 1) * stride;
    const prevIntRowOff = y * stride;
    for (let x = 0; x < safeW; x++) {
      const pIdx = rowOff + x;
      const rgbaIdx = pIdx * 4;
      const v = computeDocumentInkLuminance(
        rgba[rgbaIdx] ?? 255,
        rgba[rgbaIdx + 1] ?? 255,
        rgba[rgbaIdx + 2] ?? 255,
        blueInkBoost,
      );
      lum[pIdx] = v;
      rowSum += v;
      integral[intRowOff + x + 1] = integral[prevIntRowOff + x + 1] + rowSum;
    }
  }

  const bytesPerRow = Math.ceil(safeW / 8);
  const packedBytes = new Uint8Array(bytesPerRow * safeH);
  packedBytes.fill(0xff); // 1 = white in PDF DeviceGray (default Decode [0 1])
  const previewRgba = new Uint8ClampedArray(pixelCount * 4);
  const thresholdFactor = 1 - sensitivity;
  let blackCount = 0;

  for (let y = 0; y < safeH; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(safeH - 1, y + radius);
    const y0Off = y0 * stride;
    const y1Off = (y1 + 1) * stride;
    const rowPixelOff = y * safeW;
    const rowByteOff = y * bytesPerRow;

    for (let x = 0; x < safeW; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(safeW - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[y1Off + x1 + 1] -
        integral[y0Off + x1 + 1] -
        integral[y1Off + x0] +
        integral[y0Off + x0];

      const pIdx = rowPixelOff + x;
      const v = lum[pIdx];
      const isBlack =
        v <= blackCeiling || (v < whiteFloor && v * area < sum * thresholdFactor);

      const rgbaIdx = pIdx * 4;
      if (isBlack) {
        blackCount++;
        packedBytes[rowByteOff + (x >> 3)] &= ~(1 << (7 - (x & 7)));
        previewRgba[rgbaIdx] = 0;
        previewRgba[rgbaIdx + 1] = 0;
        previewRgba[rgbaIdx + 2] = 0;
        previewRgba[rgbaIdx + 3] = 255;
      } else {
        previewRgba[rgbaIdx] = 255;
        previewRgba[rgbaIdx + 1] = 255;
        previewRgba[rgbaIdx + 2] = 255;
        previewRgba[rgbaIdx + 3] = 255;
      }
    }
  }

  return {
    packedBytes,
    bytesPerRow,
    blackPixelRatio: pixelCount > 0 ? blackCount / pixelCount : 0,
    previewRgba,
  };
}

/**
 * Compresses bytes into a standard zlib (RFC 1950) stream compatible with PDF `/FlateDecode`
 * using the built-in Web Streams `CompressionStream('deflate')` (works in browsers, offline HTML, and Node 18+).
 */
export async function deflateBytesForPdf(raw: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') {
    return null;
  }
  try {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    const writePromise = writer.write(copy).then(() => writer.close());

    const reader = cs.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    await writePromise;

    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Registers a 1-bit monochrome FlateDecode Image XObject (`BitsPerComponent: 1`, `DeviceGray`)
 * directly in `pdfDoc` (ISO 32000-1 & PDF/A-1b compliant).
 */
export function register1BitFlateImageXObject(
  pdfDoc: PDFDocument,
  deflatedBytes: Uint8Array,
  width: number,
  height: number,
): PDFRef {
  const dict = pdfDoc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: Math.max(1, Math.floor(width)),
    Height: Math.max(1, Math.floor(height)),
    ColorSpace: 'DeviceGray',
    BitsPerComponent: 1,
    Filter: 'FlateDecode',
    Length: deflatedBytes.byteLength,
  });
  return pdfDoc.context.register(PDFRawStream.of(dict, deflatedBytes));
}

/**
 * Draws a registered Image XObject reference onto `page` inside the target rectangle using
 * standard PDF graphics operators (`q w 0 0 h x y cm /Im Do Q`).
 */
export function drawImageXObjectOnPage(
  page: PDFPage,
  imageRef: PDFRef,
  rect: { x: number; y: number; width: number; height: number },
): void {
  const xObjName = page.node.newXObject('ImBw', imageRef);
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(rect.width, 0, 0, rect.height, rect.x, rect.y),
    drawObject(xObjName),
    popGraphicsState(),
  );
}

/**
 * Decides whether the 1-bit Flate stream should be preferred over a grayscale JPEG fallback.
 * Text/signature scans are vastly crisper in 1-bit, so we prefer 1-bit whenever it is at most
 * 15% larger than the grayscale JPEG (usually it is 2x-5x smaller); on noisy photographic scenes
 * where 1-bit Flate blows up, we safely fall back to JPEG.
 */
export function shouldPrefer1BitFlateOverJpeg(
  flate1BitBytes: number,
  grayscaleJpegBytes: number,
): boolean {
  if (flate1BitBytes <= 0) return false;
  if (grayscaleJpegBytes <= 0) return true;
  return flate1BitBytes <= grayscaleJpegBytes * 1.15;
}
