/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { getUiModeFeatures, normalizeUiMode } from './uiMode';

test('normalizeUiMode normalizes simple and defaults unknown values to advanced', () => {
  assert.equal(normalizeUiMode('simple'), 'simple');
  assert.equal(normalizeUiMode('  SIMPLE '), 'simple');
  assert.equal(normalizeUiMode('advanced'), 'advanced');
  assert.equal(normalizeUiMode(undefined), 'advanced');
  assert.equal(normalizeUiMode('unknown'), 'advanced');
});

test('getUiModeFeatures cleanly separates Simple and Advanced workspace controls', () => {
  const simple = getUiModeFeatures('simple');
  assert.equal(simple.showOfflineHtmlExport, false);
  assert.equal(simple.showAdvancedAddButtons, false);
  assert.equal(simple.showAdvancedSectionControls, false);
  assert.equal(simple.showAdvancedSourceControls, false);
  assert.equal(simple.showAdvancedCompileControls, false);

  const adv = getUiModeFeatures('advanced');
  assert.equal(adv.showOfflineHtmlExport, true);
  assert.equal(adv.showAdvancedAddButtons, true);
  assert.equal(adv.showAdvancedSectionControls, true);
  assert.equal(adv.showAdvancedSourceControls, true);
  assert.equal(adv.showAdvancedCompileControls, true);
});
