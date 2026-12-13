/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { SectionItem } from '../types/compiler';
import { createEmptyCache } from './compilerLogic';
import {
  buildUnifiedReviewQueue,
  encodeReviewDeepLinkHash,
  findNextPendingReviewItem,
  normalizeAgentReviewQueueInput,
  parseReviewDeepLinkHash,
} from './reviewQueue';

function makeMockSections(): SectionItem[] {
  return [
    {
      id: 10,
      title: 'Appendix 1. Agency Reply',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [
        {
          id: 101,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'reply.pdf',
          fileSizeKB: 120,
          fileType: 'pdf',
          mode: 'vector',
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          redactions: [
            {
              id: 'pii-p1-1-address',
              page: 1,
              x: 0.55,
              y: 0.28,
              w: 0.35,
              h: 0.05,
              origin: 'ai_suggested',
              reviewStatus: 'pending',
              category: 'address',
              reason: 'Residential address (PII)',
            },
            {
              id: 'pii-p1-2-email',
              page: 1,
              x: 0.55,
              y: 0.35,
              w: 0.22,
              h: 0.02,
              origin: 'ai_suggested',
              reviewStatus: 'approved',
              category: 'email',
              reason: 'Personal email (PII)',
            },
          ],
          cache: createEmptyCache(),
        },
      ],
    },
    {
      id: 20,
      title: 'Appendix 2. Photo Exhibit',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [
        {
          id: 201,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'scan.jpg',
          fileSizeKB: 350,
          fileType: 'image',
          mode: 'compress_all',
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: createEmptyCache(),
        },
      ],
    },
  ];
}

test('encodeReviewDeepLinkHash and parseReviewDeepLinkHash round-trip cleanly', () => {
  const hash = encodeReviewDeepLinkHash({
    sectionId: 10,
    sourceId: 101,
    page: 2,
    rectId: 'pii-p2-1-email',
  });
  assert.equal(hash, '#review=s10-src101-p2-rpii-p2-1-email');

  const parsed = parseReviewDeepLinkHash(hash);
  assert.deepEqual(parsed, {
    sectionId: 10,
    sourceId: 101,
    page: 2,
    rectId: 'pii-p2-1-email',
  });

  assert.deepEqual(parseReviewDeepLinkHash('#review=s20'), { sectionId: 20 });
  assert.equal(parseReviewDeepLinkHash('#other-anchor'), null);
  assert.equal(parseReviewDeepLinkHash(''), null);
});

test('buildUnifiedReviewQueue merges pending AI redactions and custom agent items without duplicating covered rectIds', () => {
  const sections = makeMockSections();
  const custom = normalizeAgentReviewQueueInput([
    // Duplicate of auto box -> should be deduplicated
    {
      sectionId: 10,
      sourceId: 101,
      page: 1,
      rectId: 'pii-p1-1-address',
      severity: 'pii',
      title: 'Duplicate address item',
    },
    // Distinct custom item on Appendix 2
    {
      sectionId: 20,
      sourceId: 201,
      page: 1,
      severity: 'warning',
      title: 'Check blue stamp orientation',
      note: 'Scan may need 90° clockwise rotation',
    },
    // Non-existent section -> ignored safely
    {
      sectionId: 999,
      title: 'Ghost section',
    },
  ]);

  const queue = buildUnifiedReviewQueue({ sections, agentItems: custom, locale: 'en' });
  assert.equal(queue.totalCount, 2);
  assert.equal(queue.pendingCount, 2);
  assert.equal(queue.piiPendingCount, 1);
  assert.equal(queue.customPendingCount, 1);
  assert.equal(queue.items[0].origin, 'auto_pii_box');
  assert.equal(queue.items[0].rectId, 'pii-p1-1-address');
  assert.equal(queue.items[0].canOpenRedaction, true);
  assert.equal(queue.items[1].origin, 'agent_custom');
  assert.equal(queue.items[1].sectionId, 20);
  assert.equal(queue.items[1].deepLinkHash, '#review=s20-src201-p1');

  const next = findNextPendingReviewItem(queue.items, {
    sectionId: 10,
    sourceId: 101,
    rectId: 'pii-p1-1-address',
  });
  assert.ok(next);
  assert.equal(next.sectionId, 20);
});
