/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import {
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  TextRenderingMode,
  popGraphicsState,
  pushGraphicsState,
  setTextRenderingMode,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type { PageRotationDegrees, RedactionRect } from '../types/compiler';
import { normalizePageRotation } from './compilerLogic';

function sanitizeInvisibleLayerText(str: string): string {
  return String(str || '')
    .replace(/^\uFEFF/, '')
    .replace(/\t/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u00AD\u200B-\u200D]/g, '');
}

/**
 * Minimal structural shape of a `pdfjs-dist` `TextItem` so this module remains 100% pure,
 * DOM-free, and unit-testable without booting a PDF.js worker.
 */
export interface RawPdfJsTextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

/**
 * Visual top-left normalized `[0..1]` text run extracted from a PDF page after accounting
 * for both native PDF page rotation (via viewport transform) and user clockwise rotation (`srcRot`).
 */
export interface NormalizedPdfTextItem {
  text: string;
  /** Left edge in `[0..1]` visual page coordinates */
  x: number;
  /** Top edge in `[0..1]` visual page coordinates */
  y: number;
  /** Box width in `[0..1]` visual page coordinates */
  w: number;
  /** Box height in `[0..1]` visual page coordinates */
  h: number;
  /** Baseline Y coordinate in `[0..1]` from top of visual page */
  baselineY: number;
}

/**
 * Generous security bleed around every redaction box (in normalized page coordinates)
 * when pruning text items for the invisible searchable layer.
 * Ensures zero partial-glyph or kerning-edge PII leakage.
 */
export const REDACTION_TEXT_PRUNE_BLEED_X = 0.006;
export const REDACTION_TEXT_PRUNE_BLEED_Y = 0.004;

function multiplyAffine2D(m1: readonly number[], m2: readonly number[]): [number, number, number, number, number, number] {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

function rotateNormalizedPointCw(
  x: number,
  y: number,
  rotCw: PageRotationDegrees,
): { x: number; y: number } {
  switch (rotCw) {
    case 90:
      return { x: 1 - y, y: x };
    case 180:
      return { x: 1 - x, y: 1 - y };
    case 270:
      return { x: y, y: 1 - x };
    default:
      return { x, y };
  }
}

/**
 * Converts `pdfjs-dist` `page.getTextContent().items` into visual top-left normalized `[0..1]`
 * text bounding boxes matching the exact coordinate system of `RedactionRect` and the rotated
 * raster canvas (`rotateCanvasClockwise(rawCanvas, srcRot)`).
 */
export function extractNormalizedPdfTextItems(input: {
  items: readonly RawPdfJsTextItemLike[];
  viewportTransform: readonly number[];
  viewportWidth: number;
  viewportHeight: number;
  userRotationCw?: PageRotationDegrees;
}): NormalizedPdfTextItem[] {
  const vpW = Math.max(1, input.viewportWidth || 1);
  const vpH = Math.max(1, input.viewportHeight || 1);
  const vt = input.viewportTransform;
  if (!Array.isArray(vt) || vt.length < 6) return [];
  const rotCw = normalizePageRotation(input.userRotationCw);

  // Viewport scale magnitude (typically 1.0 when viewport is created with scale: 1.0)
  const vpScaleX = Math.hypot(vt[0], vt[1]) || 1;
  const result: NormalizedPdfTextItem[] = [];

  for (const item of input.items) {
    if (!item || typeof item.str !== 'string') continue;
    const text = item.str.replace(/\u0000/g, '').trim();
    if (!text) continue;
    if (!Array.isArray(item.transform) || item.transform.length < 6) continue;

    const tx = multiplyAffine2D(vt, item.transform);
    const originX = tx[4];
    const originY = tx[5];

    const glyphH = Math.max(
      2,
      Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || Math.abs(item.height || 0) * vpScaleX || 10,
    );
    const rawW =
      typeof item.width === 'number' && item.width > 0
        ? item.width * vpScaleX
        : Math.max(glyphH * 0.45, text.length * glyphH * 0.52);

    // Direction of baseline advance in viewport pixels
    const advLen = Math.hypot(tx[0], tx[1]);
    const ux = advLen > 1e-4 ? tx[0] / advLen : 1;
    const uy = advLen > 1e-4 ? tx[1] / advLen : 0;

    // Direction of ascender vector in viewport pixels (typically pointing UP, i.e. negative Y)
    const upLen = Math.hypot(tx[2], tx[3]);
    let ax = upLen > 1e-4 ? tx[2] / upLen : 0;
    let ay = upLen > 1e-4 ? tx[3] / upLen : -1;
    // In pdfjs viewport space, positive PDF Y maps to negative viewport Y, so `tx[3]` is already negative for upright text.
    // Guard degenerate zero vectors:
    if (Math.hypot(ax, ay) < 1e-4) {
      ax = 0;
      ay = -1;
    }

    const asc = glyphH * 0.92;
    const desc = glyphH * 0.24;

    // 4 visual corners in unrotated viewport pixels
    const c1x = originX + ax * asc;
    const c1y = originY + ay * asc;
    const c2x = originX + ux * rawW + ax * asc;
    const c2y = originY + uy * rawW + ay * asc;
    const c3x = originX - ax * desc;
    const c3y = originY - ay * desc;
    const c4x = originX + ux * rawW - ax * desc;
    const c4y = originY + uy * rawW - ay * desc;

    const corners = [
      rotateNormalizedPointCw(c1x / vpW, c1y / vpH, rotCw),
      rotateNormalizedPointCw(c2x / vpW, c2y / vpH, rotCw),
      rotateNormalizedPointCw(c3x / vpW, c3y / vpH, rotCw),
      rotateNormalizedPointCw(c4x / vpW, c4y / vpH, rotCw),
    ];

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of corners) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }

    // Drop completely out-of-page garbage items
    if (maxX <= 0 || maxY <= 0 || minX >= 1 || minY >= 1) continue;

    const clampedX1 = Math.max(0, Math.min(1, minX));
    const clampedY1 = Math.max(0, Math.min(1, minY));
    const clampedX2 = Math.max(0, Math.min(1, maxX));
    const clampedY2 = Math.max(0, Math.min(1, maxY));
    const w = clampedX2 - clampedX1;
    const h = clampedY2 - clampedY1;
    if (w <= 0.0002 || h <= 0.0002) continue;

    const basePt = rotateNormalizedPointCw(originX / vpW, originY / vpH, rotCw);
    const baselineY = Math.max(clampedY1, Math.min(clampedY2, basePt.y));

    result.push({
      text,
      x: clampedX1,
      y: clampedY1,
      w,
      h,
      baselineY,
    });
  }

  return result;
}

