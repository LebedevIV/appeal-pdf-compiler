/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyCache } from './compilerLogic';
import { buildSizeBreakdown } from './sizeBudget';
import type { SectionItem } from '../types/compiler';

function makeSection(overrides: Partial<SectionItem> & { id: number; title: string }): SectionItem {
  return {
    printTitleInBanner: false,
    headerMode: 'none',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [],
    ...overrides,
  };
}

test('buildSizeBreakdown ranks sections by KB share and recommends 1-bit B&W for heavy scans', () => {
  const sections: SectionItem[] = [
    makeSection({
      id: 1,
      title: 'Основное обращение',
      sources: [
        {
          id: 10,
          kind: 'inline_text',
          file: null,
          fileHandle: null,
          fileName: 'text',
          fileSizeKB: 12,
          fileType: 'inline_text',
          mode: 'vector_text',
          bwScan: false,
          pageRange: '',
          inlineHeading: 'Main',
          inlineText: 'Body',
          cache: createEmptyCache(),
        },
      ],
    }),
    makeSection({
      id: 2,
      title: 'Подписные листы',
      sources: [
        {
          id: 20,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'signatures.pdf',
          fileSizeKB: 1450,
          fileType: 'pdf',
          mode: 'compress_all',
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          pdfDiagnostics: {
            kind: 'scanned_image',
            pageCount: 10,
            hasSelectableText: false,
            imageCount: 10,
            recompressibleImageCount: 10,
            imageBytesKB: 1400,
          },
          cache: createEmptyCache(),
        },
      ],
    }),
    makeSection({
      id: 3,
      title: 'Исключённый раздел',
      excluded: true,
      sources: [
        {
          id: 30,
          kind: 'inline_text',
          file: null,
          fileHandle: null,
          fileName: 'skip',
          fileSizeKB: 500,
          fileType: 'inline_text',
          mode: 'vector_text',
          bwScan: false,
          pageRange: '',
          inlineHeading: 'Skip',
          inlineText: 'Skip',
          cache: createEmptyCache(),
        },
      ],
    }),
  ];

  const breakdown = buildSizeBreakdown(sections, { 1: 40, 2: 1450, 3: 500 }, 1945, 'ru');
  assert.equal(breakdown.totalMeasuredKB, 1490);
  assert.equal(breakdown.segments.length, 2, 'excluded section must not appear');
  assert.equal(breakdown.heaviestSegment?.sectionId, 2);
  assert.equal(breakdown.heaviestSegment?.percentOfTotal, 97);
  assert.equal(breakdown.topHints.length, 1);
  assert.equal(breakdown.topHints[0].action, 'enable_bw_1bit');
});

test('buildSizeBreakdown recommends smart_images for heavy vector PDF with embedded photos', () => {
  const sections: SectionItem[] = [
    makeSection({
      id: 1,
      title: 'Appendix B — Illustrated Report',
      sources: [
        {
          id: 11,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'report.pdf',
          fileSizeKB: 1800,
          fileType: 'pdf',
          mode: 'vector',
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          pdfDiagnostics: {
            kind: 'vector_with_photos',
            pageCount: 8,
            hasSelectableText: true,
            imageCount: 6,
            recompressibleImageCount: 6,
            imageBytesKB: 1650,
          },
          cache: createEmptyCache(),
        },
      ],
    }),
  ];

  const breakdown = buildSizeBreakdown(sections, { 1: 1800 }, 1945, 'en');
  assert.equal(breakdown.topHints.length, 1);
  assert.equal(breakdown.topHints[0].action, 'enable_smart_images');
  assert.match(breakdown.topHints[0].label, /Smart Compress/);
});
