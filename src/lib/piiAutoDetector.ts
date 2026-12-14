/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { PiiEntityCategory, RedactionRect, RedactionScope } from '../types/compiler';
import type { NormalizedPdfTextItem } from './pdfRedactionTextLayer';
import { clamp01, normalizeRedactionRect } from './pdfRedaction';

export interface DetectedPiiCandidate {
  page: number;
  category: PiiEntityCategory;
  /** Strictly PII-free localized human explanation (never raw matched text). */
  reason: string;
  rect: RedactionRect;
  confidence: 'high' | 'medium';
}

export interface VisualTextLine {
  y1: number;
  y2: number;
  x1: number;
  x2: number;
  midY: number;
  height: number;
  items: NormalizedPdfTextItem[];
  text: string;
  /** Character index range `[start, end)` inside `text` corresponding to each item in `items`. */
  spans: Array<{ start: number; end: number; item: NormalizedPdfTextItem }>;
}

const AGENCY_HEADER_PATTERNS = [
  /федеральн\w*\s+собрани/i,
  /совет\w*\s+федерац/i,
  /государственн\w*\s+дум/i,
  /администрац\w*\s+президент/i,
  /правительств\w*\s+российск/i,
  /министерств\w*/i,
  /прокуратур\w*/i,
  /следственн\w*\s+комитет/i,
  /федеральн\w*\s+служб/i,
  /главн\w*\s+управлени/i,
  /управлени\w*\s+мвд|гу\s+мвд|гибдд/i,
  /департамент\w*\s+(?:транспорт|образован|здравоохран|строительств|городск)/i,
  /аппарат\s+комитет/i,
  /уполномоченн\w*\s+по\s+правам/i,
  /верховн\w*\s+суд|арбитражн\w*\s+суд|городск\w*\s+суд|районн\w*\s+суд/i,
  /department\s+of|ministry\s+of|parliament|senate|house\s+of|ombudsman|office\s+of\s+the/i,
];

const KNOWN_AGENCY_ADDRESS_MARKERS = [
  /б\.\s*дмитровк|больш\w*\s+дмитровк/i,
  /охотн\w*\s+ряд/i,
  /ильинк\w*,?\s*д\.?\s*23/i,
  /стар\w*\s+площад/i,
  /краснопресненск\w*\s+наб/i,
  /больш\w*\s+дмитровк\w*,?\s*д\.?\s*15/i,
  /техн\w*\s+пер\.\s*д\.?\s*2/i,
  /103426|103265|103132|125993/,
];

const AGENCY_EMAIL_DOMAINS = [
  '.gov.ru',
  '.gov',
  '.gov.uk',
  '.europa.eu',
  'kremlin.ru',
  'council.gov.ru',
  'duma.gov.ru',
  'gosuslugi.ru',
  'mos.ru',
  'spb.ru',
  'sledcom.ru',
  'genproc.gov.ru',
  'mil.ru',
  'mvd.ru',
  'fsb.ru',
  'fssp.gov.ru',
  'nalog.gov.ru',
  'rospotrebnadzor.ru',
];

const AGENCY_PHONE_CONTEXT_RE =
  /(?:при[её]мн\w*|горяч\w*\s+лин|справочн\w*|факс|fax|канцеляр\w*|дежурн\w*|press\s*office|hotline|switchboard)/i;

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,14}\b/g;

const PHONE_RE =
  /(?:(?:\+|8)[\s()-]*\d{1,3}[\s()-]*\d{3}[\s()-]*\d{3}[\s()-]*\d{2}[\s()-]*\d{2}|\+\d{1,3}[\s()-]{0,2}\d{2,4}[\s()-]{0,2}\d{3,4}[\s()-]{0,2}\d{3,4})/g;

const SNILS_RE = /\b\d{3}-\d{3}-\d{3}\s*\d{2}\b/g;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
const PASSPORT_RE =
  /(?:паспорт\w*[^0-9\n]{0,24}\d{2}\s?\d{2}\s*(?:№\s*)?\d{6}|сери[яи]\s*\d{2}\s?\d{2}\s*№\s*\d{6})/gi;
const INN_CONTEXT_RE = /\bИНН\s*(?:№\s*)?:?\s*\d{12}\b/gi;

