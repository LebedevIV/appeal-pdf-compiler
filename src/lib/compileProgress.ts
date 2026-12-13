/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { BuildAudience, SectionItem, SourceItem } from '../types/compiler';
import {
  isChapterDivider,
  isSectionCompilable,
  isSectionHiddenByAudience,
  isSourceCompilable,
} from './compilerLogic';
import { getRedactedPagesForAudience } from './pdfRedaction';

export interface CompileProgressSnapshot {
  /** Epoch ms when the overall compile job started */
  startedAtMs: number;
  /** Epoch ms of the most recent progress milestone (used to tick ETA down smoothly) */
  lastUpdatedAtMs: number;
  /** Overall completion ratio in [0..1] */
  fraction: number;
  /** Completed discrete units (e.g., sources/sections) */
  completedUnits: number;
  /** Total discrete units */
  totalUnits: number;
  /** Optional short stage badge (e.g., "Автоподгон 2", "2/2 Без ПДн", "Том 2/3") */
  stageLabel?: string;
  /** True while serializing final PDF bytes & computing SHA-256 */
  isFinalizing?: boolean;
}

export interface CompileProgressUpdate {
  fraction: number;
  completedUnits: number;
  totalUnits: number;
  isFinalizing?: boolean;
}

export interface CompileEtaDisplay {
  percent: number;
  elapsedSec: number;
  etaSec: number | null;
  buttonText: string;
  compactMobileText: string;
  ariaLabel: string;
}

/**
 * Estimates relative CPU work units for a single source so progress % and ETA
 * track actual heavy raster/PDF work instead of jumping evenly across tiny text vs huge scans.
 */
export function estimateSourceWorkUnits(
  src: SourceItem,
  audience: BuildAudience = 'official',
): number {
  if (!isSourceCompilable(src)) return 0;
  if (src.kind === 'inline_text') return 1;

  const kb = Math.max(1, src.fileSizeKB || Math.round((src.fileSizeBytes || 0) / 1024) || 20);
  const fType = src.fileType;

  if (fType === 'text' || fType === 'docx') {
    return Math.min(4, 1 + Math.floor(kb / 250));
  }

  if (fType === 'image') {
    const bwFactor = src.bwScan ? 1.35 : 1;
    return Math.min(18, Math.max(2, Math.round((2 + Math.sqrt(kb) / 10) * bwFactor)));
  }

  if (fType === 'pdf') {
    const hasRedactions = getRedactedPagesForAudience(src.redactions, audience).size > 0;
    if (src.mode === 'vector' && !src.bwScan && !hasRedactions) {
      return Math.min(6, Math.max(1.5, 1 + kb / 1500));
    }
    const modeFactor =
      hasRedactions || src.bwScan
        ? 1.65
        : src.mode === 'compress_all' || src.mode === 'hybrid_p1_vector'
          ? 1.4
          : 1.15; // smart_images
    return Math.min(45, Math.max(3, Math.round((3 + Math.sqrt(kb) / 5) * modeFactor)));
  }

  return 2;
}

/**
 * Estimates total work units for a compilable section.
 */
export function estimateSectionWorkUnits(
  sec: SectionItem,
  audience: BuildAudience = 'official',
): number {
  if (!isSectionCompilable(sec)) return 0;
  if (isChapterDivider(sec) || isSectionHiddenByAudience(sec, audience)) return 1;
  let sum = 0;
  for (const src of sec.sources) {
    sum += estimateSourceWorkUnits(src, audience);
  }
  return Math.max(1, sum);
}

/**
 * Formats a compact human-readable duration for buttons (e.g., "42 сек", "1 мин 15 сек" / "42s", "1m 15s").
 */
