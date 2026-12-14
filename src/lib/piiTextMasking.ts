/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { PiiEntityCategory, RedactionRect } from '../types/compiler';
import type { NormalizedPdfTextItem } from './pdfRedactionTextLayer';
import { clamp01, normalizeRedactionRect } from './pdfRedaction';
import {
  computeLineSubBox,
  computeOverlapRatio,
  groupTextItemsIntoLines,
  isAgencyEmail,
} from './piiAutoDetector';

const MAX_PII_MASK_PHRASES = 60;
const MIN_PII_MASK_PHRASE_LEN = 3;

export interface SuggestedPiiPhrase {
  value: string;
  category: PiiEntityCategory;
}

/**
 * Normalizes a list of user-configured PII phrases (e.g. home address, personal email, phone):
 * trims whitespace, splits multi-line entries, drops overly short strings (< 3 chars),
 * deduplicates case-insensitively, and caps list length.
 */
export function normalizePiiMaskPhrases(raw: unknown): string[] {
  const candidates: string[] = [];
  if (typeof raw === 'string') {
    candidates.push(...raw.split(/\r?\n/));
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') {
        candidates.push(...item.split(/\r?\n/));
      }
    }
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of candidates) {
    const cleaned = item.replace(/\s+/g, ' ').trim();
    if (cleaned.length < MIN_PII_MASK_PHRASE_LEN) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= MAX_PII_MASK_PHRASES) break;
  }
  return out;
}

/**
 * Parses a multiline textarea string into a normalized list of PII phrases.
 */
export function parsePiiMaskPhrasesInput(text: string): string[] {
  return normalizePiiMaskPhrases(text);
}

/**
 * Returns the localized vector placeholder substituted for masked PII strings in Public builds.
 */
export function getPiiMaskPlaceholder(locale: AppLocale = 'ru'): string {
  return locale === 'en' ? '[PII redacted]' : '[ПДн скрыты]';
}

/**
 * Computes a deterministic, strictly PII-free cache-invalidation signature for `piiMaskPhrases`
 * using 32-bit FNV-1a hashing (never exposes raw phrase characters).
 */
export function computePiiMaskPhrasesSignature(
  phrases: readonly string[] | undefined,
): string {
  const normalized = normalizePiiMaskPhrases(phrases);
  if (normalized.length === 0) return '';
  const joined = [...normalized]
    .map((p) => p.toLowerCase())
    .sort()
    .join('\u0000');
  let hash = 0x811c9dc5;
  for (let i = 0; i < joined.length; i++) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `m${normalized.length}:${(hash >>> 0).toString(16)}`;
}

