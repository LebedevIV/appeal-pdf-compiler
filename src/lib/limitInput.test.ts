/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TARGET_LIMIT_KB,
  MIN_TARGET_LIMIT_KB,
  commitTargetLimitInput,
  formatLimitMBHint,
  parseTargetLimitInput,
} from './limitInput';

test('parseTargetLimitInput handles partial digits, KB, and MB with dot/comma seamlessly', () => {
  // Partial typing ("", "3", "35") must never fail loudly or pretend to be valid yet
  assert.deepEqual(parseTargetLimitInput(''), {
    status: 'empty',
    rawKB: null,
    clampedKB: null,
    unit: 'kb',
  });
  assert.deepEqual(parseTargetLimitInput('3'), {
    status: 'below_min',
    rawKB: 3,
    clampedKB: MIN_TARGET_LIMIT_KB,
    unit: 'kb',
  });
  assert.deepEqual(parseTargetLimitInput('3500'), {
    status: 'valid',
    rawKB: 3500,
    clampedKB: 3500,
    unit: 'kb',
  });
  assert.deepEqual(parseTargetLimitInput('4 850 кб'), {
    status: 'valid',
    rawKB: 4850,
    clampedKB: 4850,
    unit: 'kb',
  });

  // Megabyte inputs in RU & EN
  assert.deepEqual(parseTargetLimitInput('5 мб'), {
    status: 'valid',
    rawKB: 5120,
    clampedKB: 5120,
    unit: 'mb',
  });
  assert.deepEqual(parseTargetLimitInput('2,5MB'), {
    status: 'valid',
    rawKB: 2560,
    clampedKB: 2560,
    unit: 'mb',
  });
  assert.deepEqual(parseTargetLimitInput('0.1 mb'), {
    status: 'below_min',
    rawKB: 102,
    clampedKB: MIN_TARGET_LIMIT_KB,
    unit: 'mb',
  });
  assert.equal(parseTargetLimitInput('200 mb').status, 'above_max');
  assert.equal(parseTargetLimitInput('abc').status, 'invalid');
});

test('commitTargetLimitInput clamps <150 KB to 150 KB and reverts empty/invalid safely', () => {
  assert.deepEqual(commitTargetLimitInput('40', 4850), {
    valueKB: MIN_TARGET_LIMIT_KB,
    wasClamped: true,
    reverted: false,
    unit: 'kb',
  });
  assert.deepEqual(commitTargetLimitInput('', 4850), {
    valueKB: 4850,
    wasClamped: false,
    reverted: true,
    unit: 'kb',
  });
  assert.deepEqual(commitTargetLimitInput('not-a-number', 1945), {
    valueKB: 1945,
    wasClamped: false,
    reverted: true,
    unit: 'kb',
  });
  assert.deepEqual(commitTargetLimitInput('3,5 мб', 1945), {
    valueKB: 3584,
    wasClamped: false,
    reverted: false,
    unit: 'mb',
  });
  assert.deepEqual(commitTargetLimitInput('500000', 1945), {
    valueKB: MAX_TARGET_LIMIT_KB,
    wasClamped: true,
    reverted: false,
    unit: 'kb',
  });
});

test('formatLimitMBHint formats localized MB hints', () => {
  assert.equal(formatLimitMBHint(4850, 'ru'), '≈ 4.74 МБ');
  assert.equal(formatLimitMBHint(5120, 'en'), '≈ 5.00 MB');
});
