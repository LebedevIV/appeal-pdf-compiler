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
  assert.ok(manifestEn.methods.includes('setSectionExcluded(sectionId, excluded)'));

  const manifestRu = buildAgentCapabilityManifest('ru');
  assert.ok(manifestRu.portalPresets.some((p) => p.label.includes('Госдума')));
});

test('buildAgentStateSnapshot serializes sections, excluded counts, and compilation summary cleanly', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
    'en',
  );
  demo[1].excluded = true;

  const snap = buildAgentStateSnapshot({
    locale: 'en',
    activeView: 'compiler',
    projectTitle: 'Collective Petition',
    isProjectTitleLocked: true,
    settings: DEFAULT_SETTINGS,
    isCompiling: false,
    statusTone: 'ok',
    statusMessage: 'Ready',
    sections: demo,
    privacyRisks: [],
    compilation: null,
    summaryText: '',
    isCompilationStale: false,
  });

  assert.equal(snap.apiVersion, AGENT_API_VERSION);
  assert.equal(snap.hasActiveSources, true);
  assert.deepEqual(snap.excludedCounts, {
    excludedSections: 1,
    excludedSources: 0,
    includedSections: 1,
  });
  assert.equal(snap.sections.length, 2);
  assert.equal(snap.sections[0].excluded, false);
  assert.equal(snap.sections[0].compilable, true);
  assert.equal(snap.sections[1].excluded, true);
  assert.equal(snap.sections[1].compilable, false);
  assert.equal(snap.compilation, null);
});