function escapeRegexLiteral(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a whitespace-flexible, case-insensitive RegExp matching a phrase across spaces/newlines
 * (and optional HTML `&nbsp;` / `&#160;` entities when `allowHtmlEntities` is true).
 */
function buildFlexiblePhraseRegex(phrase: string, allowHtmlEntities = false): RegExp | null {
  const cleaned = phrase.replace(/\s+/g, ' ').trim();
  if (cleaned.length < MIN_PII_MASK_PHRASE_LEN) return null;
  const parts = cleaned.split(' ').map(escapeRegexLiteral);
  const wsPattern = allowHtmlEntities ? '(?:\\s|&nbsp;|&#160;)+' : '\\s+';
  return new RegExp(parts.join(wsPattern), 'giu');
}

/**
 * Pure vector plain-text PII masking: replaces every occurrence of any configured phrase
 * (longest-first, case-insensitive, whitespace-flexible) with `[ПДн скрыты]` / `[PII redacted]`.
 */
export function maskPiiInPlainText(
  text: string,
  phrases: readonly string[] | undefined,
  locale: AppLocale = 'ru',
): { text: string; replacements: number } {
  if (!text) return { text, replacements: 0 };
  const normalized = normalizePiiMaskPhrases(phrases);
  if (normalized.length === 0) return { text, replacements: 0 };

  const ordered = [...normalized].sort((a, b) => b.length - a.length);
  const placeholder = getPiiMaskPlaceholder(locale);
  let result = text;
  let replacements = 0;

  for (const phrase of ordered) {
    const re = buildFlexiblePhraseRegex(phrase, false);
    if (!re) continue;
    result = result.replace(re, () => {
      replacements += 1;
      return placeholder;
    });
  }

  return { text: result, replacements };
}

/**
 * HTML-tag-safe pure vector PII masking:
 * - Masks only text nodes outside HTML tags (preserving table markup, CSS classes, and structure).
 * - Scrubs `mailto:` and `tel:` `href` attributes whose targets match any masked phrase so
 *   private emails/phones never survive inside clickable PDF hyperlink annotations.
 */
export function maskPiiInHtml(
  html: string,
  phrases: readonly string[] | undefined,
  locale: AppLocale = 'ru',
): { html: string; replacements: number } {
  if (!html) return { html, replacements: 0 };
  const normalized = normalizePiiMaskPhrases(phrases);
  if (normalized.length === 0) return { html, replacements: 0 };

  const ordered = [...normalized].sort((a, b) => b.length - a.length);
  const placeholder = getPiiMaskPlaceholder(locale);
  const textRegexes = ordered
    .map((p) => buildFlexiblePhraseRegex(p, true))
    .filter((re): re is RegExp => re !== null);
  const plainRegexes = ordered
    .map((p) => buildFlexiblePhraseRegex(p, false))
    .filter((re): re is RegExp => re !== null);

  let replacements = 0;
  // Split into HTML tags vs text segments
  const parts = html.split(/(<[^>]+>)/g);
  const out = parts.map((segment) => {
    if (!segment) return segment;
    if (segment.startsWith('<') && segment.endsWith('>')) {
      // Scrub mailto:/tel: hrefs if their target matches any masked phrase
      return segment.replace(
        /\bhref\s*=\s*(["'])((?:mailto|tel):[^"']*)\1/gi,
        (fullMatch, quote: string, hrefVal: string) => {
          let decoded = hrefVal;
          try {
            decoded = decodeURIComponent(hrefVal);
          } catch {
            decoded = hrefVal;
          }
          const matched = plainRegexes.some((re) => {
            re.lastIndex = 0;
            return re.test(decoded);
          });
          if (!matched) return fullMatch;
          replacements += 1;
          return `href=${quote}#pii-redacted${quote}`;
        },
      );
    }

    let next = segment;
    for (const re of textRegexes) {
      re.lastIndex = 0;
      next = next.replace(re, () => {
        replacements += 1;
        return placeholder;
      });
    }
    return next;
  });

  return { html: out.join(''), replacements };
}

/**
 * Dynamically locates every occurrence of user-configured `piiMaskPhrases` inside a PDF page's
 * normalized visual text layer (single-line AND 2-line wrapped phrases, e.g. long addresses in
 * Google Docs PDF exports) and returns opaque `public_only` `RedactionRect`s.
 *
 * Security guarantee: NEVER stores raw matched PII text in `label` or `reason`.
 */
export function detectCustomPhraseRectsOnPdfPage(input: {
  page: number;
  items: readonly NormalizedPdfTextItem[];
  phrases: readonly string[] | undefined;
  existingRedactions?: readonly RedactionRect[];
  locale?: AppLocale;
  idPrefix?: string;
}): RedactionRect[] {
  const {
    page,
    items,
    phrases,
    existingRedactions = [],
    locale = 'ru',
    idPrefix = 'pii-mask',
  } = input;

  const normalized = normalizePiiMaskPhrases(phrases);
  if (normalized.length === 0 || !items || items.length === 0) return [];

  const lines = groupTextItemsIntoLines(items);
  if (lines.length === 0) return [];

  const ordered = [...normalized].sort((a, b) => b.length - a.length);
  const padX = 0.005;
  const padY = 0.003;
  const rawBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  // 1. Single-line matches
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    for (const phrase of ordered) {
      const re = buildFlexiblePhraseRegex(phrase, false);
      if (!re) continue;
      let m: RegExpExecArray | null;
      while ((m = re.exec(line.text)) !== null) {
        const box = computeLineSubBox(line, m.index, m.index + m[0].length);
        if (box) rawBoxes.push(box);
      }
    }
  }

  // 2. Two-line wrapped matches (e.g. a residential address wrapping onto the next line in Google Docs)
  for (let li = 0; li + 1 < lines.length; li++) {
    const lineA = lines[li];
    const lineB = lines[li + 1];
    const verticalGap = lineB.y1 - lineA.y2;
    const maxLineH = Math.max(lineA.height, lineB.height, 0.012);
    if (verticalGap > maxLineH * 2.4 || verticalGap < -maxLineH * 0.5) continue;

    const combined = `${lineA.text} ${lineB.text}`;
    const boundaryIdx = lineA.text.length; // index of the synthetic joining space

    for (const phrase of ordered) {
      const re = buildFlexiblePhraseRegex(phrase, false);
      if (!re) continue;
      let m: RegExpExecArray | null;
      while ((m = re.exec(combined)) !== null) {
        const start = m.index;
        const end = m.index + m[0].length;
        // Only handle matches that genuinely span across lineA into lineB
        if (start < boundaryIdx && end > boundaryIdx + 1) {
          const boxA = computeLineSubBox(lineA, start, boundaryIdx);
          const boxB = computeLineSubBox(lineB, 0, end - (boundaryIdx + 1));
          if (boxA) rawBoxes.push(boxA);
          if (boxB) rawBoxes.push(boxB);
        }
      }
    }
  }

  const existingOnPage = existingRedactions.filter((r) => r.page === page);
  const accepted: RedactionRect[] = [];
  const reason =
    locale === 'en'
      ? 'Masked automatically by your PII contacts/strings rule'
      : 'Скрыто автоматически по вашему списку контактов/строк (ПДн)';

  let seq = 1;
  for (const hit of rawBoxes) {
    const x = clamp01(hit.x1 - padX);
    const y = clamp01(hit.y1 - padY);
    const x2 = clamp01(hit.x2 + padX);
    const y2 = clamp01(hit.y2 + padY);
    const rect = normalizeRedactionRect({
      id: `${idPrefix}-p${page}-${seq}`,
      page,
      x1: x,
      y1: y,
      x2: Math.min(1, Math.max(x2, x + 0.012)),
      y2: Math.min(1, Math.max(y2, y + 0.012)),
      scope: 'public_only',
      origin: 'ai_suggested',
      reviewStatus: 'approved',
      category: 'other',
      label: 'PII mask rule',
      reason,
    });
    if (!rect) continue;

    const alreadyCovered = [...existingOnPage, ...accepted].some(
      (prev) => computeOverlapRatio(prev, rect) >= 0.72,
    );
    if (alreadyCovered) continue;

    accepted.push(rect);
    seq += 1;
  }

  return accepted;
}

const PLAIN_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,14}\b/g;
const PLAIN_PHONE_RE =
  /(?:(?:\+|8)[\s()-]*\d{1,3}[\s()-]*\d{3}[\s()-]*\d{3}[\s()-]*\d{2}[\s()-]*\d{2}|\+\d{1,3}[\s()-]{0,2}\d{2,4}[\s()-]{0,2}\d{3,4}[\s()-]{0,2}\d{3,4})/g;
const PLAIN_SNILS_RE = /\b\d{3}-\d{3}-\d{3}\s*\d{2}\b/g;
const PLAIN_SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
const PLAIN_AGENCY_ADDRESS_RE =
  /(?:б\.\s*дмитровк|больш[а-яё]*\s+дмитровк|охотн[а-яё]*\s+ряд|ильинк[а-яё]*,?\s*д\.?\s*23|стар[а-яё]*\s+площад|краснопресненск[а-яё]*\s+наб|103426|103265|103132|125993)/i;
const PLAIN_AGENCY_PHONE_LINE_RE =
  /(?:при[её]мн[а-яё]*|горяч[а-яё]*\s+лин|справочн[а-яё]*|факс|fax|канцеляр[а-яё]*|дежурн[а-яё]*|press\s*office|hotline)/i;
const PLAIN_ADDRESS_LABEL_RE =
  /(?:почтов[а-яё]*\s+адрес|адрес\s+(?:проживан[а-яё]*|регистрац[а-яё]*|для\s+ответа|заявител[а-яё]*)|проживающ[а-яё]*\s+по\s+адресу|зарегистрирован[а-яё]*\s+по\s+адресу|домашн[а-яё]*\s+адрес|(?:^|[\s.;])адрес|residential\s+address|home\s+address|mailing\s+address|(?:^|[\s.;])address)\s*:\s*([^\n;]{6,140})/gi;
const PLAIN_RU_STREET_LINE_RE =
  /(?:ул\.|улица|пр-т|просп\.|проспект|пер\.|переулок|б-р|бульвар|ш\.|шоссе|мкр\.?|микрорайон)\s*[А-ЯЁA-Z0-9][^,\n]{2,50},?\s*(?:д\.|дом)\s*\d+[^\n]{0,35}/gi;
const PLAIN_EN_STREET_RE =
  /\b\d{1,5}\s+[A-Z][a-zA-Z0-9.'-]{1,24}(?:\s+[A-Z][a-zA-Z0-9.'-]{1,24}){0,2}\s+(?:St\.?|Street|Ave\.?|Avenue|Rd\.?|Road|Blvd\.?|Boulevard|Ln\.?|Lane|Dr\.?|Drive|Ct\.?|Court|Way|Pl\.?|Place)(?:,?\s*(?:Apt\.?|Suite|Unit|#)\s*[A-Za-z0-9-]+)?/g;

/**
 * 100% browser-local helper that scans plain text (from DOCX, HTML, inline text, TXT, Google Docs,
 * or PDF text layers) and suggests personal emails, phones, residential addresses, and IDs
 * (filtering out official agency emails/addresses) so the user can add them to `piiMaskPhrases`
 * in 1 click inside the local Privacy UI.
 */
export function extractSuggestedPiiPhrasesFromText(
  text: string,
  maxItems = 20,
): SuggestedPiiPhrase[] {
  if (!text || text.trim().length < 5) return [];

  const seen = new Set<string>();
  const out: SuggestedPiiPhrase[] = [];
  const push = (rawValue: string, category: PiiEntityCategory) => {
    if (out.length >= maxItems) return;
    const cleaned = rawValue.replace(/\s+/g, ' ').replace(/[.,;:\s]+$/, '').trim();
    if (cleaned.length < MIN_PII_MASK_PHRASE_LEN || cleaned.length > 140) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ value: cleaned, category });
  };

  // 1. Personal emails (skip official .gov / agency domains)
  PLAIN_EMAIL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PLAIN_EMAIL_RE.exec(text)) !== null) {
    if (isAgencyEmail(m[0])) continue;
    push(m[0], 'email');
  }

  // 2. Personal phones (skip agency hotline/fax lines)
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (PLAIN_AGENCY_PHONE_LINE_RE.test(line)) continue;
    PLAIN_PHONE_RE.lastIndex = 0;
    while ((m = PLAIN_PHONE_RE.exec(line)) !== null) {
      const digits = m[0].replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 13) continue;
      push(m[0], 'phone');
    }
  }

  const trimTrailingContactLabels = (raw: string) =>
    raw
      .split(
        /(?:[.,;]\s*|\s+)(?:e-?mail|эл\.?\s*почт[а-яё]*|тел(?:ефон|\.)?|phone|mobile|моб\.?|снилс|инн|паспорт)(?=\s*[:.]|\s|$)/i,
      )[0]
      .replace(/[.,;:\s]+$/, '')
      .trim();

  // 3. Explicit labeled addresses ("Адрес: ...", "Home address: ...")
  PLAIN_ADDRESS_LABEL_RE.lastIndex = 0;
  while ((m = PLAIN_ADDRESS_LABEL_RE.exec(text)) !== null) {
    const val = trimTrailingContactLabels((m[1] || '').trim());
    if (!val || PLAIN_AGENCY_ADDRESS_RE.test(val)) continue;
    push(val, 'address');
  }

  // 4. Unlabeled street + house/apt addresses (skip known agency headquarters or already captured addresses)
  for (const re of [PLAIN_RU_STREET_LINE_RE, PLAIN_EN_STREET_RE]) {
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) {
      const candidate = trimTrailingContactLabels(m[0]);
      if (!candidate || PLAIN_AGENCY_ADDRESS_RE.test(candidate)) continue;
      const lowerCand = candidate.toLowerCase();
      if (out.some((existing) => existing.category === 'address' && existing.value.toLowerCase().includes(lowerCand))) {
        continue;
      }
      push(candidate, 'address');
    }
  }

  // 5. SNILS / SSN
  for (const re of [PLAIN_SNILS_RE, PLAIN_SSN_RE]) {
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) {
      push(m[0], 'id_number');
    }
  }

  return out;
}

