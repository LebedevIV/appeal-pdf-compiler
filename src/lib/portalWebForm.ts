/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { SectionItem } from '../types/compiler';
import {
  buildProjectFileName,
  isChapterDivider,
  isSectionMarkedPii,
} from './compilerLogic';
import { maskPiiInPlainText } from './piiTextMasking';

export type PortalWebFormStatus = 'empty' | 'ok' | 'near_limit' | 'over_limit';

export interface PortalWebFormReport {
  combinedText: string;
  charCount: number;
  wordCount: number;
  bodyCharCount: number;
  summaryCharCount: number;
  limitChars: number | null;
  remainingChars: number | null;
  percentUsed: number;
  status: PortalWebFormStatus;
}

export interface DualBundleFilenames {
  officialFileName: string;
  publicFileName: string;
}

export type WebFormTextLimitPresetId = 'auto' | 'pos_4000' | 'regulations_5000' | 'duma_55000' | 'none';

export interface WebFormTextLimitPreset {
  id: WebFormTextLimitPresetId;
  maxTextChars: number | null;
  labelRu: string;
  labelEn: string;
  shortLabelRu: string;
  shortLabelEn: string;
}

export const WEB_FORM_TEXT_LIMIT_PRESETS: readonly WebFormTextLimitPreset[] = [
  {
    id: 'pos_4000',
    maxTextChars: 4000,
    labelRu: '4 000 зн. — ПОС Госуслуги / Совет Федерации / Регионы',
    labelEn: '4,000 chars — POS Gosuslugi / Federation Council / Regional',
    shortLabelRu: 'ПОС Госуслуги / СФ РФ / Регионы',
    shortLabelEn: 'POS Gosuslugi / Fed. Council / Regional',
  },
  {
    id: 'regulations_5000',
    maxTextChars: 5000,
    labelRu: '5 000 зн. — Regulations.gov / Короткие анкеты',
    labelEn: '5,000 chars — US Regulations.gov / Short Forms',
    shortLabelRu: 'Regulations.gov / Короткие анкеты',
    shortLabelEn: 'Regulations.gov / Short Forms',
  },
  {
    id: 'duma_55000',
    maxTextChars: 55000,
    labelRu: '55 000 зн. — Госдума РФ (priemnaya.duma.gov.ru)',
    labelEn: '55,000 chars — State Duma (priemnaya.duma.gov.ru)',
    shortLabelRu: 'Госдума РФ',
    shortLabelEn: 'State Duma',
  },
  {
    id: 'none',
    maxTextChars: null,
    labelRu: 'Без лимита (только счётчик знаков)',
    labelEn: 'No cap (character counter only)',
    shortLabelRu: 'Без лимита',
    shortLabelEn: 'No cap',
  },
] as const;

export function resolveWebFormTextLimit(params: {
  overrideId: WebFormTextLimitPresetId;
  portalPresetMaxChars?: number | null;
  portalPresetShortLabel?: string;
  locale: AppLocale;
}): { maxTextChars: number | null; label: string } {
  if (params.overrideId === 'auto') {
    const limit =
      typeof params.portalPresetMaxChars === 'number' &&
      Number.isFinite(params.portalPresetMaxChars) &&
      params.portalPresetMaxChars > 0
        ? Math.round(params.portalPresetMaxChars)
        : null;
    return {
      maxTextChars: limit,
      label: params.portalPresetShortLabel || '',
    };
  }
  const found = WEB_FORM_TEXT_LIMIT_PRESETS.find((p) => p.id === params.overrideId);
  if (!found) {
    return { maxTextChars: null, label: '' };
  }
  return {
    maxTextChars: found.maxTextChars,
    label: params.locale === 'en' ? found.shortLabelEn : found.shortLabelRu,
  };
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  mdash: '—',
  ndash: '–',
  laquo: '«',
  raquo: '»',
  hellip: '…',
  copy: '©',
  sect: '§',
  numero: '№',
};

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in NAMED_HTML_ENTITIES) {
      return NAMED_HTML_ENTITIES[lower];
    }
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return full;
  });
}

/**
 * Normalizes raw plain text for pasting into strict government portal web forms
 * (collapses excessive blank lines, trims trailing whitespace, uses LF newlines).
 */
