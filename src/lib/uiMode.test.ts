/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { getUiModeFeatures, normalizeUiMode } from './uiMode';

test('normalizeUiMode normalizes simple/basic and pro/professional/advanced values', () => {
  assert.equal(normalizeUiMode('simple'), 'simple');
  assert.equal(normalizeUiMode('  SIMPLE '), 'simple');
  assert.equal(normalizeUiMode('basic'), 'simple');
  assert.equal(normalizeUiMode('advanced'), 'advanced');
  assert.equal(normalizeUiMode('pro'), 'advanced');
  assert.equal(normalizeUiMode('professional'), 'advanced');
  assert.equal(normalizeUiMode(undefined), 'advanced');
  assert.equal(normalizeUiMode('unknown'), 'advanced');
});

test('getUiModeFeatures cleanly separates Simple and Pro workspace controls', () => {
  const simple = getUiModeFeatures('simple');
  assert.equal(simple.showOfflineHtmlExport, false);
  assert.equal(simple.showAdvancedAddButtons, false);
  assert.equal(simple.showAdvancedSectionControls, false);
  assert.equal(simple.showAdvancedSourceControls, false);
  assert.equal(simple.showAdvancedCompileControls, false);
  assert.equal(simple.showDualBundleAction, false);
  assert.equal(simple.showDualAndVolumeActions, false);
  assert.equal(simple.showReleaseZipExport, false);
  assert.equal(simple.showRedactionTools, false);
  assert.equal(simple.showPdfInspectorShortcut, false);

  const pro = getUiModeFeatures('advanced');
  assert.equal(pro.showOfflineHtmlExport, true);
  assert.equal(pro.showAdvancedAddButtons, true);
  assert.equal(pro.showAdvancedSectionControls, true);
  assert.equal(pro.showAdvancedSourceControls, true);
  assert.equal(pro.showAdvancedCompileControls, true);
  assert.equal(pro.showDualBundleAction, true);
  assert.equal(pro.showDualAndVolumeActions, true);
  assert.equal(pro.showReleaseZipExport, true);
  assert.equal(pro.showRedactionTools, true);
  assert.equal(pro.showPdfInspectorShortcut, true);
});