/**
 * Security-first filter: drops EVERY text item whose bounding box intersects or touches
 * any active redaction rectangle (expanded by a generous safety bleed).
 * Never attempts risky mid-string proportional slicing, guaranteeing ZERO partial-character PII leaks.
 */
export function filterTextItemsOutsideRedactions(
  items: readonly NormalizedPdfTextItem[],
  redactions: readonly RedactionRect[],
  bleedX = REDACTION_TEXT_PRUNE_BLEED_X,
  bleedY = REDACTION_TEXT_PRUNE_BLEED_Y,
): NormalizedPdfTextItem[] {
  if (!items || items.length === 0) return [];
  if (!redactions || redactions.length === 0) return [...items];

  const expanded = redactions.map((r) => ({
    x1: r.x - bleedX,
    y1: r.y - bleedY,
    x2: r.x + r.w + bleedX,
    y2: r.y + r.h + bleedY,
  }));

  const kept: NormalizedPdfTextItem[] = [];
  for (const item of items) {
    const ix1 = item.x;
    const iy1 = item.y;
    const ix2 = item.x + item.w;
    const iy2 = item.y + item.h;

    let overlaps = false;
    for (const r of expanded) {
      if (ix1 < r.x2 && ix2 > r.x1 && iy1 < r.y2 && iy2 > r.y1) {
        overlaps = true;
        break;
      }
    }
    if (!overlaps) {
      kept.push(item);
    }
  }
  return kept;
}

/**
 * Writes surviving (strictly non-redacted) text items as an invisible (`3 Tr`) Unicode text layer
 * aligned 1:1 over the redacted raster image on `page`, enabling `Ctrl+F` search and clean
 * copy-paste of surrounding text while keeping redacted PII 100% absent from both pixels and text.
 */
export function drawInvisibleTextLayerOnPage(params: {
  page: PDFPage;
  font: PDFFont;
  items: readonly NormalizedPdfTextItem[];
  drawRect: { x: number; y: number; width: number; height: number };
}): number {
  const { page, font, items, drawRect } = params;
  if (!items || items.length === 0 || drawRect.width <= 1 || drawRect.height <= 1) return 0;

  // Filter & sanitize upfront so we only emit graphics state operators if at least 1 valid run exists
  const prepared: Array<{
    safeText: string;
    pdfX: number;
    pdfY: number;
    fontSize: number;
    tzPercent: number;
  }> = [];

  for (const item of items) {
    let safeText = sanitizeInvisibleLayerText(item.text).trim();
    if (!safeText) continue;

    const boxW = item.w * drawRect.width;
    const boxH = item.h * drawRect.height;
    if (boxW < 1 || boxH < 2) continue;

    const fontSize = Math.max(4, Math.min(72, boxH * 0.84));
    let naturalWidth = 0;
    try {
      naturalWidth = font.widthOfTextAtSize(safeText, fontSize);
    } catch {
      safeText = safeText
        .replace(/[^\u0020-\u007E\u0400-\u04FF\u2010-\u2027\u2030-\u205E№₽→•]/g, ' ')
        .trim();
      if (!safeText) continue;
      try {
        naturalWidth = font.widthOfTextAtSize(safeText, fontSize);
      } catch {
        continue;
      }
    }
    if (!Number.isFinite(naturalWidth) || naturalWidth <= 0.1) continue;

    const rawTz = (boxW / naturalWidth) * 100;
    const tzPercent = Math.max(45, Math.min(220, Math.round(rawTz)));

    const pdfX = drawRect.x + item.x * drawRect.width;
    // Prefer baselineY when well inside the box; fall back to bottom-offset baseline for rotated items
    const baselineFrac =
      item.baselineY >= item.y + item.h * 0.35 && item.baselineY <= item.y + item.h
        ? item.baselineY
        : item.y + item.h * 0.82;
    const pdfY = drawRect.y + (1 - baselineFrac) * drawRect.height;

    prepared.push({ safeText, pdfX, pdfY, fontSize, tzPercent });
  }

  if (prepared.length === 0) return 0;

  page.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible));
  let drawn = 0;
  let lastTz = 100;
  for (const entry of prepared) {
    try {
      if (entry.tzPercent !== lastTz) {
        page.pushOperators(
          PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [
            PDFNumber.of(entry.tzPercent),
          ]),
        );
        lastTz = entry.tzPercent;
      }
      page.drawText(entry.safeText, {
        x: entry.pdfX,
        y: entry.pdfY,
        size: entry.fontSize,
        font,
      });
      drawn++;
    } catch {
      // Never abort PDF compilation if a single exotic glyph cannot be encoded by DejaVuSans
    }
  }
  page.pushOperators(popGraphicsState());
  return drawn;
}
