/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
} from 'pdf-lib';
import type { PdfLayerDiagnostics, ProcessingMode } from '../types/compiler';

export type SupportedImageStreamEncoding =
  | { kind: 'jpeg' }
  | {
      kind: 'flate';
      components: 1 | 3;
      predictor: number;
    };

export interface SmartImageCandidate {
  refKey: string;
  ref: PDFRef;
  stream: PDFRawStream;
  width: number;
  height: number;
  origBytes: Uint8Array;
  encoding: SupportedImageStreamEncoding;
}

export interface ReencodedImageResult {
  jpegBytes: Uint8Array;
  /** Optional 1-bit DeviceGray FlateDecode stream (preferred over JPEG when provided and smaller). */
  flate1BitBytes?: Uint8Array;
  width: number;
  height: number;
  isGrayscale: boolean;
  previewDataUrl?: string;
}

export interface SmartImageRecompressStats {
  candidateCount: number;
  recompressedCount: number;
  skippedCount: number;
  origImageBytes: number;
  finalImageBytes: number;
  savedBytes: number;
  effectiveMaxDim: number;
  samplePreviews: Array<{ index: number; dataUrl: string }>;
}

const MIN_RECOMPRESS_DIMENSION = 48;
const MIN_RECOMPRESS_BYTES = 6 * 1024;

/**
 * Computes the effective per-image max pixel dimension inside a vector PDF.
 * - Full-page scans / 1 large photo per page keep 100% of `targetWidth`.
 * - Multi-photo phototables (e.g. 2x3 or 3x3 grids, 127 photos across 25 pages) scale each
 *   embedded photo proportionally to `targetWidth / sqrt(imagesPerPage)` with a legibility floor
 *   so text captions stay 100% vector while thumbnail grids do not waste bytes on 4000px originals.
 */
export function computeSmartImageMaxDimension(
  targetWidth: number,
  candidateCount: number,
  pageCount: number,
): number {
  const safeTarget = Math.max(400, Math.round(targetWidth));
  const safePages = Math.max(1, pageCount);
  const imagesPerPage = candidateCount / safePages;
  if (imagesPerPage <= 1.5) {
    return safeTarget;
  }
  const scaled = Math.round(safeTarget / Math.sqrt(imagesPerPage));
  const floor =
    safeTarget >= 850
      ? Math.min(safeTarget, 340)
      : Math.max(240, Math.min(safeTarget, Math.round(safeTarget * 0.4)));
  return Math.max(floor, Math.min(safeTarget, scaled));
}

/**
 * Reverses PNG scanline predictors (ISO 32000-1 Table 10, Predictor 10–15) commonly emitted by
 * Chrome/Skia, Word, and LibreOffice inside `/FlateDecode` image XObjects.
 */
export function unapplyPngPredictor(
  decoded: Uint8Array,
  width: number,
  height: number,
  components: 1 | 3,
): Uint8Array | null {
  const rowBytes = width * components;
  const stride = rowBytes + 1; // 1 filter-type byte per scanline
  if (decoded.byteLength < stride * height) {
    return null;
  }

  const out = new Uint8Array(rowBytes * height);
  const bpp = components;

  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  for (let row = 0; row < height; row++) {
    const srcRowStart = row * stride;
    const filterType = decoded[srcRowStart];
    const dstRowStart = row * rowBytes;
    const prevRowStart = (row - 1) * rowBytes;

    for (let x = 0; x < rowBytes; x++) {
      const raw = decoded[srcRowStart + 1 + x];
      const left = x >= bpp ? out[dstRowStart + x - bpp] : 0;
      const up = row > 0 ? out[prevRowStart + x] : 0;
      const upLeft = row > 0 && x >= bpp ? out[prevRowStart + x - bpp] : 0;

      let recon: number;
      switch (filterType) {
        case 0:
          recon = raw;
          break;
        case 1:
          recon = (raw + left) & 0xff;
          break;
        case 2:
          recon = (raw + up) & 0xff;
          break;
        case 3:
          recon = (raw + ((left + up) >> 1)) & 0xff;
          break;
        case 4:
          recon = (raw + paeth(left, up, upLeft)) & 0xff;
          break;
        default:
          return null;
      }
      out[dstRowStart + x] = recon;
    }
  }

  return out;
}

/**
 * Reads the JPEG SOF (Start of Frame) component count (1 = Grayscale, 3 = YCbCr/RGB, 4 = CMYK).
 * Used to ensure PDF `/ColorSpace` always matches the actual JPEG stream channels.
 */
