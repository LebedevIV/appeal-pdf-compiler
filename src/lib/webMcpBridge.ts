/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppealCompilerAgentApi, StudioViewId } from './agentApi';
import type { AgentFileUploadInput } from './dossierAutoAssembler';
import type { AppLocale } from '../i18n/locale';
import type {
  BannerMode,
  BuildAudience,
  CloudLink,
  CompileMode,
  PiiEntityCategory,
  ProcessingMode,
  RedactionOrigin,
  RedactionRect,
  RedactionReviewStatus,
  RedactionScope,
  RedactionStyle,
  SectionItem,
  SourceItem,
  WebExportFormat,
} from '../types/compiler';
import type { AgentReviewQueueInputItem, ReviewItemSeverity } from './reviewQueue';
import type { UiMode } from './uiMode';

export interface WebMcpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
  };
  execute: (args: Record<string, unknown>) => Promise<unknown> | unknown;
}

export interface BrowserModelContextLike {
  registerTool?: (tool: WebMcpToolDefinition, options?: { signal?: AbortSignal }) => void;
  unregisterTool?: (name: string) => void;
  provideContext?: (context: { tools: WebMcpToolDefinition[] }) => void;
  clearContext?: () => void;
}

export interface NavigatorWithModelContext {
  modelContext?: BrowserModelContextLike;
}

export interface WebMcpRegistrationResult {
  supported: boolean;
  registeredCount: number;
  mode: 'registerTool' | 'provideContext' | 'unsupported';
  unregister: () => void;
}

/**
 * Builds structured W3C / Chrome WebMCP tool definitions backed by `AppealCompilerAgentApi`.
 * Enables browser side-panel AI agents to inspect and control Appeal PDF Compiler directly
 * (including inside the standalone offline `Appeal_Compiler_Local.html`) without pixel-clicking.
 */
