/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';

export const MIN_TARGET_LIMIT_KB = 150;
export const MAX_TARGET_LIMIT_KB = 102400; // 100 MB

export type ParsedLimitStatus = 'empty' | 'invalid' | 'below_min' | 'above_max' | 'valid';

export interface ParsedLimitInput {
  status: ParsedLimitStatus;
  rawKB: number | null;
  clampedKB: number | null;
  unit: 'kb' | 'mb';
}

export interface CommittedLimitResult {
  valueKB: number;
  wasClamped: boolean;
  reverted: boolean;
  unit: 'kb' | 'mb';
}

export function clampTargetLimitKB(valueKB: number): number {
  if (!Number.isFinite(valueKB)) return 1945;
  return Math.min(MAX_TARGET_LIMIT_KB, Math.max(MIN_TARGET_LIMIT_KB, Math.round(valueKB)));
}

/**
 * Parses a free-form user input for portal upload limit.
 * Supports plain kilobytes ("3500", "4 850", "1945 кб", "2000KB") as well as
 * megabytes with dot or comma decimal separators ("5 мб", "2.5 MB", "3,5мб", "10m").
 * Never throws and never mutates partial typing mid-keystroke.
 */
export function parseTargetLimitInput(raw: string): ParsedLimitInput {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { status: 'empty', rawKB: null, clampedKB: null, unit: 'kb' };
  }

  // Normalize thousands spaces (e.g. "4 850") and Russian decimal comma ("2,5 мб")
  const compact = trimmed.replace(/\s+/g, '').replace(/,/g, '.');
  const match = compact.match(/^(\d+(?:\.\d*)?|\.\d+)(кб|kb|k|к|мб|mb|m|м)?$/i);
  if (!match) {
    return { status: 'invalid', rawKB: null, clampedKB: null, unit: 'kb' };
  }

  const numeric = Number(match[1]);
  if (!Number.isFinite(numeric)) {
    return { status: 'invalid', rawKB: null, clampedKB: null, unit: 'kb' };
  }

  const rawUnit = (match[2] || '').toLowerCase();
  const unit: 'kb' | 'mb' =
    rawUnit === 'mb' || rawUnit === 'мб' || rawUnit === 'm' || rawUnit === 'м' ? 'mb' : 'kb';
  const rawKB = unit === 'mb' ? Math.round(numeric * 1024) : Math.round(numeric);

  if (rawKB < MIN_TARGET_LIMIT_KB) {
    return { status: 'below_min', rawKB, clampedKB: MIN_TARGET_LIMIT_KB, unit };
  }
  if (rawKB > MAX_TARGET_LIMIT_KB) {
    return { status: 'above_max', rawKB, clampedKB: MAX_TARGET_LIMIT_KB, unit };
  }
  return { status: 'valid', rawKB, clampedKB: rawKB, unit };
}

/**
 * Finalizes the limit input on blur / Enter / before compile:
 * - Empty or invalid strings revert safely to fallbackKB.
 * - Values below 150 KB clamp up to 150 KB.
 * - Values above 102400 KB clamp down to 102400 KB.
 */
export function commitTargetLimitInput(raw: string, fallbackKB: number): CommittedLimitResult {
  const parsed = parseTargetLimitInput(raw);
  if (parsed.status === 'empty' || parsed.status === 'invalid' || parsed.clampedKB === null) {
    return {
      valueKB: clampTargetLimitKB(fallbackKB),
      wasClamped: false,
      reverted: true,
      unit: 'kb',
    };
  }
  return {
    valueKB: parsed.clampedKB,
    wasClamped: parsed.status === 'below_min' || parsed.status === 'above_max',
    reverted: false,
    unit: parsed.unit,
  };
}

export function formatLimitMBHint(kb: number, locale: AppLocale): string {
  const safeKB = Number.isFinite(kb) && kb > 0 ? kb : 0;
  const mb = (safeKB / 1024).toFixed(2);
  return locale === 'en' ? `≈ ${mb} MB` : `≈ ${mb} МБ`;
}