const RU_STREET_RE =
  /(?:^|[\s,;.(])(?:ул\.|улица|пр-т|просп\.|проспект|пер\.|переулок|б-р|бульвар|ш\.|шоссе|мкр\.?|микрорайон|пл\.|площадь|наб\.|набережная|пр-д|проезд)\s*[А-ЯЁA-Z0-9]/i;
const RU_HOUSE_APT_RE =
  /(?:^|[\s,;.])(?:д\.|дом|кв\.|квартира|корп\.|корпус|стр\.|строение|оф\.|пом\.)\s*\d+/i;
const RU_REGION_POSTAL_RE =
  /(?:(?:область|обл\.|край|республика|респ\.|автономн\w*\s+округ)\s*,?\s*\d{6}|\b\d{6}\b\s*,?\s*(?:г\.|город|обл\.|с\.|пос\.|дер\.|п\.|ул\.))/i;
const ADDRESS_LABEL_RE =
  /(?:почтов\w*\s+адрес|адрес\s+(?:проживан|регистрац|для\s+ответа|заявител)|проживающ\w*\s+по\s+адресу|зарегистрирован\w*\s+по\s+адресу|(?:^|[\s.;])адрес|residential\s+address|home\s+address|mailing\s+address|(?:^|[\s.;])address)\s*:/i;
const PERSONAL_APARTMENT_RE = /(?:^|[\s,.;])(?:кв\.|квартира|apt\.?|flat)\s*\d+/i;
const RECIPIENT_BLOCK_CUE_RE =
  /(?:заявител[юя]|кому\s*:|уважаем\w*|от\s+граждан|to\s*:|applicant\s*:|recipient\s*:|dear\s+)/i;
const EN_STREET_RE =
  /\b\d{1,5}\s+[A-Z][a-zA-Z0-9.'-]{1,24}(?:\s+[A-Z][a-zA-Z0-9.'-]{1,24}){0,2}\s+(?:St\.?|Street|Ave\.?|Avenue|Rd\.?|Road|Blvd\.?|Boulevard|Ln\.?|Lane|Dr\.?|Drive|Ct\.?|Court|Way|Pl\.?|Place)\b/;

export function getPiiCategoryLabel(category: PiiEntityCategory, locale: AppLocale): string {
  const isRu = locale === 'ru';
  switch (category) {
    case 'email':
      return isRu ? 'Личная эл. почта (ПДн)' : 'Personal email (PII)';
    case 'phone':
      return isRu ? 'Номер телефона (ПДн)' : 'Phone number (PII)';
    case 'address':
      return isRu ? 'Почтовый / домашний адрес (ПДн)' : 'Residential / postal address (PII)';
    case 'id_number':
      return isRu ? 'Паспорт / СНИЛС / ИНН (ПДн)' : 'ID / SSN / Tax number (PII)';
    case 'person_name':
      return isRu ? 'ФИО адресата (ПДн)' : 'Recipient name (PII)';
    default:
      return isRu ? 'Потенциальные ПДн' : 'Potential PII';
  }
}

export function isAgencyEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  const atIdx = lower.lastIndexOf('@');
  if (atIdx < 0) return false;
  const domain = lower.slice(atIdx + 1);
  return AGENCY_EMAIL_DOMAINS.some((suffix) =>
    suffix.startsWith('.') ? domain.endsWith(suffix) : domain === suffix || domain.endsWith(`.${suffix}`),
  );
}

/**
 * Groups normalized visual text items into horizontal reading lines sorted top-to-bottom, left-to-right.
 */
export function groupTextItemsIntoLines(items: readonly NormalizedPdfTextItem[]): VisualTextLine[] {
  if (!items || items.length === 0) return [];
  const sorted = [...items]
    .filter((it) => it && typeof it.text === 'string' && it.text.trim().length > 0)
    .sort((a, b) => {
      const aMid = a.y + a.h * 0.5;
      const bMid = b.y + b.h * 0.5;
      if (Math.abs(aMid - bMid) > Math.max(a.h, b.h) * 0.55) {
        return aMid - bMid;
      }
      return a.x - b.x;
    });

  const rawGroups: NormalizedPdfTextItem[][] = [];
  for (const item of sorted) {
    const itemMid = item.y + item.h * 0.5;
    let targetGroup: NormalizedPdfTextItem[] | null = null;
    for (let i = rawGroups.length - 1; i >= 0; i--) {
      const grp = rawGroups[i];
      const ref = grp[0];
      const refMid = ref.y + ref.h * 0.5;
      const tol = Math.max(0.006, Math.max(ref.h, item.h) * 0.62);
      if (Math.abs(itemMid - refMid) <= tol) {
        targetGroup = grp;
        break;
      }
    }
    if (targetGroup) {
      targetGroup.push(item);
    } else {
      rawGroups.push([item]);
    }
  }

  return rawGroups.map((grp) => {
    const ordered = [...grp].sort((a, b) => a.x - b.x);
    let text = '';
    const spans: VisualTextLine['spans'] = [];
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;

    for (let i = 0; i < ordered.length; i++) {
      const it = ordered[i];
      const piece = it.text.trim();
      if (!piece) continue;
      if (spans.length > 0) {
        const prev = spans[spans.length - 1].item;
        const gap = it.x - (prev.x + prev.w);
        const charW = Math.max(0.003, it.h * 0.25);
        if (gap > charW * 0.45 && !text.endsWith(' ')) {
          text += ' ';
        }
      }
      const start = text.length;
      text += piece;
      const end = text.length;
      spans.push({ start, end, item: it });
      if (it.x < x1) x1 = it.x;
      if (it.y < y1) y1 = it.y;
      if (it.x + it.w > x2) x2 = it.x + it.w;
      if (it.y + it.h > y2) y2 = it.y + it.h;
    }

    const height = Math.max(0.006, y2 - y1);
    return {
      x1,
      y1,
      x2,
      y2,
      midY: (y1 + y2) / 2,
      height,
      items: ordered,
      text,
      spans,
    };
  });
}

