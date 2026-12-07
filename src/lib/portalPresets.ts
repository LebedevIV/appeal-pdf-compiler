/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import portalPresetsCatalog from '../data/portalPresets.json';
import type { AppLocale } from '../i18n/locale';
import type { PortalPreset, PortalRegionCode } from '../types/compiler';

interface RawLocalizedCopy {
  regionLabel: string;
  label: string;
  shortLabel: string;
  note: string;
}

interface RawPresetEntry {
  id: string;
  region: PortalRegionCode;
  limitKB: number;
  maxTextChars?: number;
  ru: RawLocalizedCopy;
  en: RawLocalizedCopy;
}

const RAW_PRESETS: RawPresetEntry[] = (portalPresetsCatalog as { presets: RawPresetEntry[] })
  .presets;

export function loadPortalPresets(locale: AppLocale = 'ru'): PortalPreset[] {
  const isEn = locale === 'en';
  return RAW_PRESETS.map((entry) => {
    const copy = isEn ? entry.en : entry.ru;
    return {
      id: entry.id,
      region: entry.region,
      regionLabel: copy.regionLabel,
      label: copy.label,
      shortLabel: copy.shortLabel,
      limitKB: entry.limitKB,
      note: copy.note,
      ...(typeof entry.maxTextChars === 'number' ? { maxTextChars: entry.maxTextChars } : {}),
    };
  });
}

export interface PortalPresetGroup {
  regionLabel: string;
  presets: PortalPreset[];
}

export function groupPortalPresetsByRegion(presets: PortalPreset[]): PortalPresetGroup[] {
  const groups: PortalPresetGroup[] = [];
  const byLabel = new Map<string, PortalPresetGroup>();
  for (const preset of presets) {
    const key = preset.regionLabel || 'General';
    let group = byLabel.get(key);
    if (!group) {
      group = { regionLabel: key, presets: [] };
      byLabel.set(key, group);
      groups.push(group);
    }
    group.presets.push(preset);
  }
  return groups;
}
