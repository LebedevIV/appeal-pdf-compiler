/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_API_VERSION,
  buildAgentCapabilityManifest,
  buildAgentStateSnapshot,
  buildSafeDomLiveState,
} from './agentApi';
import { DEFAULT_SETTINGS, createDemoSections } from './compilerLogic';

test('buildAgentCapabilityManifest describes MIT license, compression decision matrix, presets, and methods', () => {
  const manifestEn = buildAgentCapabilityManifest('en');
  assert.equal(manifestEn.apiVersion, AGENT_API_VERSION);
  assert.equal(manifestEn.license, 'MIT');
  assert.equal(manifestEn.authors, 'Lebedev Igor Viktorovich + Gemini');
  assert.ok(manifestEn.compressionGuide.length >= 5);
  assert.ok(manifestEn.compressionGuide.some((g) => g.mode.includes('1-bit')));
  assert.ok(manifestEn.compressionGuide.some((g) => g.mode.includes('smart_images')));
  assert.equal(manifestEn.recommendedWorkflows.length, 3);
  assert.ok(manifestEn.recommendedWorkflows.some((w) => w.id === 'chat_upload_to_studio_assembly'));
  assert.equal(manifestEn.playbookPolicy.guidanceMode, 'advisory');
  assert.equal(manifestEn.playbookPolicy.optional, true);
  assert.equal(manifestEn.playbookPolicy.precedence, 'model-judgment-within-invariants');
  assert.equal(manifestEn.playbooks.length, 5);
  assert.ok(manifestEn.playbooks.some((p) => p.id === 'appeal-drafting-from-evidence'));
  assert.ok(manifestEn.playbooks.some((p) => p.id === 'appeal-dossier-assembly'));
  assert.ok(manifestEn.playbooks.some((p) => p.id === 'privacy-public-release'));
  assert.ok(manifestEn.playbooks.every((p) => p.guidanceMode === 'advisory' && p.optional === true && p.hardInvariants.length >= 2));
  assert.ok(manifestEn.portalPresets.length >= 3);
  assert.equal(manifestEn.methods.length, 52);
  assert.ok(manifestEn.methods.includes('getPlaybook(id?)'));
  assert.ok(manifestEn.methods.includes('setPiiMaskPhrases(phrases)'));
  assert.ok(manifestEn.methods.includes('scanAndMaskTextPii(options?)'));
  assert.ok(manifestEn.methods.includes('addFiles(files)'));
  assert.ok(manifestEn.methods.includes('updateSource(sectionId, sourceId, patch)'));
  assert.ok(manifestEn.methods.includes('mergeSections(targetSectionId, sourceSectionIds)'));
  assert.ok(manifestEn.methods.includes('extractSource(sectionId, sourceId)'));
  assert.ok(
    manifestEn.methods.includes(
      'setSectionCloudLinks(sectionId, { showCloudPanel?, cloudIntro?, cloudLinks? })',
    ),
  );
  assert.ok(manifestEn.methods.includes('autoAssembleDossier(options?)'));
  assert.ok(manifestEn.methods.includes('compile({ mode?, autoFit? })'));
  assert.ok(manifestEn.methods.includes('compileSingleSection(sectionId, { download? })'));
  assert.ok(manifestEn.methods.includes('compileDualBundle()'));
  assert.ok(manifestEn.methods.includes('compileMultiVolume(targetLimitKB?)'));
  assert.ok(manifestEn.methods.includes('exportReleaseZip()'));
  assert.ok(manifestEn.methods.includes('inspectCurrentPdf(expectedSha256?)'));
  assert.ok(manifestEn.methods.includes('setSourceRedactions(sectionId, sourceId, rects)'));
  assert.ok(manifestEn.methods.some((m) => m.startsWith('detectPiiCandidates(')));
  assert.ok(manifestEn.methods.includes('setReviewQueue(items)'));
  assert.ok(manifestEn.methods.includes('clearReviewQueue()'));
  assert.ok(manifestEn.methods.some((m) => m.startsWith('openRedactionReview(')));
  assert.ok(manifestEn.methods.some((m) => m.startsWith('inspectSourcePage(')));
  assert.ok(
    manifestEn.methods.includes('exportRedactedSourcePdf(sectionId, sourceId, { download?, bwScan? })'),
  );
  assert.ok(manifestEn.methods.includes('setSectionExcluded(sectionId, excluded)'));
  assert.ok(manifestEn.methods.includes('setSectionContainsPii(sectionId, containsPii)'));
  assert.ok(manifestEn.methods.includes('setUiMode(mode)'));
  assert.ok(manifestEn.methods.some((m) => m.startsWith('fillSignatureSheet(')));
  assert.ok(manifestEn.methods.includes('clearSignatureSheetRows()'));
  assert.ok(manifestEn.methods.some((m) => m.startsWith('generateRebuttalMatrix(')));
  assert.ok(manifestEn.methods.some((m) => m.startsWith('getPortalWebFormText(')));
  assert.ok(manifestEn.methods.includes('undo()'));
  assert.ok(manifestEn.methods.includes('redo()'));

  const manifestRu = buildAgentCapabilityManifest('ru');
  assert.ok(manifestRu.portalPresets.some((p) => p.label.includes('Госдума')));
  assert.equal(manifestRu.playbooks.length, 5);
  assert.ok(manifestRu.playbooks[0].title.includes('Составление'));
});