/**
 * Computes a tight normalized bounding box for character range `[matchStart, matchEnd)` inside a line,
 * interpolating proportionally within boundary text runs when a single PDF run contains surrounding prose.
 */
export function computeLineSubBox(
  line: VisualTextLine,
  matchStart: number,
  matchEnd: number,
): { x1: number; y1: number; x2: number; y2: number } | null {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;

  for (const span of line.spans) {
    if (span.end <= matchStart || span.start >= matchEnd) continue;
    const spanLen = Math.max(1, span.end - span.start);
    const localStart = Math.max(0, matchStart - span.start);
    const localEnd = Math.min(spanLen, matchEnd - span.start);
    const fracStart = localStart / spanLen;
    const fracEnd = localEnd / spanLen;
    const ix1 = span.item.x + span.item.w * fracStart;
    const ix2 = span.item.x + span.item.w * fracEnd;
    if (ix1 < x1) x1 = ix1;
    if (ix2 > x2) x2 = ix2;
    if (span.item.y < y1) y1 = span.item.y;
    if (span.item.y + span.item.h > y2) y2 = span.item.y + span.item.h;
  }

  if (!Number.isFinite(x1) || !Number.isFinite(y1) || x2 <= x1 || y2 <= y1) return null;
  return { x1, y1, x2, y2 };
}

export function computeOverlapRatio(
  a: Pick<RedactionRect, 'x' | 'y' | 'w' | 'h'>,
  b: Pick<RedactionRect, 'x' | 'y' | 'w' | 'h'>,
): number {
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(a.x + a.w, b.x + b.w);
  const iy2 = Math.min(a.y + a.h, b.y + b.h);
  if (ix2 <= ix1 || iy2 <= iy1) return 0;
  const inter = (ix2 - ix1) * (iy2 - iy1);
  const minArea = Math.min(a.w * a.h, b.w * b.h);
  if (minArea <= 0) return 0;
  return inter / minArea;
}

function isLikelyAgencyLetterheadBand(
  line: VisualTextLine,
  allLines: readonly VisualTextLine[],
): boolean {
  if (KNOWN_AGENCY_ADDRESS_MARKERS.some((re) => re.test(line.text))) {
    return true;
  }
  // Never treat apartment numbers or explicit citizen address labels as an agency letterhead
  if (PERSONAL_APARTMENT_RE.test(line.text) || ADDRESS_LABEL_RE.test(line.text)) {
    return false;
  }
  // If a recipient intro ("Заявителю:", "Кому:", "Уважаемый...", "To:") already appeared above this line,
  // we have already passed the agency letterhead into the citizen block.
  const hasRecipientCueAbove = allLines.some(
    (other) => other.y1 < line.y1 - 0.002 && RECIPIENT_BLOCK_CUE_RE.test(other.text),
  );
  if (hasRecipientCueAbove) {
    return false;
  }
  // Top-of-page letterhead address (y < 0.23, left-aligned x1 < 0.35) sitting directly under an agency title
  if (line.y1 < 0.23 && line.x1 < 0.35) {
    const hasAgencyHeaderAbove = allLines.some(
      (other) =>
        other.y1 < line.y1 + 0.01 &&
        other.y1 < 0.22 &&
        AGENCY_HEADER_PATTERNS.some((re) => re.test(other.text)),
    );
    if (hasAgencyHeaderAbove) return true;
  }
  return false;
}

