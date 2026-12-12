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
    version: '1.6.0',
    getManifest: () => {
      calls.push('getManifest');
      return { apiVersion: '1.6.0' } as never;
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
    addFiles: (files: Array<{ fileName: string }>) => {
      calls.push(`addFiles:${files.map((f) => f.fileName).join(',')}`);
      return {
        ok: true,
        addedCount: files.length,
        createdSectionIds: [11],
        affectedSectionIds: [11],
        items: [],
        errors: [],
      };
    },
    addTextSection: (input: { title: string; text: string }) => {
      calls.push(`addTextSection:${input.title}`);
      return { sectionId: 10, index: 0 };
    },
    updateSection: (sectionId: number, patch: Record<string, unknown>) => {
      calls.push(`updateSection:${sectionId}:${JSON.stringify(patch)}`);
      return true;
    },
    updateSource: (sectionId: number, sourceId: number, patch: Record<string, unknown>) => {
      calls.push(`updateSource:${sectionId}:${sourceId}:${JSON.stringify(patch)}`);
      return true;
    },
    reorderSection: (fromIndex: number, toIndex: number) => {
      calls.push(`reorderSection:${fromIndex}:${toIndex}`);
      return true;
    },
    mergeSections: (targetSectionId: number, sourceSectionIds: number[]) => {
      calls.push(`mergeSections:${targetSectionId}:${sourceSectionIds.join(',')}`);
      return { ok: true, targetSectionId, mergedCount: sourceSectionIds.length, sourceCount: 2 };
    },
    importProjectJson: () => {
      calls.push('importProjectJson');
      return { ok: true, sectionCount: 2, matchedCount: 2, missingCount: 0 };
    },
    autoAssembleDossier: (opts?: { preset?: string }) => {
      calls.push(`autoAssembleDossier:${opts?.preset ?? 'default'}`);
      return {
        ok: true,
        sectionCount: 3,
        appliedChanges: ['sorted'],
        preflightStatus: 'ready',
        blockerCount: 0,
        warnCount: 0,
        privacyRisksCount: 0,
        piiSectionsCount: 1,
        missingFilesCount: 0,
        readyToCompile: true,
        nextStepHint: 'Ready',
      };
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
    setSourceRedactions: (secId: number, srcId: number, rects: Array<{ scope?: string }>) => {
      const scopes = rects.map((r) => r.scope || 'public_only').join(',');
      calls.push(`setSourceRedactions:${secId}:${srcId}:${rects.length}:${scopes}`);
      return true;
    },
    exportRedactedSourcePdf: async (
      secId: number,
      srcId: number,
      opts?: { download?: boolean; bwScan?: boolean },
    ) => {
      calls.push(`exportRedactedSourcePdf:${secId}:${srcId}:${opts?.download ?? true}`);
      return {
        ok: true,
        fileName: 'doc_REDACTED.pdf',
        totalKB: 64,
        totalPages: 2,
        redactedPagesCount: 1,
        sha256Hex: 'deadbeef',
        downloaded: opts?.download ?? true,
      };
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
  assert.equal(res.registeredCount, 25);
  assert.equal(registered.length, 25);

  const byName = new Map(registered.map((t) => [t.name, t]));
  await byName.get('appeal_set_ui_mode')!.execute({ mode: 'simple' });
  await byName.get('appeal_set_settings')!.execute({ targetLimitKB: 50, buildAudience: 'public_no_pii' });
  await byName.get('appeal_add_files')!.execute({
    files: [{ fileName: 'petition.html', textContent: '<h1>Appeal</h1>' }],
  });
  await byName.get('appeal_update_section')!.execute({ sectionId: 3, title: 'Appendix 1' });
  await byName.get('appeal_update_source')!.execute({
    sectionId: 3,
    sourceId: 7,
    mode: 'smart_images',
    bwScan: true,
  });
  await byName.get('appeal_reorder_section')!.execute({ fromIndex: 2, toIndex: 0 });
  await byName.get('appeal_merge_sections')!.execute({
    targetSectionId: 3,
    sourceSectionIds: [4, 5],
  });
  await byName.get('appeal_import_project_json')!.execute({ projectJson: { version: 6 } });
  await byName.get('appeal_auto_assemble_dossier')!.execute({ preset: '1945' });
  await byName.get('appeal_toggle_section')!.execute({ sectionId: 3, excluded: true, containsPii: true });
  await byName.get('appeal_set_source_outline_title')!.execute({
    sectionId: 3,
    sourceId: 7,
    outlineTitle: 'Ответ мэрии 18.11.2026',
  });
  await byName.get('appeal_set_source_redactions')!.execute({
    sectionId: 3,
    sourceId: 7,
    rects: [
      { page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.08, scope: 'all_builds' },
      { page: 1, x: 0.5, y: 0.6, w: 0.2, h: 0.05 },
    ],
  });
  await byName.get('appeal_export_redacted_source_pdf')!.execute({
    sectionId: 3,
    sourceId: 7,
    download: false,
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
  assert.ok(calls.includes('addFiles:petition.html'));
  assert.ok(calls.includes('updateSection:3:{"title":"Appendix 1"}'));
  assert.ok(
    calls.includes(
      'updateSource:3:7:{"mode":"smart_images","modeUserModified":true,"bwScan":true,"bwScanUserModified":true}',
    ),
  );
  assert.ok(calls.includes('reorderSection:2:0'));
  assert.ok(calls.includes('mergeSections:3:4,5'));
  assert.ok(calls.includes('importProjectJson'));
  assert.ok(calls.includes('autoAssembleDossier:1945'));
  assert.ok(calls.includes('setSectionExcluded:3:true'));
  assert.ok(calls.includes('setSectionContainsPii:3:true'));
  assert.ok(calls.includes('setSourceOutlineTitle:3:7:Ответ мэрии 18.11.2026'));
  assert.ok(calls.includes('setSourceRedactions:3:7:2:all_builds,public_only'));
  assert.ok(calls.includes('exportRedactedSourcePdf:3:7:false'));
  assert.ok(calls.includes('exportReleaseZip'));
  assert.ok(calls.includes('inspectCurrentPdf:abc'));
  assert.ok(calls.includes('fillSignatureSheet:12:Ivanov I.I.; Moscow, test@example.ru'));
  assert.ok(calls.includes('clearSignatureSheetRows'));
  assert.ok(calls.includes('generateRebuttalMatrix:Prosecutor Office'));
  assert.ok(calls.includes('getPortalWebFormText:4000'));

  res.unregister();
  assert.equal(unregistered.length, 25);
});

test('registerWebMcpTools supports provideContext / clearContext fallback surface', () => {
  const { api } = createStubApi();
  let providedCount = 0;
  let cleared = false;

  const defs = buildWebMcpToolDefinitions(api);
  assert.equal(defs.length, 25);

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
  assert.equal(providedCount, 25);
  res.unregister();
  assert.equal(cleared, true);
});