export function normalizePortalPlainText(raw: string): string {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Converts HTML (including Google Docs / Word clipboard HTML and analytical HTML tables)
 * into clean, structured plain text suitable for unformatted government web-form fields.
 */
export function htmlToPortalPlainText(rawHtml: string): string {
  let html = String(rawHtml || '');
  if (!html.trim()) return '';

  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    html = bodyMatch[1];
  }

  // Strip comments and non-content blocks
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(
    /<(script|style|head|noscript|iframe|object|embed|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,
    '',
  );

  // Preserve external http(s) links inline when anchor text differs from href
  html = html.replace(
    /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, dqHref: string | undefined, sqHref: string | undefined, inner: string) => {
      const href = (dqHref || sqHref || '').trim();
      const label = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim();
      if (!/^https?:\/\//i.test(href)) return label;
      if (!label || label.toLowerCase() === href.toLowerCase()) return href;
      if (label.includes(href)) return label;
      return `${label} (${href})`;
    },
  );

  // Format table cells with clean column separators and rows with line breaks
  html = html.replace(/<\/(td|th)\s*>\s*<(td|th)\b[^>]*>/gi, ' | ');
  html = html.replace(/<\/(tr)\s*>/gi, '\n');

  // Format list items with bullets
  html = html.replace(/<li\b[^>]*>/gi, '\n• ');
  html = html.replace(/<\/li\s*>/gi, '');

  // Block-level boundaries -> blank lines or line breaks
  html = html.replace(/<br\s*\/?>/gi, '\n');
  html = html.replace(/<\/(h[1-6]|p|blockquote|pre|section|article|table|ul|ol)\s*>/gi, '\n\n');
  html = html.replace(/<(h[1-6]|p|blockquote|table|ul|ol)\b[^>]*>/gi, '\n');
  html = html.replace(/<\/div\s*>/gi, '\n');

  // Strip remaining HTML tags
  html = html.replace(/<[^>]+>/g, '');

  return normalizePortalPlainText(decodeHtmlEntities(html));
}

/**
 * Selects the default section for the Portal Web-Form Plain-Text Helper:
 * prefers the first active, non-chapter, non-PII, non-signature-sheet section with sources.
 */
export function selectDefaultWebFormSectionId(sections: SectionItem[]): number | null {
  const candidates = sections.filter(
    (s) =>
      !s.excluded &&
      !isChapterDivider(s) &&
      s.sources.some((src) => !src.excluded),
  );
  if (candidates.length === 0) return null;

  const nonPiiTextual = candidates.find((s) => {
    if (isSectionMarkedPii(s)) return false;
    return s.sources.some(
      (src) =>
        !src.excluded &&
        (src.kind === 'inline_text' ||
          src.kind === 'web_doc' ||
          (src.kind === 'file' &&
            (src.fileType === 'docx' ||
              src.fileType === 'text' ||
              src.fileType === 'pdf'))),
    );
  });
  if (nonPiiTextual) return nonPiiTextual.id;

  const nonPiiAny = candidates.find((s) => !isSectionMarkedPii(s));
  return (nonPiiAny || candidates[0]).id;
}

/**
 * Combines petition body plain text with optional SHA-256 exhibit inventory
 * and computes live portal web-form character budget diagnostics.
 */
export function buildPortalWebFormReport(params: {
  bodyText: string;
  summaryText?: string;
  includeSummary: boolean;
  maxTextChars?: number | null;
  locale?: AppLocale;
  piiMaskPhrases?: readonly string[];
}): PortalWebFormReport {
  const effectiveLocale = params.locale || 'ru';
  const rawBody = normalizePortalPlainText(params.bodyText);
  const rawSummary = params.includeSummary
    ? normalizePortalPlainText(params.summaryText || '')
    : '';
  const hasMask = Array.isArray(params.piiMaskPhrases) && params.piiMaskPhrases.length > 0;
  const cleanBody = hasMask
    ? maskPiiInPlainText(rawBody, params.piiMaskPhrases, effectiveLocale).text
    : rawBody;
  const cleanSummary = hasMask
    ? maskPiiInPlainText(rawSummary, params.piiMaskPhrases, effectiveLocale).text
    : rawSummary;

  let combinedText = cleanBody;
  let effectiveSummaryChars = 0;

  if (cleanSummary) {
    if (!cleanBody) {
      combinedText = cleanSummary;
      effectiveSummaryChars = cleanSummary.length;
    } else if (cleanBody.includes(cleanSummary)) {
      combinedText = cleanBody;
      effectiveSummaryChars = 0;
    } else {
      combinedText = `${cleanBody}\n\n${cleanSummary}`;
      effectiveSummaryChars = cleanSummary.length;
    }
  }

  const charCount = combinedText.length;
  const wordCount = combinedText ? combinedText.split(/\s+/).filter(Boolean).length : 0;
  const limitChars =
    typeof params.maxTextChars === 'number' && Number.isFinite(params.maxTextChars) && params.maxTextChars > 0
      ? Math.round(params.maxTextChars)
      : null;

  const remainingChars = limitChars !== null ? limitChars - charCount : null;
  const percentUsed =
    limitChars !== null && limitChars > 0
      ? Math.round((charCount / limitChars) * 1000) / 10
      : 0;

  let status: PortalWebFormStatus = 'ok';
  if (charCount === 0) {
    status = 'empty';
  } else if (limitChars !== null) {
    if (charCount > limitChars) {
      status = 'over_limit';
    } else if (charCount >= Math.floor(limitChars * 0.85)) {
      status = 'near_limit';
    }
  }

  return {
    combinedText,
    charCount,
    wordCount,
    bodyCharCount: cleanBody.length,
    summaryCharCount: effectiveSummaryChars,
    limitChars,
    remainingChars,
    percentUsed,
    status,
  };
}

/**
 * Builds consistent download filenames for Dual-Audience compilation
 * (Official full PDF + Public No-PII PDF).
 */
export function buildDualBundleFilenames(
  projectTitle: string,
  isMaster: boolean,
  locale: AppLocale,
): DualBundleFilenames {
  const kind = isMaster ? 'uncompressed_pdf' : 'compressed_pdf';
  return {
    officialFileName: buildProjectFileName(projectTitle, kind, undefined, undefined, locale, 'official'),
    publicFileName: buildProjectFileName(projectTitle, kind, undefined, undefined, locale, 'public_no_pii'),
  };
}