export function buildWebMcpToolDefinitions(
  api: AppealCompilerAgentApi,
): WebMcpToolDefinition[] {
  return [
    {
      name: 'appeal_get_state',
      description:
        'Read the current Appeal PDF Compiler project state (locale, Simple/Pro mode, portal KB limit, sections, PII/excluded counts, preflight readiness, and compiled PDF size/SHA-256).',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: () => api.getState(),
    },
    {
      name: 'appeal_get_manifest',
      description:
        'Read the Appeal PDF Compiler capability manifest, embedded offline civic playbooks, compression decision matrix (vector, smart_images, 1-bit B&W Flate, hybrid), and international portal upload presets.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: () => api.getManifest(),
    },
    {
      name: 'appeal_get_playbook',
      description:
        'Read one or all OPTIONAL advisory civic workflow playbooks mirrored from `.agents/skills/` (works even inside standalone offline `Appeal_Compiler_Local.html` with no disk access). Each playbook separates non-negotiable `hardInvariants` from optional baseline `steps` that stronger models may freely adapt. Pass id: "appeal-drafting-from-evidence" | "appeal-dossier-assembly" | "privacy-public-release" | "rebuttal-second-wave" | "signature-sheets-campaign", or omit id to list all 5 playbooks.',
      inputSchema: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            enum: [
              'appeal-drafting-from-evidence',
              'appeal-dossier-assembly',
              'privacy-public-release',
              'rebuttal-second-wave',
              'signature-sheets-campaign',
            ],
          },
        },
      },
      annotations: { readOnlyHint: true },
      execute: (args) =>
        api.getPlaybook(typeof args.id === 'string' && args.id.trim() ? args.id.trim() : undefined),
    },
    {
      name: 'appeal_set_locale_and_view',
      description:
        'Switch the studio UI language ("en" | "ru") and/or active workspace view ("compiler" | "templates" | "methodology" | "publish" | "help").',
      inputSchema: {
        type: 'object',
        properties: {
          locale: { type: 'string', enum: ['en', 'ru'] },
          view: {
            type: 'string',
            enum: ['compiler', 'templates', 'methodology', 'publish', 'help'],
          },
        },
      },
      execute: (args) => {
        if (args.locale === 'en' || args.locale === 'ru') {
          api.setLocale(args.locale as AppLocale);
        }
        if (
          args.view === 'compiler' ||
          args.view === 'templates' ||
          args.view === 'methodology' ||
          args.view === 'publish' ||
          args.view === 'help'
        ) {
          api.setView(args.view as StudioViewId);
        }
        return {
          ok: true,
          ...(args.locale ? { locale: args.locale } : {}),
          ...(args.view ? { view: args.view } : {}),
        };
      },
    },
    {
      name: 'appeal_set_ui_mode',
      description:
        'Switch the studio interface between "simple" (streamlined beginner mode) and "advanced" (Pro mode with redaction, ZIP release, multi-volume split, mirrors, and sliders).',
      inputSchema: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['simple', 'advanced'] },
        },
        required: ['mode'],
      },
      execute: (args) => {
        const mode: UiMode = args.mode === 'simple' ? 'simple' : 'advanced';
        api.setUiMode(mode);
        return { ok: true, uiMode: mode };
      },
    },
    {
      name: 'appeal_set_settings',
      description:
        'Update compiler settings and/or project title: projectTitle, lockProjectTitle, preset, targetLimitKB, compileMode ("compressed" | "uncompressed"), buildAudience ("official" | "public_no_pii"), autoFit, insertPiiPlaceholders, redactionStyle ("graphite_pii" | "light_framed_pii" | "solid_black"), or opt-in allowAgentPageInspection (boolean).',
      inputSchema: {
        type: 'object',
        properties: {
          projectTitle: { type: 'string' },
          lockProjectTitle: { type: 'boolean' },
          preset: { type: 'string' },
          targetLimitKB: { type: 'number', minimum: 150, maximum: 102400 },
          compileMode: { type: 'string', enum: ['compressed', 'uncompressed'] },
          buildAudience: { type: 'string', enum: ['official', 'public_no_pii'] },
          autoFit: { type: 'boolean' },
          insertPiiPlaceholders: { type: 'boolean' },
          redactionStyle: {
            type: 'string',
            enum: ['graphite_pii', 'light_framed_pii', 'solid_black'],
          },
          allowAgentPageInspection: {
            type: 'boolean',
            description:
              'Opt-in privacy switch (OFF by default) allowing appeal_inspect_source_page to return JPEG page snapshots for visual PII scanning on raster scans.',
          },
        },
      },
      execute: (args) => {
        if (typeof args.projectTitle === 'string') {
          api.setProjectTitle(
            args.projectTitle,
            typeof args.lockProjectTitle === 'boolean' ? args.lockProjectTitle : undefined,
          );
        }
        const patch: Record<string, unknown> = {};
        if (typeof args.preset === 'string') patch.preset = args.preset;
        if (typeof args.targetLimitKB === 'number' && Number.isFinite(args.targetLimitKB)) {
          patch.targetLimitKB = Math.round(Math.min(102400, Math.max(150, args.targetLimitKB)));
        }
        if (args.compileMode === 'compressed' || args.compileMode === 'uncompressed') {
          patch.compileMode = args.compileMode as CompileMode;
        }
        if (args.buildAudience === 'official' || args.buildAudience === 'public_no_pii') {
          patch.buildAudience = args.buildAudience as BuildAudience;
        }
        if (typeof args.autoFit === 'boolean') patch.autoFit = args.autoFit;
        if (typeof args.insertPiiPlaceholders === 'boolean') {
          patch.insertPiiPlaceholders = args.insertPiiPlaceholders;
        }
        if (
          args.redactionStyle === 'graphite_pii' ||
          args.redactionStyle === 'light_framed_pii' ||
          args.redactionStyle === 'solid_black'
        ) {
          patch.redactionStyle = args.redactionStyle as RedactionStyle;
        }
        if (typeof args.allowAgentPageInspection === 'boolean') {
          patch.allowAgentPageInspection = args.allowAgentPageInspection;
        }
        if (Object.keys(patch).length > 0) {
          api.setSettings(patch);
        }
        return {
          ok: true,
          ...(typeof args.projectTitle === 'string' ? { projectTitle: args.projectTitle } : {}),
          applied: patch,
        };
      },
    },
    {
      name: 'appeal_set_pii_mask_phrases',
      description:
        'Configure browser-local personal strings/contacts (home address, personal email, phone, passport/ID) to automatically mask in Public (No-PII) builds across DOCX, HTML, TXT, Google Docs, Portal Web-Form text, and PDF text layers without hiding the whole section. Phrases stay strictly local and are stripped from public PDF templates and #appeal-agent-live-state. Pass [] to clear.',
      inputSchema: {
        type: 'object',
        properties: {
          phrases: {
            type: 'array',
            items: { type: 'string' },
            description: 'List of personal strings to mask in Public (No-PII) builds (pass [] to clear).',
          },
        },
        required: ['phrases'],
      },
      execute: (args) => {
        const phrases = Array.isArray(args.phrases)
          ? args.phrases.filter((p): p is string => typeof p === 'string')
          : [];
        return api.setPiiMaskPhrases(phrases);
      },
    },
    {
      name: 'appeal_scan_and_mask_text_pii',
      description:
        'Run a 100% browser-local blind PII contact/address scan across all loaded DOCX, HTML, TXT, inline text, Google Docs, and PDF text layers (skipping official agency domains/addresses). When autoApply is true (default), merges discovered personal strings directly into local settings.piiMaskPhrases for Public (No-PII) builds and returns ONLY PII-free category counts (zero raw addresses, emails, phones, or IDs are exposed to the AI context).',
      inputSchema: {
        type: 'object',
        properties: {
          autoApply: {
            type: 'boolean',
            default: true,
            description: 'Merge discovered personal strings into local settings.piiMaskPhrases automatically.',
          },
          fetchWebDocs: {
            type: 'boolean',
            default: true,
            description: 'Fetch uncached public web_doc sources (e.g. Google Docs) locally before scanning.',
          },
        },
      },
      execute: (args) =>
        api.scanAndMaskTextPii({
          ...(typeof args.autoApply === 'boolean' ? { autoApply: args.autoApply } : {}),
          ...(typeof args.fetchWebDocs === 'boolean' ? { fetchWebDocs: args.fetchWebDocs } : {}),
        }),
    },
    {
      name: 'appeal_add_text_section',
      description:
        'Add a new vector text section (e.g., main petition or explanatory appendix) to the current appeal package.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          heading: { type: 'string' },
          text: { type: 'string' },
        },
        required: ['title', 'text'],
      },
      execute: (args) =>
        api.addTextSection({
          title: String(args.title || 'Text section'),
          heading: typeof args.heading === 'string' ? args.heading : undefined,
          text: String(args.text || ''),
        }),
    },
    {
      name: 'appeal_add_web_doc_section',
      description:
        'Add a public web document source (Google Docs, Google Sheets, Google Slides, Google Drive, GitHub raw, or public HTML/PDF URL) as a new section.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          url: { type: 'string' },
          exportFormat: { type: 'string', enum: ['pdf', 'html', 'txt'] },
        },
        required: ['url'],
      },
      execute: (args) =>
        api.addWebDocSection({
          ...(typeof args.title === 'string' && args.title.trim() ? { title: args.title.trim() } : {}),
          url: String(args.url || ''),
          ...(args.exportFormat === 'pdf' ||
          args.exportFormat === 'html' ||
          args.exportFormat === 'txt'
            ? { exportFormat: args.exportFormat as WebExportFormat }
            : {}),
        }),
    },
    {
      name: 'appeal_add_chapter_divider',
      description:
        'Insert a crisp vector A4 Chapter Divider cover page (with optional auto-generated sub-table of contents) to group multi-appendix dossiers.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          subtitle: { type: 'string' },
          includeToc: { type: 'boolean', default: true },
        },
        required: ['title'],
      },
      execute: (args) =>
        api.addChapterDivider({
          title: String(args.title || 'Chapter'),
          ...(typeof args.subtitle === 'string' ? { subtitle: args.subtitle } : {}),
          ...(typeof args.includeToc === 'boolean' ? { includeToc: args.includeToc } : {}),
        }),
    },
    {
      name: 'appeal_add_files',
      description:
        'Inject one or more local files (PDF, JPG, PNG, WebP, DOCX, HTML, TXT, MD) provided by the user in chat directly into the open Appeal PDF Compiler workspace via base64, data URL, or UTF-8 textContent. Supports creating new sections or appending into an existing sectionId.',
      inputSchema: {
        type: 'object',
        properties: {
          files: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              properties: {
                fileName: { type: 'string' },
                mimeType: { type: 'string' },
                base64: { type: 'string', description: 'Raw base64 or data:<mime>;base64,... string.' },
                textContent: { type: 'string', description: 'UTF-8 HTML/text/Markdown content.' },
                sectionId: { type: 'number', description: 'Optional existing section ID to append into.' },
                sectionTitle: { type: 'string', description: 'Optional custom title for newly created section.' },
                mode: {
                  type: 'string',
                  enum: ['vector', 'vector_text', 'smart_images', 'hybrid_p1_vector', 'compress_all'],
                },
                bwScan: { type: 'boolean' },
                outlineTitle: { type: 'string' },
              },
              required: ['fileName'],
            },
          },
        },
        required: ['files'],
      },
      execute: (args) => {
        const rawFiles = Array.isArray(args.files) ? args.files : [];
        const normalized: AgentFileUploadInput[] = rawFiles
          .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
          .map((f) => ({
            fileName: typeof f.fileName === 'string' ? f.fileName : '',
            ...(typeof f.mimeType === 'string' ? { mimeType: f.mimeType } : {}),
            ...(typeof f.base64 === 'string' ? { base64: f.base64 } : {}),
            ...(typeof f.textContent === 'string' ? { textContent: f.textContent } : {}),
            ...(typeof f.sectionId === 'number' && Number.isFinite(f.sectionId)
              ? { sectionId: f.sectionId }
              : {}),
            ...(typeof f.sectionTitle === 'string' ? { sectionTitle: f.sectionTitle } : {}),
            ...(typeof f.mode === 'string' ? { mode: f.mode as ProcessingMode } : {}),
            ...(typeof f.bwScan === 'boolean' ? { bwScan: f.bwScan } : {}),
            ...(typeof f.outlineTitle === 'string' ? { outlineTitle: f.outlineTitle } : {}),
          }));
        return api.addFiles(normalized);
      },
    },
    {
      name: 'appeal_update_section',
      description:
        'Update metadata on an existing section (title, headerMode, bannerNote, pageOrientation, containsPii, excluded, printTitleInBanner).',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          title: { type: 'string' },
          headerMode: { type: 'string', enum: ['none', 'top_banner', 'cover_page'] },
          bannerNote: { type: 'string' },
          pageOrientation: { type: 'string', enum: ['auto', 'portrait', 'landscape'] },
          containsPii: { type: 'boolean' },
          excluded: { type: 'boolean' },
          printTitleInBanner: { type: 'boolean' },
        },
        required: ['sectionId'],
      },
      execute: (args) => {
        const sectionId = Number(args.sectionId);
        const patch: Partial<SectionItem> = {};
        if (typeof args.title === 'string') patch.title = args.title;
        if (
          args.headerMode === 'none' ||
          args.headerMode === 'top_banner' ||
          args.headerMode === 'cover_page'
        ) {
          patch.headerMode = args.headerMode as BannerMode;
        }
        if (typeof args.bannerNote === 'string') patch.bannerNote = args.bannerNote;
        if (
          args.pageOrientation === 'auto' ||
          args.pageOrientation === 'portrait' ||
          args.pageOrientation === 'landscape'
        ) {
          patch.pageOrientation = args.pageOrientation as SectionItem['pageOrientation'];
        }
        if (typeof args.containsPii === 'boolean') patch.containsPii = args.containsPii;
        if (typeof args.excluded === 'boolean') patch.excluded = args.excluded ? true : undefined;
        if (typeof args.printTitleInBanner === 'boolean') {
          patch.printTitleInBanner = args.printTitleInBanner;
        }
        const ok = api.updateSection(sectionId, patch);
        return { ok, sectionId, applied: patch };
      },
    },
    {
      name: 'appeal_update_source',
      description:
        'Configure compression mode, 1-bit B&W Flate scan toggle, rotation (0/90/180/270), page range, page orientation, bookmark subtitle, or exclusion on a specific source file inside a section.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          sourceId: { type: 'number' },
          mode: {
            type: 'string',
            enum: ['vector', 'vector_text', 'smart_images', 'hybrid_p1_vector', 'compress_all'],
          },
          bwScan: { type: 'boolean' },
          rotation: { type: 'number', enum: [0, 90, 180, 270] },
          pageRange: { type: 'string' },
          pageOrientation: { type: 'string', enum: ['inherit', 'auto', 'portrait', 'landscape'] },
          outlineTitle: { type: 'string' },
          excluded: { type: 'boolean' },
        },
        required: ['sectionId', 'sourceId'],
      },
      execute: (args) => {
        const sectionId = Number(args.sectionId);
        const sourceId = Number(args.sourceId);
        const patch: Partial<SourceItem> = {};
        if (
          args.mode === 'vector' ||
          args.mode === 'vector_text' ||
          args.mode === 'smart_images' ||
          args.mode === 'hybrid_p1_vector' ||
          args.mode === 'compress_all'
        ) {
          patch.mode = args.mode as ProcessingMode;
          patch.modeUserModified = true;
        }
        if (typeof args.bwScan === 'boolean') {
          patch.bwScan = args.bwScan;
          patch.bwScanUserModified = true;
        }
        if (args.rotation === 0 || args.rotation === 90 || args.rotation === 180 || args.rotation === 270) {
          patch.rotation = args.rotation;
        }
        if (typeof args.pageRange === 'string') patch.pageRange = args.pageRange;
        if (
          args.pageOrientation === 'inherit' ||
          args.pageOrientation === 'auto' ||
          args.pageOrientation === 'portrait' ||
          args.pageOrientation === 'landscape'
        ) {
          patch.pageOrientation = args.pageOrientation as SourceItem['pageOrientation'];
        }
        if (typeof args.outlineTitle === 'string') {
          patch.outlineTitle = args.outlineTitle.trim() || undefined;
        }
        if (typeof args.excluded === 'boolean') {
          patch.excluded = args.excluded ? true : undefined;
        }
        const ok = api.updateSource(sectionId, sourceId, patch);
        return { ok, sectionId, sourceId, applied: patch };
      },
    },
    {
      name: 'appeal_reorder_section',
      description: 'Move a section from one zero-based index to another in the appeal package.',
      inputSchema: {
        type: 'object',
        properties: {
          fromIndex: { type: 'number', minimum: 0 },
          toIndex: { type: 'number', minimum: 0 },
        },
        required: ['fromIndex', 'toIndex'],
      },
      execute: (args) => {
        const fromIndex = Math.floor(Number(args.fromIndex));
        const toIndex = Math.floor(Number(args.toIndex));
        const ok = api.reorderSection(fromIndex, toIndex);
        return { ok, fromIndex, toIndex };
      },
    },
    {
      name: 'appeal_merge_sections',
      description:
        'Combine one or more source sections (e.g., separately dropped evidence photos or scans) into a single composite target section.',
      inputSchema: {
        type: 'object',
        properties: {
          targetSectionId: { type: 'number' },
          sourceSectionIds: {
            type: 'array',
            minItems: 1,
            items: { type: 'number' },
          },
        },
        required: ['targetSectionId', 'sourceSectionIds'],
      },
      execute: (args) => {
        const targetSectionId = Number(args.targetSectionId);
        const sourceSectionIds = Array.isArray(args.sourceSectionIds)
          ? args.sourceSectionIds.map((id) => Number(id)).filter((id) => Number.isFinite(id))
          : [];
        return api.mergeSections(targetSectionId, sourceSectionIds);
      },
    },
    {
      name: 'appeal_extract_source',
      description:
        'Extract a single source file out of a composite multi-file section into its own standalone section.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          sourceId: { type: 'number' },
        },
        required: ['sectionId', 'sourceId'],
      },
      execute: (args) => api.extractSource(Number(args.sectionId), Number(args.sourceId)),
    },
    {
      name: 'appeal_set_section_cloud_links',
      description:
        'Configure the clickable Cloud Mirrors panel (Yandex Disk, Google Drive, Cloud Mail.ru, OSF, etc.) embedded on a section banner for full-resolution original exhibits.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          showCloudPanel: { type: 'boolean' },
          cloudIntro: { type: 'string' },
          cloudLinks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                url: { type: 'string' },
              },
              required: ['label', 'url'],
            },
          },
        },
        required: ['sectionId'],
      },
      execute: (args) => {
        const sectionId = Number(args.sectionId);
        const cloudLinks: CloudLink[] | undefined = Array.isArray(args.cloudLinks)
          ? args.cloudLinks
              .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
              .map((l) => ({
                label: typeof l.label === 'string' ? l.label.trim() : '',
                url: typeof l.url === 'string' ? l.url.trim() : '',
              }))
              .filter((l) => l.label.length > 0 || l.url.length > 0)
          : undefined;
        const ok = api.setSectionCloudLinks(sectionId, {
          ...(typeof args.showCloudPanel === 'boolean' ? { showCloudPanel: args.showCloudPanel } : {}),
          ...(typeof args.cloudIntro === 'string' ? { cloudIntro: args.cloudIntro } : {}),
          ...(cloudLinks ? { cloudLinks } : {}),
        });
        return { ok, sectionId, cloudLinksCount: cloudLinks?.length };
      },
    },
    {
      name: 'appeal_remove_section',
      description: 'Remove a section by sectionId from the current workspace (undoable via appeal_undo_redo).',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
        },
        required: ['sectionId'],
      },
      execute: (args) => {
        const sectionId = Number(args.sectionId);
        const ok = api.removeSection(sectionId);
        return { ok, sectionId };
      },
    },
    {
      name: 'appeal_sort_and_enable_sections',
      description:
        'Sort appendices in canonical petition-first + ordinal order (Appendix 1..N, Signature Sheets) and/or re-enable all excluded sections and sources.',
      inputSchema: {
        type: 'object',
        properties: {
          sortAppendices: { type: 'boolean', default: true },
          enableAll: { type: 'boolean', default: false },
        },
      },
      execute: (args) => {
        const didEnable = Boolean(args.enableAll);
        const didSort = args.sortAppendices !== false;
        if (didEnable) api.enableAll();
        if (didSort) api.sortAppendices();
        return { ok: true, enabledAll: didEnable, sortedAppendices: didSort };
      },
    },
    {
      name: 'appeal_workspace_lifecycle',
      description:
        'Load the built-in bilingual Demo Package (for testing/demonstration) or clear all sections from the workspace (undoable).',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['load_demo', 'clear_all'] },
        },
        required: ['action'],
      },
      execute: (args) => {
        if (args.action === 'load_demo') {
          api.loadDemoPackage();
          return { ok: true, action: 'load_demo' };
        }
        if (args.action === 'clear_all') {
          api.clearAll();
          return { ok: true, action: 'clear_all' };
        }
        return { ok: false, error: 'Unsupported action. Use "load_demo" or "clear_all".' };
      },
    },
    {
      name: 'appeal_export_project_json',
      description:
        'Export the current project structure, section settings, cloud mirrors, and redaction metadata as a portable AppealProjectConfig JSON object.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: () => api.exportProjectJson(),
    },
    {
      name: 'appeal_import_project_json',
      description:
        'Import an Appeal PDF Compiler project JSON schema (e.g., generated by stdio MCP plan_appeal_package) and automatically re-bind any already-loaded files.',
      inputSchema: {
        type: 'object',
        properties: {
          projectJson: {
            description: 'JSON string or parsed AppealProjectConfig object.',
          },
        },
        required: ['projectJson'],
      },
      execute: (args) => {
        const payload = args.projectJson;
        if (typeof payload === 'string' || (payload && typeof payload === 'object')) {
          return api.importProjectJson(payload as string | Record<string, unknown>);
        }
        return {
          ok: false,
          sectionCount: 0,
          matchedCount: 0,
          missingCount: 0,
          error: 'projectJson must be a JSON string or object.',
        };
      },
    },
    {
      name: 'appeal_auto_assemble_dossier',
      description:
        'Organize all loaded sections into a portal-ready appeal structure in one step: apply portal preset/limit & Auto-Fit, sort petition-first + numbered appendices + signature sheets, flag PII & 1-bit B&W Flate on signature sheets, switch heavy PDFs to Smart Compress, auto-fill Page-1 Dossier Header Frame, and run Pre-Flight + Privacy checks — leaving final human review and the Compile PDF button ready for the user.',
      inputSchema: {
        type: 'object',
        properties: {
          projectTitle: { type: 'string' },
          preset: {
            type: 'string',
            description: 'Portal preset ID (e.g. "1945", "4850", "ru_pos_5mb", "9700", "eu_peti_5mb", "us_regulations_10mb").',
          },
          targetLimitKB: { type: 'number', minimum: 150, maximum: 102400 },
          sortOrder: { type: 'boolean', default: true },
          optimizeCompression: { type: 'boolean', default: true },
          flagSignatureSheetsPii: { type: 'boolean', default: true },
          applyDossierHeader: { type: 'boolean', default: true },
          enableAutoFit: { type: 'boolean', default: true },
        },
      },
      execute: (args) =>
        api.autoAssembleDossier({
          ...(typeof args.projectTitle === 'string' ? { projectTitle: args.projectTitle } : {}),
          ...(typeof args.preset === 'string' ? { preset: args.preset } : {}),
          ...(typeof args.targetLimitKB === 'number' && Number.isFinite(args.targetLimitKB)
            ? { targetLimitKB: args.targetLimitKB }
            : {}),
          ...(typeof args.sortOrder === 'boolean' ? { sortOrder: args.sortOrder } : {}),
          ...(typeof args.optimizeCompression === 'boolean'
            ? { optimizeCompression: args.optimizeCompression }
            : {}),
          ...(typeof args.flagSignatureSheetsPii === 'boolean'
            ? { flagSignatureSheetsPii: args.flagSignatureSheetsPii }
            : {}),
          ...(typeof args.applyDossierHeader === 'boolean'
            ? { applyDossierHeader: args.applyDossierHeader }
            : {}),
          ...(typeof args.enableAutoFit === 'boolean'
            ? { enableAutoFit: args.enableAutoFit }
            : {}),
        }),
    },
    {
      name: 'appeal_toggle_section',
      description:
        'Toggle whether a section (or a specific sourceId inside it) is excluded from compilation and/or marked as containing Personal Data (PII / FZ-152) for automatic redaction in Public builds.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          sourceId: {
            type: 'number',
            description: 'Optional sourceId inside sectionId to toggle exclusion on that specific file.',
          },
          excluded: { type: 'boolean' },
          containsPii: { type: 'boolean' },
        },
        required: ['sectionId'],
      },
      execute: (args) => {
        const sectionId = Number(args.sectionId);
        const hasSourceId = typeof args.sourceId === 'number' && Number.isFinite(args.sourceId);
        let ok = true;
        if (typeof args.excluded === 'boolean') {
          if (hasSourceId) {
            ok = api.setSourceExcluded(sectionId, Number(args.sourceId), args.excluded) && ok;
          } else {
            ok = api.setSectionExcluded(sectionId, args.excluded) && ok;
          }
        }
        if (typeof args.containsPii === 'boolean') {
          ok = api.setSectionContainsPii(sectionId, args.containsPii) && ok;
        }
        return {
          ok,
          sectionId,
          ...(hasSourceId ? { sourceId: Number(args.sourceId) } : {}),
        };
      },
    },
    {
      name: 'appeal_set_source_outline_title',
      description:
        'Set or reset a custom human-readable PDF bookmark subtitle (outlineTitle) for a file or web source inside a multi-file section without changing its physical disk filename or relativePath. Pass an empty string to reset to the auto-cleaned filename.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          sourceId: { type: 'number' },
          outlineTitle: {
            type: 'string',
            description: 'Custom PDF bookmark title, or empty string "" to reset to auto-cleaned default.',
          },
        },
        required: ['sectionId', 'sourceId', 'outlineTitle'],
      },
      execute: (args) => {
        const sectionId = Number(args.sectionId);
        const sourceId = Number(args.sourceId);
        const outlineTitle = typeof args.outlineTitle === 'string' ? args.outlineTitle.trim() : '';
        const ok = api.setSourceOutlineTitle(sectionId, sourceId, outlineTitle);
        return { ok, sectionId, sourceId, outlineTitle: outlineTitle || null };
      },
    },
    {
      name: 'appeal_set_source_redactions',
      description:
        'Set or clear irreversible pixel burn-in visual redaction boxes on a PDF or image source. Each box uses normalized [0..1] top-left coordinates (page, x, y, w, h) and optional scope: "public_only" (default — burned only in Public No-PII builds) or "all_builds" (burned in BOTH Official agency PDF and Public PDF, e.g. to redact a home address everywhere). Pass an empty array [] to clear.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          sourceId: { type: 'number' },
          rects: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                page: { type: 'number', minimum: 1 },
                x: { type: 'number', minimum: 0, maximum: 1 },
                y: { type: 'number', minimum: 0, maximum: 1 },
                w: { type: 'number', minimum: 0.005, maximum: 1 },
                h: { type: 'number', minimum: 0.005, maximum: 1 },
                scope: { type: 'string', enum: ['public_only', 'all_builds'] },
                label: { type: 'string' },
                origin: { type: 'string', enum: ['manual', 'ai_suggested'] },
                reviewStatus: { type: 'string', enum: ['pending', 'approved'] },
                category: {
                  type: 'string',
                  enum: ['email', 'phone', 'address', 'id_number', 'person_name', 'other'],
                },
                reason: {
                  type: 'string',
                  description: 'Short PII-free label shown in the Review Queue showcase.',
                },
              },
              required: ['page', 'x', 'y', 'w', 'h'],
            },
          },
        },
        required: ['sectionId', 'sourceId', 'rects'],
      },
      execute: (args) => {
        const sectionId = Number(args.sectionId);
        const sourceId = Number(args.sourceId);
        const rawRects = Array.isArray(args.rects) ? args.rects : [];
        const rects: RedactionRect[] = rawRects
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .map((r, idx) => {
            const scope: RedactionScope =
              r.scope === 'all_builds' ? 'all_builds' : 'public_only';
            const origin: RedactionOrigin | undefined =
              r.origin === 'ai_suggested' || r.origin === 'manual' ? r.origin : undefined;
            const reviewStatus: RedactionReviewStatus | undefined =
              r.reviewStatus === 'pending'
                ? 'pending'
                : r.reviewStatus === 'approved' || r.reviewStatus === 'confirmed'
                  ? 'approved'
                  : undefined;
            const category: PiiEntityCategory | undefined =
              r.category === 'email' ||
              r.category === 'phone' ||
              r.category === 'address' ||
              r.category === 'id_number' ||
              r.category === 'person_name' ||
              r.category === 'other'
                ? r.category
                : undefined;
            return {
              id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `webmcp-red-${idx + 1}`,
              page: Math.max(1, Math.floor(Number(r.page) || 1)),
              x: Number(r.x) || 0,
              y: Number(r.y) || 0,
              w: Number(r.w) || 0,
              h: Number(r.h) || 0,
              ...(scope === 'all_builds' ? { scope: 'all_builds' } : {}),
              ...(typeof r.label === 'string' && r.label.trim() ? { label: r.label.trim() } : {}),
              ...(origin ? { origin } : {}),
              ...(reviewStatus ? { reviewStatus } : {}),
              ...(category ? { category } : {}),
              ...(typeof r.reason === 'string' && r.reason.trim()
                ? { reason: r.reason.trim().slice(0, 120) }
                : {}),
            };
          });
        const ok = api.setSourceRedactions(sectionId, sourceId, rects);
        return { ok, sectionId, sourceId, count: rects.length };
      },
    },
    {
      name: 'appeal_detect_pii_candidates',
      description:
        'Run 100% browser-local PDF text-layer PII auto-detection (personal emails, phones, residential addresses with agency letterhead filtering, SNILS/SSN/passports/INN) across one or all PDF sources. Creates pending AI-suggested redaction boxes in the Review Queue showcase and returns PII-free findings with #review=... deep links.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number', description: 'Optional section ID to scan (omit to scan all PDFs).' },
          sourceId: { type: 'number', description: 'Optional source ID inside sectionId.' },
          scope: { type: 'string', enum: ['public_only', 'all_builds'], default: 'public_only' },
          applyToSources: { type: 'boolean', default: true },
          openFirstInModal: { type: 'boolean', default: false },
        },
      },
      execute: (args) =>
        api.detectPiiCandidates({
          ...(typeof args.sectionId === 'number' && Number.isFinite(args.sectionId)
            ? { sectionId: args.sectionId }
            : {}),
          ...(typeof args.sourceId === 'number' && Number.isFinite(args.sourceId)
            ? { sourceId: args.sourceId }
            : {}),
          ...(args.scope === 'all_builds' || args.scope === 'public_only'
            ? { scope: args.scope as RedactionScope }
            : {}),
          ...(typeof args.applyToSources === 'boolean'
            ? { applyToSources: args.applyToSources }
            : {}),
          ...(typeof args.openFirstInModal === 'boolean'
            ? { openFirstInModal: args.openFirstInModal }
            : {}),
        }),
    },
    {
      name: 'appeal_set_review_queue',
      description:
        'Publish a structured list of PII-free attention items into the interactive Review Queue Showcase ("Витрина проверки") in the right panel so the user can click any item to jump straight to the exact document, page, and redaction box. Also returns canonical #review=... hash links usable in chat replies.',
      inputSchema: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                sectionId: { type: 'number' },
                sourceId: { type: 'number' },
                page: { type: 'number', minimum: 1 },
                rectId: { type: 'string' },
                severity: { type: 'string', enum: ['pii', 'warning', 'info'] },
                title: { type: 'string', description: 'Short PII-free button label.' },
                note: { type: 'string', description: 'Optional short PII-free instruction.' },
              },
              required: ['sectionId', 'title'],
            },
          },
        },
        required: ['items'],
      },
      execute: (args) => {
        const rawItems = Array.isArray(args.items) ? args.items : [];
        const items: AgentReviewQueueInputItem[] = rawItems
          .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
          .map((it) => ({
            ...(typeof it.id === 'string' ? { id: it.id } : {}),
            sectionId: Number(it.sectionId),
            ...(typeof it.sourceId === 'number' && Number.isFinite(it.sourceId)
              ? { sourceId: it.sourceId }
              : {}),
            ...(typeof it.page === 'number' && Number.isFinite(it.page) ? { page: it.page } : {}),
            ...(typeof it.rectId === 'string' ? { rectId: it.rectId } : {}),
            ...(it.severity === 'pii' || it.severity === 'warning' || it.severity === 'info'
              ? { severity: it.severity as ReviewItemSeverity }
              : {}),
            title: typeof it.title === 'string' ? it.title : '',
            ...(typeof it.note === 'string' ? { note: it.note } : {}),
          }));
        return api.setReviewQueue(items);
      },
    },
    {
      name: 'appeal_clear_review_queue',
      description:
        'Clear all custom AI-agent attention items from the Review Queue Showcase (pending auto-detected PII boxes remain until confirmed or deleted).',
      inputSchema: { type: 'object', properties: {} },
      execute: () => api.clearReviewQueue(),
    },
    {
      name: 'appeal_open_redaction_review',
      description:
        'Open the interactive Visual PII Redaction & Review modal directly on a specific document, page, and optional redaction box ID (auto-zooms and centers on the box so the user can adjust handles and click Confirm & Next).',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          sourceId: { type: 'number' },
          page: { type: 'number', minimum: 1 },
          rectId: { type: 'string' },
        },
        required: ['sectionId', 'sourceId'],
      },
      execute: (args) =>
        api.openRedactionReview(Number(args.sectionId), Number(args.sourceId), {
          ...(typeof args.page === 'number' && Number.isFinite(args.page)
            ? { page: args.page }
            : {}),
          ...(typeof args.rectId === 'string' && args.rectId.trim()
            ? { rectId: args.rectId.trim() }
            : {}),
        }),
    },
    {
      name: 'appeal_inspect_source_page',
      description:
        'Opt-in visual inspection tool for pure raster scans without a PDF text layer: returns a downscaled JPEG page snapshot (data URL) only when the user has explicitly enabled settings.allowAgentPageInspection = true (OFF by default under FZ-152 / GDPR).',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          sourceId: { type: 'number' },
          page: { type: 'number', minimum: 1, default: 1 },
          maxWidth: { type: 'number', minimum: 480, maximum: 1400, default: 1024 },
        },
        required: ['sectionId', 'sourceId'],
      },
      annotations: { readOnlyHint: true },
      execute: (args) =>
        api.inspectSourcePage(Number(args.sectionId), Number(args.sourceId), {
          ...(typeof args.page === 'number' && Number.isFinite(args.page)
            ? { page: args.page }
            : {}),
          ...(typeof args.maxWidth === 'number' && Number.isFinite(args.maxWidth)
            ? { maxWidth: args.maxWidth }
            : {}),
        }),
    },
    {
      name: 'appeal_export_redacted_source_pdf',
      description:
        'Burn all drawn redaction boxes on a single PDF/image source into a clean standalone PDF locally in the browser (no appeal banners or APC1 metadata), suitable for safe cloud mirror uploads or standalone filing, and return size, pages, and SHA-256.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          sourceId: { type: 'number' },
          download: { type: 'boolean', default: true },
          bwScan: { type: 'boolean' },
        },
        required: ['sectionId', 'sourceId'],
      },
      execute: (args) =>
        api.exportRedactedSourcePdf(Number(args.sectionId), Number(args.sourceId), {
          ...(typeof args.download === 'boolean' ? { download: args.download } : {}),
          ...(typeof args.bwScan === 'boolean' ? { bwScan: args.bwScan } : {}),
        }),
    },
    {
      name: 'appeal_compile_pdf',
      description:
        'Compile the current package into a browser-local PDF under the configured portal limit and return size (KB), page count, and SHA-256 digest.',
      inputSchema: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['compressed', 'uncompressed'] },
          autoFit: { type: 'boolean' },
        },
      },
      execute: (args) =>
        api.compile({
          mode:
            args.mode === 'compressed' || args.mode === 'uncompressed'
              ? (args.mode as CompileMode)
              : undefined,
          autoFit: typeof args.autoFit === 'boolean' ? args.autoFit : undefined,
        }),
    },
    {
      name: 'appeal_compile_single_section',
      description:
        'Compile a single section into a standalone PDF locally in the browser, optionally triggering download, and return its size (KB) and SHA-256 digest.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          download: { type: 'boolean', default: true },
        },
        required: ['sectionId'],
      },
      execute: (args) =>
        api.compileSingleSection(Number(args.sectionId), {
          ...(typeof args.download === 'boolean' ? { download: args.download } : {}),
        }),
    },
    {
      name: 'appeal_compile_dual_bundle',
      description:
        'Compile both the full Official agency PDF and the sanitized Public (No PII) PDF in a single local pass.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => api.compileDualBundle(),
    },
    {
      name: 'appeal_compile_multi_volume',
      description:
        'Split an oversized dossier into sequential PDF volumes strictly fitting under the portal limit (KB) and generate a combined multi-volume SHA-256 inventory.',
      inputSchema: {
        type: 'object',
        properties: {
          targetLimitKB: { type: 'number', minimum: 150, maximum: 102400 },
        },
      },
      execute: (args) =>
        api.compileMultiVolume(
          typeof args.targetLimitKB === 'number' && Number.isFinite(args.targetLimitKB)
            ? args.targetLimitKB
            : undefined,
        ),
    },
    {
      name: 'appeal_export_release_zip',
      description:
        'Build and download a 100% browser-local Release ZIP archive containing Official + Public PDFs, combined SHA-256 inventory, portal web-form plain text, sanitized JSON template, and MANIFEST.json.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => api.exportReleaseZip(),
    },
    {
      name: 'appeal_inspect_current_pdf',
      description:
        'Inspect the most recently compiled PDF locally: verify SHA-256 against an optional expected hash, check 2/5/10 MB portal fit, bookmark count, APC1 template presence, and privacy/metadata leaks.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedSha256: { type: 'string' },
        },
      },
      annotations: { readOnlyHint: true },
      execute: (args) =>
        api.inspectCurrentPdf(
          typeof args.expectedSha256 === 'string' ? args.expectedSha256 : undefined,
        ),
    },
    {
      name: 'appeal_download_pdf',
      description:
        'Trigger a browser download of the most recently compiled PDF file.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => ({ ok: api.downloadPdf() }),
    },
    {
      name: 'appeal_fill_signature_sheet',
      description:
        'Populate and preview the printable Two-Tier Signature Sheet & Summary Registry directly from a pasted signatory/voter list (bulkText from chat/Excel/TSV/semicolon/pipe) or structured rows[]. The Personal Signature column always stays blank for wet ink. Optionally triggers local HTML download.',
      inputSchema: {
        type: 'object',
        properties: {
          addressees: { type: 'string' },
          initiator: { type: 'string' },
          initiatorShort: { type: 'string' },
          subject: { type: 'string' },
          sheetNumber: { type: 'string' },
          rowCount: { type: 'number', minimum: 10, maximum: 15 },
          registryRowCount: { type: 'number', minimum: 10, maximum: 20 },
          blankMode: { type: 'boolean' },
          year: { type: 'string' },
          signingMonth: { type: 'string', description: 'Optional 01..12 month; empty = handwritten.' },
          signingDay: { type: 'string', description: 'Optional 01..31 day; empty = handwritten.' },
          bulkText: {
            type: 'string',
            description:
              'Raw pasted list of signatories/voters (one per line; columns separated by Tab, semicolon ";", or pipe "|": Full Name ; City & Contact ; Date). Automatically skips header row and leading numbers.',
          },
          rows: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                fullName: { type: 'string' },
                contact: { type: 'string' },
                date: { type: 'string' },
              },
            },
          },
          registryRows: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                datePeriod: { type: 'string' },
                countText: { type: 'string' },
                note: { type: 'string' },
              },
            },
          },
          openTemplatesView: { type: 'boolean', default: true },
          downloadHtml: { type: 'boolean', default: false },
        },
      },
      execute: (args) => {
        const rows = Array.isArray(args.rows)
          ? args.rows
              .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
              .map((r) => {
                const date = typeof r.date === 'string' ? r.date.trim() : '';
                return {
                  fullName: typeof r.fullName === 'string' ? r.fullName.trim() : '',
                  contact: typeof r.contact === 'string' ? r.contact.trim() : '',
                  ...(date ? { date } : {}),
                };
              })
          : undefined;
        const registryRows = Array.isArray(args.registryRows)
          ? args.registryRows
              .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
              .map((r) => ({
                datePeriod: typeof r.datePeriod === 'string' ? r.datePeriod.trim() : '',
                countText: typeof r.countText === 'string' ? r.countText.trim() : '',
                note: typeof r.note === 'string' ? r.note.trim() : '',
              }))
          : undefined;
        return api.fillSignatureSheet({
          ...(typeof args.addressees === 'string' ? { addressees: args.addressees } : {}),
          ...(typeof args.initiator === 'string' ? { initiator: args.initiator } : {}),
          ...(typeof args.initiatorShort === 'string'
            ? { initiatorShort: args.initiatorShort }
            : {}),
          ...(typeof args.subject === 'string' ? { subject: args.subject } : {}),
          ...(typeof args.sheetNumber === 'string' ? { sheetNumber: args.sheetNumber } : {}),
          ...(typeof args.rowCount === 'number' && Number.isFinite(args.rowCount)
            ? { rowCount: args.rowCount }
            : {}),
          ...(typeof args.registryRowCount === 'number' && Number.isFinite(args.registryRowCount)
            ? { registryRowCount: args.registryRowCount }
            : {}),
          ...(typeof args.blankMode === 'boolean' ? { blankMode: args.blankMode } : {}),
          ...(typeof args.year === 'string' ? { year: args.year } : {}),
          ...(typeof args.signingMonth === 'string' ? { signingMonth: args.signingMonth } : {}),
          ...(typeof args.signingDay === 'string' ? { signingDay: args.signingDay } : {}),
          ...(typeof args.bulkText === 'string' ? { bulkText: args.bulkText } : {}),
          ...(rows ? { rows } : {}),
          ...(registryRows ? { registryRows } : {}),
          ...(typeof args.openTemplatesView === 'boolean'
            ? { openTemplatesView: args.openTemplatesView }
            : {}),
          ...(typeof args.downloadHtml === 'boolean' ? { downloadHtml: args.downloadHtml } : {}),
        });
      },
    },
    {
      name: 'appeal_clear_signature_sheet',
      description:
        'Clear all pre-filled signatory and summary registry rows from the live Signature Sheet template.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => api.clearSignatureSheetRows(),
    },
    {
      name: 'appeal_generate_rebuttal_matrix',
      description:
        'Generate and open the printable A4 Landscape Second-Wave Anti-Brushoff Rebuttal Matrix & Closed Questions HTML template.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          oversightBody: { type: 'string' },
          originalFilingRef: { type: 'string' },
          agencyReplyRef: { type: 'string' },
          dateLabel: { type: 'string' },
          rows: { type: 'array', items: { type: 'object' } },
          questions: { type: 'array', items: { type: 'object' } },
          openTemplatesView: { type: 'boolean', default: true },
          downloadHtml: { type: 'boolean', default: false },
        },
      },
      execute: (args) =>
        api.generateRebuttalMatrix({
          ...(typeof args.title === 'string' ? { title: args.title } : {}),
          ...(typeof args.oversightBody === 'string' ? { oversightBody: args.oversightBody } : {}),
          ...(typeof args.originalFilingRef === 'string'
            ? { originalFilingRef: args.originalFilingRef }
            : {}),
          ...(typeof args.agencyReplyRef === 'string'
            ? { agencyReplyRef: args.agencyReplyRef }
            : {}),
          ...(typeof args.dateLabel === 'string' ? { dateLabel: args.dateLabel } : {}),
          ...(Array.isArray(args.rows)
            ? { rows: args.rows as Parameters<AppealCompilerAgentApi['generateRebuttalMatrix']>[0] extends infer T ? T extends { rows?: infer R } ? R : never : never }
            : {}),
          ...(Array.isArray(args.questions)
            ? { questions: args.questions as Parameters<AppealCompilerAgentApi['generateRebuttalMatrix']>[0] extends infer T ? T extends { questions?: infer Q } ? Q : never : never }
            : {}),
          ...(typeof args.openTemplatesView === 'boolean'
            ? { openTemplatesView: args.openTemplatesView }
            : {}),
          ...(typeof args.downloadHtml === 'boolean' ? { downloadHtml: args.downloadHtml } : {}),
        }),
    },
    {
      name: 'appeal_get_portal_web_form_text',
      description:
        'Extract clean plain text from the main petition section (optionally with SHA-256 exhibit inventory) and check government portal web-form character caps (4,000 / 5,000 / 55,000 chars).',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          includeSummary: { type: 'boolean', default: false },
          charLimit: {
            type: 'number',
            description: 'Character cap (e.g., 4000 for POS Gosuslugi, 5000 for Regulations.gov, 55000 for State Duma).',
          },
        },
      },
      annotations: { readOnlyHint: true },
      execute: (args) =>
        api.getPortalWebFormText({
          ...(typeof args.sectionId === 'number' && Number.isFinite(args.sectionId)
            ? { sectionId: args.sectionId }
            : {}),
          ...(typeof args.includeSummary === 'boolean'
            ? { includeSummary: args.includeSummary }
            : {}),
          ...(typeof args.charLimit === 'number' && Number.isFinite(args.charLimit)
            ? { charLimit: args.charLimit }
            : {}),
        }),
    },
    {
      name: 'appeal_undo_redo',
      description:
        'Undo or redo the latest structural change to sections (40-step zero-copy history stack preserving live files).',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['undo', 'redo'] },
        },
        required: ['action'],
      },
      execute: (args) => {
        if (args.action === 'undo') {
          return { ok: api.undo(), action: 'undo' };
        }
        if (args.action === 'redo') {
          return { ok: api.redo(), action: 'redo' };
        }
        return { ok: false, error: 'Unsupported action. Use "undo" or "redo".' };
      },
    },
  ];
}

