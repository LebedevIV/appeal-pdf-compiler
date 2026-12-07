/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTheme, resolveInitialTheme } from './theme';

test('normalizeTheme and resolveInitialTheme follow query > storage > system > light priority', () => {
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme('NIGHT'), 'dark');
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme('day'), 'light');
  assert.equal(normalizeTheme('auto'), null);

  assert.equal(
    resolveInitialTheme({ search: '?theme=dark', stored: 'light', prefersDark: false }),
    'dark',
  );
  assert.equal(
    resolveInitialTheme({ search: '?lang=ru', stored: 'dark', prefersDark: false }),
    'dark',
  );
  assert.equal(
    resolveInitialTheme({ search: '', stored: null, prefersDark: true }),
    'dark',
  );
  assert.equal(
    resolveInitialTheme({ search: '', stored: null, prefersDark: false }),
    'light',
  );
});
