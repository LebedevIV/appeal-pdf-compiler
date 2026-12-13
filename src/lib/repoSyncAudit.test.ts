/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditRepoSync,
  buildChangeImpactPlan,
  getExpectedScreenshotTargets,
  type RepoSyncSnapshot,
} from './repoSyncAudit';

function createHealthySnapshot(): RepoSyncSnapshot {
  const shots: Record<string, number | null> = {};
  for (const target of getExpectedScreenshotTargets()) {
    shots[target.relPath] = 120_000;
  }
  return {
    truth: {
      packageVersion: '6.6.1',
      agentApiVersion: '1.5.0',
      agentApiMethodCount: 37,
      webMcpToolCount: 18,
      mcpServerVersion: '6.5.3',
      mcpToolCount: 9,
    },
    docs: {
      agentsMd: [
        'window.__APPEAL_COMPILER_API__ v1.5.0 (37 methods)',
        'WebMCP registers 18 browser AI-agent tools',
        'Local stdio MCP exposing 9 tools',
        '.agents/skills/change-sync-autopilot/SKILL.md',
        '.agents/skills/repo-release-workflow/SKILL.md',
      ].join('\n'),
      claudeMd: 'Follow all repository instructions in @AGENTS.md.',
      copilotInstructionsMd: 'Read and follow all repository instructions in `AGENTS.md`.',
      aiAgentGuideMd: 'API v1.5.0 | WebMCP (18 tools) | stdio MCP (9 tools)',
      llmsTxt: 'window.__APPEAL_COMPILER_API__ v1.5.0 | WebMCP 18 tools | stdio MCP 9 tools',
      helpGuideTsx: 'window.__APPEAL_COMPILER_API__ (v1.5.0)',
      readmeEnMd:
        'docs/screenshots/workspace-en-light.png\ndocs/screenshots/workspace-en-dark.png',
      readmeRuMd:
        'docs/screenshots/workspace-ru-light.png\ndocs/screenshots/workspace-ru-dark.png',
    },
    methodologyRuFiles: ['01-evidence.md', '02-routing.md'],
    methodologyEnFiles: ['01-evidence.md', '02-routing-en.md'],
    templateRuFiles: ['universal_signature_sheets.html', 'rebuttal_brushoff_matrix.html'],
    templateEnFiles: ['universal_signature_sheets.html', 'rebuttal_brushoff_matrix.html'],
    screenshotSizes: shots,
    discoveredTestFiles: ['src/lib/agentApi.test.ts', 'src/lib/repoSyncAudit.test.ts'],
    packageTestScript:
      'node --test --import tsx src/lib/agentApi.test.ts src/lib/repoSyncAudit.test.ts',
    skillFolderNames: ['change-sync-autopilot', 'repo-release-workflow'],
    straySandboxFiles: [],
  };
}

test('getExpectedScreenshotTargets generates full locale x theme matrix', () => {
  const targets = getExpectedScreenshotTargets(['en', 'ru'], ['light', 'dark']);
  assert.deepEqual(
    targets.map((t) => t.relPath),
    [
      'docs/screenshots/workspace-en-light.png',
      'docs/screenshots/workspace-en-dark.png',
      'docs/screenshots/workspace-ru-light.png',
      'docs/screenshots/workspace-ru-dark.png',
    ],
  );
});

test('auditRepoSync passes cleanly on a fully synchronized repository snapshot', () => {
  const res = auditRepoSync(createHealthySnapshot());
  assert.equal(res.ok, true);
  assert.deepEqual(res.issues, []);
  assert.ok(res.checkedCount >= 20);
});

test('auditRepoSync catches connector version/count drift, missing bilingual parity, stale routers, unregistered tests, missing screenshots, and stray sandbox files', () => {
  const snap = createHealthySnapshot();
  snap.docs.agentsMd = 'window.__APPEAL_COMPILER_API__ v1.4.0 | WebMCP 16 tools | stdio MCP 7 tools';
  snap.docs.claudeMd = 'Read @AGENTS.md and hardware rules in @skills/.';
  snap.methodologyEnFiles = ['01-evidence.md'];
  snap.templateEnFiles = ['universal_signature_sheets.html'];
  snap.screenshotSizes['docs/screenshots/workspace-ru-dark.png'] = null;
  snap.discoveredTestFiles.push('src/lib/newFeature.test.ts');
  snap.straySandboxFiles = ['public/assets/aistudio/leak.png'];

  const res = auditRepoSync(snap);
  assert.equal(res.ok, false);

  const codes = new Set(res.issues.map((i) => i.code));
  assert.ok(codes.has('connector_version_drift'));
  assert.ok(codes.has('connector_count_drift'));
  assert.ok(codes.has('bilingual_methodology_mismatch'));
  assert.ok(codes.has('bilingual_templates_mismatch'));
  assert.ok(codes.has('screenshot_missing_or_small'));
  assert.ok(codes.has('unregistered_test_file'));
  assert.ok(codes.has('agent_router_missing_or_broken'));
  assert.ok(codes.has('skill_not_routed'));
  assert.ok(codes.has('sandbox_stray_files'));
});

