/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCompileEtaDisplay,
  estimateSectionWorkUnits,
  estimateSourceWorkUnits,
  formatDurationShort,
  formatElapsedClock,
} from './compileProgress';
import { createEmptyCache } from './compilerLogic';
import type { SectionItem, SourceItem } from '../types/compiler';

function makeSource(overrides: Partial<SourceItem>): SourceItem {
  return {
    id: 1,
    kind: 'file',
    file: null,
    fileHandle: null,
    fileName: 'doc.pdf',
    fileSizeKB: 100,
    fileType: 'pdf',
    mode: 'vector',
    bwScan: false,
    pageRange: '',
    inlineHeading: '',
    inlineText: '',
    cache: createEmptyCache(),
    ...overrides,
  };
}

test('estimateSourceWorkUnits weights heavy scanned/redacted PDFs much higher than tiny inline text', () => {
  const inlineText = makeSource({ kind: 'inline_text', fileType: 'text', fileSizeKB: 5 });
  const vectorPdf = makeSource({ fileType: 'pdf', mode: 'vector', fileSizeKB: 300 });
  const bwScanPdf = makeSource({ fileType: 'pdf', mode: 'compress_all', bwScan: true, fileSizeKB: 4000 });
  const redactedPdf = makeSource({
    fileType: 'pdf',
    mode: 'vector',
    fileSizeKB: 2500,
    redactions: [{ id: 'r1', page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.05, scope: 'all_builds' }],
  });

  const wInline = estimateSourceWorkUnits(inlineText, 'official');
  const wVector = estimateSourceWorkUnits(vectorPdf, 'official');
  const wScan = estimateSourceWorkUnits(bwScanPdf, 'official');
  const wRedacted = estimateSourceWorkUnits(redactedPdf, 'official');

  assert.equal(wInline, 1);
  assert.ok(wVector >= 1 && wVector <= 6);
  assert.ok(wScan > wVector * 3);
  assert.ok(wRedacted > wVector * 3);
});

test('estimateSectionWorkUnits sums active sources and counts chapter/hidden sections as 1 unit', () => {
  const sec: SectionItem = {
    id: 10,
    title: 'Appendix 1',
    headerMode: 'none',
    printTitleInBanner: false,
    bannerNote: '',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [
      makeSource({ id: 1, kind: 'inline_text', fileType: 'text' }),
      makeSource({ id: 2, fileType: 'image', fileSizeKB: 800, bwScan: true }),
      makeSource({ id: 3, fileType: 'image', fileSizeKB: 800, excluded: true }),
    ],
  };

  const units = estimateSectionWorkUnits(sec, 'official');
  assert.ok(units >= 5);

  const chapter: SectionItem = { ...sec, sectionKind: 'chapter_divider', sources: [] };
  assert.equal(estimateSectionWorkUnits(chapter, 'official'), 1);
});

test('formatDurationShort & formatElapsedClock localize RU and EN cleanly', () => {
  assert.equal(formatDurationShort(42, 'ru'), '42 сек');
  assert.equal(formatDurationShort(42, 'en'), '42s');
  assert.equal(formatDurationShort(75, 'ru'), '1 мин 15 сек');
  assert.equal(formatDurationShort(75, 'en'), '1m 15s');
  assert.equal(formatDurationShort(120, 'ru'), '2 мин');
  assert.equal(formatDurationShort(120, 'en'), '2m');

  assert.equal(formatElapsedClock(0), '0:00');
  assert.equal(formatElapsedClock(9), '0:09');
  assert.equal(formatElapsedClock(134), '2:14');
});

test('computeCompileEtaDisplay shows elapsed clock early, ticks remaining ETA down smoothly, and formats finalizing state', () => {
  const start = 1_000_000;

  // Early phase (0% after 3s): shows elapsed clock, no speculative ETA
  const early = computeCompileEtaDisplay(
    { startedAtMs: start, lastUpdatedAtMs: start, fraction: 0, completedUnits: 0, totalUnits: 10 },
    start + 3_200,
    'ru',
  );
  assert.equal(early.percent, 0);
  assert.equal(early.etaSec, null);
  assert.equal(early.buttonText, 'Идёт компиляция · 0:03');

  // Mid-compile (25% at 10s -> ~30s remaining); at +4s since milestone -> smoothly ticks down to ~26s
  const mid = computeCompileEtaDisplay(
    {
      startedAtMs: start,
      lastUpdatedAtMs: start + 10_000,
      fraction: 0.25,
      completedUnits: 25,
      totalUnits: 100,
    },
    start + 14_000,
    'ru',
  );
  assert.equal(mid.percent, 25);
  assert.equal(mid.etaSec, 26);
  assert.equal(mid.buttonText, 'Идёт компиляция · 25% · ~26 сек');

  // English with stage label (auto-fit pass)
  const midEn = computeCompileEtaDisplay(
    {
      startedAtMs: start,
      lastUpdatedAtMs: start + 20_000,
      fraction: 0.5,
      completedUnits: 5,
      totalUnits: 10,
      stageLabel: 'Auto-fit 2',
    },
    start + 22_000,
    'en',
  );
  assert.equal(midEn.percent, 50);
  assert.equal(midEn.etaSec, 18);
  assert.equal(midEn.buttonText, 'Auto-fit 2 · 50% · ~18s');

  // Finalizing state
  const fin = computeCompileEtaDisplay(
    {
      startedAtMs: start,
      lastUpdatedAtMs: start + 40_000,
      fraction: 0.96,
      completedUnits: 10,
      totalUnits: 10,
      isFinalizing: true,
    },
    start + 41_000,
    'ru',
  );
  assert.equal(fin.etaSec, null);
  assert.equal(fin.buttonText, 'Финализация · 96%');
});
