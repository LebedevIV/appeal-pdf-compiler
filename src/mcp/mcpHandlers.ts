/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import fs from 'node:fs';
import path from 'node:path';
import type { AppLocale } from '../i18n/locale';
import type {
  BannerMode,
  CompilerSettings,
  ProcessingMode,
  SectionItem,
} from '../types/compiler';
import {
  DEFAULT_FOLDER_PROJECT_FILENAME,
  DEFAULT_SETTINGS,
  countPiiSections,
  createEmptyCache,
  detectFileType,
  mergeImportedProjectConfig,
  parseAppendixOrderKey,
  scanPrivacyRisks,
  serializeProjectConfig,
} from '../lib/compilerLogic';
import { loadPortalPresets } from '../lib/portalPresets';
import {
  buildCustomizedRebuttalHtml,
  getDefaultRebuttalParams,
  type RebuttalQuestionItem,
  type RebuttalRowItem,
} from '../lib/rebuttalTemplateBuilder';
import { buildCustomizedSignatureSheetHtml } from '../lib/signatureSheetBuilder';
import { inspectCompiledPdfBytes } from '../lib/pdfInspector';
import { humanizeFileNameForOutline } from '../lib/pdfOutlines';

const SUPPORTED_DOC_EXT_RE = /\.(pdf|docx|txt|md|html|htm|jpg|jpeg|png|webp|bmp)$/i;
const MAX_INSPECT_PDF_BYTES = 100 * 1024 * 1024;
function isSupportedDocumentName(name: string): boolean {
  return SUPPORTED_DOC_EXT_RE.test(name);
}

export const MCP_PROTOCOL_VERSION = '2024-11-05';
export const MCP_SERVER_NAME = 'appeal-pdf-compiler-local';
export const MCP_SERVER_VERSION = '6.5.2';

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

function asLocale(val: unknown): AppLocale {
  return val === 'en' ? 'en' : 'ru';
}

function assertSafeLocalPath(inputPath: unknown, label: string): string {
  if (typeof inputPath !== 'string' || !inputPath.trim()) {
    throw new Error(`${label} must be a non-empty local path.`);
  }
  if (inputPath.includes('\0')) {
    throw new Error(`${label} contains invalid null byte.`);
  }
  return path.resolve(inputPath.trim());
}

