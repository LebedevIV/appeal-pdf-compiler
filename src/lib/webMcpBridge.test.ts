/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppealCompilerAgentApi } from './agentApi';
import {
  buildWebMcpToolDefinitions,
  registerWebMcpTools,
  type WebMcpToolDefinition,
} from './webMcpBridge';

function createStubApi(): { api: AppealCompilerAgentApi; calls: string[] } {
  const calls: string[] = [];
  const api = {
    version: '1.2.0',
    getManifest: () => {
      calls.push('getManifest');
      return { apiVersion: '1.2.0' } as never;
    },
    getState: () => {
      calls.push('getState');
      return { uiMode: 'advanced' } as never;
    },
    setUiMode: (mode: string) => {
      calls.push(`setUiMode:${mode}`);
    },
    setSettings: (patch: Record<string, unknown>) => {
      calls.push(`setSettings:${JSON.stringify(patch)}`);
    },
    addTextSection: (input: { title: string; text: string }) => {
      calls.push(`addTextSection:${input.title}`);
      return { sectionId: 10, index: 0 };
    },
    setSectionExcluded: (id: number, excluded: boolean) => {
      calls.push(`setSectionExcluded:${id}:${excluded}`);
      return true;
    },
    setSectionContainsPii: (id: number, pii: boolean) => {
      calls.push(`setSectionContainsPii:${id}:${pii}`);
      return true;
    },
    compile: async () => {
      calls.push('compile');
      return { ok: true, totalKB: 42, totalPages: 2 };
    },
    compileDualBundle: async () => {
      calls.push('compileDualBundle');
      return { ok: true };
    },
    compileMultiVolume: async (limit?: number) => {
      calls.push(`compileMultiVolume:${limit ?? 'default'}`);
      return { ok: true };
    },
    exportReleaseZip: async () => {
      calls.push('exportReleaseZip');
      return { ok: true, fileName: 'Demo_Release_Package.zip', sizeKB: 88 };
    },
    inspectCurrentPdf: async (expected?: string) => {
      calls.push(`inspectCurrentPdf:${expected ?? ''}`);
      return { ok: true };
    },
  } as unknown as AppealCompilerAgentApi;

  return { api, calls };
}

test('registerWebMcpTools safely no-ops when navigator.modelContext is unavailable', () => {
  const { api } = createStubApi();
  const res = registerWebMcpTools(api, {});
  assert.equal(res.supported, false);
  assert.equal(res.registeredCount, 0);
  assert.equal(res.mode, 'unsupported');
  res.unregister();
});

test('registerWebMcpTools registers tools via registerTool, executes them, and cleans up', async () => {
  const { api, calls } = createStubApi();
  const registered: WebMcpToolDefinition[] = [];
  const unregistered: string[] = [];

  const res = registerWebMcpTools(api, {
    modelContext: {
      registerTool: (tool) => registered.push(tool),
      unregisterTool: (name) => unregistered.push(name),
    },
  });

  assert.equal(res.supported, true);
  assert.equal(res.mode, 'registerTool');
  assert.equal(res.registeredCount, 11);
  assert.equal(registered.length, 11);

  const byName = new Map(registered.map((t) => [t.name, t]));
  await byName.get('appeal_set_ui_mode')!.execute({ mode: 'simple' });
  await byName.get('appeal_set_settings')!.execute({ targetLimitKB: 50, buildAudience: 'public_no_pii' });
  await byName.get('appeal_toggle_section')!.execute({ sectionId: 3, excluded: true, containsPii: true });
  await byName.get('appeal_export_release_zip')!.execute({});
  await byName.get('appeal_inspect_current_pdf')!.execute({ expectedSha256: 'abc' });

  assert.ok(calls.includes('setUiMode:simple'));
  // targetLimitKB clamped to 150 floor
  assert.ok(calls.includes('setSettings:{"targetLimitKB":150,"buildAudience":"public_no_pii"}'));
  assert.ok(calls.includes('setSectionExcluded:3:true'));
  assert.ok(calls.includes('setSectionContainsPii:3:true'));
  assert.ok(calls.includes('exportReleaseZip'));
  assert.ok(calls.includes('inspectCurrentPdf:abc'));

  res.unregister();
  assert.equal(unregistered.length, 11);
});

test('registerWebMcpTools supports provideContext / clearContext fallback surface', () => {
  const { api } = createStubApi();
  let providedCount = 0;
  let cleared = false;

  const defs = buildWebMcpToolDefinitions(api);
  assert.equal(defs.length, 11);

  const res = registerWebMcpTools(api, {
    modelContext: {
      provideContext: ({ tools }) => {
        providedCount = tools.length;
      },
      clearContext: () => {
        cleared = true;
      },
    },
  });

  assert.equal(res.supported, true);
  assert.equal(res.mode, 'provideContext');
  assert.equal(providedCount, 11);
  res.unregister();
  assert.equal(cleared, true);
});