export function formatDurationShort(totalSeconds: number, locale: AppLocale): string {
  const sec = Math.max(1, Math.round(totalSeconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (locale === 'en') {
    if (mins === 0) return `${sec}s`;
    if (rem === 0) return `${mins}m`;
    return `${mins}m ${rem}s`;
  }
  if (mins === 0) return `${sec} сек`;
  if (rem === 0) return `${mins} мин`;
  return `${mins} мин ${rem} сек`;
}

/**
 * Formats elapsed wall-clock timer as M:SS (e.g., "0:08", "2:14").
 */
export function formatElapsedClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

/**
 * Computes live progress percentage, smoothed remaining ETA countdown, and localized
 * compiling button text from the latest CompileProgressSnapshot and current clock time.
 */
export function computeCompileEtaDisplay(
  progress: CompileProgressSnapshot | null,
  nowMs: number,
  locale: AppLocale,
): CompileEtaDisplay {
  const isEn = locale === 'en';
  if (!progress) {
    const base = isEn ? 'Compiling...' : 'Идёт компиляция...';
    return {
      percent: 0,
      elapsedSec: 0,
      etaSec: null,
      buttonText: base,
      compactMobileText: base,
      ariaLabel: base,
    };
  }

  const clampedFraction = Math.max(0, Math.min(1, Number.isFinite(progress.fraction) ? progress.fraction : 0));
  const percent = Math.round(clampedFraction * 100);
  const elapsedMs = Math.max(0, nowMs - progress.startedAtMs);
  const elapsedSec = Math.floor(elapsedMs / 1000);

  let etaSec: number | null = null;
  if (!progress.isFinalizing && clampedFraction >= 0.06 && clampedFraction < 0.99 && elapsedMs >= 2000) {
    const atLastUpdateElapsedMs = Math.max(1000, progress.lastUpdatedAtMs - progress.startedAtMs);
    const rawRemainingAtMilestoneSec = (atLastUpdateElapsedMs * (1 - clampedFraction)) / clampedFraction / 1000;
    const sinceLastUpdateSec = Math.max(0, (nowMs - progress.lastUpdatedAtMs) / 1000);
    // Smoothly count down 1s per tick between section milestones, clamping at >= 1s while still active.
    // Cap at 30 minutes to avoid absurd spikes if a tab was background-throttled.
    const adjusted = Math.max(1, Math.min(1800, Math.round(rawRemainingAtMilestoneSec - sinceLastUpdateSec)));
    etaSec = adjusted;
  }

  const prefix = progress.stageLabel
    ? progress.stageLabel
    : progress.isFinalizing
      ? isEn
        ? 'Finalizing'
        : 'Финализация'
      : isEn
        ? 'Compiling'
        : 'Идёт компиляция';

  let buttonText: string;
  let compactMobileText: string;

  if (progress.isFinalizing) {
    const displayPct = Math.max(95, Math.min(99, percent));
    buttonText = `${prefix} · ${displayPct}%`;
    compactMobileText = `${displayPct}%`;
  } else if (etaSec !== null) {
    const etaStr = formatDurationShort(etaSec, locale);
    buttonText = `${prefix} · ${percent}% · ~${etaStr}`;
    compactMobileText = `${percent}% · ~${etaStr}`;
  } else if (percent > 0) {
    const clock = formatElapsedClock(elapsedSec);
    buttonText = `${prefix} · ${percent}% · ${clock}`;
    compactMobileText = `${percent}% · ${clock}`;
  } else {
    const clock = formatElapsedClock(elapsedSec);
    buttonText = elapsedSec >= 1 ? `${prefix} · ${clock}` : `${prefix}...`;
    compactMobileText = elapsedSec >= 1 ? `${clock}` : isEn ? 'Compiling...' : 'Сборка...';
  }

  const ariaLabel = isEn
    ? `PDF compilation in progress: ${percent}% complete${etaSec !== null ? `, about ${formatDurationShort(etaSec, 'en')} remaining` : ''}`
    : `Идёт компиляция PDF: выполнено ${percent}%${etaSec !== null ? `, осталось примерно ${formatDurationShort(etaSec, 'ru')}` : ''}`;

  return {
    percent,
    elapsedSec,
    etaSec,
    buttonText,
    compactMobileText,
    ariaLabel,
  };
}
