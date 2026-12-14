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
    version: '1.10.0',
    getManifest: () => {
      calls.push('getManifest');
      return { apiVersion: '1.10.0' } as never;
    },
    getPlaybook: (id?: string) => {
      calls.push(`getPlaybook:${id ?? 'all'}`);
      return { id: id ?? 'appeal-dossier-assembly', steps: ['step1'] } as never;
    },
    getState: () => {
      calls.push('getState');
      return { uiMode: 'advanced' } as never;
    },
    setLocale: (locale: string) => {
      calls.push(`setLocale:${locale}`);
    },
    setUiMode: (mode: string) => {
      calls.push(`setUiMode:${mode}`);
    },
    setView: (view: string) => {
      calls.push(`setView:${view}`);
    },
    setProjectTitle: (title: string, lock?: boolean) => {
      calls.push(`setProjectTitle:${title}:${lock ?? 'auto'}`);
    },
    setSettings: (patch: Record<string, unknown>) => {
      calls.push(`setSettings:${JSON.stringify(patch)}`);
    },
    setPiiMaskPhrases: (phrases: string[]) => {
      calls.push(`setPiiMaskPhrases:${phrases.length}`);
      return { ok: true, count: phrases.length };
    },
    scanAndMaskTextPii: async (opts?: { autoApply?: boolean; fetchWebDocs?: boolean }) => {
      calls.push(`scanAndMaskTextPii:${opts?.autoApply ?? true}:${opts?.fetchWebDocs ?? true}`);
      return {
        ok: true,
        foundCount: 2,
        addedCount: 2,
        totalConfiguredCount: 2,
        applied: opts?.autoApply !== false,
        byCategory: { email: 1, address: 1 },
        privacyGuarantee: '100% browser-local scan; zero raw PII returned.',
      };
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
    addWebDocSection: (input: { url: string; exportFormat?: string }) => {
      calls.push(`addWebDocSection:${input.url}:${input.exportFormat ?? 'pdf'}`);
      return { sectionId: 12, index: 1 };
    },
    addChapterDivider: (input: { title: string; includeToc?: boolean }) => {
      calls.push(`addChapterDivider:${input.title}:${input.includeToc ?? true}`);
      return { sectionId: 13, index: 2 };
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
    removeSection: (sectionId: number) => {
      calls.push(`removeSection:${sectionId}`);
      return true;
    },
    mergeSections: (targetSectionId: number, sourceSectionIds: number[]) => {
      calls.push(`mergeSections:${targetSectionId}:${sourceSectionIds.join(',')}`);
      return { ok: true, targetSectionId, mergedCount: sourceSectionIds.length, sourceCount: 2 };
    },
    extractSource: (sectionId: number, sourceId: number) => {
      calls.push(`extractSource:${sectionId}:${sourceId}`);
      return { ok: true, createdSectionId: 22, sourceId };
    },
    setSectionCloudLinks: (
      sectionId: number,
      opts: { showCloudPanel?: boolean; cloudLinks?: Array<{ label: string; url: string }> },
    ) => {
      calls.push(
        `setSectionCloudLinks:${sectionId}:${opts.showCloudPanel ?? 'keep'}:${opts.cloudLinks?.length ?? 0}`,
      );
      return true;
    },
    enableAll: () => {
      calls.push('enableAll');
    },
    sortAppendices: () => {
      calls.push('sortAppendices');
    },
    loadDemoPackage: () => {
      calls.push('loadDemoPackage');
    },
    clearAll: () => {
      calls.push('clearAll');
    },
    exportProjectJson: () => {
      calls.push('exportProjectJson');
      return { version: 6, sections: [] } as never;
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
    setSourceExcluded: (secId: number, srcId: number, excluded: boolean) => {
      calls.push(`setSourceExcluded:${secId}:${srcId}:${excluded}`);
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
    detectPiiCandidates: async (opts?: { sectionId?: number; scope?: string }) => {
      calls.push(`detectPiiCandidates:${opts?.sectionId ?? 'all'}:${opts?.scope ?? 'public_only'}`);
      return {
        ok: true,
        scannedSourcesCount: 1,
        scannedPagesCount: 2,
        pagesWithoutTextCount: 0,
        addedCount: 1,
        appliedToSources: true,
        findings: [],
      };
    },
    setReviewQueue: (items: Array<{ sectionId: number; title: string }>) => {
      calls.push(`setReviewQueue:${items.length}`);
      return { ok: true, customCount: items.length, totalPendingCount: items.length, items: [] };
    },
    clearReviewQueue: () => {
      calls.push('clearReviewQueue');
      return { ok: true };
    },
    openRedactionReview: (secId: number, srcId: number, opts?: { page?: number; rectId?: string }) => {
      calls.push(`openRedactionReview:${secId}:${srcId}:${opts?.page ?? 1}:${opts?.rectId ?? ''}`);
      return { ok: true, sectionId: secId, sourceId: srcId, page: opts?.page };
    },
    inspectSourcePage: async (secId: number, srcId: number, opts?: { page?: number }) => {
      calls.push(`inspectSourcePage:${secId}:${srcId}:${opts?.page ?? 1}`);
      return { ok: false, optInRequired: true, error: 'Opt-in required.' };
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
    compileSingleSection: async (secId: number, opts?: { download?: boolean }) => {
      calls.push(`compileSingleSection:${secId}:${opts?.download ?? true}`);
      return { ok: true, sectionId: secId, sizeKB: 18, downloaded: opts?.download ?? true };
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
    downloadPdf: () => {
      calls.push('downloadPdf');
      return true;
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
    undo: () => {
      calls.push('undo');
      return true;
    },
    redo: () => {
      calls.push('redo');
      return true;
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

test('registerWebMcpTools registers all 45 tools via registerTool, executes them, and cleans up', async () => {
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
  assert.equal(res.registeredCount, 45);
  assert.equal(registered.length, 45);

  const byName = new Map(registered.map((t) => [t.name, t]));
  await byName.get('appeal_get_playbook')!.execute({ id: 'appeal-drafting-from-evidence' });
  await byName.get('appeal_set_locale_and_view')!.execute({ locale: 'ru', view: 'templates' });
  await byName.get('appeal_set_ui_mode')!.execute({ mode: 'simple' });
  await byName.get('appeal_set_settings')!.execute({
    projectTitle: 'Civic Dossier',
    lockProjectTitle: true,
    targetLimitKB: 50,
    buildAudience: 'public_no_pii',
    redactionStyle: 'light_framed_pii',
    allowAgentPageInspection: true,
  });
  await byName.get('appeal_set_pii_mask_phrases')!.execute({
    phrases: ['citizen@example.org', 'г. Москва, ул. Примерная, д. 10'],
  });
  await byName.get('appeal_scan_and_mask_text_pii')!.execute({
    autoApply: true,
    fetchWebDocs: false,
  });
  await byName.get('appeal_add_web_doc_section')!.execute({
    url: 'https://docs.google.com/document/d/abc/edit',
    exportFormat: 'html',
  });
  await byName.get('appeal_add_chapter_divider')!.execute({ title: 'Part II', includeToc: true });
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
  await byName.get('appeal_extract_source')!.execute({ sectionId: 3, sourceId: 7 });
  await byName.get('appeal_set_section_cloud_links')!.execute({
    sectionId: 3,
    showCloudPanel: true,
    cloudLinks: [{ label: 'Mirror 1', url: 'https://example.org/evidence' }],
  });
  await byName.get('appeal_remove_section')!.execute({ sectionId: 9 });
  await byName.get('appeal_sort_and_enable_sections')!.execute({
    enableAll: true,
    sortAppendices: true,
  });
  await byName.get('appeal_workspace_lifecycle')!.execute({ action: 'load_demo' });
  await byName.get('appeal_workspace_lifecycle')!.execute({ action: 'clear_all' });
  await byName.get('appeal_export_project_json')!.execute({});
  await byName.get('appeal_import_project_json')!.execute({ projectJson: { version: 6 } });
  await byName.get('appeal_auto_assemble_dossier')!.execute({ preset: '1945' });
  await byName.get('appeal_toggle_section')!.execute({ sectionId: 3, excluded: true, containsPii: true });
  await byName.get('appeal_toggle_section')!.execute({ sectionId: 3, sourceId: 7, excluded: true });
  await byName.get('appeal_set_source_outline_title')!.execute({
    sectionId: 3,
    sourceId: 7,
    outlineTitle: 'Ответ мэрии 18.11.2026',
  });
  await byName.get('appeal_set_source_redactions')!.execute({
    sectionId: 3,
    sourceId: 7,
    rects: [
      {
        page: 1,
        x: 0.1,
        y: 0.2,
        w: 0.3,
        h: 0.08,
        scope: 'all_builds',
        origin: 'ai_suggested',
        reviewStatus: 'pending',
        category: 'address',
        reason: 'Citizen address',
      },
      { page: 1, x: 0.5, y: 0.6, w: 0.2, h: 0.05 },
    ],
  });
  await byName.get('appeal_detect_pii_candidates')!.execute({ sectionId: 3, scope: 'public_only' });
  await byName.get('appeal_set_review_queue')!.execute({
    items: [{ sectionId: 3, sourceId: 7, page: 1, title: 'Check address mask', severity: 'pii' }],
  });
  await byName.get('appeal_clear_review_queue')!.execute({});
  await byName.get('appeal_open_redaction_review')!.execute({
    sectionId: 3,
    sourceId: 7,
    page: 2,
    rectId: 'pii-1',
  });
  await byName.get('appeal_inspect_source_page')!.execute({ sectionId: 3, sourceId: 7, page: 1 });
  await byName.get('appeal_export_redacted_source_pdf')!.execute({
    sectionId: 3,
    sourceId: 7,
    download: false,
  });
  await byName.get('appeal_compile_single_section')!.execute({ sectionId: 3, download: false });
  await byName.get('appeal_export_release_zip')!.execute({});
  await byName.get('appeal_inspect_current_pdf')!.execute({ expectedSha256: 'abc' });
  await byName.get('appeal_download_pdf')!.execute({});
  await byName.get('appeal_fill_signature_sheet')!.execute({
    signingMonth: '12',
    bulkText: 'Ivanov I.I.; Moscow, test@example.ru',
  });
  await byName.get('appeal_clear_signature_sheet')!.execute({});
  await byName.get('appeal_generate_rebuttal_matrix')!.execute({
    oversightBody: 'Prosecutor Office',
  });
  await byName.get('appeal_get_portal_web_form_text')!.execute({ charLimit: 4000 });
  await byName.get('appeal_undo_redo')!.execute({ action: 'undo' });
  await byName.get('appeal_undo_redo')!.execute({ action: 'redo' });

  assert.ok(calls.includes('getPlaybook:appeal-drafting-from-evidence'));
  assert.ok(calls.includes('setLocale:ru'));
  assert.ok(calls.includes('setView:templates'));
  assert.ok(calls.includes('setUiMode:simple'));
  assert.ok(calls.includes('setProjectTitle:Civic Dossier:true'));
  // targetLimitKB clamped to 150 floor
  assert.ok(
    calls.includes(
      'setSettings:{"targetLimitKB":150,"buildAudience":"public_no_pii","redactionStyle":"light_framed_pii","allowAgentPageInspection":true}',
    ),
  );
  assert.ok(calls.includes('setPiiMaskPhrases:2'));
  assert.ok(calls.includes('scanAndMaskTextPii:true:false'));
  assert.ok(calls.includes('addWebDocSection:https://docs.google.com/document/d/abc/edit:html'));
  assert.ok(calls.includes('addChapterDivider:Part II:true'));
  assert.ok(calls.includes('addFiles:petition.html'));
  assert.ok(calls.includes('updateSection:3:{"title":"Appendix 1"}'));
  assert.ok(
    calls.includes(
      'updateSource:3:7:{"mode":"smart_images","modeUserModified":true,"bwScan":true,"bwScanUserModified":true}',
    ),
  );
  assert.ok(calls.includes('reorderSection:2:0'));
  assert.ok(calls.includes('mergeSections:3:4,5'));
  assert.ok(calls.includes('extractSource:3:7'));
  assert.ok(calls.includes('setSectionCloudLinks:3:true:1'));
  assert.ok(calls.includes('removeSection:9'));
  assert.ok(calls.includes('enableAll'));
  assert.ok(calls.includes('sortAppendices'));
  assert.ok(calls.includes('loadDemoPackage'));
  assert.ok(calls.includes('clearAll'));
  assert.ok(calls.includes('exportProjectJson'));
  assert.ok(calls.includes('importProjectJson'));
  assert.ok(calls.includes('autoAssembleDossier:1945'));
  assert.ok(calls.includes('setSectionExcluded:3:true'));
  assert.ok(calls.includes('setSectionContainsPii:3:true'));
  assert.ok(calls.includes('setSourceExcluded:3:7:true'));
  assert.ok(calls.includes('setSourceOutlineTitle:3:7:Ответ мэрии 18.11.2026'));
  assert.ok(calls.includes('setSourceRedactions:3:7:2:all_builds,public_only'));
  assert.ok(calls.includes('detectPiiCandidates:3:public_only'));
  assert.ok(calls.includes('setReviewQueue:1'));
  assert.ok(calls.includes('clearReviewQueue'));
  assert.ok(calls.includes('openRedactionReview:3:7:2:pii-1'));
  assert.ok(calls.includes('inspectSourcePage:3:7:1'));
  assert.ok(calls.includes('exportRedactedSourcePdf:3:7:false'));
  assert.ok(calls.includes('compileSingleSection:3:false'));
  assert.ok(calls.includes('exportReleaseZip'));
  assert.ok(calls.includes('inspectCurrentPdf:abc'));
  assert.ok(calls.includes('downloadPdf'));
  assert.ok(calls.includes('fillSignatureSheet:12:Ivanov I.I.; Moscow, test@example.ru'));
  assert.ok(calls.includes('clearSignatureSheetRows'));
  assert.ok(calls.includes('generateRebuttalMatrix:Prosecutor Office'));
  assert.ok(calls.includes('getPortalWebFormText:4000'));
  assert.ok(calls.includes('undo'));
  assert.ok(calls.includes('redo'));

  res.unregister();
  assert.equal(unregistered.length, 45);
});

test('registerWebMcpTools supports provideContext / clearContext fallback surface', () => {
  const { api } = createStubApi();
  let providedCount = 0;
  let cleared = false;

  const defs = buildWebMcpToolDefinitions(api);
  assert.equal(defs.length, 45);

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
  assert.equal(providedCount, 45);
  res.unregister();
  assert.equal(cleared, true);
});
