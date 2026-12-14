/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_PLAYBOOKS_REVIEWED_AT,
  formatPlaybookAsAdvisoryPrompt,
  getEmbeddedAgentPlaybook,
  getEmbeddedAgentPlaybooks,
} from './agentPlaybooks';

test('getEmbeddedAgentPlaybooks exposes all 5 advisory civic workflows in both EN and RU', () => {
  const en = getEmbeddedAgentPlaybooks('en');
  const ru = getEmbeddedAgentPlaybooks('ru');

  assert.equal(en.length, 5);
  assert.equal(ru.length, 5);
  assert.deepEqual(
    en.map((p) => p.id),
    [
      'appeal-drafting-from-evidence',
      'appeal-dossier-assembly',
      'privacy-public-release',
      'rebuttal-second-wave',
      'signature-sheets-campaign',
    ],
  );
  for (let i = 0; i < en.length; i++) {
    assert.ok(en[i].skillPath.startsWith('.agents/skills/'));
    assert.equal(en[i].guidanceMode, 'advisory');
    assert.equal(en[i].optional, true);
    assert.equal(en[i].precedence, 'model-judgment-within-invariants');
    assert.equal(en[i].reviewedAt, AGENT_PLAYBOOKS_REVIEWED_AT);
    assert.ok(en[i].hardInvariants.length >= 2);
    assert.ok(ru[i].hardInvariants.length >= 2);
    assert.ok(en[i].outcomeCriteria.length >= 2);
    assert.ok(ru[i].outcomeCriteria.length >= 2);
    assert.ok(en[i].steps.length >= 3);
    assert.ok(ru[i].steps.length >= 3);
    assert.ok(en[i].keyTools.length >= 4);
    assert.notEqual(en[i].title, ru[i].title);
  }
});

test('getEmbeddedAgentPlaybook resolves by ID and formatPlaybookAsAdvisoryPrompt frames optionality clearly', () => {
  const found = getEmbeddedAgentPlaybook('appeal-drafting-from-evidence', 'ru');
  assert.ok(found);
  assert.equal(found.id, 'appeal-drafting-from-evidence');
  assert.ok(found.keyTools.includes('appeal_scan_and_mask_text_pii'));
  assert.equal(getEmbeddedAgentPlaybook('nonexistent-skill', 'en'), null);

  const privacy = getEmbeddedAgentPlaybook('privacy-public-release', 'en');
  assert.ok(privacy);
  assert.ok(privacy.keyTools.includes('appeal_scan_and_mask_text_pii'));
  assert.ok(privacy.keyTools.includes('appeal_set_source_redactions'));

  const promptRu = formatPlaybookAsAdvisoryPrompt(found, 'ru', 'Дело о дороге, 3 ответа мэрии');
  assert.ok(promptRu.includes('опциональный ориентир'));
  assert.ok(promptRu.includes('model-judgment-within-invariants'));
  assert.ok(promptRu.includes('Непреложные инварианты'));
  assert.ok(promptRu.includes('Дело о дороге, 3 ответа мэрии'));

  const promptEn = formatPlaybookAsAdvisoryPrompt(privacy, 'en');
  assert.ok(promptEn.includes('optional baseline playbook'));
  assert.ok(promptEn.includes('Hard Invariants'));
  assert.ok(promptEn.includes('Target Outcome Criteria'));
});