test('auditRepoSync rejects bloated agent routers with duplicated rules or CLAUDE.md missing @AGENTS.md', () => {
  const snap = createHealthySnapshot();
  snap.docs.claudeMd = 'Follow AGENTS.md.';
  snap.docs.copilotInstructionsMd = [
    'Follow AGENTS.md.',
    ...Array.from({ length: 16 }, (_, i) => `Duplicated rule #${i + 1}`),
  ].join('\n');

  const res = auditRepoSync(snap);
  assert.equal(res.ok, false);
  const routerIssues = res.issues.filter((i) => i.code === 'agent_router_missing_or_broken');
  assert.equal(routerIssues.length, 2);
});

test('buildChangeImpactPlan maps changed UI & connector files to screenshots, bilingual help, and AI connector actions', () => {
  const plan = buildChangeImpactPlan([
    'src/components/RedactionModal.tsx',
    'src/lib/pdfRedaction.ts',
    'templates/universal_signature_sheets.html',
  ]);
  assert.equal(plan.needsScreenshots, true);
  assert.equal(plan.needsConnectorSync, true);
  assert.equal(plan.needsBilingualHelpSync, true);
  const categories = new Set(plan.actions.map((a) => a.category));
  assert.ok(categories.has('ui_visual'));
  assert.ok(categories.has('ai_connectors'));
  assert.ok(categories.has('pdf_engine'));
  assert.ok(categories.has('templates_methodology'));
});

test('auditRepoSync enforces 100% Browser API <-> WebMCP parity and embedded playbook sync', () => {
  const healthy = createHealthySnapshot();
  healthy.skillFolderNames.push('appeal-dossier-assembly');
  healthy.docs.agentsMd += '\n.agents/skills/appeal-dossier-assembly/SKILL.md';
  healthy.agentApiMethodNames = ['getState', 'compile'];
  healthy.webMcpBridgeSource = 'execute: () => api.getState(); execute: () => api.compile({});';
  healthy.embeddedPlaybookIds = ['appeal-dossier-assembly'];

  const passRes = auditRepoSync(healthy);
  assert.equal(passRes.ok, true);

  const broken = createHealthySnapshot();
  broken.agentApiMethodNames = ['getState', 'compileSingleSection'];
  broken.webMcpBridgeSource = 'execute: () => api.getState();';
  broken.embeddedPlaybookIds = ['non-existent-playbook'];

  const failRes = auditRepoSync(broken);
  assert.equal(failRes.ok, false);
  const codes = new Set(failRes.issues.map((i) => i.code));
  assert.ok(codes.has('api_webmcp_parity_gap'));
  assert.ok(codes.has('embedded_playbook_drift'));
});

test('auditRepoSync flags undocumented appeal_set_settings keys in AI_AGENT_GUIDE.md and classifies pdfRedactionTextLayer.ts as pdf_engine', () => {
  const healthy = createHealthySnapshot();
  healthy.docs.aiAgentGuideMd += '\napi.setSettings({ preset: "1945", redactionStyle: "graphite_pii" })';
  healthy.webMcpSetSettingsKeys = ['preset', 'redactionStyle'];
  assert.equal(auditRepoSync(healthy).ok, true);

  const missing = createHealthySnapshot();
  missing.docs.aiAgentGuideMd += '\napi.setSettings({ preset: "1945" })';
  missing.webMcpSetSettingsKeys = ['preset', 'redactionStyle'];
  const failRes = auditRepoSync(missing);
  assert.equal(failRes.ok, false);
  assert.ok(
    failRes.issues.some(
      (i) => i.code === 'undocumented_setting_key' && i.message.includes('redactionStyle'),
    ),
  );

  const plan = buildChangeImpactPlan(['src/lib/pdfRedactionTextLayer.ts']);
  assert.equal(plan.needsBilingualHelpSync, true);
  assert.ok(plan.actions.some((a) => a.category === 'pdf_engine'));
});

