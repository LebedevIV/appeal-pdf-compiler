/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type {
  BuildAudience,
  PiiEntityCategory,
  RedactionOrigin,
  RedactionRect,
  RedactionReviewStatus,
  RedactionScope,
  RedactionStyle,
  SectionItem,
  SourceItem,
} from '../types/compiler';
import type { AppLocale } from '../i18n/locale';
import { computeEffective1BitWidth } from './bw1BitEncoder';

export const MIN_REDACTION_NORM_SIZE = 0.005;
export const DEFAULT_REDACTION_STYLE: RedactionStyle = 'graphite_pii';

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

export function normalizeRedactionScope(raw: unknown): RedactionScope {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'all_builds' || clean === 'all' || clean === 'official_and_public') {
      return 'all_builds';
    }
  }
  return 'public_only';
}

export function normalizeRedactionStyle(raw: unknown): RedactionStyle {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'solid_black' || clean === 'black' || clean === 'classic_black') {
      return 'solid_black';
    }
    if (
      clean === 'light_framed_pii' ||
      clean === 'light_gray' ||
      clean === 'light_framed' ||
      clean === 'light'
    ) {
      return 'light_framed_pii';
    }
    if (clean === 'graphite_pii' || clean === 'graphite' || clean === 'gray_pii') {
      return 'graphite_pii';
    }
  }
  return DEFAULT_REDACTION_STYLE;
}

export interface RedactionVisualSpec {
  style: RedactionStyle;
  fillColor: string;
  borderColor: string | null;
  borderWidthPx: number;
  textColor: string | null;
  stampText: string | null;
  fontSizePx: number;
}

/**
 * Computes deterministic, high-legibility visual burn-in parameters (opaque fill color,
 * optional crisp frame, and adaptive localized PII/REDACTED stamp) for a redaction box.
 * Ensures zero text overflow on tiny boxes and clean contrast in 1-bit B&W Flate scans.
 */
export function computeRedactionVisualSpec(input: {
  style?: unknown;
  scope?: unknown;
  widthPx: number;
  heightPx: number;
  locale?: AppLocale;
  bw1BitMode?: boolean;
}): RedactionVisualSpec {
  const style = normalizeRedactionStyle(input.style);
  const w = Math.max(0, Math.round(input.widthPx || 0));
  const h = Math.max(0, Math.round(input.heightPx || 0));
  const bw = Boolean(input.bw1BitMode);

  if (style === 'solid_black') {
    return {
      style,
      fillColor: '#000000',
      borderColor: null,
      borderWidthPx: 0,
      textColor: null,
      stampText: null,
      fontSizePx: 0,
    };
  }

  const isEn = input.locale === 'en';
  const isAllBuilds = normalizeRedactionScope(input.scope) === 'all_builds';
  const fullLabel = isEn
    ? isAllBuilds
      ? 'REDACTED'
      : 'PII REDACTED'
    : isAllBuilds
      ? 'СКРЫТО'
      : 'ПДн скрыты';
  const shortLabel = isEn ? (isAllBuilds ? 'HIDDEN' : 'PII') : isAllBuilds ? 'СКРЫТО' : 'ПДн';

  let stampText: string | null = null;
  let fontSizePx = 0;

  if (h >= 14 && w >= 26) {
    const targetFont = Math.max(9, Math.min(54, Math.floor(h * 0.44)));
    const fullNeededW = fullLabel.length * targetFont * 0.64 + 14;
    const shortNeededW = shortLabel.length * targetFont * 0.64 + 8;

    if (w >= fullNeededW) {
      stampText = fullLabel;
      fontSizePx = targetFont;
    } else if (w >= shortNeededW) {
      stampText = shortLabel;
      fontSizePx = targetFont;
    } else {
      const fitted = Math.floor((w - 6) / Math.max(1, shortLabel.length * 0.66));
      if (fitted >= 8) {
        stampText = shortLabel;
        fontSizePx = Math.min(targetFont, fitted);
      }
    }
  }

  if (style === 'light_framed_pii') {
    if (bw) {
      return {
        style,
        fillColor: '#ffffff',
        borderColor: '#000000',
        borderWidthPx: Math.max(2, Math.min(4, Math.round(Math.min(w, h) * 0.03) || 2)),
        textColor: '#000000',
        stampText,
        fontSizePx,
      };
    }
    return {
      style,
      fillColor: '#e2e8f0',
      borderColor: '#64748b',
      borderWidthPx: Math.max(1.5, Math.min(3.5, Math.round(Math.min(w, h) * 0.03) || 2)),
      textColor: '#1e293b',
      stampText,
      fontSizePx,
    };
  }

  // Default: 'graphite_pii' — calm slate-gray in JPEG, crisp pure black + white knockout in 1-bit B&W
  if (bw) {
    return {
      style,
      fillColor: '#000000',
      borderColor: null,
      borderWidthPx: 0,
      textColor: '#ffffff',
      stampText,
      fontSizePx,
    };
  }
  return {
    style,
    fillColor: '#475569',
    borderColor: '#334155',
    borderWidthPx: Math.max(1, Math.min(2, Math.round(Math.min(w, h) * 0.025) || 1)),
    textColor: '#f8fafc',
    stampText,
    fontSizePx,
  };
}