export function detectJpegComponentCount(bytes: Uint8Array): number | null {
  if (bytes.byteLength < 10 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let pos = 2;
  while (pos + 1 < bytes.byteLength) {
    while (pos < bytes.byteLength && bytes[pos] === 0xff) {
      pos++;
    }
    if (pos >= bytes.byteLength) break;
    const marker = bytes[pos++];
    // EOI or SOS (entropy-coded data starts)
    if (marker === 0xd9 || marker === 0xda) break;
    // Standalone markers without length
    if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) continue;
    if (pos + 1 >= bytes.byteLength) break;
    const segLen = (bytes[pos] << 8) | bytes[pos + 1];
    if (segLen < 2 || pos + segLen > bytes.byteLength) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && segLen >= 8) {
      return bytes[pos + 7];
    }
    pos += segLen;
  }
  return null;
}

function readSingleFilterName(dict: PDFDict): string | null {
  const filterObj = dict.get(PDFName.of('Filter'));
  if (!filterObj) return null;
  if (filterObj instanceof PDFName) {
    return filterObj.decodeText();
  }
  if (filterObj instanceof PDFArray && filterObj.size() === 1) {
    const first = filterObj.lookup(0);
    if (first instanceof PDFName) {
      return first.decodeText();
    }
  }
  return null;
}

function readPositiveInt(dict: PDFDict, key: string): number {
  const val = dict.lookup(PDFName.of(key));
  if (val instanceof PDFNumber) {
    return Math.round(val.asNumber());
  }
  return 0;
}

function resolveFlateComponents(doc: PDFDocument, dict: PDFDict): 1 | 3 | null {
  const cs = dict.lookup(PDFName.of('ColorSpace'));
  if (cs instanceof PDFName) {
    const name = cs.decodeText();
    if (name === 'DeviceRGB') return 3;
    if (name === 'DeviceGray') return 1;
    return null;
  }
  if (cs instanceof PDFArray && cs.size() >= 2) {
    const csType = cs.lookup(0);
    if (csType instanceof PDFName && csType.decodeText() === 'ICCBased') {
      const profile = cs.lookup(1);
      if (profile instanceof PDFRawStream) {
        const n = readPositiveInt(profile.dict, 'N');
        if (n === 3) return 3;
        if (n === 1) return 1;
      }
    }
  }
  // Ignore CMYK / Indexed / Separation / DeviceN to prevent color distortion
  void doc;
  return null;
}

function readFlatePredictor(dict: PDFDict): number {
  const parms = dict.lookup(PDFName.of('DecodeParms'));
  if (parms instanceof PDFDict) {
    return readPositiveInt(parms, 'Predictor') || 1;
  }
  if (parms instanceof PDFArray && parms.size() === 1) {
    const first = parms.lookup(0);
    if (first instanceof PDFDict) {
      return readPositiveInt(first, 'Predictor') || 1;
    }
  }
  return 1;
}

/**
 * Inspects a PDFDocument's indirect objects and returns all safely recompressible embedded
 * raster Image XObjects (skipping stencil masks, SMask alpha channels, tiny icons, and exotic/CMYK streams).
 */
