/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { getEmbeddedAgentPlaybook, getEmbeddedAgentPlaybooks } from './agentPlaybooks';

test('getEmbeddedAgentPlaybooks exposes all 4 civic workflows in both EN and RU', () => {
  const en = getEmbeddedAgentPlaybooks('en');
  const ru = getEmbeddedAgentPlaybooks('ru');

  assert.equal(en.length, 4);
  assert.equal(ru.length, 4);
  assert.deepEqual(
    en.map((p) => p.id),
    [
      'appeal-dossier-assembly',
      'privacy-public-release',
      'rebuttal-second-wave',
      'signature-sheets-campaign',
    ],
  );
  for (let i = 0; i < en.length; i++) {
    assert.ok(en[i].skillPath.startsWith('.agents/skills/'));
    assert.ok(en[i].steps.length >= 3);
    assert.ok(ru[i].steps.length >= 3);
    assert.ok(en[i].keyTools.length >= 4);
    assert.notEqual(en[i].title, ru[i].title);
  }
});

test('getEmbeddedAgentPlaybook resolves by ID and returns null for unknown IDs', () => {
  const found = getEmbeddedAgentPlaybook('privacy-public-release', 'ru');
  assert.ok(found);
  assert.equal(found.id, 'privacy-public-release');
  assert.ok(found.keyTools.includes('appeal_set_source_redactions'));
  assert.equal(getEmbeddedAgentPlaybook('nonexistent-skill', 'en'), null);
});