/**
 * Returns true if a redaction box must be irreversibly burned into pixels for the given build audience.
 * - `public_no_pii` ALWAYS burns both `public_only` and `all_builds` boxes.
 * - `official` burns ONLY boxes explicitly marked `scope: 'all_builds'`.
 */
export function isRedactionActiveForAudience(
  rect: Pick<RedactionRect, 'scope'>,
  audience: BuildAudience,
): boolean {
  if (audience === 'public_no_pii') return true;
  return normalizeRedactionScope(rect.scope) === 'all_builds';
}

export function normalizeRedactionOrigin(raw: unknown): RedactionOrigin {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'ai_suggested' || clean === 'ai' || clean === 'auto') {
      return 'ai_suggested';
    }
  }
  return 'manual';
}

export function normalizeRedactionReviewStatus(raw: unknown): RedactionReviewStatus | undefined {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'pending') return 'pending';
    if (clean === 'approved' || clean === 'confirmed') return 'approved';
  }
  return undefined;
}

export function normalizePiiCategory(raw: unknown): PiiEntityCategory | undefined {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (
      clean === 'email' ||
      clean === 'phone' ||
      clean === 'address' ||
      clean === 'id_number' ||
      clean === 'person_name' ||
      clean === 'other'
    ) {
      return clean;
    }
  }
  return undefined;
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
  scope?: unknown;
  label?: string;
  origin?: unknown;
  reviewStatus?: unknown;
  category?: unknown;
  reason?: string;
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
  const scope = normalizeRedactionScope(input.scope);
  const cleanLabel =
    typeof input.label === 'string' && input.label.trim().length > 0
      ? input.label.trim().slice(0, 48)
      : undefined;
  const origin = normalizeRedactionOrigin(input.origin);
  const reviewStatus = normalizeRedactionReviewStatus(input.reviewStatus);
  const category = normalizePiiCategory(input.category);
  const cleanReason =
    typeof input.reason === 'string' && input.reason.trim().length > 0
      ? input.reason.trim().slice(0, 96)
      : undefined;
  return {
    id: input.id || `red-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    page,
    x: Number(left.toFixed(4)),
    y: Number(top.toFixed(4)),
    w,
    h,
    ...(scope === 'all_builds' ? { scope: 'all_builds' } : {}),
    ...(cleanLabel ? { label: cleanLabel } : {}),
    ...(origin === 'ai_suggested' ? { origin: 'ai_suggested' } : {}),
    ...(reviewStatus ? { reviewStatus } : {}),
    ...(category ? { category } : {}),
    ...(cleanReason ? { reason: cleanReason } : {}),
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
      scope: rec.scope,
      label: typeof rec.label === 'string' ? rec.label : undefined,
      origin: rec.origin,
      reviewStatus: rec.reviewStatus,
      category: rec.category,
      reason: typeof rec.reason === 'string' ? rec.reason : undefined,
    });
    if (normalized) result.push(normalized);
  }
  return result;
}

/**
 * Strips editor-only labels from redactions before embedding into a public PDF template
 * so no PII hint accidentally leaks via the label field, while preserving coordinates & scope.
 */
export function sanitizeRedactionsForPublicTemplate(
  redactions: RedactionRect[] | undefined,
): RedactionRect[] | undefined {
  if (!redactions || redactions.length === 0) return undefined;
  return redactions.map(({ id, page, x, y, w, h, scope }) => ({
    id,
    page,
    x,
    y,
    w,
    h,
    ...(normalizeRedactionScope(scope) === 'all_builds' ? { scope: 'all_builds' } : {}),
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

/**
 * Returns redaction boxes on `pageNumber`.
 * When `audience` is provided, filters to boxes active for that build audience.
 * When `audience` is omitted (e.g. in the visual editor), returns all boxes on `pageNumber`.
 */
export function getRedactionsForPage(
  redactions: RedactionRect[] | undefined,
  pageNumber: number,
  audience?: BuildAudience,
): RedactionRect[] {
  if (!redactions || redactions.length === 0) return [];
  return redactions.filter(
    (r) => r.page === pageNumber && (!audience || isRedactionActiveForAudience(r, audience)),
  );
}

/**
 * Returns the set of 1-based page numbers carrying at least one redaction box
 * active for the specified build audience.
 */
export function getRedactedPagesForAudience(
  redactions: RedactionRect[] | undefined,
  audience: BuildAudience,
): Set<number> {
  const pages = new Set<number>();
  if (!redactions || redactions.length === 0) return pages;
  for (const r of redactions) {
    if (isRedactionActiveForAudience(r, audience)) {
      pages.add(r.page);
    }
  }
  return pages;
}

export function countRedactionsByScope(redactions: RedactionRect[] | undefined): {
  total: number;
  publicOnly: number;
  allBuilds: number;
} {
  if (!redactions || redactions.length === 0) {
    return { total: 0, publicOnly: 0, allBuilds: 0 };
  }
  let allBuilds = 0;
  for (const r of redactions) {
    if (normalizeRedactionScope(r.scope) === 'all_builds') {
      allBuilds += 1;
    }
  }
  return {
    total: redactions.length,
    publicOnly: redactions.length - allBuilds,
    allBuilds,
  };
}

/**
 * Returns a new list with every redaction box updated to `scope`.
 * Keeps `public_only` compact by omitting the optional `scope` field.
 */
export function applyScopeToRedactionList(
  redactions: RedactionRect[],
  scope: RedactionScope,
): RedactionRect[] {
  return redactions.map((r) => {
    if (scope === 'all_builds') {
      return { ...r, scope: 'all_builds' };
    }
    const copy = { ...r };
    delete copy.scope;
    return copy;
  });
}

/**
 * Summarizes whether all boxes on a source share a single scope (`public_only` or `all_builds`),
 * are mixed (`mixed`), or fall back to `fallbackScope` when no boxes exist yet.
 */
export function getUniformRedactionScope(
  redactions: RedactionRect[] | undefined,
  fallbackScope: RedactionScope,
): RedactionScope | 'mixed' {
  const counts = countRedactionsByScope(redactions);
  if (counts.total === 0) return fallbackScope;
  if (counts.allBuilds === counts.total) return 'all_builds';
  if (counts.publicOnly === counts.total) return 'public_only';
  return 'mixed';
}

export function countSourceRedactions(source: Pick<SourceItem, 'redactions'>): number {
  return Array.isArray(source.redactions) ? source.redactions.length : 0;
}

export function countTotalRedactions(
  sections: Array<Pick<SectionItem, 'sources' | 'excluded'>>,
  audience?: BuildAudience,
): {
  totalBoxes: number;
  allBuildsBoxes: number;
  publicOnlyBoxes: number;
  redactedSources: number;
  redactedPages: number;
} {
  let totalBoxes = 0;
  let allBuildsBoxes = 0;
  let publicOnlyBoxes = 0;
  let redactedSources = 0;
  let redactedPages = 0;

  for (const sec of sections) {
    if (sec.excluded) continue;
    for (const src of sec.sources) {
      if (src.excluded) continue;
      const rawList = src.redactions;
      if (!rawList || rawList.length === 0) continue;
      const list = audience
        ? rawList.filter((r) => isRedactionActiveForAudience(r, audience))
        : rawList;
      if (list.length === 0) continue;
      const byScope = countRedactionsByScope(list);
      totalBoxes += byScope.total;
      allBuildsBoxes += byScope.allBuilds;
      publicOnlyBoxes += byScope.publicOnly;
      redactedSources += 1;
      const pageSet = new Set(list.map((r) => r.page));
      redactedPages += pageSet.size;
    }
  }

  return { totalBoxes, allBuildsBoxes, publicOnlyBoxes, redactedSources, redactedPages };
}

/**
 * Deterministic signature string for cache invalidation when redactions or scopes change on a page.
 */
export function computeRedactionsSignature(redactions: RedactionRect[] | undefined): string {
  if (!redactions || redactions.length === 0) return '';
  return redactions
    .map(
      (r) =>
        `${r.page}:${normalizeRedactionScope(r.scope)}:${r.x.toFixed(4)},${r.y.toFixed(4)},${r.w.toFixed(4)},${r.h.toFixed(4)}`,
    )
    .sort()
    .join('|');
}

/**
 * Builds a clean, filesystem-safe filename for a standalone single-file redacted PDF export
 * (e.g., for safe upload to cloud mirrors without exposing the unredacted original).
 */
export function formatRedactedStandaloneFileName(
  originalFileName: string,
  locale: AppLocale = 'en',
): string {
  const trimmed = (originalFileName || '').trim();
  const baseName = trimmed.replace(/^.*[\\/]/, '');
  const withoutExt = baseName.replace(/\.[^./\\]{1,10}$/, '');
  const cleanStem = withoutExt
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  const fallback = locale === 'ru' ? 'document' : 'document';
  const suffix = locale === 'ru' ? '_BEZ_PDN' : '_REDACTED';
  const stem = cleanStem || fallback;
  // Avoid duplicating suffix if the file was already named with it
  if (stem.toUpperCase().endsWith(suffix)) {
    return `${stem}.pdf`;
  }
  return `${stem}${suffix}.pdf`;
}

export const REDACTION_ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4] as const;
export const MIN_REDACTION_ZOOM = 0.5;
export const MAX_REDACTION_ZOOM = 4.0;

export type RedactionZoomMode = 'fit' | 'custom';

/**
 * Clamps a redaction preview zoom multiplier safely to [0.5 .. 4.0],
 * rounded to 2 decimal places.
 */
export function clampRedactionZoom(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 1;
  const clamped = Math.max(MIN_REDACTION_ZOOM, Math.min(MAX_REDACTION_ZOOM, zoom));
  return Math.round(clamped * 100) / 100;
}

/**
 * Steps the current zoom level up or down along the discrete REDACTION_ZOOM_STEPS ladder.
 */
export function stepRedactionZoom(currentZoom: number, direction: 'in' | 'out'): number {
  const safe = clampRedactionZoom(currentZoom);
  const eps = 0.015;
  if (direction === 'in') {
    for (const step of REDACTION_ZOOM_STEPS) {
      if (step > safe + eps) return step;
    }
    return MAX_REDACTION_ZOOM;
  }
  for (let i = REDACTION_ZOOM_STEPS.length - 1; i >= 0; i--) {
    const step = REDACTION_ZOOM_STEPS[i];
    if (step < safe - eps) return step;
  }
  return MIN_REDACTION_ZOOM;
}

export interface RedactionDisplayDimensions {
  fitWidth: number;
  fitHeight: number;
  displayWidth: number;
  displayHeight: number;
  /** Effective display zoom relative to Fit (100 = fits viewport cleanly). */
  percent: number;
}

/**
 * Computes deterministic CSS display width & height for the redaction canvas
 * given its backing pixel size, available viewport box, and zoom state.
 * `zoomScale = 1` corresponds cleanly to fitting the full page inside the viewport,
 * so zooming to 150% / 200% / 300% / 400% always magnifies predictably from Fit.
 */
export function computeRedactionDisplayDimensions(input: {
  naturalWidth: number;
  naturalHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  zoomMode: RedactionZoomMode;
  zoomScale: number;
  paddingPx?: number;
}): RedactionDisplayDimensions {
  const natW = Math.max(1, Math.round(input.naturalWidth || 1));
  const natH = Math.max(1, Math.round(input.naturalHeight || 1));
  const pad = Math.max(0, Math.round(input.paddingPx ?? 32));
  const availW = Math.max(180, Math.round((input.viewportWidth || 720) - pad));
  const availH = Math.max(220, Math.round((input.viewportHeight || 560) - pad));

  const fitScale = Math.min(availW / natW, availH / natH);
  const fitWidth = Math.max(1, Math.round(natW * fitScale));
  const fitHeight = Math.max(1, Math.round(natH * fitScale));

  const effectiveZoom = input.zoomMode === 'fit' ? 1 : clampRedactionZoom(input.zoomScale);
  return {
    fitWidth,
    fitHeight,
    displayWidth: Math.max(1, Math.round(fitWidth * effectiveZoom)),
    displayHeight: Math.max(1, Math.round(fitHeight * effectiveZoom)),
    percent: Math.round(effectiveZoom * 100),
  };
}

export interface RedactedPageQualityFloor {
  renderWidth: number;
  jpegQuality: number;
}

/**
 * Computes protected raster resolution & JPEG quality floors for pages that carry active
 * visual PII redactions so surrounding fine text remains sharp and legible even under
 * strict 2 MB / 5 MB portal compression.
 *
 * - 1-bit B&W Flate (`bw1BitMode = true`): delegates to `computeEffective1BitWidth` (~2100 px normally)
 *   because 1-bit Flate encodes crisp high-DPI text at ~40–75 KB/page.
 * - Document PDF (`vector` / `smart_images` / `hybrid_p1_vector`) forced into raster ONLY because
 *   of visual redaction boxes: enforces `>= 1850 px` and `jpegQuality >= 0.74` normally,
 *   gently scaling down to `1350..1800 px` & `0.62` only under extreme Auto-Fit (`targetWidth < 1000`).
 * - Color/grayscale scan or photo with redactions: enforces `>= 1550 px` and `>= 0.64` when `targetWidth >= 1000`.
 */
export function computeRedactedPageQualityFloor(input: {
  targetWidth: number;
  jpegQuality: number;
  bw1BitMode: boolean;
  uncompressedMode: boolean;
  isDocumentPdf: boolean;
}): RedactedPageQualityFloor {
  const safeW = Number.isFinite(input.targetWidth) && input.targetWidth > 0 ? Math.round(input.targetWidth) : 1375;
  const safeQ = Number.isFinite(input.jpegQuality) ? Math.max(0.2, Math.min(0.98, input.jpegQuality)) : 0.48;

  if (input.uncompressedMode) {
    return {
      renderWidth: input.bw1BitMode
        ? computeEffective1BitWidth(safeW, true)
        : Math.max(2100, Math.min(2800, safeW)),
      jpegQuality: Math.max(0.92, safeQ),
    };
  }

  if (input.bw1BitMode) {
    return {
      renderWidth: computeEffective1BitWidth(safeW, false),
      jpegQuality: safeQ,
    };
  }

  if (input.isDocumentPdf) {
    if (safeW >= 1000) {
      return {
        renderWidth: Math.min(2400, Math.max(1850, safeW)),
        jpegQuality: Math.max(0.74, safeQ),
      };
    }
    const clamped = Math.max(480, safeW);
    const t = (clamped - 480) / (1000 - 480);
    return {
      renderWidth: Math.round(1350 + t * 450),
      jpegQuality: Math.max(0.62, safeQ),
    };
  }

  if (safeW >= 1000) {
    return {
      renderWidth: Math.min(2400, Math.max(1550, safeW)),
      jpegQuality: Math.max(0.64, safeQ),
    };
  }
  const clamped = Math.max(480, safeW);
  const t = (clamped - 480) / (1000 - 480);
  return {
    renderWidth: Math.round(1150 + t * 350),
    jpegQuality: Math.max(0.54, safeQ),
  };
}

/**
 * Deterministic signature of which pages have active redactions for cache invalidation
 * in `ensureSourcePrepared` (ensures toggling redactions or switching buildAudience
 * triggers a fresh high-DPI render and text-layer extraction).
 */
export function computeRedactedPagesSignature(redactedPages: ReadonlySet<number>): string {
  if (!redactedPages || redactedPages.size === 0) return '';
  return Array.from(redactedPages)
    .sort((a, b) => a - b)
    .join(',');
}

export type RedactionHandleKind = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface RedactionHitResult {
  rectId: string;
  handle: RedactionHandleKind;
}

/**
 * Hit-tests a normalized `[0..1]` pointer coordinate against redaction boxes on the current page.
 * Prioritizes resize handles on the currently selected box first, then topmost box interiors.
 */
export function hitTestRedactionBoxes(
  pt: { x: number; y: number },
  rects: readonly RedactionRect[],
  selectedRectId: string | null,
  handleRadiusX = 0.012,
  handleRadiusY = 0.009,
): RedactionHitResult | null {
  if (!rects || rects.length === 0) return null;

  const checkHandles = (r: RedactionRect): RedactionHandleKind | null => {
    const x1 = r.x;
    const y1 = r.y;
    const x2 = r.x + r.w;
    const y2 = r.y + r.h;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;

    const corners: Array<{ kind: RedactionHandleKind; hx: number; hy: number }> = [
      { kind: 'nw', hx: x1, hy: y1 },
      { kind: 'ne', hx: x2, hy: y1 },
      { kind: 'se', hx: x2, hy: y2 },
      { kind: 'sw', hx: x1, hy: y2 },
      { kind: 'n', hx: mx, hy: y1 },
      { kind: 's', hx: mx, hy: y2 },
      { kind: 'w', hx: x1, hy: my },
      { kind: 'e', hx: x2, hy: my },
    ];
    for (const c of corners) {
      if (Math.abs(pt.x - c.hx) <= handleRadiusX && Math.abs(pt.y - c.hy) <= handleRadiusY) {
        return c.kind;
      }
    }
    return null;
  };

  if (selectedRectId) {
    const sel = rects.find((r) => r.id === selectedRectId);
    if (sel) {
      const h = checkHandles(sel);
      if (h) return { rectId: sel.id, handle: h };
    }
  }

  // Check topmost boxes first (reverse render order)
  for (let i = rects.length - 1; i >= 0; i--) {
    const r = rects[i];
    const h = checkHandles(r);
    if (h) return { rectId: r.id, handle: h };
    if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
      return { rectId: r.id, handle: 'move' };
    }
  }
  return null;
}

/**
 * Pure move/resize transform for an existing `RedactionRect` given a normalized delta `(dx, dy)`.
 * Keeps coordinates strictly within `[0..1]` and enforces `MIN_REDACTION_NORM_SIZE`.
 */
export function applyRedactionRectTransform(
  orig: RedactionRect,
  handle: RedactionHandleKind,
  dx: number,
  dy: number,
): RedactionRect {
  const minSize = MIN_REDACTION_NORM_SIZE;
  let x1 = orig.x;
  let y1 = orig.y;
  let x2 = orig.x + orig.w;
  let y2 = orig.y + orig.h;

  if (handle === 'move') {
    const clampedX1 = clamp01(Math.min(1 - orig.w, orig.x + dx));
    const clampedY1 = clamp01(Math.min(1 - orig.h, orig.y + dy));
    return {
      ...orig,
      x: Number(clampedX1.toFixed(4)),
      y: Number(clampedY1.toFixed(4)),
      w: Number(orig.w.toFixed(4)),
      h: Number(orig.h.toFixed(4)),
    };
  }

  if (handle === 'nw' || handle === 'w' || handle === 'sw') {
    x1 = Math.max(0, Math.min(x2 - minSize, x1 + dx));
  }
  if (handle === 'ne' || handle === 'e' || handle === 'se') {
    x2 = Math.min(1, Math.max(x1 + minSize, x2 + dx));
  }
  if (handle === 'nw' || handle === 'n' || handle === 'ne') {
    y1 = Math.max(0, Math.min(y2 - minSize, y1 + dy));
  }
  if (handle === 'sw' || handle === 's' || handle === 'se') {
    y2 = Math.min(1, Math.max(y1 + minSize, y2 + dy));
  }

  return {
    ...orig,
    x: Number(x1.toFixed(4)),
    y: Number(y1.toFixed(4)),
    w: Number(Math.max(minSize, x2 - x1).toFixed(4)),
    h: Number(Math.max(minSize, y2 - y1).toFixed(4)),
  };
}