/**
 * Progressively registers WebMCP tools on `navigator.modelContext` when supported by the browser.
 * Safely no-ops on browsers without WebMCP (zero errors, zero external dependencies).
 */
export function registerWebMcpTools(
  api: AppealCompilerAgentApi,
  targetNavigator?: NavigatorWithModelContext,
): WebMcpRegistrationResult {
  const nav =
    targetNavigator ??
    (typeof navigator !== 'undefined' ? (navigator as unknown as NavigatorWithModelContext) : undefined);
  const mc = nav?.modelContext;

  if (!mc || (typeof mc.registerTool !== 'function' && typeof mc.provideContext !== 'function')) {
    return {
      supported: false,
      registeredCount: 0,
      mode: 'unsupported',
      unregister: () => {},
    };
  }

  const tools = buildWebMcpToolDefinitions(api);

  if (typeof mc.registerTool === 'function') {
    const abortController =
      typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const registeredNames: string[] = [];

    for (const tool of tools) {
      try {
        mc.registerTool(
          tool,
          abortController ? { signal: abortController.signal } : undefined,
        );
        registeredNames.push(tool.name);
      } catch {
        // Ignore duplicate or unsupported registration errors cleanly
      }
    }

    return {
      supported: true,
      registeredCount: registeredNames.length,
      mode: 'registerTool',
      unregister: () => {
        abortController?.abort();
        if (typeof mc.unregisterTool === 'function') {
          for (const name of registeredNames) {
            try {
              mc.unregisterTool(name);
            } catch {
              // Ignore cleanup errors
            }
          }
        }
      },
    };
  }

  try {
    mc.provideContext?.({ tools });
  } catch {
    return {
      supported: false,
      registeredCount: 0,
      mode: 'unsupported',
      unregister: () => {},
    };
  }

  return {
    supported: true,
    registeredCount: tools.length,
    mode: 'provideContext',
    unregister: () => {
      try {
        mc.clearContext?.();
      } catch {
        // Ignore cleanup errors
      }
    },
  };
}
