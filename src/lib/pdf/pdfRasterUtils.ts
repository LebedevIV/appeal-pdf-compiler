/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../../i18n/locale';
import type {
  PageRotationDegrees,
  RedactionRect,
  RedactionStyle,
} from '../../types/compiler';
import { normalizePageRotation } from '../compilerLogic';
import {
  computeRedactionVisualSpec,
  mapNormalizedRectToCanvasPixels,
  type PixelRect,
} from '../pdfRedaction';
import {
  binarizeRgbaTo1Bit,
  deflateBytesForPdf,
  shouldPrefer1BitFlateOverJpeg,
} from '../bw1BitEncoder';
import {
  unapplyPngPredictor,
  type SmartImageCandidate,
} from '../pdfSmartImageRecompress';
import { decodeBase64ToUint8Array } from './pdfFonts';

export function applyBwScannerFilter(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    let v: number;
    if (lum > 202) v = 255;
    else if (lum < 75) v = Math.max(0, Math.round(lum * 0.6));
    else v = Math.round(((lum - 75) / (202 - 75)) * 255);
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);
}

interface CachedBw1BitEntry {
  deflatedBytes: Uint8Array | null;
  previewDataUrl: string | null;
  grayscaleCanvas: HTMLCanvasElement | null;
}

const bw1BitCanvasCache = new WeakMap<HTMLCanvasElement, CachedBw1BitEntry>();

export function makeGrayscaleCopy(source: HTMLCanvasElement): HTMLCanvasElement | null {
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0);
  applyBwScannerFilter(copy);
  return copy;
}

export async function getOrComputeBw1BitForCanvas(
  canvas: HTMLCanvasElement,
): Promise<CachedBw1BitEntry> {
  const existing = bw1BitCanvasCache.get(canvas);
  if (existing) return existing;

  let deflatedBytes: Uint8Array | null = null;
  let previewDataUrl: string | null = null;

  try {
    const ctx = canvas.getContext('2d');
    if (ctx && canvas.width > 0 && canvas.height > 0) {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const bin = binarizeRgbaTo1Bit(imgData.data, canvas.width, canvas.height);
      deflatedBytes = await deflateBytesForPdf(bin.packedBytes);
      if (deflatedBytes && deflatedBytes.byteLength > 0) {
        const previewCanvas = document.createElement('canvas');
        previewCanvas.width = canvas.width;
        previewCanvas.height = canvas.height;
        const pCtx = previewCanvas.getContext('2d');
        if (pCtx) {
          const pData = pCtx.createImageData(canvas.width, canvas.height);
          pData.data.set(bin.previewRgba);
          pCtx.putImageData(pData, 0, 0);
          previewDataUrl = previewCanvas.toDataURL('image/png');
        }
      }
    }
  } catch {
    deflatedBytes = null;
  }

  const entry: CachedBw1BitEntry = {
    deflatedBytes,
    previewDataUrl,
    grayscaleCanvas: null,
  };
  bw1BitCanvasCache.set(canvas, entry);
  return entry;
}

export function encodeCanvasToJpeg(
  canvas: HTMLCanvasElement,
  jpegQuality: number,
): { jpegBytes: Uint8Array; dataUrl: string } | null {
  const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  return {
    jpegBytes: decodeBase64ToUint8Array(dataUrl.slice(commaIdx + 1)),
    dataUrl,
  };
}

export async function encodeCanvasForPdf(
  canvas: HTMLCanvasElement,
  jpegQuality: number,
  bwScan: boolean,
): Promise<
  | {
      kind: 'flate_1bit';
      bytes: Uint8Array;
      previewDataUrl: string;
      width: number;
      height: number;
    }
  | {
      kind: 'jpeg';
      bytes: Uint8Array;
      previewDataUrl: string;
      width: number;
      height: number;
    }
  | null
> {
  if (!bwScan) {
    const jpg = encodeCanvasToJpeg(canvas, jpegQuality);
    if (!jpg) return null;
    return {
      kind: 'jpeg',
      bytes: jpg.jpegBytes,
      previewDataUrl: jpg.dataUrl,
      width: canvas.width,
      height: canvas.height,
    };
  }

  const bwEntry = await getOrComputeBw1BitForCanvas(canvas);
  if (!bwEntry.grayscaleCanvas) {
    bwEntry.grayscaleCanvas = makeGrayscaleCopy(canvas);
  }
  const grayCanvas = bwEntry.grayscaleCanvas || canvas;
  const grayJpg = encodeCanvasToJpeg(grayCanvas, jpegQuality);

  if (
    bwEntry.deflatedBytes &&
    bwEntry.deflatedBytes.byteLength > 0 &&
    shouldPrefer1BitFlateOverJpeg(
      bwEntry.deflatedBytes.byteLength,
      grayJpg?.jpegBytes.byteLength ?? 0,
    )
  ) {
    return {
      kind: 'flate_1bit',
      bytes: bwEntry.deflatedBytes,
      previewDataUrl: bwEntry.previewDataUrl || grayJpg?.dataUrl || '',
      width: canvas.width,
      height: canvas.height,
    };
  }

  if (!grayJpg) return null;
  return {
    kind: 'jpeg',
    bytes: grayJpg.jpegBytes,
    previewDataUrl: grayJpg.dataUrl,
    width: grayCanvas.width,
    height: grayCanvas.height,
  };
}

