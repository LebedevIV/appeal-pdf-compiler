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
  /** Show Build Mode (Compressed/Master), Build Audience (Official/Public), Dual Bundle, and Multi-Volume Split controls */
  showDualAndVolumeActions: boolean;
  /** Show 1-click Offline Release ZIP packager button */
  showReleaseZipExport: boolean;
  /** Show Visual Canvas PII Redaction editor button on image/PDF sources */
  showRedactionTools: boolean;
  /** Show quick Verify PDF (SHA-256) shortcut in top project bar */
  showPdfInspectorShortcut: boolean;
}

export function normalizeUiMode(raw: unknown): UiMode {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'simple' || clean === 'basic') {
      return 'simple';
    }
    if (clean === 'advanced' || clean === 'pro' || clean === 'professional') {
      return 'advanced';
    }
  }
  return 'advanced';
}

export function getUiModeFeatures(mode: UiMode): UiModeFeatureFlags {
  const isPro = mode === 'advanced';
  return {
    showOfflineHtmlExport: isPro,
    showAdvancedAddButtons: isPro,
    showAdvancedSectionControls: isPro,
    showAdvancedSourceControls: isPro,
    showAdvancedCompileControls: isPro,
    showDualAndVolumeActions: isPro,
    showReleaseZipExport: isPro,
    showRedactionTools: isPro,
    showPdfInspectorShortcut: isPro,
  };
}
