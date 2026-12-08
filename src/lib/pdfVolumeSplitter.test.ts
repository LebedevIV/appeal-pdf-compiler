/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { SectionItem, SourceItem } from '../types/compiler';
import {
  buildMultiVolumeSummaryText,
  buildVolumeFileName,
  computeVolumePayloadBudgetKB,
  formatVolumeFooterBadge,
  planVolumeSectionGroups,
} from './pdfVolumeSplitter';

function makeSource(id: number, fileSizeKB = 100): SourceItem {
  return {
    id,
    kind: 'file',
    file: null,
    fileHandle: null,
    fileName: `doc_${id}.pdf`,
    fileSizeKB,
    fileType: 'pdf',
    mode: 'vector',
    bwScan: false,
    pageRange: '',
    inlineHeading: '',
    inlineText: '',
    cache: {
      rawBuffer: null,
      pdfJsDoc: null,
      extractedText: null,
      renderedWidth: 0,
      renderedBw: null,
      canvases: {},
      viewports: {},
    },
  };
}

function makeInlineSource(id: number): SourceItem {
  return {
    ...makeSource(id, 4),
    kind: 'inline_text',
    fileType: 'inline_text',
    mode: 'vector_text',
    inlineHeading: `Section ${id}`,
    inlineText: 'Sample petition text',
  };
}

function makeSection(
  id: number,
  title: string,
  overrides: Partial<SectionItem> = {},
): SectionItem {
  return {
    id,
    title,
    printTitleInBanner: true,
    headerMode: 'top_banner',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [makeInlineSource(id * 10)],
    ...overrides,
  };
}

test('computeVolumePayloadBudgetKB reserves PDF overhead safely even on small custom limits', () => {
  assert.equal(computeVolumePayloadBudgetKB(1945, 32), 1913);
  assert.equal(computeVolumePayloadBudgetKB(150, 32), 120); // overhead capped at 20% = 30
  assert.equal(computeVolumePayloadBudgetKB(50, 32), 120); // floor targetLimitKB at 150
});

test('planVolumeSectionGroups packs consecutive sections into volumes and glues chapter dividers', () => {
  const sections: SectionItem[] = [
    makeSection(1, 'Основное обращение'),
    makeSection(2, 'Глава II. Доказательства', { sectionKind: 'chapter_divider', sources: [] }),
    makeSection(3, 'Приложение 1. Фотоматериалы'),
    makeSection(4, 'Приложение 2. Акт осмотра'),
  ];

  // Budget = 1945 - 32 = 1913 KB
  // Sec 1 = 1100 KB -> Vol 1
  // Chapter 2 (6 KB) + Sec 3 (950 KB) = 956 KB -> won't fit in Vol 1 (1100 + 956 > 1913) -> Vol 2
  // Sec 4 = 800 KB -> fits in Vol 2 (956 + 800 = 1756 <= 1913)
  const plan = planVolumeSectionGroups({
    sections,
    sectionSizes: { 1: 1100, 2: 6, 3: 950, 4: 800 },
    targetLimitKB: 1945,
  });

  assert.equal(plan.length, 2);
  assert.deepEqual(
    plan[0].sections.map((s) => s.id),
    [1],
  );
  assert.equal(plan[0].requiresPageSplit, false);
  // Chapter divider stays glued to Sec 3 in Volume 2 (never dangling at the end of Volume 1)
  assert.deepEqual(
    plan[1].sections.map((s) => s.id),
    [2, 3, 4],
  );
  assert.equal(plan[1].requiresPageSplit, false);
});

test('planVolumeSectionGroups flags single oversized section for physical page-level fallback split', () => {
  const sections: SectionItem[] = [
    makeSection(1, 'Обращение'),
    makeSection(2, 'Огромный том доказательств (30 стр.)'),
    makeSection(3, 'Итоговое ходатайство'),
  ];

  const plan = planVolumeSectionGroups({
    sections,
    sectionSizes: { 1: 300, 2: 2600, 3: 250 },
    targetLimitKB: 1945,
  });

  assert.equal(plan.length, 3);
  assert.deepEqual(
    plan[0].sections.map((s) => s.id),
    [1],
  );
  assert.equal(plan[0].requiresPageSplit, false);

  assert.deepEqual(
    plan[1].sections.map((s) => s.id),
    [2],
  );
  assert.equal(plan[1].requiresPageSplit, true);

  assert.deepEqual(
    plan[2].sections.map((s) => s.id),
    [3],
  );
  assert.equal(plan[2].requiresPageSplit, false);
});