export async function inflatePdfFlateBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  const formats: Array<'deflate' | 'deflate-raw'> = ['deflate', 'deflate-raw'];
  for (const fmt of formats) {
    try {
      const ds = new DecompressionStream(fmt);
      const writer = ds.writable.getWriter();
      const copy = new Uint8Array(compressed.byteLength);
      copy.set(compressed);
      void writer.write(copy);
      void writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      if (buf.byteLength > 0) {
        return new Uint8Array(buf);
      }
    } catch {
      // Try next deflate format
    }
  }
  return null;
}

export async function decodeJpegBytesToDrawable(bytes: Uint8Array): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  close: () => void;
} | null> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'image/jpeg' });
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      return {
        width: bmp.width,
        height: bmp.height,
        draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
        close: () => bmp.close(),
      };
    } catch {
      // Fall back to HTMLImageElement
    }
  }
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        close: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export async function renderSmartImageCandidateToCanvas(
  candidate: SmartImageCandidate,
  effectiveMaxDim: number,
  bwScan: boolean,
): Promise<HTMLCanvasElement | null> {
  if (candidate.encoding.kind === 'jpeg') {
    const drawable = await decodeJpegBytesToDrawable(candidate.origBytes);
    if (!drawable || drawable.width <= 0 || drawable.height <= 0) return null;
    try {
      const maxSide = Math.max(drawable.width, drawable.height);
      const scale = maxSide > effectiveMaxDim ? effectiveMaxDim / maxSide : 1;
      const outW = Math.max(1, Math.round(drawable.width * scale));
      const outH = Math.max(1, Math.round(drawable.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      drawable.draw(ctx, outW, outH);
      return canvas;
    } finally {
      drawable.close();
    }
  }

  const { components, predictor } = candidate.encoding;
  const inflated = await inflatePdfFlateBytes(candidate.origBytes);
  if (!inflated) return null;

  let pixelBytes: Uint8Array | null = inflated;
  if (predictor >= 10) {
    pixelBytes = unapplyPngPredictor(inflated, candidate.width, candidate.height, components);
    if (!pixelBytes) return null;
  }

  const expectedBytes = candidate.width * candidate.height * components;
  if (pixelBytes.byteLength < expectedBytes) return null;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = candidate.width;
  srcCanvas.height = candidate.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return null;

  const imgData = srcCtx.createImageData(candidate.width, candidate.height);
  const dst = imgData.data;
  const pixelCount = candidate.width * candidate.height;
  if (components === 3) {
    for (let i = 0, s = 0, d = 0; i < pixelCount; i++, s += 3, d += 4) {
      dst[d] = pixelBytes[s];
      dst[d + 1] = pixelBytes[s + 1];
      dst[d + 2] = pixelBytes[s + 2];
      dst[d + 3] = 255;
    }
  } else {
    for (let i = 0, d = 0; i < pixelCount; i++, d += 4) {
      const v = pixelBytes[i];
      dst[d] = v;
      dst[d + 1] = v;
      dst[d + 2] = v;
      dst[d + 3] = 255;
    }
  }
  srcCtx.putImageData(imgData, 0, 0);

  const maxSide = Math.max(candidate.width, candidate.height);
  const scale = maxSide > effectiveMaxDim ? effectiveMaxDim / maxSide : 1;
  let outCanvas = srcCanvas;
  if (scale < 0.999) {
    const outW = Math.max(1, Math.round(candidate.width * scale));
    const outH = Math.max(1, Math.round(candidate.height * scale));
    const resized = document.createElement('canvas');
    resized.width = outW;
    resized.height = outH;
    const rCtx = resized.getContext('2d');
    if (!rCtx) return null;
    rCtx.fillStyle = '#ffffff';
    rCtx.fillRect(0, 0, outW, outH);
    rCtx.imageSmoothingEnabled = true;
    rCtx.imageSmoothingQuality = 'high';
    rCtx.drawImage(srcCanvas, 0, 0, outW, outH);
    outCanvas = resized;
  }

  void bwScan;
  return outCanvas;
}

export async function renderDataUrlImageToCanvas(
  dataUrl: string,
  maxDim: number,
  bwScan: boolean,
): Promise<HTMLCanvasElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const origW = img.naturalWidth || img.width;
      const origH = img.naturalHeight || img.height;
      if (origW <= 0 || origH <= 0) {
        resolve(null);
        return;
      }
      const maxSide = Math.max(origW, origH);
      const scale = maxSide > maxDim ? maxDim / maxSide : 1;
      const outW = Math.max(1, Math.round(origW * scale));
      const outH = Math.max(1, Math.round(origH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, outW, outH);
      void bwScan;
      resolve(canvas);
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    const objUrl = URL.createObjectURL(file);
    im.onload = () => {
      URL.revokeObjectURL(objUrl);
      res(im);
    };
    im.onerror = (err) => {
      URL.revokeObjectURL(objUrl);
      rej(err);
    };
    im.src = objUrl;
  });
}

