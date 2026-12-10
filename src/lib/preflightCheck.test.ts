/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { CompilationResult, SectionItem } from '../types/compiler';
import { DEFAULT_SETTINGS, createDemoSections } from './compilerLogic';
import { buildPreflightReport } from './preflightCheck';

function makeDemo(): SectionItem[] {
  let secId = 1;
  let srcId = 1;
  return createDemoSections(
    () => secId++,
    () => srcId++,
    'ru',
  );
}

function makeCompilation(overrides: Partial<CompilationResult> = {}): CompilationResult {
  return {
    pdfBytes: new Uint8Array([1, 2, 3]),
    totalKB: 640,
    vectorKB: 420,
    rasterKB: 220,
    totalPages: 6,
    sha256Hex: 'a'.repeat(64),
    previews: [],
    sectionSizes: [],
    hasEmbeddedTemplate: true,
    isUncompressed: false,
    buildAudience: 'official',
    redactedPiiSectionsCount: 0,
    ...overrides,
  };
}

test('buildPreflightReport reports ready when package is cleanly compiled under limit', () => {
  const sections = makeDemo();
  const report = buildPreflightReport({
    sections,
    settings: { ...DEFAULT_SETTINGS, targetLimitKB: 1945 },
    compilation: makeCompilation({ totalKB: 640 }),
    isCompilationStale: false,
    locale: 'ru',
  });

  assert.equal(report.status, 'ready');
  assert.equal(report.blockerCount, 0);
  assert.equal(report.warnCount, 0);
  assert.equal(report.issues.length, 0);
});

test('buildPreflightReport catches missing files, over-limit PDF, stale build, and ignores excluded/redacted sections', () => {
  const sections = makeDemo();
  // Add a missing file inside active section 0
  sections[0].sources.push({
    ...sections[0].sources[0],
    id: 99,
    kind: 'missing_file',
    fileName: 'Missing_Scan.pdf',
  });
  // Add an excluded section with a missing file (should be ignored!)
  sections.push({
    ...sections[1],
    id: 50,
    title: 'Excluded Draft',
    excluded: true,
    sources: [
      {
        ...sections[1].sources[0],
        id: 100,
        kind: 'missing_file',
        fileName: 'Ignored.pdf',
      },
    ],
  });

  const report = buildPreflightReport({
    sections,
    settings: { ...DEFAULT_SETTINGS, targetLimitKB: 1945 },
    compilation: makeCompilation({ totalKB: 2450 }),
    isCompilationStale: true,
    locale: 'en',
  });

  assert.equal(report.status, 'blocker');
  assert.equal(report.blockerCount, 2);
  assert.equal(report.warnCount, 1);
  const missingIssue = report.issues.find((i) => i.code === 'missing_files');
  assert.ok(missingIssue);
  assert.equal(missingIssue.count, 1); // excluded section's missing file ignored!
  assert.equal(missingIssue.sectionId, sections[0].id);

  const overIssue = report.issues.find((i) => i.code === 'over_limit');
  assert.ok(overIssue);
  assert.equal(overIssue.count, 505);

  assert.ok(report.issues.some((i) => i.code === 'stale_build'));
});

test('buildPreflightReport ignores missing files inside PII sections when Public (No PII) mode is active', () => {
  const sections = makeDemo();
  sections.push({
    ...sections[1],
    id: 77,
    title: 'Приложение В — Подписные листы',
    sources: [
      {
        ...sections[1].sources[0],
        id: 770,
        kind: 'missing_file',
        fileName: 'Sheet_01.pdf',
      },
    ],
  });

  const publicReport = buildPreflightReport({
    sections,
    settings: { ...DEFAULT_SETTINGS, buildAudience: 'public_no_pii' },
    compilation: makeCompilation({ buildAudience: 'public_no_pii', redactedPiiSectionsCount: 1 }),
    isCompilationStale: false,
    locale: 'ru',
  });

  assert.equal(publicReport.status, 'ready');
  assert.equal(publicReport.blockerCount, 0);
});

test('buildPreflightReport surfaces missing_files blocker when a freshly imported project has only unattached files', () => {
  const sections = makeDemo().slice(0, 1);
  sections[0].sources = [
    {
      ...sections[0].sources[0],
      id: 501,
      kind: 'missing_file',
      fileName: 'Petition_Main.docx',
    },
  ];

  const report = buildPreflightReport({
    sections,
    settings: DEFAULT_SETTINGS,
    compilation: null,
    isCompilationStale: false,
    locale: 'ru',
  });

  assert.equal(report.status, 'blocker');
  assert.equal(report.blockerCount, 1);
  assert.equal(report.issues[0].code, 'missing_files');
  assert.equal(report.issues[0].sectionId, sections[0].id);
});

test('buildPreflightReport warns when a PII section has partial visual redactions and clears once all files are redacted', () => {
  const sections = makeDemo();
  const baseSrc = sections[0].sources[0];
  sections.push({
    ...sections[1],
    id: 88,
    title: 'Подписные листы',
    sources: [
      {
        ...baseSrc,
        id: 881,
        kind: 'file',
        fileType: 'image',
        fileName: 'Sheet_1.jpg',
        redactions: [{ id: 'box-1', page: 1, x: 0.1, y: 0.1, w: 0.4, h: 0.2 }],
      },
      {
        ...baseSrc,
        id: 882,
        kind: 'file',
        fileType: 'image',
        fileName: 'Sheet_2.jpg',
        redactions: [],
      },
    ],
  });

  const partialReport = buildPreflightReport({
    sections,
    settings: { ...DEFAULT_SETTINGS, buildAudience: 'public_no_pii' },
    compilation: makeCompilation({ buildAudience: 'public_no_pii', redactedPiiSectionsCount: 1 }),
    isCompilationStale: false,
    locale: 'ru',
  });
  assert.equal(partialReport.status, 'warn');
  assert.ok(partialReport.issues.some((i) => i.code === 'partial_pii_redactions'));

  // Now redact the second sheet too
  sections[sections.length - 1].sources[1].redactions = [
    { id: 'box-2', page: 1, x: 0.1, y: 0.2, w: 0.4, h: 0.2 },
  ];
  const completeReport = buildPreflightReport({
    sections,
    settings: { ...DEFAULT_SETTINGS, buildAudience: 'public_no_pii' },
    compilation: makeCompilation({ buildAudience: 'public_no_pii', redactedPiiSectionsCount: 0 }),
    isCompilationStale: false,
    locale: 'ru',
  });
  assert.equal(completeReport.issues.some((i) => i.code === 'partial_pii_redactions'), false);
});
