/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { RedactionRect, SectionItem, SourceItem } from '../types/compiler';

export const MIN_REDACTION_NORM_SIZE = 0.005;

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

/**
 * Normalizes a drag-drawn rectangle (which may have negative width/height if dragged upward/left)
 * into clamped [0..1] top-left coordinates. Returns null if the box is too tiny (<0.5%).
 */
export function normalizeRedactionRect(input: {
  id?: string;
  page: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}): RedactionRect | null {
  const page = Math.max(1, Math.floor(Number(input.page) || 1));
  const left = clamp01(Math.min(input.x1, input.x2));
  const right = clamp01(Math.max(input.x1, input.x2));
  const top = clamp01(Math.min(input.y1, input.y2));
  const bottom = clamp01(Math.max(input.y1, input.y2));
  const w = Number((right - left).toFixed(4));
  const h = Number((bottom - top).toFixed(4));
  if (w < MIN_REDACTION_NORM_SIZE || h < MIN_REDACTION_NORM_SIZE) {
    return null;
  }
  const cleanLabel =
    typeof input.label === 'string' && input.label.trim().length > 0
      ? input.label.trim().slice(0, 48)
      : undefined;
  return {
    id: input.id || `red-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    page,
    x: Number(left.toFixed(4)),
    y: Number(top.toFixed(4)),
    w,
    h,
    ...(cleanLabel ? { label: cleanLabel } : {}),
  };
}

/**
 * Sanitizes an imported array of RedactionRect items (from JSON or embedded APC1 template).
 */
export function normalizeRedactionList(raw: unknown): RedactionRect[] {
  if (!Array.isArray(raw)) return [];
  const result: RedactionRect[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const x = Number(rec.x);
    const y = Number(rec.y);
    const w = Number(rec.w);
    const h = Number(rec.h);
    const page = Number(rec.page ?? 1);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
      continue;
    }
    const normalized = normalizeRedactionRect({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `red-imp-${i + 1}`,
      page,
      x1: x,
      y1: y,
      x2: x + w,
      y2: y + h,
      label: typeof rec.label === 'string' ? rec.label : undefined,
    });
    if (normalized) result.push(normalized);
  }
  return result;
}

/**
 * Strips editor-only labels from redactions before embedding into a public PDF template
 * so no PII hint accidentally leaks via the label field.
 */
export function sanitizeRedactionsForPublicTemplate(
  redactions: RedactionRect[] | undefined,
): RedactionRect[] | undefined {
  if (!redactions || redactions.length === 0) return undefined;
  return redactions.map(({ id, page, x, y, w, h }) => ({
    id,
    page,
    x,
    y,
    w,
    h,
  }));
}

/**
 * Maps a normalized top-left RedactionRect to integer pixel bounds on a Canvas,
 * adding 1px safety bleed on each edge so anti-aliased glyphs around the border are fully covered.
 */
export function mapNormalizedRectToCanvasPixels(
  rect: Pick<RedactionRect, 'x' | 'y' | 'w' | 'h'>,
  canvasWidth: number,
  canvasHeight: number,
  bleedPx = 1,
): PixelRect {
  const cw = Math.max(1, Math.round(canvasWidth));
  const ch = Math.max(1, Math.round(canvasHeight));
  const rawX = Math.floor(clamp01(rect.x) * cw) - bleedPx;
  const rawY = Math.floor(clamp01(rect.y) * ch) - bleedPx;
  const rawRight = Math.ceil(clamp01(rect.x + rect.w) * cw) + bleedPx;
  const rawBottom = Math.ceil(clamp01(rect.y + rect.h) * ch) + bleedPx;

  const x = Math.max(0, rawX);
  const y = Math.max(0, rawY);
  const right = Math.min(cw, rawRight);
  const bottom = Math.min(ch, rawBottom);

  return {
    x,
    y,
    w: Math.max(0, right - x),
    h: Math.max(0, bottom - y),
  };
}

export function getRedactionsForPage(
  redactions: RedactionRect[] | undefined,
  pageNumber: number,
): RedactionRect[] {
  if (!redactions || redactions.length === 0) return [];
  return redactions.filter((r) => r.page === pageNumber);
}

export function countSourceRedactions(source: Pick<SourceItem, 'redactions'>): number {
  return Array.isArray(source.redactions) ? source.redactions.length : 0;
}

export function countTotalRedactions(sections: Array<Pick<SectionItem, 'sources' | 'excluded'>>): {
  totalBoxes: number;
  redactedSources: number;
  redactedPages: number;
} {
  let totalBoxes = 0;
  let redactedSources = 0;
  let redactedPages = 0;

  for (const sec of sections) {
    if (sec.excluded) continue;
    for (const src of sec.sources) {
      if (src.excluded) continue;
      const list = src.redactions;
      if (!list || list.length === 0) continue;
      totalBoxes += list.length;
      redactedSources += 1;
      const pageSet = new Set(list.map((r) => r.page));
      redactedPages += pageSet.size;
    }
  }

  return { totalBoxes, redactedSources, redactedPages };
}

/**
 * Deterministic signature string for cache invalidation when redactions change on a page.
 */
export function computeRedactionsSignature(redactions: RedactionRect[] | undefined): string {
  if (!redactions || redactions.length === 0) return '';
  return redactions
    .map((r) => `${r.page}:${r.x.toFixed(4)},${r.y.toFixed(4)},${r.w.toFixed(4)},${r.h.toFixed(4)}`)
    .sort()
    .join('|');
}