export const MCP_TOOL_DEFINITIONS = [
  {
    name: 'list_portal_presets',
    description:
      'List international government portal upload size limits and web-form character caps (RU, EU, US, UK, KZ, Global).',
    inputSchema: {
      type: 'object',
      properties: {
        locale: { type: 'string', enum: ['en', 'ru'], default: 'en' },
        region: { type: 'string', enum: ['RU', 'EU', 'US', 'UK', 'KZ', 'GLOBAL'] },
      },
    },
  },
  {
    name: 'recommend_compression_strategy',
    description:
      'Recommend the optimal Appeal PDF Compiler compression mode (1-bit B&W Flate, Smart Compress, Vector, Hybrid, Compress All) for a list of documents.',
    inputSchema: {
      type: 'object',
      properties: {
        locale: { type: 'string', enum: ['en', 'ru'], default: 'en' },
        files: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              fileName: { type: 'string' },
              description: { type: 'string' },
              sizeKB: { type: 'number' },
              isScanned: { type: 'boolean' },
              hasPhotos: { type: 'boolean' },
              hasBlueStampsOrSignatures: { type: 'boolean' },
            },
            required: ['fileName'],
          },
        },
      },
      required: ['files'],
    },
  },
  {
    name: 'inspect_project_folder',
    description:
      'Safely scan a local petition folder (read-only), detect supported files with auto-cleaned suggestedOutlineTitle bookmark labels, group Appendices & Signature Sheets, and check existing appeal-project.json.',
    inputSchema: {
      type: 'object',
      properties: {
        folderPath: { type: 'string', description: 'Absolute or relative local folder path.' },
        locale: { type: 'string', enum: ['en', 'ru'], default: 'en' },
      },
      required: ['folderPath'],
    },
  },
  {
    name: 'build_project_json',
    description:
      'Generate a valid v6 appeal-project.json configuration with sections, multi-file composite appendices (files[] with custom outlineTitle PDF bookmarks preserving fileName/relativePath), compression modes, exclusions, dossier frame, cloud mirrors, and target portal preset. Optionally writes appeal-project.json into writeToDir.',
    inputSchema: {
      type: 'object',
      properties: {
        locale: { type: 'string', enum: ['en', 'ru'], default: 'en' },
        projectTitle: { type: 'string' },
        presetId: { type: 'string', default: '1945' },
        targetLimitKB: { type: 'number' },
        compileMode: { type: 'string', enum: ['compressed', 'uncompressed'], default: 'compressed' },
        autoFit: { type: 'boolean', default: true },
        buildAudience: {
          type: 'string',
          enum: ['official', 'public_no_pii'],
          default: 'official',
          description: 'Use public_no_pii to automatically redact PII/signature-sheet sections for supporters review.',
        },
        insertPiiPlaceholders: { type: 'boolean', default: true },
        projectBaseDir: {
          type: 'string',
          description: 'Optional local disk root directory for displaying full OS paths in the UI.',
        },
        sections: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              sectionKind: { type: 'string', enum: ['document', 'chapter_divider'] },
              excluded: { type: 'boolean' },
              containsPii: {
                type: 'boolean',
                description: 'Mark section as containing PII (auto-redacted in public_no_pii builds).',
              },
              headerMode: { type: 'string', enum: ['top_banner', 'bottom_banner', 'cover_page', 'none'] },
              bannerNote: { type: 'string' },
              inlineHeading: { type: 'string' },
              inlineText: { type: 'string' },
              webUrl: { type: 'string' },
              outlineTitle: {
                type: 'string',
                description: 'Optional custom PDF bookmark title for a single webUrl source.',
              },
              files: {
                type: 'array',
                description:
                  'Optional list of local file slots for composite folder sections (preserves fileName/relativePath for auto-relink while allowing clean custom outlineTitle bookmarks).',
                items: {
                  type: 'object',
                  properties: {
                    fileName: { type: 'string' },
                    relativePath: { type: 'string' },
                    outlineTitle: {
                      type: 'string',
                      description:
                        'Custom human-readable PDF bookmark title (never mutates fileName or relativePath).',
                    },
                    mode: {
                      type: 'string',
                      enum: ['vector', 'smart_images', 'hybrid_p1_vector', 'compress_all', 'vector_text'],
                    },
                    bwScan: { type: 'boolean' },
                    pageRange: { type: 'string' },
                    excluded: { type: 'boolean' },
                  },
                  required: ['fileName'],
                },
              },
              mode: { type: 'string', enum: ['vector', 'smart_images', 'hybrid_p1_vector', 'compress_all', 'vector_text'] },
              bwScan: { type: 'boolean' },
              cloudLinks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { label: { type: 'string' }, url: { type: 'string' } },
                  required: ['label', 'url'],
                },
              },
            },
            required: ['title'],
          },
        },
        writeToDir: {
          type: 'string',
          description: 'Optional local folder path to save appeal-project.json.',
        },
      },
      required: ['projectTitle', 'sections'],
    },
  },
  {
    name: 'audit_project_privacy',
    description:
      'Run the built-in PII / privacy scanner (signature sheets, phone numbers, emails, street addresses) on a project JSON string or local appeal-project.json path before public release.',
    inputSchema: {
      type: 'object',
      properties: {
        locale: { type: 'string', enum: ['en', 'ru'], default: 'en' },
        projectJson: { type: 'string', description: 'Raw JSON string of appeal-project.json.' },
        projectFilePath: { type: 'string', description: 'Path to local appeal-project.json.' },
      },
    },
  },
  {
    name: 'generate_rebuttal_matrix_html',
    description:
      'Generate a standalone offline A4 Landscape Anti-Brushoff Rebuttal Matrix & Closed Question HTML document for Second-Wave supervisory appeals.',
    inputSchema: {
      type: 'object',
      properties: {
        locale: { type: 'string', enum: ['en', 'ru'], default: 'en' },
        title: { type: 'string' },
        oversightBody: { type: 'string' },
        originalFilingRef: { type: 'string' },
        agencyReplyRef: { type: 'string' },
        dateLabel: { type: 'string' },
        rows: { type: 'array', items: { type: 'object' } },
        questions: { type: 'array', items: { type: 'object' } },
        writeToFile: { type: 'string', description: 'Optional output .html file path.' },
      },
    },
  },
  {
    name: 'generate_signature_sheets_html',
    description:
      'Generate a standalone offline Two-Tier Interactive Signature Sheet + Summary Registry HTML document.',
    inputSchema: {
      type: 'object',
      properties: {
        locale: { type: 'string', enum: ['en', 'ru'], default: 'en' },
        addressees: { type: 'string' },
        initiator: { type: 'string' },
        initiatorShort: { type: 'string' },
        subject: { type: 'string' },
        rowCount: { type: 'number', default: 14 },
        registryRowCount: { type: 'number', default: 10 },
        blankMode: { type: 'boolean', default: false },
        signingDay: { type: 'string', description: 'Optional 2-digit day (01..31); leave empty for handwritten day.' },
        signingMonth: { type: 'string', description: 'Optional 2-digit month (01..12); leave empty for handwritten month.' },
        year: { type: 'string', default: '2026' },
        writeToFile: { type: 'string', description: 'Optional output .html file path.' },
      },
    },
  },
  {
    name: 'inspect_pdf_file',
    description:
      'Locally compute SHA-256 hash, verify against an optional expected SHA-256 digest, check 2/5/10 MB portal fit, list PDF bookmarks/outlines, and audit metadata & embedded APC1 template for OS path or PII leaks (100% local, zero uploads).',
    inputSchema: {
      type: 'object',
      properties: {
        pdfFilePath: {
          type: 'string',
          description: 'Absolute or relative local path to a compiled PDF file.',
        },
        expectedSha256: {
          type: 'string',
          description: 'Optional 64-hex expected SHA-256 digest from an inventory or receipt.',
        },
        locale: { type: 'string', enum: ['en', 'ru'], default: 'en' },
      },
      required: ['pdfFilePath'],
    },
  },
];

