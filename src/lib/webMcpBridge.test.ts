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
    version: '1.4.0',
    getManifest: () => {
      calls.push('getManifest');
      return { apiVersion: '1.4.0' } as never;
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
    setSourceOutlineTitle: (secId: number, srcId: number, title: string) => {
      calls.push(`setSourceOutlineTitle:${secId}:${srcId}:${title}`);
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
    fillSignatureSheet: (input?: { bulkText?: string; signingMonth?: string }) => {
      calls.push(`fillSignatureSheet:${input?.signingMonth ?? ''}:${input?.bulkText ?? ''}`);
      return {
        ok: true,
        filledRowCount: 2,
        rowCount: 14,
        registryRowCount: 10,
        containsPii: true,
        bytes: 12000,
        html: '<html></html>',
        downloaded: false,
      };
    },
    clearSignatureSheetRows: () => {
      calls.push('clearSignatureSheetRows');
      return { ok: true };
    },
    generateRebuttalMatrix: (input?: { oversightBody?: string }) => {
      calls.push(`generateRebuttalMatrix:${input?.oversightBody ?? ''}`);
      return { ok: true, bytes: 9000, html: '<html></html>', downloaded: false };
    },
    getPortalWebFormText: async (opts?: { charLimit?: number | null }) => {
      calls.push(`getPortalWebFormText:${opts?.charLimit ?? 'none'}`);
      return {
        ok: true,
        sectionId: 1,
        sectionTitle: 'Petition',
        text: 'Sample petition',
        charCount: 15,
        wordCount: 2,
        limitChars: opts?.charLimit ?? null,
        remainingChars: opts?.charLimit ? opts.charLimit - 15 : null,
        percentUsed: 0.4,
        status: 'ok',
        fitsLimit: true,
      };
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
  assert.equal(res.registeredCount, 16);
  assert.equal(registered.length, 16);

  const byName = new Map(registered.map((t) => [t.name, t]));
  await byName.get('appeal_set_ui_mode')!.execute({ mode: 'simple' });
  await byName.get('appeal_set_settings')!.execute({ targetLimitKB: 50, buildAudience: 'public_no_pii' });
  await byName.get('appeal_toggle_section')!.execute({ sectionId: 3, excluded: true, containsPii: true });
  await byName.get('appeal_set_source_outline_title')!.execute({
    sectionId: 3,
    sourceId: 7,
    outlineTitle: 'Ответ мэрии 18.11.2026',
  });
  await byName.get('appeal_export_release_zip')!.execute({});
  await byName.get('appeal_inspect_current_pdf')!.execute({ expectedSha256: 'abc' });
  await byName.get('appeal_fill_signature_sheet')!.execute({
    signingMonth: '12',
    bulkText: 'Ivanov I.I.; Moscow, test@example.ru',
  });
  await byName.get('appeal_clear_signature_sheet')!.execute({});
  await byName.get('appeal_generate_rebuttal_matrix')!.execute({
    oversightBody: 'Prosecutor Office',
  });
  await byName.get('appeal_get_portal_web_form_text')!.execute({ charLimit: 4000 });

  assert.ok(calls.includes('setUiMode:simple'));
  // targetLimitKB clamped to 150 floor
  assert.ok(calls.includes('setSettings:{"targetLimitKB":150,"buildAudience":"public_no_pii"}'));
  assert.ok(calls.includes('setSectionExcluded:3:true'));
  assert.ok(calls.includes('setSectionContainsPii:3:true'));
  assert.ok(calls.includes('setSourceOutlineTitle:3:7:Ответ мэрии 18.11.2026'));
  assert.ok(calls.includes('exportReleaseZip'));
  assert.ok(calls.includes('inspectCurrentPdf:abc'));
  assert.ok(calls.includes('fillSignatureSheet:12:Ivanov I.I.; Moscow, test@example.ru'));
  assert.ok(calls.includes('clearSignatureSheetRows'));
  assert.ok(calls.includes('generateRebuttalMatrix:Prosecutor Office'));
  assert.ok(calls.includes('getPortalWebFormText:4000'));

  res.unregister();
  assert.equal(unregistered.length, 16);
});

test('registerWebMcpTools supports provideContext / clearContext fallback surface', () => {
  const { api } = createStubApi();
  let providedCount = 0;
  let cleared = false;

  const defs = buildWebMcpToolDefinitions(api);
  assert.equal(defs.length, 16);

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
  assert.equal(providedCount, 16);
  res.unregister();
  assert.equal(cleared, true);
});
