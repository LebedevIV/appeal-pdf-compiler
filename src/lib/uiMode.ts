/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

export type UiMode = 'simple' | 'advanced';

export const UI_MODE_STORAGE_KEY = 'appeal_compiler_ui_mode';

export interface UiModeFeatureFlags {
  /** Show Offline HTML single-file exporter button in top project bar */
  showOfflineHtmlExport: boolean;
  /** Show Web Doc / URL, Composite Appendix, and Chapter Divider quick-add buttons */
  showAdvancedAddButtons: boolean;
  /** Show per-section orientation selector, Dossier frame, Cloud Mirrors, Web Doc add, and single-section download */
  showAdvancedSectionControls: boolean;
  /** Show per-source compression mode dropdown, page range, rotation, extract, and OS full-path bar */
  showAdvancedSourceControls: boolean;
  /** Show manual px/JPEG sliders, PDF template embed checkbox, base disk path, custom CORS proxy, and size breakdown bar */
  showAdvancedCompileControls: boolean;
}

export function normalizeUiMode(raw: unknown): UiMode {
  if (typeof raw === 'string' && raw.trim().toLowerCase() === 'simple') {
    return 'simple';
  }
  return 'advanced';
}

export function getUiModeFeatures(mode: UiMode): UiModeFeatureFlags {
  const isAdv = mode === 'advanced';
  return {
    showOfflineHtmlExport: isAdv,
    showAdvancedAddButtons: isAdv,
    showAdvancedSectionControls: isAdv,
    showAdvancedSourceControls: isAdv,
    showAdvancedCompileControls: isAdv,
  };
}
