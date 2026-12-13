/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { PiiEntityCategory, SectionItem } from '../types/compiler';
import { getPiiCategoryLabel } from './piiAutoDetector';

export type ReviewItemSeverity = 'pii' | 'warning' | 'info';

export type ReviewItemOrigin = 'auto_pii_box' | 'agent_custom';

export interface ReviewDeepLinkTarget {
  sectionId: number;
  sourceId?: number;
  page?: number;
  rectId?: string;
}

export interface AgentReviewQueueInputItem {
  id?: string;
  sectionId: number;
  sourceId?: number;
  page?: number;
  rectId?: string;
  severity?: ReviewItemSeverity;
  /** Short PII-free title displayed in the Review Queue showcase button. */
  title: string;
  /** Optional short PII-free note / instruction for the user. */
  note?: string;
}

export interface AgentCustomReviewItem {
  id: string;
  sectionId: number;
  sourceId?: number;
  page?: number;
  rectId?: string;
  severity: ReviewItemSeverity;
  title: string;
  note?: string;
  resolved?: boolean;
}

export interface UnifiedReviewQueueItem {
  id: string;
  origin: ReviewItemOrigin;
  sectionId: number;
  sectionTitle: string;
  sourceId?: number;
  sourceFileName?: string;
  page?: number;
  rectId?: string;
  category?: PiiEntityCategory;
  severity: ReviewItemSeverity;
  title: string;
  note?: string;
  resolved: boolean;
  /** True when clicking this item opens RedactionModal directly on the document page. */
  canOpenRedaction: boolean;
  /** Canonical URL hash (`#review=...`) usable in external AI chat replies. */
  deepLinkHash: string;
}

export interface UnifiedReviewQueueSummary {
  items: UnifiedReviewQueueItem[];
  totalCount: number;
  pendingCount: number;
  piiPendingCount: number;
  customPendingCount: number;
}

/**
 * Encodes a PII-free review target into a deterministic URL hash (`#review=s<sec>[-src<src>][-p<page>][-r<rect>]`).
 * Works both inside web/PWA sessions and standalone offline `Appeal_Compiler_Local.html`.
 */
export function encodeReviewDeepLinkHash(target: ReviewDeepLinkTarget): string {
  const parts: string[] = [`s${Math.floor(target.sectionId)}`];
  if (typeof target.sourceId === 'number' && Number.isFinite(target.sourceId)) {
    parts.push(`src${Math.floor(target.sourceId)}`);
  }
  if (typeof target.page === 'number' && Number.isFinite(target.page) && target.page >= 1) {
    parts.push(`p${Math.floor(target.page)}`);
  }
  if (typeof target.rectId === 'string' && target.rectId.trim().length > 0) {
    parts.push(`r${encodeURIComponent(target.rectId.trim())}`);
  }
  return `#review=${parts.join('-')}`;
}

/**
 * Parses a `#review=...` URL hash into a validated `ReviewDeepLinkTarget`.
 * Returns `null` for unrelated hashes or malformed payloads.
 */
export function parseReviewDeepLinkHash(rawHash: string): ReviewDeepLinkTarget | null {
  if (typeof rawHash !== 'string') return null;
  const trimmed = rawHash.trim();
  const match = /^#?review=s(\d+)(?:-src(\d+))?(?:-p(\d+))?(?:-r([^&\s]+))?$/i.exec(trimmed);
  if (!match) return null;

  const sectionId = Number(match[1]);
  if (!Number.isFinite(sectionId)) return null;

  const target: ReviewDeepLinkTarget = { sectionId };
  if (match[2] !== undefined) {
    const sourceId = Number(match[2]);
    if (Number.isFinite(sourceId)) target.sourceId = sourceId;
  }
  if (match[3] !== undefined) {
    const page = Number(match[3]);
    if (Number.isFinite(page) && page >= 1) target.page = page;
  }
  if (match[4] !== undefined) {
    try {
      const decoded = decodeURIComponent(match[4]).trim();
      if (decoded.length > 0 && decoded.length <= 120) {
        target.rectId = decoded;
      }
    } catch {
      // Ignore malformed URI encoding
    }
  }
  return target;
}

export function normalizeAgentReviewQueueInput(
  rawItems: readonly AgentReviewQueueInputItem[],
): AgentCustomReviewItem[] {
  if (!Array.isArray(rawItems)) return [];
  const result: AgentCustomReviewItem[] = [];
  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item || typeof item !== 'object') continue;
    const sectionId = Number(item.sectionId);
    if (!Number.isFinite(sectionId)) continue;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 120) : '';
    if (!title) continue;
    const severity: ReviewItemSeverity =
      item.severity === 'pii' || item.severity === 'warning' || item.severity === 'info'
        ? item.severity
        : 'warning';
    const sourceId =
      typeof item.sourceId === 'number' && Number.isFinite(item.sourceId)
        ? Math.floor(item.sourceId)
        : undefined;
    const page =
      typeof item.page === 'number' && Number.isFinite(item.page) && item.page >= 1
        ? Math.floor(item.page)
        : undefined;
    const rectId =
      typeof item.rectId === 'string' && item.rectId.trim().length > 0
        ? item.rectId.trim().slice(0, 96)
        : undefined;
    const note =
      typeof item.note === 'string' && item.note.trim().length > 0
        ? item.note.trim().slice(0, 180)
        : undefined;

    result.push({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id.trim().slice(0, 80)
          : `rev-${i + 1}-${sectionId}${sourceId ? `-${sourceId}` : ''}`,
      sectionId: Math.floor(sectionId),
      ...(sourceId !== undefined ? { sourceId } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(rectId !== undefined ? { rectId } : {}),
      severity,
      title,
      ...(note ? { note } : {}),
      resolved: false,
    });
  }
  return result;
}