export const MCP_RESOURCE_DEFINITIONS = [
  {
    uri: 'appeal://guide/ai-agent',
    name: 'AI Agent Guide (AI_AGENT_GUIDE.md)',
    description: 'Complete manual for AI assistants helping citizens assemble evidence packages.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'appeal://catalog/portal-presets',
    name: 'International Portal Presets Catalog',
    description: 'Community JSON catalog of portal upload limits & text caps (RU, EU, US, UK, KZ, Global).',
    mimeType: 'application/json',
  },
  {
    uri: 'appeal://docs/llms-txt',
    name: 'llms.txt Discovery Index',
    description: 'Machine-readable llmstxt.org summary of Appeal PDF Compiler.',
    mimeType: 'text/plain',
  },
];

function recommendSingleFile(
  item: {
    fileName: string;
    description?: string;
    sizeKB?: number;
    isScanned?: boolean;
    hasPhotos?: boolean;
    hasBlueStampsOrSignatures?: boolean;
  },
  locale: AppLocale,
) {
  const isEn = locale === 'en';
  const nameAndDesc = `${item.fileName} ${item.description || ''}`.toLowerCase();
  const ext = detectFileType(item.fileName);

  const looksLikeSignatureOrScan =
    Boolean(item.isScanned) ||
    Boolean(item.hasBlueStampsOrSignatures) ||
    /подписн|реестр|скан|штамп|печать|signature|signed|scan|stamp|receipt/i.test(nameAndDesc);

  if (ext === 'docx' || ext === 'text' || ext === 'inline_text') {
    return {
      fileName: item.fileName,
      recommendedMode: 'vector_text' as ProcessingMode,
      bwScan: false,
      estimatedFootprint: isEn ? '~10–25 KB/page (100% vector)' : '~10–25 КБ/стр. (100% вектор)',
      rationale: isEn
        ? 'Native Unicode vector text, tables, and clickable links with minimal byte cost.'
        : 'Нативный векторный текст, таблицы и кликабельные ссылки с минимальным весом.',
    };
  }

  if (looksLikeSignatureOrScan) {
    return {
      fileName: item.fileName,
      recommendedMode: 'compress_all' as ProcessingMode,
      bwScan: true,
      estimatedFootprint: isEn
        ? '~25–60 KB/page (1-bit B&W Flate, 2–5× smaller than JPEG)'
        : '~25–60 КБ/стр. (1-бит Ч/Б Flate, в 2–5× компактнее JPEG)',
      rationale: isEn
        ? 'Adaptive 1-bit Flate removes paper shadows while preserving blue stamps and wet-ink signatures.'
        : 'Адаптивный 1-бит Flate убирает серый фон бумаги и бережно сохраняет синие печати и подписи.',
    };
  }

  if (ext === 'pdf' && (item.hasPhotos || (item.sizeKB && item.sizeKB > 350))) {
    return {
      fileName: item.fileName,
      recommendedMode: 'smart_images' as ProcessingMode,
      bwScan: false,
      estimatedFootprint: isEn
        ? 'Vector text preserved + embedded photos shrunk 3–8×'
        : 'Векторный текст нетронут + встроенные фото сжаты в 3–8×',
      rationale: isEn
        ? 'Smart Compress keeps 100% selectable text, tables, and links crisp while recompressing only embedded photos.'
        : 'Умное сжатие сохраняет 100% выделяемого текста, таблиц и ссылок, пережимая только встроенные фото.',
    };
  }

  if (ext === 'image') {
    return {
      fileName: item.fileName,
      recommendedMode: 'compress_all' as ProcessingMode,
      bwScan: false,
      estimatedFootprint: isEn
        ? '~60–140 KB/page (Adaptive JPEG auto-fit)'
        : '~60–140 КБ/стр. (адаптивный JPEG автоподгон)',
      rationale: isEn
        ? 'Color photographs retain visual evidence clarity while Adaptive Auto-Fit keeps total size under the portal cap.'
        : 'Цветные фото сохраняют наглядность доказательств, а адаптивный автоподгон удерживает файл в лимите.',
    };
  }

  return {
    fileName: item.fileName,
    recommendedMode: 'vector' as ProcessingMode,
    bwScan: false,
    estimatedFootprint: isEn ? '~15–40 KB/page (lossless vector)' : '~15–40 КБ/стр. (вектор 1:1)',
    rationale: isEn
      ? 'Pure vector PDF copied 1:1 with zero quality loss.'
      : 'Чисто векторный PDF копируется 1:1 без потерь качества.',
  };
}