function isAddressLikeLine(text: string): boolean {
  if (ADDRESS_LABEL_RE.test(text)) return true;
  const hasStreet = RU_STREET_RE.test(text) || EN_STREET_RE.test(text);
  const hasHouse = RU_HOUSE_APT_RE.test(text);
  const hasRegionPostal = RU_REGION_POSTAL_RE.test(text);
  const hasCityAndPostal =
    /(?:^|[\s,])(?:г\.|город|пос\.|с\.|дер\.|пгт\.?)\s*[А-ЯЁ]/i.test(text) &&
    (/\b\d{6}\b/.test(text) || hasHouse || hasStreet);
  return (hasStreet && (hasHouse || text.length >= 14)) || hasRegionPostal || hasCityAndPostal;
}

function isAddressContinuationLine(text: string): boolean {
  if (text.length > 90) return false;
  return (
    RU_REGION_POSTAL_RE.test(text) ||
    /\b\d{6}\b/.test(text) ||
    /(?:область|обл\.|край|республика|респ\.|район|р-н|г\.\s*[А-ЯЁ]|кв\.\s*\d+|д\.\s*\d+)/i.test(
      text,
    ) ||
    /\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/.test(text)
  );
}

/**
 * Pure, 100% browser-local PII auto-detector operating over normalized visual PDF text items.
 * Detects personal emails, phones, residential addresses (filtering out agency letterheads),
 * and national ID / SNILS / passport / INN numbers, returning normalized `[0..1]` RedactionRects
 * marked `origin: 'ai_suggested', reviewStatus: 'pending'`.
 *
 * Security guarantee: NEVER includes raw matched PII strings in any returned field (`reason`, `label`, etc.).
 */