export interface BlindPiiTextScanSummary {
  ok: true;
  foundCount: number;
  addedCount: number;
  totalConfiguredCount: number;
  applied: boolean;
  byCategory: Partial<Record<PiiEntityCategory, number>>;
  privacyGuarantee: string;
}

/**
 * Pure, strictly PII-free aggregator for external AI agent blind local PII scans.
 * Merges newly suggested personal phrases with existing `settings.piiMaskPhrases` locally
 * while returning ONLY numeric counts and category tallies — never raw addresses, emails,
 * phones, or IDs.
 */
export function summarizeBlindPiiScan(params: {
  suggested: readonly SuggestedPiiPhrase[];
  existingPhrases: readonly string[] | undefined;
  autoApply?: boolean;
}): {
  nextPhrases: string[];
  summary: BlindPiiTextScanSummary;
} {
  const autoApply = params.autoApply !== false;
  const existing = normalizePiiMaskPhrases(params.existingPhrases);
  const existingKeys = new Set(existing.map((p) => p.toLowerCase()));

  const byCategory: Partial<Record<PiiEntityCategory, number>> = {};
  const uniqueSuggestedValues: string[] = [];
  const seenSuggested = new Set<string>();

  for (const item of params.suggested) {
    const cleaned = item.value.replace(/\s+/g, ' ').trim();
    if (cleaned.length < MIN_PII_MASK_PHRASE_LEN) continue;
    const key = cleaned.toLowerCase();
    if (seenSuggested.has(key)) continue;
    seenSuggested.add(key);
    uniqueSuggestedValues.push(cleaned);
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
  }

  const newlyDiscovered = uniqueSuggestedValues.filter((val) => !existingKeys.has(val.toLowerCase()));
  const nextPhrases = autoApply
    ? normalizePiiMaskPhrases([...existing, ...newlyDiscovered])
    : existing;
  const addedCount = autoApply ? Math.max(0, nextPhrases.length - existing.length) : 0;

  return {
    nextPhrases,
    summary: {
      ok: true,
      foundCount: uniqueSuggestedValues.length,
      addedCount,
      totalConfiguredCount: nextPhrases.length,
      applied: autoApply && addedCount > 0,
      byCategory,
      privacyGuarantee:
        '100% browser-local scan; raw personal strings are never returned to AI agents or serialized to DOM.',
    },
  };
}