export function findRecompressibleImageCandidates(srcPdf: PDFDocument): {
  candidates: SmartImageCandidate[];
  totalImageCount: number;
  totalImageBytesAll: number;
} {
  const allObjects = srcPdf.context.enumerateIndirectObjects();

  // Pass 1: collect any object referenced as /SMask or /Mask so we NEVER convert an alpha mask to color JPEG
  const maskRefKeys = new Set<string>();
  for (const [, obj] of allObjects) {
    if (!(obj instanceof PDFRawStream)) continue;
    const subtype = obj.dict.lookup(PDFName.of('Subtype'));
    if (!(subtype instanceof PDFName) || subtype.decodeText() !== 'Image') continue;
    for (const maskKey of ['SMask', 'Mask']) {
      const rawMask = obj.dict.get(PDFName.of(maskKey));
      if (rawMask instanceof PDFRef) {
        maskRefKeys.add(rawMask.toString());
      }
    }
  }

  const candidates: SmartImageCandidate[] = [];
  let totalImageCount = 0;
  let totalImageBytesAll = 0;

  // Pass 2: collect safely recompressible JPEG & 8-bit RGB/Gray FlateDecode image streams
  for (const [ref, obj] of allObjects) {
    if (!(obj instanceof PDFRawStream)) continue;
    const subtype = obj.dict.lookup(PDFName.of('Subtype'));
    if (!(subtype instanceof PDFName) || subtype.decodeText() !== 'Image') continue;

    const origBytes = obj.getContents();
    totalImageBytesAll += origBytes.byteLength;

    const refKey = ref.toString();
    if (maskRefKeys.has(refKey)) continue;

    const imageMask = obj.dict.lookup(PDFName.of('ImageMask'));
    if (imageMask instanceof PDFBool && imageMask.asBoolean()) continue;

    totalImageCount++;

    const width = readPositiveInt(obj.dict, 'Width');
    const height = readPositiveInt(obj.dict, 'Height');
    if (width < MIN_RECOMPRESS_DIMENSION || height < MIN_RECOMPRESS_DIMENSION) continue;
    if (origBytes.byteLength < MIN_RECOMPRESS_BYTES) continue;

    const filter = readSingleFilterName(obj.dict);
    if (filter === 'DCTDecode') {
      // Skip CMYK JPEGs (4-component JPEG in PDF requires ColorTransform / CMYK awareness)
      const cs = obj.dict.lookup(PDFName.of('ColorSpace'));
      if (cs instanceof PDFName && cs.decodeText() === 'DeviceCMYK') continue;
      if (cs instanceof PDFArray && cs.size() >= 2) {
        const csType = cs.lookup(0);
        const profile = cs.lookup(1);
        if (
          csType instanceof PDFName &&
          csType.decodeText() === 'ICCBased' &&
          profile instanceof PDFRawStream &&
          readPositiveInt(profile.dict, 'N') === 4
        ) {
          continue;
        }
      }
      candidates.push({
        refKey,
        ref,
        stream: obj,
        width,
        height,
        origBytes,
        encoding: { kind: 'jpeg' },
      });
    } else if (filter === 'FlateDecode') {
      const bpc = readPositiveInt(obj.dict, 'BitsPerComponent') || 8;
      if (bpc !== 8) continue;
      const components = resolveFlateComponents(srcPdf, obj.dict);
      if (!components) continue;
      const predictor = readFlatePredictor(obj.dict);
      // Only allow standard raw (1) or PNG predictors (10..15); skip TIFF predictor 2
      if (predictor !== 1 && (predictor < 10 || predictor > 15)) continue;
      candidates.push({
        refKey,
        ref,
        stream: obj,
        width,
        height,
        origBytes,
        encoding: { kind: 'flate', components, predictor },
      });
    }
  }

  return { candidates, totalImageCount, totalImageBytesAll };
}

/**
 * Pure classifier that determines whether a PDF contains selectable vector text only,
 * selectable vector text with embedded raster photos, or scanned page images without a text layer.
 */
export function classifyPdfLayerDiagnostics(input: {
  pageCount: number;
  textCharsSampled: number;
  imageCount: number;
  recompressibleImageCount: number;
  totalImageBytes: number;
}): PdfLayerDiagnostics {
  const pageCount = Math.max(1, Math.round(input.pageCount));
  const hasSelectableText = input.textCharsSampled >= 25;
  const imageBytesKB = Math.round(Math.max(0, input.totalImageBytes) / 1024);

  let kind: PdfLayerDiagnostics['kind'] = 'vector_text';
  if (!hasSelectableText && input.imageCount > 0) {
    kind = 'scanned_image';
  } else if (input.recompressibleImageCount > 0 && input.totalImageBytes >= 80 * 1024) {
    kind = 'vector_with_photos';
  }

  return {
    kind,
    pageCount,
    hasSelectableText,
    imageCount: input.imageCount,
    recompressibleImageCount: input.recompressibleImageCount,
    imageBytesKB,
  };
}

/**
 * Suggests the optimal initial PDF processing mode based on actual inspected PDF layers
 * (rather than guessing solely from filename heuristics).
 */
export function recommendModeFromPdfDiagnostics(
  diag: PdfLayerDiagnostics,
  fileName: string,
  fileSizeBytes: number,
): { mode: ProcessingMode; bwScan: boolean } {
  const isScanLikeName = /img_|scan|скан|ответ|письмо|подпис|sign/i.test(fileName || '');
  if (diag.kind === 'vector_with_photos') {
    if (fileSizeBytes > 500 * 1024 || diag.imageBytesKB >= 350) {
      return { mode: 'smart_images', bwScan: false };
    }
    return { mode: 'vector', bwScan: false };
  }
  if (diag.kind === 'scanned_image') {
    if (fileSizeBytes > 400 * 1024 || diag.imageBytesKB >= 300) {
      return { mode: 'compress_all', bwScan: isScanLikeName || diag.pageCount >= 2 };
    }
    return { mode: 'vector', bwScan: false };
  }
  // Pure vector PDF without heavy embedded raster photos
  return { mode: 'vector', bwScan: false };
}