function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  repoRoot: string,
): unknown {
  const locale = asLocale(args.locale);

  switch (name) {
    case 'list_portal_presets': {
      const all = loadPortalPresets(locale);
      const region = typeof args.region === 'string' ? args.region.toUpperCase() : null;
      const filtered = region ? all.filter((p) => p.region === region) : all;
      return {
        locale,
        count: filtered.length,
        presets: filtered,
      };
    }

    case 'recommend_compression_strategy': {
      const files = Array.isArray(args.files) ? args.files : [];
      const recommendations = files
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f) =>
          recommendSingleFile(
            {
              fileName: String(f.fileName || 'document.pdf'),
              description: typeof f.description === 'string' ? f.description : undefined,
              sizeKB: typeof f.sizeKB === 'number' ? f.sizeKB : undefined,
              isScanned: Boolean(f.isScanned),
              hasPhotos: Boolean(f.hasPhotos),
              hasBlueStampsOrSignatures: Boolean(f.hasBlueStampsOrSignatures),
            },
            locale,
          ),
        );
      return { locale, recommendations };
    }

    case 'inspect_project_folder': {
      const folderPath = assertSafeLocalPath(args.folderPath, 'folderPath');
      if (!fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
        throw new Error(`Directory does not exist: ${folderPath}`);
      }
      const discoveredFiles: Array<{
        relativePath: string;
        fileName: string;
        suggestedOutlineTitle: string;
        sizeKB: number;
        fileType: string;
        appendixOrderKey: string | null;
      }> = [];
      let existingProjectJsonPath: string | null = null;

      const walk = (dir: string, relPrefix: string, depth: number) => {
        if (depth > 3) return;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name.startsWith('.')) continue;
          const full = path.join(dir, entry.name);
          const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            walk(full, rel, depth + 1);
          } else if (entry.isFile()) {
            if (entry.name === DEFAULT_FOLDER_PROJECT_FILENAME && depth === 0) {
              existingProjectJsonPath = full;
            } else if (isSupportedDocumentName(entry.name)) {
              const st = fs.statSync(full);
              const ord = parseAppendixOrderKey(rel);
              discoveredFiles.push({
                relativePath: rel,
                fileName: entry.name,
                suggestedOutlineTitle: humanizeFileNameForOutline(entry.name) || entry.name,
                sizeKB: Math.max(1, Math.round(st.size / 1024)),
                fileType: detectFileType(entry.name),
                appendixOrderKey: ord ? `${ord.scheme}:${ord.major}` : null,
              });
            }
          }
        }
      };
      walk(folderPath, '', 0);

      const recommendations = discoveredFiles.map((f) =>
        recommendSingleFile({ fileName: f.relativePath, sizeKB: f.sizeKB }, locale),
      );

      return {
        folderPath,
        existingProjectJsonPath,
        supportedFileCount: discoveredFiles.length,
        totalSizeKB: discoveredFiles.reduce((acc, f) => acc + f.sizeKB, 0),
        files: discoveredFiles,
        compressionRecommendations: recommendations,
      };
    }

    case 'build_project_json': {
      const presets = loadPortalPresets(locale);
      const presetId = typeof args.presetId === 'string' ? args.presetId : '1945';
      const matchedPreset = presets.find((p) => p.id === presetId);
      const limitKB =
        typeof args.targetLimitKB === 'number' && args.targetLimitKB >= 200
          ? Math.round(args.targetLimitKB)
          : matchedPreset?.limitKB ?? DEFAULT_SETTINGS.targetLimitKB;

      const settings: CompilerSettings = {
        ...DEFAULT_SETTINGS,
        preset: matchedPreset ? matchedPreset.id : 'custom',
        targetLimitKB: limitKB,
        compileMode: args.compileMode === 'uncompressed' ? 'uncompressed' : 'compressed',
        autoFit: args.autoFit !== false,
      };

      const rawSections = Array.isArray(args.sections) ? args.sections : [];
      let secSeq = 1;
      let srcSeq = 1;
      const sections: SectionItem[] = rawSections
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => {
          const secId = secSeq++;
          const isDivider = s.sectionKind === 'chapter_divider';
          const cloudLinks = Array.isArray(s.cloudLinks)
            ? s.cloudLinks
                .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
                .map((l) => ({
                  label: String(l.label || ''),
                  url: String(l.url || ''),
                }))
                .filter((l) => l.url)
            : [];

          const sources: SectionItem['sources'] = [];
          if (!isDivider) {
            const rawFiles = Array.isArray(s.files)
              ? s.files.filter(
                  (f): f is Record<string, unknown> =>
                    Boolean(f && typeof f === 'object' && typeof (f as Record<string, unknown>).fileName === 'string'),
                )
              : [];
            if (rawFiles.length > 0) {
              for (const f of rawFiles) {
                const fName = String(f.fileName).trim();
                if (!fName) continue;
                const fType = detectFileType(fName);
                const fRel =
                  typeof f.relativePath === 'string' && f.relativePath.trim()
                    ? f.relativePath.trim()
                    : fName;
                const fOutline =
                  typeof f.outlineTitle === 'string' && f.outlineTitle.trim()
                    ? f.outlineTitle.trim()
                    : undefined;
                sources.push({
                  id: srcSeq++,
                  kind: 'missing_file',
                  file: null,
                  fileHandle: null,
                  fileName: fName,
                  ...(fOutline ? { outlineTitle: fOutline } : {}),
                  relativePath: fRel,
                  fileSizeKB: 0,
                  fileType: fType,
                  mode:
                    (f.mode as ProcessingMode) ||
                    (s.mode as ProcessingMode) ||
                    (fType === 'docx' || fType === 'text' ? 'vector_text' : fType === 'image' ? 'compress_all' : 'vector'),
                  bwScan: typeof f.bwScan === 'boolean' ? f.bwScan : Boolean(s.bwScan),
                  pageRange: typeof f.pageRange === 'string' ? f.pageRange.trim() : '',
                  inlineHeading: '',
                  inlineText: '',
                  ...(f.excluded ? { excluded: true } : {}),
                  cache: createEmptyCache(),
                });
              }
            } else if (typeof s.webUrl === 'string' && s.webUrl.trim()) {
              const webOutline =
                typeof s.outlineTitle === 'string' && s.outlineTitle.trim()
                  ? s.outlineTitle.trim()
                  : undefined;
              sources.push({
                id: srcSeq++,
                kind: 'web_doc',
                file: null,
                fileHandle: null,
                fileName: String(s.title || 'Web document'),
                ...(webOutline ? { outlineTitle: webOutline } : {}),
                fileSizeKB: 0,
                fileType: 'pdf',
                mode: (s.mode as ProcessingMode) || 'smart_images',
                bwScan: Boolean(s.bwScan),
                pageRange: '',
                inlineHeading: '',
                inlineText: '',
                sourceUrl: s.webUrl.trim(),
                webExportFormat: 'pdf',
                webFetchStatus: 'idle',
                cache: createEmptyCache(),
              });
            } else {
              const inlineText = typeof s.inlineText === 'string' ? s.inlineText : '';
              sources.push({
                id: srcSeq++,
                kind: 'inline_text',
                file: null,
                fileHandle: null,
                fileName: locale === 'en' ? 'Inline text' : 'Встроенный текст',
                fileSizeKB: Math.max(1, Math.round(inlineText.length / 1024)),
                fileType: 'inline_text',
                mode: 'vector_text',
                bwScan: false,
                pageRange: '',
                inlineHeading: typeof s.inlineHeading === 'string' ? s.inlineHeading : '',
                inlineText,
                cache: createEmptyCache(),
              });
            }
          }

          return {
            id: secId,
            ...(isDivider ? { sectionKind: 'chapter_divider' as const } : {}),
            title: String(s.title || `Section ${secId}`),
            printTitleInBanner: false,
            headerMode:
              (s.headerMode as BannerMode) ||
              (s.bannerNote || cloudLinks.length > 0 ? 'top_banner' : 'none'),
            ...(typeof s.bannerNote === 'string' && s.bannerNote.trim()
              ? { bannerNote: s.bannerNote.trim() }
              : {}),
            showCloudPanel: cloudLinks.length > 0,
            cloudIntro: '',
            cloudLinks,
            lastSectionKB: null,
            ...(s.excluded ? { excluded: true } : {}),
            ...(typeof s.containsPii === 'boolean' ? { containsPii: s.containsPii } : {}),
            sources,
          };
        });

      const projectTitle = String(args.projectTitle || 'Appeal Package');
      const finalSettings: CompilerSettings = {
        ...settings,
        buildAudience: args.buildAudience === 'public_no_pii' ? 'public_no_pii' : 'official',
        insertPiiPlaceholders: args.insertPiiPlaceholders !== false,
        ...(typeof args.projectBaseDir === 'string' && args.projectBaseDir.trim()
          ? { projectBaseDir: args.projectBaseDir.trim() }
          : {}),
      };
      const config = serializeProjectConfig(
        finalSettings,
        sections,
        projectTitle,
        '',
        true,
        {},
        locale,
      );

      let writtenFilePath: string | null = null;
      if (typeof args.writeToDir === 'string' && args.writeToDir.trim()) {
        const outDir = assertSafeLocalPath(args.writeToDir, 'writeToDir');
        if (!fs.existsSync(outDir) || !fs.statSync(outDir).isDirectory()) {
          throw new Error(`writeToDir is not an existing directory: ${outDir}`);
        }
        writtenFilePath = path.join(outDir, DEFAULT_FOLDER_PROJECT_FILENAME);
        fs.writeFileSync(writtenFilePath, JSON.stringify(config, null, 2), 'utf8');
      }

      return {
        ok: true,
        writtenFilePath,
        sectionCount: sections.length,
        config,
      };
    }

    case 'audit_project_privacy': {
      let rawJson = typeof args.projectJson === 'string' ? args.projectJson : '';
      if (!rawJson && typeof args.projectFilePath === 'string' && args.projectFilePath.trim()) {
        const filePath = assertSafeLocalPath(args.projectFilePath, 'projectFilePath');
        rawJson = fs.readFileSync(filePath, 'utf8');
      }
      if (!rawJson) {
        throw new Error('Provide either projectJson or projectFilePath.');
      }
      let sId = 1;
      let srcId = 1;
      const imported = mergeImportedProjectConfig(
        rawJson,
        [],
        () => sId++,
        () => srcId++,
        locale,
      );
      const risks = scanPrivacyRisks(imported.sections, locale);
      const piiCounts = countPiiSections(imported.sections);
      return {
        locale,
        sectionCount: imported.sections.length,
        piiSectionCount: piiCounts.activePii,
        recommendedPublicBuild: piiCounts.activePii > 0 ? 'public_no_pii' : 'official',
        riskCount: risks.length,
        hasHighRisk: risks.some((r) => r.severity === 'high'),
        risks,
      };
    }

    case 'generate_rebuttal_matrix_html': {
      const defaults = getDefaultRebuttalParams(locale);
      const params = {
        title: typeof args.title === 'string' && args.title.trim() ? args.title : defaults.title,
        oversightBody:
          typeof args.oversightBody === 'string' && args.oversightBody.trim()
            ? args.oversightBody
            : defaults.oversightBody,
        originalFilingRef:
          typeof args.originalFilingRef === 'string' && args.originalFilingRef.trim()
            ? args.originalFilingRef
            : defaults.originalFilingRef,
        agencyReplyRef:
          typeof args.agencyReplyRef === 'string' && args.agencyReplyRef.trim()
            ? args.agencyReplyRef
            : defaults.agencyReplyRef,
        dateLabel:
          typeof args.dateLabel === 'string' && args.dateLabel.trim()
            ? args.dateLabel
            : defaults.dateLabel,
        rows: Array.isArray(args.rows) && args.rows.length > 0
          ? (args.rows as RebuttalRowItem[])
          : defaults.rows,
        questions: Array.isArray(args.questions) && args.questions.length > 0
          ? (args.questions as RebuttalQuestionItem[])
          : defaults.questions,
      };
      const html = buildCustomizedRebuttalHtml(params, locale);
      let writtenFilePath: string | null = null;
      if (typeof args.writeToFile === 'string' && args.writeToFile.trim()) {
        writtenFilePath = assertSafeLocalPath(args.writeToFile, 'writeToFile');
        fs.writeFileSync(writtenFilePath, html, 'utf8');
      }
      return {
        ok: true,
        writtenFilePath,
        bytes: Buffer.byteLength(html, 'utf8'),
        html: writtenFilePath ? undefined : html,
      };
    }

    case 'generate_signature_sheets_html': {
      const html = buildCustomizedSignatureSheetHtml(
        {
          addressees:
            typeof args.addressees === 'string' && args.addressees.trim()
              ? args.addressees
              : locale === 'en'
                ? 'Parliamentary Committee, Ministry'
                : 'Государственную Думу ФС РФ, Правительство РФ',
          initiator:
            typeof args.initiator === 'string' && args.initiator.trim()
              ? args.initiator
              : locale === 'en'
                ? 'Coordinator Name, City, contact@example.org'
                : 'Иванов Иван Иванович, г. Москва, contact@example.ru',
          initiatorShort:
            typeof args.initiatorShort === 'string' && args.initiatorShort.trim()
              ? args.initiatorShort
              : locale === 'en'
                ? 'Coordinator'
                : 'Иванов И.И.',
          subject:
            typeof args.subject === 'string' && args.subject.trim()
              ? args.subject
              : locale === 'en'
                ? 'Collective civic legislative proposal'
                : 'О принятии федерального закона по существу коллективного обращения',
          sheetNumber: '',
          rowCount: typeof args.rowCount === 'number' ? args.rowCount : 14,
          registryRowCount: typeof args.registryRowCount === 'number' ? args.registryRowCount : 10,
          blankMode: Boolean(args.blankMode),
          showZRuleFromRow: 0,
          year: typeof args.year === 'string' ? args.year : '2026',
          signingMonth: typeof args.signingMonth === 'string' ? args.signingMonth : '',
          signingDay: typeof args.signingDay === 'string' ? args.signingDay : '',
        },
        locale,
      );
      let writtenFilePath: string | null = null;
      if (typeof args.writeToFile === 'string' && args.writeToFile.trim()) {
        writtenFilePath = assertSafeLocalPath(args.writeToFile, 'writeToFile');
        fs.writeFileSync(writtenFilePath, html, 'utf8');
      }
      return {
        ok: true,
        writtenFilePath,
        bytes: Buffer.byteLength(html, 'utf8'),
        html: writtenFilePath ? undefined : html,
      };
    }

    case 'inspect_pdf_file':
      throw new Error('inspect_pdf_file is asynchronous; invoke via handleMcpJsonRpcRequestAsync.');

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

