/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { SectionItem } from '../types/compiler';
import { isSectionCompilable, isSourceCompilable } from './compilerLogic';

export type BreakdownColorToken = 'navy' | 'sky' | 'emerald' | 'amber' | 'violet' | 'slate';

export type OptimizationActionKind = 'enable_bw_1bit' | 'enable_smart_images';

export interface SectionOptimizationHint {
  sectionId: number;
  sectionTitle: string;
  action: OptimizationActionKind;
  label: string;
  reason: string;
}

export interface SizeBreakdownSegment {
  sectionId: number;
  title: string;
  sizeKB: number;
  percentOfTotal: number;
  percentOfLimit: number;
  color: BreakdownColorToken;
  hint: SectionOptimizationHint | null;
}

export interface SizeBreakdownSummary {
  totalMeasuredKB: number;
  targetLimitKB: number;
  segments: SizeBreakdownSegment[];
  heaviestSegment: SizeBreakdownSegment | null;
  topHints: SectionOptimizationHint[];
}

const PALETTE: BreakdownColorToken[] = ['navy', 'sky', 'emerald', 'amber', 'violet', 'slate'];

function detectSectionOptimizationHint(
  sec: SectionItem,
  sizeKB: number,
  percentOfTotal: number,
  overBudget: boolean,
  locale: AppLocale,
): SectionOptimizationHint | null {
  const isEn = locale === 'en';
  const activeSources = sec.sources.filter((src) => isSourceCompilable(src));
  if (activeSources.length === 0) return null;

  // Trigger hints when a section is heavy (>= 80 KB and either >= 20% of total or package is tight/over limit)
  const isSignificant = sizeKB >= 80 && (percentOfTotal >= 20 || overBudget);
  if (!isSignificant) return null;

  // Priority 1: Scan/image sources that look like document scans or signature sheets without 1-bit B&W Flate
  const hasUnoptimizedScan = activeSources.some((src) => {
    if (src.bwScan) return false;
    if (src.scanSuggestion?.isLikelyDocumentScan) return true;
    const isScannedPdf =
      src.fileType === 'pdf' &&
      (src.pdfDiagnostics?.kind === 'scanned_image' || src.mode === 'compress_all');
    const isSignatureSection =
      /подписн|реестр|скан|signature|signed|scan|receipt/i.test(sec.title) ||
      /подписн|скан|signature|scan/i.test(src.fileName);
    return (isScannedPdf || src.fileType === 'image') && (isSignatureSection || isScannedPdf);
  });

  if (hasUnoptimizedScan) {
    return {
      sectionId: sec.id,
      sectionTitle: sec.title,
      action: 'enable_bw_1bit',
      label: isEn ? 'Switch to 1-bit B&W' : 'Включить 1-бит Ч/Б',
      reason: isEn
        ? 'Saves ~2–5× on document scans & signature sheets while preserving blue stamps'
        : 'Экономит в 2–5× на сканах и подписных листах, сохраняя синие печати и подписи',
    };
  }

  // Priority 2: Mixed vector+photo PDFs still left in lossless vector mode
  const hasVectorWithHeavyPhotos = activeSources.some(
    (src) =>
      src.fileType === 'pdf' &&
      src.mode === 'vector' &&
      (src.pdfDiagnostics?.kind === 'vector_with_photos' ||
        (src.pdfDiagnostics && src.pdfDiagnostics.imageBytesKB >= 150) ||
        src.fileSizeKB >= 350),
  );

  if (hasVectorWithHeavyPhotos) {
    return {
      sectionId: sec.id,
      sectionTitle: sec.title,
      action: 'enable_smart_images',
      label: isEn ? 'Use Smart Compress' : 'Умное сжатие фото',
      reason: isEn
        ? 'Keeps 100% vector text & tables crisp while shrinking only embedded photos'
        : 'Оставит 100% текста и таблиц векторными, сжав только встроенные фото',
    };
  }

  return null;
}

export function buildSizeBreakdown(
  sections: SectionItem[],
  sectionSizes: Record<number, number> | null | undefined,
  targetLimitKB: number,
  locale: AppLocale = 'ru',
): SizeBreakdownSummary {
  const safeLimit = Math.max(1, Math.round(targetLimitKB || 1945));
  const compilable = sections.filter((sec) => isSectionCompilable(sec));

  const rawRows: Array<{ sec: SectionItem; sizeKB: number }> = [];
  for (const sec of compilable) {
    const kb =
      sectionSizes && typeof sectionSizes[sec.id] === 'number'
        ? sectionSizes[sec.id]
        : typeof sec.lastSectionKB === 'number'
          ? sec.lastSectionKB
          : 0;
    if (kb > 0) {
      rawRows.push({ sec, sizeKB: Math.round(kb) });
    }
  }

  const totalMeasuredKB = rawRows.reduce((acc, r) => acc + r.sizeKB, 0);
  if (totalMeasuredKB <= 0) {
    return {
      totalMeasuredKB: 0,
      targetLimitKB: safeLimit,
      segments: [],
      heaviestSegment: null,
      topHints: [],
    };
  }

  const overBudget = totalMeasuredKB > safeLimit * 0.8;

  const segments: SizeBreakdownSegment[] = rawRows
    .map((row, idx) => {
      const percentOfTotal = Math.max(1, Math.round((row.sizeKB / totalMeasuredKB) * 100));
      const percentOfLimit = Math.round((row.sizeKB / safeLimit) * 100);
      const hint = detectSectionOptimizationHint(
        row.sec,
        row.sizeKB,
        percentOfTotal,
        overBudget,
        locale,
      );
      return {
        sectionId: row.sec.id,
        title: row.sec.title,
        sizeKB: row.sizeKB,
        percentOfTotal,
        percentOfLimit,
        color: PALETTE[idx % PALETTE.length],
        hint,
      };
    })
    .sort((a, b) => b.sizeKB - a.sizeKB);

  const topHints = segments
    .map((s) => s.hint)
    .filter((h): h is SectionOptimizationHint => h !== null)
    .slice(0, 2);

  return {
    totalMeasuredKB,
    targetLimitKB: safeLimit,
    segments,
    heaviestSegment: segments[0] ?? null,
    topHints,
  };
}
