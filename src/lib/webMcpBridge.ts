/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppealCompilerAgentApi } from './agentApi';
import type { BuildAudience, CompileMode, RedactionRect, RedactionScope } from '../types/compiler';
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
        'Read the Appeal PDF Compiler capability manifest, compression decision matrix (vector, smart_images, 1-bit B&W Flate, hybrid), and international portal upload presets.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: () => api.getManifest(),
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
        'Update compiler settings such as portal limit (targetLimitKB), compileMode ("compressed" | "uncompressed"), buildAudience ("official" | "public_no_pii"), or autoFit.',
      inputSchema: {
        type: 'object',
        properties: {
          preset: { type: 'string' },
          targetLimitKB: { type: 'number', minimum: 150, maximum: 102400 },
          compileMode: { type: 'string', enum: ['compressed', 'uncompressed'] },
          buildAudience: { type: 'string', enum: ['official', 'public_no_pii'] },
          autoFit: { type: 'boolean' },
          insertPiiPlaceholders: { type: 'boolean' },
        },
      },
      execute: (args) => {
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
        api.setSettings(patch);
        return { ok: true, applied: patch };
      },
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
      name: 'appeal_toggle_section',
      description:
        'Toggle whether a section is excluded from compilation and/or marked as containing Personal Data (PII / FZ-152) for automatic redaction in Public builds.',
      inputSchema: {
        type: 'object',
        properties: {
          sectionId: { type: 'number' },
          excluded: { type: 'boolean' },
          containsPii: { type: 'boolean' },
        },
        required: ['sectionId'],
      },
      execute: (args) => {
        const sectionId = Number(args.sectionId);
        let ok = true;
        if (typeof args.excluded === 'boolean') {
          ok = api.setSectionExcluded(sectionId, args.excluded) && ok;
        }
        if (typeof args.containsPii === 'boolean') {
          ok = api.setSectionContainsPii(sectionId, args.containsPii) && ok;
        }
        return { ok, sectionId };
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
            return {
              id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `webmcp-red-${idx + 1}`,
              page: Math.max(1, Math.floor(Number(r.page) || 1)),
              x: Number(r.x) || 0,
              y: Number(r.y) || 0,
              w: Number(r.w) || 0,
              h: Number(r.h) || 0,
              ...(scope === 'all_builds' ? { scope: 'all_builds' } : {}),
              ...(typeof r.label === 'string' && r.label.trim() ? { label: r.label.trim() } : {}),
            };
          });
        const ok = api.setSourceRedactions(sectionId, sourceId, rects);
        return { ok, sectionId, sourceId, count: rects.length };
      },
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
