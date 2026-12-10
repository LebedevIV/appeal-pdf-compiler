/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppealCompilerAgentApi } from './agentApi';
import type { BuildAudience, CompileMode } from '../types/compiler';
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
