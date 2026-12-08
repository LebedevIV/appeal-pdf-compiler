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
  assert.ok(manifestEn.portalPresets.length >= 3);
  assert.ok(manifestEn.methods.includes('compile({ mode?, autoFit? })'));
  assert.ok(manifestEn.methods.includes('compileDualBundle()'));
  assert.ok(manifestEn.methods.includes('compileMultiVolume(targetLimitKB?)'));
  assert.ok(manifestEn.methods.includes('setSectionExcluded(sectionId, excluded)'));
  assert.ok(manifestEn.methods.includes('setSectionContainsPii(sectionId, containsPii)'));
  assert.ok(manifestEn.methods.includes('setUiMode(mode)'));
  assert.ok(manifestEn.methods.includes('undo()'));
  assert.ok(manifestEn.methods.includes('redo()'));

  const manifestRu = buildAgentCapabilityManifest('ru');
  assert.ok(manifestRu.portalPresets.some((p) => p.label.includes('Госдума')));
});

test('buildAgentStateSnapshot serializes sections, excluded counts, PII counts, and compilation summary cleanly', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
    'en',
  );
  demo[1].excluded = true;
  demo[0].containsPii = true;

  const snap = buildAgentStateSnapshot({
    locale: 'en',
    uiMode: 'simple',
    activeView: 'compiler',
    projectTitle: 'Collective Petition',
    isProjectTitleLocked: true,
    settings: { ...DEFAULT_SETTINGS, buildAudience: 'public_no_pii' },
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
});