export function rotateCanvasClockwise(
  srcCanvas: HTMLCanvasElement,
  rotCw: PageRotationDegrees,
): HTMLCanvasElement {
  const rot = normalizePageRotation(rotCw);
  if (rot === 0) return srcCanvas;
  const swap = rot === 90 || rot === 270;
  const out = document.createElement('canvas');
  out.width = swap ? srcCanvas.height : srcCanvas.width;
  out.height = swap ? srcCanvas.width : srcCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return srcCanvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
  return out;
}

/**
 * Draws a single 100%-opaque redaction box (graphite + PII stamp, light framed + PII stamp,
 * or classic solid black) onto a 2D canvas context. Used identically by both the live visual
 * editor preview and final PDF raster burn-in so what the user sees is exactly what compiles.
 */
export function drawRedactionBoxOnCanvas(
  ctx: CanvasRenderingContext2D,
  px: PixelRect,
  options?: {
    style?: RedactionStyle;
    scope?: RedactionRect['scope'];
    locale?: AppLocale;
    bw1BitMode?: boolean;
  },
): void {
  if (px.w <= 0 || px.h <= 0) return;
  const spec = computeRedactionVisualSpec({
    style: options?.style,
    scope: options?.scope,
    widthPx: px.w,
    heightPx: px.h,
    locale: options?.locale,
    bw1BitMode: options?.bw1BitMode,
  });

  ctx.save();
  // 100% opaque fill physically destroys all underlying pixels
  ctx.globalAlpha = 1;
  ctx.fillStyle = spec.fillColor;
  ctx.fillRect(px.x, px.y, px.w, px.h);

  if (spec.borderColor && spec.borderWidthPx > 0) {
    const bw = spec.borderWidthPx;
    ctx.strokeStyle = spec.borderColor;
    ctx.lineWidth = bw;
    ctx.strokeRect(
      px.x + bw / 2,
      px.y + bw / 2,
      Math.max(0, px.w - bw),
      Math.max(0, px.h - bw),
    );
  }

  if (spec.stampText && spec.textColor && spec.fontSizePx > 0) {
    ctx.beginPath();
    ctx.rect(px.x + 1, px.y + 1, Math.max(0, px.w - 2), Math.max(0, px.h - 2));
    ctx.clip();
    ctx.fillStyle = spec.textColor;
    ctx.font = `700 ${spec.fontSizePx}px "DejaVu Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      spec.stampText,
      px.x + px.w / 2,
      px.y + px.h / 2 + 0.5,
      Math.max(4, px.w - 8),
    );
  }
  ctx.restore();
}

/**
 * Clones a canvas and permanently burns 100%-opaque redaction boxes (graphite + PII stamp,
 * light framed + PII stamp, or solid black) onto the pixel buffer.
 * Never mutates the original cached canvas so Official agency builds remain untouched when boxes are public-only.
 */
export function cloneCanvasWithRedactions(
  srcCanvas: HTMLCanvasElement,
  redactions: RedactionRect[],
  options?: {
    style?: RedactionStyle;
    locale?: AppLocale;
    bw1BitMode?: boolean;
  },
): HTMLCanvasElement {
  if (!redactions || redactions.length === 0) return srcCanvas;
  const out = document.createElement('canvas');
  out.width = srcCanvas.width;
  out.height = srcCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return srcCanvas;
  ctx.drawImage(srcCanvas, 0, 0);
  for (const rect of redactions) {
    const px = mapNormalizedRectToCanvasPixels(rect, out.width, out.height, 1);
    drawRedactionBoxOnCanvas(ctx, px, {
      style: options?.style,
      scope: rect.scope,
      locale: options?.locale,
      bw1BitMode: options?.bw1BitMode,
    });
  }
  return out;
}