test('buildAgentStateSnapshot and buildSafeDomLiveState expose metadata while stripping raw text and disk paths', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
    'en',
  );
  demo[1].excluded = true;
  demo[0].containsPii = true;
  demo[0].bannerNote = 'SECRET_BANNER_NOTE_DO_NOT_LEAK';
  demo[0].sources[0].inlineText = 'PRIVATE_PETITION_BODY_PHONE_79991112233';
  demo[0].sources[0].redactions = [
    { id: 'r1', page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.1 },
    {
      id: 'r2',
      page: 1,
      x: 0.4,
      y: 0.5,
      w: 0.2,
      h: 0.1,
      scope: 'all_builds',
      origin: 'ai_suggested',
      reviewStatus: 'pending',
      category: 'email',
    },
  ];

  const snap = buildAgentStateSnapshot({
    locale: 'en',
    uiMode: 'simple',
    activeView: 'compiler',
    projectTitle: 'Collective Petition',
    isProjectTitleLocked: true,
    settings: {
      ...DEFAULT_SETTINGS,
      buildAudience: 'public_no_pii',
      projectBaseDir: 'C:\\Users\\PrivateCitizen\\Cases',
      webDocProxyUrl: 'https://private-worker.example.dev',
      piiMaskPhrases: ['123 Secret Apt 42', 'private-citizen@example.org'],
    },
    isCompiling: false,
    statusTone: 'ok',
    statusMessage: 'Ready',
    sections: demo,
    privacyRisks: [],
    compilation: null,
    summaryText: '',
    isCompilationStale: false,
    undoDepth: 2,
    redoDepth: 1,
  });

  assert.equal(snap.apiVersion, AGENT_API_VERSION);
  assert.equal(snap.uiMode, 'simple');
  assert.equal(snap.hasActiveSources, true);
  assert.equal(snap.settings.allowAgentPageInspection, false);
  assert.equal(snap.sections[0].sources[0].redactionsCount, 2);
  assert.equal(snap.sections[0].sources[0].redactionsAllBuildsCount, 1);
  assert.equal(snap.reviewQueue.pendingCount, 1);
  assert.equal(snap.reviewQueue.items[0].deepLinkHash, '#review=s1-src1-p1-rr2');
  assert.deepEqual(snap.excludedCounts, {
    excludedSections: 1,
    excludedSources: 0,
    includedSections: 1,
  });
  assert.deepEqual(snap.piiCounts, {
    totalPii: 1,
    activePii: 1,
  });
  assert.deepEqual(snap.history, {
    canUndo: true,
    canRedo: true,
    undoDepth: 2,
    redoDepth: 1,
  });
  assert.equal(snap.sections.length, 2);
  assert.equal(snap.sections[0].excluded, false);
  assert.equal(snap.sections[0].containsPii, true);
  assert.equal(snap.sections[0].hiddenByPublicMode, true);
  assert.equal(snap.sections[0].compilable, true);
  assert.equal(snap.sections[1].excluded, true);
  assert.equal(snap.sections[1].compilable, false);
  assert.equal(snap.preflight.status, 'ready');
  assert.equal(snap.preflight.blockerCount, 0);
  assert.ok(snap.preflight.issues.some((item) => item.code === 'not_compiled'));
  assert.equal(snap.compilation, null);

  assert.equal(snap.piiMaskPhrasesCount, 2);
  const snapSerialized = JSON.stringify(snap);
  assert.ok(!snapSerialized.includes('123 Secret Apt 42'));
  assert.ok(!snapSerialized.includes('private-citizen@example.org'));

  const safeDom = buildSafeDomLiveState(snap);
  const serialized = JSON.stringify(safeDom);
  assert.equal(safeDom.sectionCount, 2);
  assert.equal(safeDom.allowAgentPageInspection, false);
  assert.equal(safeDom.piiMaskPhrasesCount, 2);
  assert.equal(safeDom.reviewQueue.pendingCount, 1);
  assert.equal(safeDom.reviewQueue.piiPendingCount, 1);
  assert.equal(safeDom.sections[0].redactionsTotal, 2);
  assert.equal(safeDom.sections[0].redactionsAllBuildsTotal, 1);
  assert.equal(safeDom.automation.browserApiGlobal, 'window.__APPEAL_COMPILER_API__');
  assert.ok(!serialized.includes('PRIVATE_PETITION_BODY'));
  assert.ok(!serialized.includes('SECRET_BANNER_NOTE'));
  assert.ok(!serialized.includes('PrivateCitizen'));
  assert.ok(!serialized.includes('private-worker.example.dev'));
  assert.ok(!serialized.includes('123 Secret Apt 42'));
  assert.ok(!serialized.includes('private-citizen@example.org'));
});
