/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { groupPortalPresetsByRegion, loadPortalPresets } from './portalPresets';

test('loadPortalPresets preserves legacy RU/EN IDs and includes international community profiles', () => {
  const ru = loadPortalPresets('ru');
  const en = loadPortalPresets('en');
  assert.equal(ru.length, en.length);
  assert.ok(ru.length >= 9, 'expected core + international portal presets');

  const ids = new Set(ru.map((p) => p.id));
  for (const requiredId of [
    '1945',
    '2035',
    '4850',
    'ru_pos_5mb',
    '9700',
    'eu_peti_5mb',
    'us_regulations_10mb',
    'us_foia_5mb',
    'uk_parliament_5mb',
    'kz_eotinish_10mb',
    'custom',
  ]) {
    assert.ok(ids.has(requiredId), `missing preset ${requiredId}`);
  }

  const dumaRu = ru.find((p) => p.id === '1945');
  assert.equal(dumaRu?.maxTextChars, 55000);
  assert.match(dumaRu?.note || '', /55\s*000/);

  const posRu = ru.find((p) => p.id === 'ru_pos_5mb');
  assert.equal(posRu?.limitKB, 4850);
  assert.equal(posRu?.maxTextChars, 4000);
  assert.match(posRu?.note || '', /4\s*000/);

  const usReg = en.find((p) => p.id === 'us_regulations_10mb');
  assert.equal(usReg?.limitKB, 9700);
  assert.equal(usReg?.maxTextChars, 5000);
});

test('groupPortalPresetsByRegion groups presets into clean optgroup buckets without dropping items', () => {
  const en = loadPortalPresets('en');
  const groups = groupPortalPresetsByRegion(en);
  assert.ok(groups.length >= 5);
  const totalCount = groups.reduce((acc, g) => acc + g.presets.length, 0);
  assert.equal(totalCount, en.length);
});
