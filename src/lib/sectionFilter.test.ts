/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { SectionItem } from '../types/compiler';
import { createDemoSections } from './compilerLogic';
import {
  computeSectionFilterCounts,
  filterSectionIndices,
  matchesSectionFilter,
} from './sectionFilter';

function buildFixtureSections(): SectionItem[] {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
    'ru',
  );
  const sigSection: SectionItem = {
    ...demo[1],
    id: secId++,
    title: 'Приложение В — Подписные листы граждан',
    sources: [
      {
        ...demo[1].sources[0],
        id: srcId++,
        kind: 'missing_file',
        fileName: 'Лист_01.pdf',
        fileType: 'pdf',
        relativePath: 'Обращение_2026/Подписи/Лист_01.pdf',
      },
    ],
  };
  const excludedSec: SectionItem = {
    ...demo[1],
    id: secId++,
    title: 'Приложение Г — Временный черновик',
    excluded: true,
  };
  return [...demo, sigSection, excludedSec];
}

test('computeSectionFilterCounts counts all, active, pii, missing, and excluded accurately', () => {
  const sections = buildFixtureSections();
  const counts = computeSectionFilterCounts(sections);
  assert.deepEqual(counts, {
    all: 4,
    active: 3,
    pii: 1,
    missing: 1,
    excluded: 1,
  });
});

test('filterSectionIndices filters by status pill and multi-word query across titles and resolved OS paths', () => {
  const sections = buildFixtureSections();

  assert.deepEqual(
    filterSectionIndices(sections, { query: '', filter: 'pii' }),
    [2],
  );
  assert.deepEqual(
    filterSectionIndices(sections, { query: '', filter: 'missing' }),
    [2],
  );
  assert.deepEqual(
    filterSectionIndices(sections, { query: '', filter: 'excluded' }),
    [3],
  );
  assert.deepEqual(
    filterSectionIndices(sections, { query: '', filter: 'active' }),
    [0, 1, 2],
  );

  // Matches resolved absolute base disk path + filename (multi-token)
  assert.equal(
    matchesSectionFilter(sections[2], {
      query: 'D:\\Appeals Лист_01.pdf',
      filter: 'all',
      projectFolderName: 'Обращение_2026',
      projectBaseDir: 'D:\\Appeals\\Обращение_2026',
    }),
    true,
  );
  assert.equal(
    matchesSectionFilter(sections[0], {
      query: 'D:\\Appeals Лист_01.pdf',
      filter: 'all',
      projectFolderName: 'Обращение_2026',
      projectBaseDir: 'D:\\Appeals\\Обращение_2026',
    }),
    false,
  );
});