/**
 * Combines live pending `ai_suggested` redaction boxes from `sections` with explicit
 * AI-agent review items into a single, ordered, deduplicated Review Queue showcase list.
 */
export function buildUnifiedReviewQueue(input: {
  sections: readonly SectionItem[];
  agentItems?: readonly AgentCustomReviewItem[];
  locale?: AppLocale;
}): UnifiedReviewQueueSummary {
  const { sections, agentItems = [], locale = 'en' } = input;
  const items: UnifiedReviewQueueItem[] = [];
  const coveredRectKeys = new Set<string>();

  const sectionMap = new Map<number, SectionItem>();
  for (const sec of sections) {
    sectionMap.set(sec.id, sec);
  }

  // 1. Live pending AI-suggested redaction boxes directly from document sources
  for (const sec of sections) {
    for (const src of sec.sources) {
      if (!Array.isArray(src.redactions) || src.redactions.length === 0) continue;
      const canOpenRedaction = src.fileType === 'pdf' || src.fileType === 'image';
      for (const rect of src.redactions) {
        if (rect.origin !== 'ai_suggested' || rect.reviewStatus !== 'pending') continue;
        const key = `${sec.id}:${src.id}:${rect.id}`;
        coveredRectKeys.add(key);
        const title =
          rect.reason?.trim() ||
          getPiiCategoryLabel(rect.category ?? 'other', locale);
        items.push({
          id: `box:${sec.id}:${src.id}:${rect.id}`,
          origin: 'auto_pii_box',
          sectionId: sec.id,
          sectionTitle: sec.title,
          sourceId: src.id,
          sourceFileName: src.fileName,
          page: rect.page,
          rectId: rect.id,
          category: rect.category,
          severity: 'pii',
          title,
          resolved: false,
          canOpenRedaction,
          deepLinkHash: encodeReviewDeepLinkHash({
            sectionId: sec.id,
            sourceId: src.id,
            page: rect.page,
            rectId: rect.id,
          }),
        });
      }
    }
  }

  // 2. Explicit custom AI-agent review items (skipping any whose section no longer exists
  // or whose rectId is already represented as an auto_pii_box)
  for (const custom of agentItems) {
    const sec = sectionMap.get(custom.sectionId);
    if (!sec) continue;
    const src =
      custom.sourceId !== undefined
        ? sec.sources.find((s) => s.id === custom.sourceId)
        : undefined;
    if (custom.sourceId !== undefined && !src) continue;
    if (custom.sourceId !== undefined && custom.rectId) {
      const key = `${custom.sectionId}:${custom.sourceId}:${custom.rectId}`;
      if (coveredRectKeys.has(key)) continue;
    }
    const canOpenRedaction = Boolean(
      src && (src.fileType === 'pdf' || src.fileType === 'image'),
    );
    items.push({
      id: custom.id,
      origin: 'agent_custom',
      sectionId: sec.id,
      sectionTitle: sec.title,
      ...(src ? { sourceId: src.id, sourceFileName: src.fileName } : {}),
      ...(custom.page !== undefined ? { page: custom.page } : {}),
      ...(custom.rectId !== undefined ? { rectId: custom.rectId } : {}),
      severity: custom.severity,
      title: custom.title,
      ...(custom.note ? { note: custom.note } : {}),
      resolved: Boolean(custom.resolved),
      canOpenRedaction,
      deepLinkHash: encodeReviewDeepLinkHash({
        sectionId: sec.id,
        ...(src ? { sourceId: src.id } : {}),
        ...(custom.page !== undefined ? { page: custom.page } : {}),
        ...(custom.rectId !== undefined ? { rectId: custom.rectId } : {}),
      }),
    });
  }

  const pendingItems = items.filter((i) => !i.resolved);
  const piiPendingCount = pendingItems.filter((i) => i.origin === 'auto_pii_box').length;
  const customPendingCount = pendingItems.filter((i) => i.origin === 'agent_custom').length;

  return {
    items,
    totalCount: items.length,
    pendingCount: pendingItems.length,
    piiPendingCount,
    customPendingCount,
  };
}

/**
 * Finds the next unresolved review item after the currently inspected box/item
 * so the user can step through all pending PII findings in 1 click ("Confirm & Next").
 */
export function findNextPendingReviewItem(
  items: readonly UnifiedReviewQueueItem[],
  current: { sectionId: number; sourceId?: number; rectId?: string; itemId?: string },
): UnifiedReviewQueueItem | null {
  const pending = items.filter((i) => !i.resolved);
  if (pending.length === 0) return null;

  const isSame = (item: UnifiedReviewQueueItem): boolean => {
    if (current.itemId && item.id === current.itemId) return true;
    if (
      current.rectId &&
      item.sectionId === current.sectionId &&
      item.sourceId === current.sourceId &&
      item.rectId === current.rectId
    ) {
      return true;
    }
    return false;
  };

  const curIdx = pending.findIndex(isSame);
  if (curIdx === -1) return pending[0];
  if (pending.length === 1) return null;
  return pending[(curIdx + 1) % pending.length];
}