test('planVolumeSectionGroups respects excluded sections and public_no_pii redaction', () => {
  const sections: SectionItem[] = [
    makeSection(1, 'Основное обращение'),
    makeSection(2, 'Подписные листы (ПДн)', { containsPii: true }),
    makeSection(3, 'Черновик (исключён)', { excluded: true }),
  ];

  const planNoPlaceholders = planVolumeSectionGroups({
    sections,
    sectionSizes: { 1: 400, 2: 1800, 3: 500 },
    targetLimitKB: 1945,
    buildAudience: 'public_no_pii',
    insertPiiPlaceholders: false,
  });

  assert.equal(planNoPlaceholders.length, 1);
  assert.deepEqual(
    planNoPlaceholders[0].sections.map((s) => s.id),
    [1],
  );

  const planWithPlaceholders = planVolumeSectionGroups({
    sections,
    sectionSizes: { 1: 400, 2: 1800, 3: 500 },
    targetLimitKB: 1945,
    buildAudience: 'public_no_pii',
    insertPiiPlaceholders: true,
  });

  // Redacted PII section becomes a ~12 KB placeholder page, so both fit cleanly in 1 volume!
  assert.equal(planWithPlaceholders.length, 1);
  assert.deepEqual(
    planWithPlaceholders[0].sections.map((s) => s.id),
    [1, 2],
  );
});

test('buildVolumeFileName and formatVolumeFooterBadge format RU/EN, Official/Public, Compressed/Master accurately', () => {
  assert.equal(
    buildVolumeFileName({
      projectTitle: 'Обращение по СИМ',
      volumeIndex: 1,
      totalVolumes: 3,
      locale: 'ru',
    }),
    'Обращение_по_СИМ_Том_1_из_3.pdf',
  );
  assert.equal(
    buildVolumeFileName({
      projectTitle: 'Transit Petition',
      volumeIndex: 2,
      totalVolumes: 3,
      locale: 'en',
      buildAudience: 'public_no_pii',
    }),
    'Transit_Petition_PUBLIC_NO_PII_Vol_2_of_3.pdf',
  );
  assert.equal(
    buildVolumeFileName({
      projectTitle: 'Transit Petition',
      volumeIndex: 3,
      totalVolumes: 3,
      locale: 'en',
      isUncompressed: true,
    }),
    'Transit_Petition_ORIGINAL_Vol_3_of_3.pdf',
  );
  assert.equal(formatVolumeFooterBadge(2, 4, 'ru'), 'Том 2/4');
  assert.equal(formatVolumeFooterBadge(2, 4, 'en'), 'Vol. 2/4');
});

test('buildMultiVolumeSummaryText builds combined RU/EN SHA-256 inventories with cloud mirrors and privacy notice', () => {
  const sections: SectionItem[] = [
    makeSection(1, 'Основное обращение', {
      cloudLinks: [{ label: 'Яндекс.Диск', url: 'https://disk.yandex.ru/d/demo123' }],
    }),
    makeSection(2, 'Подписные листы', { containsPii: true }),
  ];

  const volumes = [
    {
      volumeIndex: 1,
      totalVolumes: 2,
      fileName: 'Обращение_Том_1_из_2.pdf',
      totalPages: 12,
      totalKB: 1840,
      sha256Hex: 'aaaa1111',
      sectionTitles: ['Основное обращение'],
    },
    {
      volumeIndex: 2,
      totalVolumes: 2,
      fileName: 'Обращение_Том_2_из_2.pdf',
      totalPages: 8,
      totalKB: 1620,
      sha256Hex: 'bbbb2222',
      sectionTitles: ['Приложение 1'],
    },
  ];

  const ruSummary = buildMultiVolumeSummaryText({
    volumes,
    sections,
    targetLimitKB: 1945,
    locale: 'ru',
    buildAudience: 'official',
  });
  assert.match(ruSummary, /2 тома\(ов\)/);
  assert.match(ruSummary, /Том 1 из 2: Обращение_Том_1_из_2\.pdf/);
  assert.match(ruSummary, /SHA-256: aaaa1111/);
  assert.match(ruSummary, /SHA-256: bbbb2222/);
  assert.match(ruSummary, /https:\/\/disk\.yandex\.ru\/d\/demo123/);

  const enPublicSummary = buildMultiVolumeSummaryText({
    volumes,
    sections,
    targetLimitKB: 1945,
    locale: 'en',
    buildAudience: 'public_no_pii',
    redactedPiiSectionsCount: 1,
  });
  assert.match(enPublicSummary, /Public Review Multi-Volume Package/);
  assert.match(enPublicSummary, /1 PII-marked section/);
  assert.match(enPublicSummary, /Volume 1 of 2/);
  assert.match(enPublicSummary, /Volume 2 of 2/);
});