async function executeInspectPdfFileTool(args: Record<string, unknown>) {
  const locale = asLocale(args.locale ?? 'en');
  const filePath = assertSafeLocalPath(args.pdfFilePath, 'pdfFilePath');
  if (!fs.existsSync(filePath)) {
    throw new Error(`PDF file not found: ${filePath}`);
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw new Error(`Path is not a file: ${filePath}`);
  }
  if (stat.size > MAX_INSPECT_PDF_BYTES) {
    throw new Error(`PDF exceeds max inspection size (${MAX_INSPECT_PDF_BYTES} bytes).`);
  }
  const bytes = new Uint8Array(fs.readFileSync(filePath));
  const expectedSha256 = typeof args.expectedSha256 === 'string' ? args.expectedSha256 : undefined;
  const report = await inspectCompiledPdfBytes(bytes, path.basename(filePath), {
    expectedSha256,
    locale,
  });
  return {
    ok: true,
    pdfFilePath: filePath,
    report,
  };
}

function readResource(uri: string, repoRoot: string): { uri: string; mimeType: string; text: string } {
  const map: Record<string, { relPath: string; mimeType: string }> = {
    'appeal://guide/ai-agent': { relPath: 'AI_AGENT_GUIDE.md', mimeType: 'text/markdown' },
    'appeal://catalog/portal-presets': {
      relPath: 'src/data/portalPresets.json',
      mimeType: 'application/json',
    },
    'appeal://docs/llms-txt': { relPath: 'public/llms.txt', mimeType: 'text/plain' },
  };
  const entry = map[uri];
  if (!entry) {
    throw new Error(`Unknown MCP resource URI: ${uri}`);
  }
  const fullPath = path.resolve(repoRoot, entry.relPath);
  const text = fs.readFileSync(fullPath, 'utf8');
  return { uri, mimeType: entry.mimeType, text };
}