/**
 * Replaces ONLY embedded raster Image XObject streams inside `srcPdf` in-place while preserving
 * 100% of vector text, fonts, tables, vector borders, page layout, and clickable URI annotations.
 * An image is replaced ONLY when the re-encoded JPEG is strictly smaller than the original stream.
 */
export async function recompressPdfEmbeddedImages(
  srcPdf: PDFDocument,
  options: {
    targetWidth: number;
    pageCount: number;
    maxSamplePreviews?: number;
    reencodeImage: (
      candidate: SmartImageCandidate,
      effectiveMaxDim: number,
      wantPreview: boolean,
    ) => Promise<ReencodedImageResult | null>;
    onTick?: () => Promise<void>;
  },
): Promise<SmartImageRecompressStats> {
  const { targetWidth, pageCount, maxSamplePreviews = 3, reencodeImage, onTick } = options;
  const { candidates, totalImageBytesAll } = findRecompressibleImageCandidates(srcPdf);
  const effectiveMaxDim = computeSmartImageMaxDimension(targetWidth, candidates.length, pageCount);

  let recompressedCount = 0;
  let skippedCount = 0;
  let savedBytes = 0;
  const samplePreviews: Array<{ index: number; dataUrl: string }> = [];

  for (let i = 0; i < candidates.length; i++) {
    if (onTick) await onTick();
    const cand = candidates[i];
    const wantPreview = samplePreviews.length < maxSamplePreviews;

    let result: ReencodedImageResult | null = null;
    try {
      result = await reencodeImage(cand, effectiveMaxDim, wantPreview);
    } catch {
      skippedCount++;
      continue;
    }

    const use1BitFlate =
      Boolean(result?.flate1BitBytes && result.flate1BitBytes.byteLength > 0);
    const replacementBytes = use1BitFlate
      ? result!.flate1BitBytes!
      : result?.jpegBytes;

    if (!result || !replacementBytes || replacementBytes.byteLength === 0) {
      skippedCount++;
      continue;
    }

    // Never replace an embedded image if re-encoding did not actually save bytes
    if (replacementBytes.byteLength >= cand.origBytes.byteLength) {
      skippedCount++;
      continue;
    }

    const newDict = cand.stream.dict.clone(srcPdf.context);
    newDict.set(PDFName.of('Type'), PDFName.of('XObject'));
    newDict.set(PDFName.of('Subtype'), PDFName.of('Image'));
    newDict.set(PDFName.of('Width'), PDFNumber.of(result.width));
    newDict.set(PDFName.of('Height'), PDFNumber.of(result.height));

    if (use1BitFlate) {
      newDict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(1));
      newDict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceGray'));
      newDict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
    } else {
      const jpegComponents = detectJpegComponentCount(replacementBytes);
      const useDeviceGray =
        jpegComponents !== null ? jpegComponents === 1 : result.isGrayscale;
      newDict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
      newDict.set(
        PDFName.of('ColorSpace'),
        PDFName.of(useDeviceGray ? 'DeviceGray' : 'DeviceRGB'),
      );
      newDict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
    }

    newDict.set(PDFName.of('Length'), PDFNumber.of(replacementBytes.byteLength));
    // Remove stale decode/predictor parameters that belonged to the old stream format
    newDict.delete(PDFName.of('DecodeParms'));
    newDict.delete(PDFName.of('Decode'));
    newDict.delete(PDFName.of('ColorTransform'));

    const replacement = PDFRawStream.of(newDict, replacementBytes);
    srcPdf.context.assign(cand.ref, replacement);

    savedBytes += cand.origBytes.byteLength - replacementBytes.byteLength;
    recompressedCount++;

    if (wantPreview && result.previewDataUrl) {
      samplePreviews.push({ index: i + 1, dataUrl: result.previewDataUrl });
    }
  }

  return {
    candidateCount: candidates.length,
    recompressedCount,
    skippedCount,
    origImageBytes: totalImageBytesAll,
    finalImageBytes: Math.max(0, totalImageBytesAll - savedBytes),
    savedBytes,
    effectiveMaxDim,
    samplePreviews,
  };
}