export function detectPiiCandidatesOnPage(input: {
  page: number;
  items: readonly NormalizedPdfTextItem[];
  existingRedactions?: readonly RedactionRect[];
  scope?: RedactionScope;
  locale?: AppLocale;
  idPrefix?: string;
}): DetectedPiiCandidate[] {
  const {
    page,
    items,
    existingRedactions = [],
    scope = 'public_only',
    locale = 'en',
    idPrefix = 'pii',
  } = input;

  if (!items || items.length === 0) return [];
  const lines = groupTextItemsIntoLines(items);
  if (lines.length === 0) return [];

  const padX = 0.005;
  const padY = 0.003;
  const rawHits: Array<{
    category: PiiEntityCategory;
    confidence: 'high' | 'medium';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }> = [];

  const matchedAddressLineIndices = new Set<number>();

  // 1. Line-level regex matches: Email, Phone, SNILS, SSN, Passport, INN
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const inAgencyHeader = isLikelyAgencyLetterheadBand(line, lines);

    // Emails
    EMAIL_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = EMAIL_RE.exec(line.text)) !== null) {
      if (isAgencyEmail(m[0])) continue;
      const box = computeLineSubBox(line, m.index, m.index + m[0].length);
      if (box) {
        rawHits.push({ category: 'email', confidence: 'high', ...box });
      }
    }

    // Phones (skip agency letterhead / official hotline lines)
    if (!inAgencyHeader && !AGENCY_PHONE_CONTEXT_RE.test(line.text)) {
      PHONE_RE.lastIndex = 0;
      while ((m = PHONE_RE.exec(line.text)) !== null) {
        const digitsOnly = m[0].replace(/\D/g, '');
        if (digitsOnly.length < 10 || digitsOnly.length > 13) continue;
        const box = computeLineSubBox(line, m.index, m.index + m[0].length);
        if (box) {
          rawHits.push({ category: 'phone', confidence: 'high', ...box });
        }
      }
    }

    // National IDs (SNILS / SSN / Passport / INN)
    for (const re of [SNILS_RE, SSN_RE, PASSPORT_RE, INN_CONTEXT_RE]) {
      re.lastIndex = 0;
      while ((m = re.exec(line.text)) !== null) {
        const box = computeLineSubBox(line, m.index, m.index + m[0].length);
        if (box) {
          rawHits.push({ category: 'id_number', confidence: 'high', ...box });
        }
      }
    }
  }

  // 2. Residential addresses (with agency letterhead filtering + multi-line block merging)
  for (let li = 0; li < lines.length; li++) {
    if (matchedAddressLineIndices.has(li)) continue;
    const line = lines[li];
    if (isLikelyAgencyLetterheadBand(line, lines)) continue;
    if (!isAddressLikeLine(line.text)) continue;

    // If the line starts with an explicit label ("Адрес проживания: ул. Ленина..."), redact only the value portion
    let boxX1 = line.x1;
    let boxY1 = line.y1;
    let boxX2 = line.x2;
    let boxY2 = line.y2;

    const labelMatch = ADDRESS_LABEL_RE.exec(line.text);
    if (labelMatch) {
      const valueStart = labelMatch.index + labelMatch[0].length;
      const afterLabel = line.text.slice(valueStart).trim();
      if (afterLabel.length >= 4) {
        const sub = computeLineSubBox(line, valueStart, line.text.length);
        if (sub) {
          boxX1 = sub.x1;
          boxY1 = sub.y1;
          boxX2 = sub.x2;
          boxY2 = sub.y2;
        }
      }
    }

    matchedAddressLineIndices.add(li);

    // Merge immediately following continuation line(s) if vertically adjacent & horizontally aligned
    let prevLine = line;
    for (let nextIdx = li + 1; nextIdx < Math.min(lines.length, li + 4); nextIdx++) {
      const nextLine = lines[nextIdx];
      if (isLikelyAgencyLetterheadBand(nextLine, lines)) break;
      const vGap = nextLine.y1 - prevLine.y2;
      const maxGap = Math.max(0.012, prevLine.height * 1.45);
      const xAligned = Math.abs(nextLine.x1 - line.x1) <= 0.14;
      if (vGap < -0.005 || vGap > maxGap || !xAligned) break;
      if (EMAIL_RE.test(nextLine.text)) {
        EMAIL_RE.lastIndex = 0;
        break;
      }
      EMAIL_RE.lastIndex = 0;
      if (!isAddressContinuationLine(nextLine.text) && !isAddressLikeLine(nextLine.text)) {
        break;
      }
      matchedAddressLineIndices.add(nextIdx);
      boxX1 = Math.min(boxX1, nextLine.x1);
      boxY1 = Math.min(boxY1, nextLine.y1);
      boxX2 = Math.max(boxX2, nextLine.x2);
      boxY2 = Math.max(boxY2, nextLine.y2);
      prevLine = nextLine;
    }

    rawHits.push({
      category: 'address',
      confidence: line.x1 >= 0.35 || Boolean(labelMatch) ? 'high' : 'medium',
      x1: boxX1,
      y1: boxY1,
      x2: boxX2,
      y2: boxY2,
    });
  }

  // Convert raw hits to normalized RedactionRects & deduplicate against existing boxes & sibling hits
  const existingOnPage = existingRedactions.filter((r) => r.page === page);
  const candidates: DetectedPiiCandidate[] = [];

  for (let idx = 0; idx < rawHits.length; idx++) {
    const hit = rawHits[idx];
    const reason = getPiiCategoryLabel(hit.category, locale);
    const rect = normalizeRedactionRect({
      id: `${idPrefix}-p${page}-${idx + 1}-${hit.category}`,
      page,
      x1: clamp01(hit.x1 - padX),
      y1: clamp01(hit.y1 - padY),
      x2: clamp01(hit.x2 + padX),
      y2: clamp01(hit.y2 + padY),
      scope,
      origin: 'ai_suggested',
      reviewStatus: 'pending',
      category: hit.category,
      reason,
    });
    if (!rect) continue;

    const overlapsExisting = existingOnPage.some((ex) => computeOverlapRatio(rect, ex) >= 0.55);
    if (overlapsExisting) continue;

    const overlapsNew = candidates.some((c) => computeOverlapRatio(rect, c.rect) >= 0.65);
    if (overlapsNew) continue;

    candidates.push({
      page,
      category: hit.category,
      reason,
      rect,
      confidence: hit.confidence,
    });
  }

  return candidates;
}

/**
 * Runs local PII auto-detection across multiple pages of a single document.
 */
export function detectPiiCandidatesAcrossPages(input: {
  pages: ReadonlyArray<{ page: number; items: readonly NormalizedPdfTextItem[] }>;
  existingRedactions?: readonly RedactionRect[];
  scope?: RedactionScope;
  locale?: AppLocale;
  idPrefix?: string;
}): {
  candidates: DetectedPiiCandidate[];
  pagesWithText: number;
  pagesWithoutText: number;
} {
  const candidates: DetectedPiiCandidate[] = [];
  let pagesWithText = 0;
  let pagesWithoutText = 0;

  for (const p of input.pages) {
    if (!p.items || p.items.length === 0) {
      pagesWithoutText += 1;
      continue;
    }
    pagesWithText += 1;
    const found = detectPiiCandidatesOnPage({
      page: p.page,
      items: p.items,
      existingRedactions: input.existingRedactions,
      scope: input.scope,
      locale: input.locale,
      idPrefix: input.idPrefix,
    });
    candidates.push(...found);
  }

  return { candidates, pagesWithText, pagesWithoutText };
}