/**
 * Pure JSON-RPC 2.0 dispatcher for the Appeal PDF Compiler local stdio MCP server.
 * Returns `null` for notifications (requests without `id`).
 */
export function handleMcpJsonRpcRequest(
  req: JsonRpcRequest,
  repoRoot: string = process.cwd(),
): JsonRpcResponse | null {
  const isNotification = req.id === undefined;
  const id = req.id ?? null;

  if (req.method === 'notifications/initialized' || req.method === 'notifications/cancelled') {
    return null;
  }

  try {
    if (req.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: MCP_SERVER_NAME,
            version: MCP_SERVER_VERSION,
          },
        },
      };
    }

    if (req.method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (req.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOL_DEFINITIONS },
      };
    }

    if (req.method === 'tools/call') {
      const params = req.params || {};
      const toolName = typeof params.name === 'string' ? params.name : '';
      const toolArgs =
        params.arguments && typeof params.arguments === 'object'
          ? (params.arguments as Record<string, unknown>)
          : {};
      const payload = executeToolCall(toolName, toolArgs, repoRoot);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        },
      };
    }

    if (req.method === 'resources/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { resources: MCP_RESOURCE_DEFINITIONS },
      };
    }

    if (req.method === 'resources/read') {
      const uri = typeof req.params?.uri === 'string' ? req.params.uri : '';
      const item = readResource(uri, repoRoot);
      return {
        jsonrpc: '2.0',
        id,
        result: { contents: [item] },
      };
    }

    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32601,
        message: `Method not found: ${req.method}`,
      },
    };
  } catch (err) {
    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32000,
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

/**
 * Asynchronous JSON-RPC 2.0 dispatcher supporting both synchronous tools and
 * async PDF cryptographic inspection (`inspect_pdf_file`).
 */
export async function handleMcpJsonRpcRequestAsync(
  req: JsonRpcRequest,
  repoRoot: string = process.cwd(),
): Promise<JsonRpcResponse | null> {
  const isNotification = req.id === undefined;
  const id = req.id ?? null;

  if (req.method === 'tools/call') {
    const params = req.params || {};
    const toolName = typeof params.name === 'string' ? params.name : '';
    if (toolName === 'inspect_pdf_file') {
      const toolArgs =
        params.arguments && typeof params.arguments === 'object'
          ? (params.arguments as Record<string, unknown>)
          : {};
      try {
        const payload = await executeInspectPdfFileTool(toolArgs);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
          },
        };
      } catch (err) {
        if (isNotification) return null;
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32000,
            message: err instanceof Error ? err.message : String(err),
          },
        };
      }
    }
  }

  return handleMcpJsonRpcRequest(req, repoRoot);
}
