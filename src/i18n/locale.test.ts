/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectInitialLocale,
  getDefaultProjectTitle,
  isDefaultProjectTitle,
  normalizeLocale,
  pickLocale,
} from './locale';

test('normalizeLocale handles BCP-47 tags and unknown values', () => {
  assert.equal(normalizeLocale('ru'), 'ru');
  assert.equal(normalizeLocale('ru-RU'), 'ru');
  assert.equal(normalizeLocale('en-US'), 'en');
  assert.equal(normalizeLocale('EN_gb'), 'en');
  assert.equal(normalizeLocale('fr-FR'), null);
  assert.equal(normalizeLocale(''), null);
});

test('detectInitialLocale respects URL > storage > navigator > English global fallback', () => {
  assert.equal(
    detectInitialLocale({
      search: '?lang=en',
      stored: 'ru',
      navigatorLanguages: ['ru-RU'],
    }),
    'en',
  );
  assert.equal(
    detectInitialLocale({
      search: '?lang=ru',
      stored: 'en',
      navigatorLanguages: ['en-US'],
    }),
    'ru',
  );
  assert.equal(
    detectInitialLocale({
      search: '',
      stored: 'ru',
      navigatorLanguages: ['en-US'],
    }),
    'ru',
  );
  assert.equal(
    detectInitialLocale({
      search: '',
      stored: null,
      navigatorLanguages: ['ru-RU', 'en-US'],
    }),
    'ru',
  );
  assert.equal(
    detectInitialLocale({
      search: '',
      stored: null,
      navigatorLanguages: ['de-DE', 'fr-FR'],
      navigatorLanguage: 'de-DE',
    }),
    'en',
  );
});

test('pickLocale and default project title helpers work for both locales', () => {
  assert.equal(pickLocale('ru', 'Привет', 'Hello'), 'Привет');
  assert.equal(pickLocale('en', 'Привет', 'Hello'), 'Hello');
  assert.equal(getDefaultProjectTitle('ru'), 'Проект обращения');
  assert.equal(getDefaultProjectTitle('en'), 'Appeal Project');
  assert.equal(isDefaultProjectTitle('Проект обращения'), true);
  assert.equal(isDefaultProjectTitle('Appeal Project'), true);
  assert.equal(isDefaultProjectTitle('Custom Case 2026'), false);
});
