/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type {
  BannerMode,
  BuildAudience,
  CloudLink,
  CompileMode,
  CompilerSettings,
  DetectedOrientation,
  FileKind,
  PageNumberPosition,
  PageOrientationSetting,
  PageRotationDegrees,
  PdfLayerDiagnostics,
  PortalPreset,
  PrivacyRisk,
  ProcessingMode,
  ProjectConfigExport,
  ReorderAction,
  SectionItem,
  SectionVisualCategory,
  SourceCache,
  SourceItem,
  SourceOrientationSetting,
  WebExportFormat,
} from '../types/compiler';
import { type AppLocale, getDefaultProjectTitle } from '../i18n/locale';
import { loadPortalPresets } from './portalPresets';
import {
  DEFAULT_REDACTION_STYLE,
  normalizeRedactionList,
  normalizeRedactionStyle,
  sanitizeRedactionsForPublicTemplate,
} from './pdfRedaction';
import { maskPiiInPlainText, normalizePiiMaskPhrases } from './piiTextMasking';

export const PORTAL_PRESETS: PortalPreset[] = loadPortalPresets('ru');

export const PORTAL_PRESETS_EN: PortalPreset[] = loadPortalPresets('en');

export function getPortalPresets(locale: AppLocale = 'ru'): PortalPreset[] {
  return locale === 'en' ? PORTAL_PRESETS_EN : PORTAL_PRESETS;
}

export const DEFAULT_PROJECT_TITLE = 'Проект обращения';
export const PROJECT_CONFIG_FORMAT = 'appeal-pdf-compiler-project' as const;
export const DEFAULT_FOLDER_PROJECT_FILENAME = 'appeal-project.json';

export const MIN_NAV_WIDTH = 200;
export const DEFAULT_NAV_WIDTH = 256;
export const MAX_NAV_WIDTH = 460;

export function clampNavWidth(width: number, viewportWidth = 1440): number {
  const safeViewport = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1440;
  const dynamicMax = Math.max(MIN_NAV_WIDTH, Math.min(MAX_NAV_WIDTH, Math.floor(safeViewport * 0.42)));
  const rounded = Math.round(Number.isFinite(width) ? width : DEFAULT_NAV_WIDTH);
  return Math.max(MIN_NAV_WIDTH, Math.min(dynamicMax, rounded));
}

export const DEFAULT_SETTINGS: CompilerSettings = {
  preset: '1945',
  targetLimitKB: 1945,
  resPx: 1375,
  jpegQual: 0.48,
  pageNumberPos: 'bottom_right',
  embedTemplateInPdf: true,
  compileMode: 'compressed',
  autoFit: true,
  buildAudience: 'official',
  insertPiiPlaceholders: true,
  redactionStyle: DEFAULT_REDACTION_STYLE,
  webDocProxyUrl: '',
};

const PLACEHOLDER_SECTION_TITLES = new Set([
  'документ из google docs / веб-источник',
  'приложение (составное из нескольких файлов)',
  'текст обращения / пояснительная записка',
  'подписные листы к коллективному обращению',
  'раздел',
  'новый раздел',
  'google doc / web source document',
  'appendix (composite from multiple files)',
  'petition text / explanatory note',
  'signature sheets for collective petition',
  'section',
  'new section',
]);

function isTextDocumentSource(src: SourceItem): boolean {
  if (src.kind === 'missing_file') return false;
  if (src.kind === 'inline_text') {
    return Boolean(src.inlineHeading.trim() || src.inlineText.trim());
  }
  if (src.fileType === 'text' || src.fileType === 'docx') return true;
  if (src.kind === 'web_doc') return Boolean(src.sourceUrl?.trim() || src.fileName);
  // Vector/hybrid PDF that isn't a raw scan/photo
  if (src.fileType === 'pdf' && src.mode !== 'compress_all') return true;
  return false;
}

export function isSectionExcluded(sec: Pick<SectionItem, 'excluded'> | null | undefined): boolean {
  return Boolean(sec?.excluded);
}

export function isSourceExcluded(src: Pick<SourceItem, 'excluded'> | null | undefined): boolean {
  return Boolean(src?.excluded);
}

export function isSourceCompilable(src: SourceItem | null | undefined): boolean {
  return Boolean(src && src.kind !== 'missing_file' && !src.excluded);
}

export function isSectionCompilable(sec: SectionItem | null | undefined): boolean {
  if (!sec || sec.excluded) return false;
  if (isChapterDivider(sec)) return true;
  return sec.sources.some((src) => isSourceCompilable(src));
}

export function countExcludedItems(sections: SectionItem[]): {
  excludedSections: number;
  excludedSources: number;
  includedSections: number;
} {
  let excludedSections = 0;
  let excludedSources = 0;
  let includedSections = 0;
  for (const sec of sections) {
    if (sec.excluded) {
      excludedSections += 1;
    } else {
      includedSections += 1;
    }
    for (const src of sec.sources) {
      if (src.excluded) excludedSources += 1;
    }
  }
  return { excludedSections, excludedSources, includedSections };
}

/**
 * Returns true if a section is flagged as containing personal data (PII / official-only):
 * - explicit `containsPii === true` -> true
 * - explicit `containsPii === false` -> false (user override)
 * - `containsPii === undefined` -> auto-detected for signature sheet sections
 */
export function isSectionMarkedPii(sec: SectionItem | null | undefined): boolean {
  if (!sec || isChapterDivider(sec)) return false;
  if (sec.containsPii === true) return true;
  if (sec.containsPii === false) return false;
  return isSignatureSheetSection(sec);
}

/**
 * Returns true when PII status is inferred automatically (signature sheet heuristic)
 * rather than explicitly set by the user.
 */
export function isSectionAutoDetectedPii(sec: SectionItem | null | undefined): boolean {
  if (!sec || isChapterDivider(sec)) return false;
  return sec.containsPii === undefined && isSignatureSheetSection(sec);
}

export type SectionPublicRedactionState =
  | 'not_pii'
  | 'placeholder'
  | 'partial_redactions'
  | 'visually_redacted';

export interface SectionPublicRedactionSummary {
  state: SectionPublicRedactionState;
  activeCount: number;
  redactedSourceCount: number;
  totalBoxes: number;
}

/**
 * Classifies how a section behaves in `public_no_pii` builds:
 * - `not_pii`: regular public section rendered normally
 * - `placeholder`: PII-marked section with 0 visual redaction boxes -> replaced by 1-page legal notice (safest default)
 * - `partial_redactions`: PII-marked section where only SOME active sources have redaction boxes -> STILL replaced by notice page to prevent accidental PII leaks
 * - `visually_redacted`: PII-marked section where EVERY active source is an image/PDF with >= 1 visual redaction box -> rendered in public PDF with permanently burned-in black boxes
 */
export function getSectionPublicRedactionState(
  sec: SectionItem | null | undefined,
): SectionPublicRedactionSummary {
  if (!sec || !isSectionMarkedPii(sec)) {
    return {
      state: 'not_pii',
      activeCount: 0,
      redactedSourceCount: 0,
      totalBoxes: 0,
    };
  }
  const activeSources = sec.sources.filter((s) => !s.excluded);
  if (activeSources.length === 0) {
    return {
      state: 'placeholder',
      activeCount: 0,
      redactedSourceCount: 0,
      totalBoxes: 0,
    };
  }
  let redactedSourceCount = 0;
  let totalBoxes = 0;
  for (const src of activeSources) {
    const boxes = src.redactions?.length ?? 0;
    const supportsVisualRedaction =
      (src.fileType === 'image' || src.fileType === 'pdf') &&
      (src.kind === 'file' || src.kind === 'web_doc');
    if (supportsVisualRedaction && boxes > 0) {
      redactedSourceCount += 1;
      totalBoxes += boxes;
    }
  }
  if (redactedSourceCount === 0) {
    return {
      state: 'placeholder',
      activeCount: activeSources.length,
      redactedSourceCount: 0,
      totalBoxes: 0,
    };
  }
  if (redactedSourceCount === activeSources.length) {
    return {
      state: 'visually_redacted',
      activeCount: activeSources.length,
      redactedSourceCount,
      totalBoxes,
    };
  }
  return {
    state: 'partial_redactions',
    activeCount: activeSources.length,
    redactedSourceCount,
    totalBoxes,
  };
}

/**
 * Returns true if a section will be replaced by a 1-page legal placeholder (or omitted)
 * in the selected build audience (`public_no_pii` hides PII-marked sections by default,
 * UNLESS every active image/PDF source in the section carries visual burn-in redactions).
 */
export function isSectionHiddenByAudience(
  sec: SectionItem | null | undefined,
  buildAudience: BuildAudience = 'official',
): boolean {
  if (!sec || buildAudience !== 'public_no_pii') return false;
  if (!isSectionMarkedPii(sec)) return false;
  return getSectionPublicRedactionState(sec).state !== 'visually_redacted';
}

export function countPiiSections(sections: SectionItem[]): {
  totalPii: number;
  activePii: number;
} {
  let totalPii = 0;
  let activePii = 0;
  for (const sec of sections) {
    if (!isSectionMarkedPii(sec)) continue;
    totalPii += 1;
    if (!sec.excluded) {
      activePii += 1;
    }
  }
  return { totalPii, activePii };
}

export interface PublicPiiPlaceholderInfo {
  badge: string;
  heading: string;
  sectionTitle: string;
  summaryLine: string;
  legalNotice: string;
  footnote: string;
}

/**
 * Builds localized text content for the 1-page vector legal notice that replaces a
 * PII-redacted section in `public_no_pii` builds (for supporters review / public sharing).
 */
export function buildPublicPiiPlaceholderInfo(
  sec: SectionItem,
  locale: AppLocale = 'ru',
): PublicPiiPlaceholderInfo {
  const isEn = locale === 'en';
  const activeSources = sec.sources.filter((s) => isSourceCompilable(s));
  const itemCount = activeSources.length;
  const isSig = isSignatureSheetSection(sec);

  return {
    badge: isEn
      ? 'PUBLIC EDITION · PERSONAL DATA REDACTED'
      : 'ПУБЛИЧНАЯ ВЕРСИЯ · ПЕРСОНАЛЬНЫЕ ДАННЫЕ СКРЫТЫ',
    heading: isEn
      ? isSig
        ? 'Signature Sheets Excluded for Personal Data Protection'
        : 'Section Excluded for Personal Data Protection'
      : isSig
        ? 'Подписные листы исключены из публичной версии'
        : 'Раздел исключён из публичной версии (ПДн)',
    sectionTitle: sec.title || (isEn ? 'Redacted Section' : 'Скрытый раздел'),
    summaryLine: isEn
      ? `Original section contains ${itemCount} ${itemCount === 1 ? 'document' : 'documents'} retained exclusively in the Official (Full) submission package.`
      : `Оригинальный раздел содержит ${itemCount} ${
          itemCount === 1 ? 'файл' : itemCount >= 2 && itemCount <= 4 ? 'файла' : 'файлов'
        } и включается только в полную (официальную) версию для направления в ведомство.`,
    legalNotice: isEn
      ? 'To protect signatories and third parties under applicable personal data protection laws (GDPR / Federal Law No. 152-FZ), names, residential addresses, contact details, and handwritten signatures are omitted from this review copy shared with supporters or the public.'
      : 'В целях защиты персональных данных подписантов и третьих лиц (Федеральный закон № 152-ФЗ «О персональных данных» / GDPR) ФИО, адреса, телефоны, подписи и иные персональные сведения исключены из данной копии, предназначенной для ознакомления группы поддержки и открытого обсуждения.',
    footnote: isEn
      ? 'Compiled locally in Appeal PDF Compiler (Public / No-PII mode). No source files were uploaded to any server.'
      : 'Собрано локально в Appeal PDF Compiler (режим «Публичная без ПДн»). Исходные файлы не передавались на сервер.',
  };
}

/**
 * Sanitizes an embedded APC1 project template before storing it inside a Public (No-PII) PDF:
 * strips local OS base directory paths (which can contain OS usernames) and redacts filenames /
 * inline text of PII-marked sections so hidden PDF Info-dict metadata cannot leak PII.
 */
export function sanitizeProjectTemplateForPublicPdf(
  template: ProjectConfigExport,
  locale: AppLocale = 'ru',
): ProjectConfigExport {
  const isEn = locale === 'en';
  const redactedLabel = isEn
    ? '[Redacted PII source — official build only]'
    : '[Скрытый источник с ПДн — только в официальной сборке]';
  const maskPhrases = normalizePiiMaskPhrases(template.settings.piiMaskPhrases);
  const nextSettings: CompilerSettings = { ...template.settings };
  delete nextSettings.projectBaseDir;
  delete nextSettings.webDocProxyUrl;
  delete nextSettings.allowAgentPageInspection;
  delete nextSettings.piiMaskPhrases;

  return {
    ...template,
    projectBaseDir: undefined,
    projectFolderName: undefined,
    settings: nextSettings,
    sections: template.sections.map((sec) => {
      const autoSig =
        sec.containsPii === undefined &&
        (isSignatureSheetName(sec.title) ||
          (sec.sourcesMeta.length > 0 &&
            sec.sourcesMeta.every((m) => isSignatureSheetName(m.fileName || m.relativePath || ''))));
      const isPii = sec.containsPii === true || autoSig;
      if (!isPii) {
        return {
          ...sec,
          sourcesMeta: sec.sourcesMeta.map((m) => {
            const copy = { ...m };
            delete copy.absolutePath;
            if (maskPhrases.length > 0) {
              if (copy.inlineHeading) {
                copy.inlineHeading = maskPiiInPlainText(copy.inlineHeading, maskPhrases, locale).text;
              }
              if (copy.inlineText) {
                copy.inlineText = maskPiiInPlainText(copy.inlineText, maskPhrases, locale).text;
              }
            }
            if (copy.redactions && copy.redactions.length > 0) {
              copy.redactions = sanitizeRedactionsForPublicTemplate(copy.redactions);
            }
            return copy;
          }),
        };
      }
      return {
        ...sec,
        containsPii: true,
        bannerNote: undefined,
        cloudLinks: [],
        showCloudPanel: false,
        sourcesMeta: [
          {
            kind: 'missing_file',
            fileName: redactedLabel,
            fileType: 'pdf',
            mode: 'vector',
            bwScan: false,
            pageRange: '',
            inlineHeading: '',
            inlineText: '',
            excluded: true,
          },
        ],
      };
    }),
  };
}

function isAbsoluteOsPath(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return (
    /^[a-zA-Z]:[\\/]/.test(trimmed) ||
    trimmed.startsWith('\\\\') ||
    trimmed.startsWith('/')
  );
}

/**
 * Resolves the clearest available local path for a source item:
 * 1. Explicit absolutePath (from desktop/MCP/JSON) or already-absolute relativePath.
 * 2. Joins optional user-configured `projectBaseDir` (e.g. `C:\Appeals\2026` or `/home/user/Appeals`)
 *    with `relativePath`, avoiding duplicate `projectFolderName` prefix and matching OS separator (`\` vs `/`).
 * 3. Prefixes `projectFolderName` when browser sandbox only exposes folder-relative paths.
 * 4. Falls back to `relativePath` or `fileName`.
 */
export function resolveSourceDisplayPath(
  src: Pick<SourceItem, 'fileName' | 'relativePath' | 'absolutePath'>,
  projectFolderName?: string,
  projectBaseDir?: string,
): { displayPath: string; isAbsolute: boolean } {
  const absCandidate = (src.absolutePath || '').trim();
  if (absCandidate && isAbsoluteOsPath(absCandidate)) {
    return { displayPath: absCandidate, isAbsolute: true };
  }

  const rawRel = (src.relativePath || src.fileName || '').trim();
  if (rawRel && isAbsoluteOsPath(rawRel)) {
    return { displayPath: rawRel, isAbsolute: true };
  }

  const normRel = normalizeRelativePath(rawRel || src.fileName || '');
  const cleanBase = (projectBaseDir || '').trim().replace(/[\\/]+$/, '');
  const cleanFolder = (projectFolderName || '').trim().replace(/[\\/]+/g, '');

  if (cleanBase) {
    const useBackslash = /^[a-zA-Z]:\\/.test(cleanBase) || cleanBase.startsWith('\\\\') || (cleanBase.includes('\\') && !cleanBase.includes('/'));
    const sep = useBackslash ? '\\' : '/';
    const baseTail = cleanBase.split(/[\\/]/).filter(Boolean).pop() || '';
    let relTail = normRel;
    if (baseTail && relTail.toLowerCase().startsWith(`${baseTail.toLowerCase()}/`)) {
      relTail = relTail.slice(baseTail.length + 1);
    } else if (
      cleanFolder &&
      baseTail.toLowerCase() !== cleanFolder.toLowerCase() &&
      !relTail.toLowerCase().startsWith(`${cleanFolder.toLowerCase()}/`)
    ) {
      relTail = `${cleanFolder}/${relTail}`;
    }
    const joinedTail = useBackslash ? relTail.replace(/\//g, '\\') : relTail;
    const joined = joinedTail ? `${cleanBase}${sep}${joinedTail}` : cleanBase;
    return { displayPath: joined, isAbsolute: isAbsoluteOsPath(cleanBase) };
  }

  if (cleanFolder && normRel) {
    if (normRel.toLowerCase().startsWith(`${cleanFolder.toLowerCase()}/`)) {
      return { displayPath: normRel, isAbsolute: false };
    }
    return { displayPath: `${cleanFolder}/${normRel}`, isAbsolute: false };
  }

  return { displayPath: normRel || src.fileName || '', isAbsolute: false };
}

/**
 * Automatically derives a clean project title from the first text-document section
 * (or, if none exists yet, the first non-divider document section with a meaningful title).
 */
export function deriveAutoProjectTitle(sections: SectionItem[]): string | null {
  const allCandidates = sections.filter((sec) => {
    if (isChapterDivider(sec)) return false;
    const trimmed = sec.title.trim();
    if (!trimmed) return false;
    if (PLACEHOLDER_SECTION_TITLES.has(trimmed.toLowerCase())) return false;
    return true;
  });

  const activeCandidates = allCandidates.filter((sec) => !sec.excluded);
  const candidates = activeCandidates.length > 0 ? activeCandidates : allCandidates;

  if (candidates.length === 0) return null;

  // Prefer the first non-signature-sheet section containing a text-based source
  const firstTextSection = candidates.find(
    (sec) =>
      !isSignatureSheetName(sec.title) &&
      sec.sources.some((src) => !src.excluded && isTextDocumentSource(src)),
  );
  if (firstTextSection) {
    return firstTextSection.title.trim();
  }

  // Fallback to first non-signature-sheet document section, then any first candidate
  const firstDocSection = candidates.find((sec) => !isSignatureSheetName(sec.title));
  return (firstDocSection || candidates[0]).title.trim();
}

export function formatSizeBadge(sizeKB: number, locale: AppLocale = 'ru'): string {
  const mbUnit = locale === 'en' ? 'MB' : 'МБ';
  const kbUnit = locale === 'en' ? 'KB' : 'КБ';
  if (sizeKB >= 1024) {
    return `${(sizeKB / 1024).toFixed(2)} ${mbUnit}`;
  }
  return `${sizeKB} ${kbUnit}`;
}

export function formatFileTimestamp(dateOrUnixMs: Date | number = Date.now()): string {
  const d = dateOrUnixMs instanceof Date ? dateOrUnixMs : new Date(dateOrUnixMs);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const yyyy = safe.getFullYear();
  const mm = pad2(safe.getMonth() + 1);
  const dd = pad2(safe.getDate());
  const hh = pad2(safe.getHours());
  const min = pad2(safe.getMinutes());
  const ss = pad2(safe.getSeconds());
  return `${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}`;
}

export function parseFileNameTimestamp(fileName: string): number | undefined {
  const m = fileName.match(/(\d{4})-(\d{2})-(\d{2})[_ -](\d{2})-(\d{2})(?:-(\d{2}))?/);
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] ? Number(m[6]) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return undefined;
  }
  const ts = new Date(year, month - 1, day, hour, minute, second).getTime();
  return Number.isNaN(ts) ? undefined : ts;
}

export function buildProjectFileName(
  projectTitle: string,
  kind: 'project_json' | 'compressed_pdf' | 'uncompressed_pdf',
  extraTag?: string,
  timestamp?: Date | number,
  locale: AppLocale = 'ru',
  buildAudience: BuildAudience = 'official',
): string {
  const cleaned = String(projectTitle || '')
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 72);
  const base = cleaned || (locale === 'en' ? 'Appeal_Project' : 'Проект_обращения');
  const audienceTag = buildAudience === 'public_no_pii' ? '_PUBLIC_NO_PII' : '';

  if (kind === 'project_json') {
    const stamp = formatFileTimestamp(timestamp ?? Date.now());
    const tag = locale === 'en' ? 'project' : 'проект';
    return `${base}_${tag}_${stamp}.json`;
  }
  if (kind === 'uncompressed_pdf') {
    const origTag = locale === 'en' ? 'ORIGINAL' : 'ОРИГИНАЛ';
    return `${base}${audienceTag}_${origTag}${extraTag ? `_${extraTag}` : ''}.pdf`;
  }
  return `${base}${audienceTag}${extraTag ? `_${extraTag}` : ''}.pdf`;
}

export const A4_PORTRAIT = { width: 595.28, height: 841.89 } as const;
export const A4_LANDSCAPE = { width: 841.89, height: 595.28 } as const;

export function getSectionDetectedOrientation(sec: SectionItem): DetectedOrientation {
  const orientations = new Set<'portrait' | 'landscape'>();
  const includedSources = sec.sources.filter((s) => s.kind !== 'missing_file' && !s.excluded);
  const inspectList =
    includedSources.length > 0
      ? includedSources
      : sec.sources.filter((s) => s.kind !== 'missing_file');
  for (const src of inspectList) {
    if (src.detectedOrientation === 'mixed') return 'mixed';
    if (src.detectedOrientation === 'landscape' || src.detectedOrientation === 'portrait') {
      orientations.add(src.detectedOrientation);
    } else if (src.kind === 'inline_text' || src.fileType === 'docx') {
      orientations.add('portrait');
    } else if (src.fileType === 'text' && !/\.html?$/i.test(src.fileName || '')) {
      orientations.add('portrait');
    }
  }
  if (orientations.size === 0) return 'portrait';
  if (orientations.size > 1) return 'mixed';
  return orientations.has('landscape') ? 'landscape' : 'portrait';
}

export function resolveOrientationForTextSource(
  sectionSetting: PageOrientationSetting | undefined,
  sourceDetected?: DetectedOrientation,
): 'portrait' | 'landscape' {
  if (sectionSetting === 'landscape') return 'landscape';
  if (sectionSetting === 'portrait') return 'portrait';
  return sourceDetected === 'landscape' ? 'landscape' : 'portrait';
}

export function nextRotationClockwise(current?: PageRotationDegrees): PageRotationDegrees {
  const cur = normalizePageRotation(current);
  if (cur === 0) return 90;
  if (cur === 90) return 180;
  if (cur === 180) return 270;
  return 0;
}

/**
 * Resolves the target PDF page box given a section's orientation setting and a page's native dimensions.
 * In 'auto' mode, preserves native dimensions unchanged.
 * When forced to 'portrait' or 'landscape', keeps native dimensions if already in that orientation,
 * otherwise fits onto standard A4 Portrait or A4 Landscape.
 */
export function resolvePageDimensions(
  sectionSetting: PageOrientationSetting | undefined,
  nativeDims: { width: number; height: number },
): { width: number; height: number } {
  const w = nativeDims.width > 0 ? nativeDims.width : A4_PORTRAIT.width;
  const h = nativeDims.height > 0 ? nativeDims.height : A4_PORTRAIT.height;
  if (!sectionSetting || sectionSetting === 'auto') {
    return { width: w, height: h };
  }
  const isNativeLandscape = w > h * 1.02;
  if (sectionSetting === 'landscape') {
    return isNativeLandscape ? { width: w, height: h } : { ...A4_LANDSCAPE };
  }
  return isNativeLandscape ? { ...A4_PORTRAIT } : { width: w, height: h };
}

/**
 * Normalizes any numeric or string clockwise rotation into canonical `0 | 90 | 180 | 270`.
 * Values like `360` or `-360` normalize to `0`; `-90` normalizes to `270`.
 */
export function normalizePageRotation(v: unknown): PageRotationDegrees {
  const num =
    typeof v === 'number'
      ? v
      : typeof v === 'string' && v.trim()
        ? Number(v.replace(/[°\s]/g, ''))
        : 0;
  if (!Number.isFinite(num)) return 0;
  const snapped = Math.round(num / 90) * 90;
  const mod = ((snapped % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

/**
 * Resolves effective page orientation setting for a source item:
 * an explicit per-source override (`auto`, `portrait`, `landscape`) takes precedence over
 * the section-level orientation; `'inherit'` or `undefined` inherits from the section.
 */
export function resolveEffectiveOrientationSetting(
  sectionSetting?: PageOrientationSetting,
  sourceSetting?: SourceOrientationSetting,
): PageOrientationSetting {
  if (
    sourceSetting === 'auto' ||
    sourceSetting === 'portrait' ||
    sourceSetting === 'landscape'
  ) {
    return sourceSetting;
  }
  return sectionSetting || 'auto';
}

/**
 * Returns visual dimensions after applying a clockwise rotation (`90°` / `270°` swap width & height).
 */
export function applyRotationToDims(
  dims: { width: number; height: number },
  rotation?: PageRotationDegrees,
): { width: number; height: number } {
  const rot = normalizePageRotation(rotation);
  if (rot === 90 || rot === 270) {
    return { width: dims.height, height: dims.width };
  }
  return { width: dims.width, height: dims.height };
}

export interface RotatedEmbedPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Counter-clockwise degrees expected by `pdf-lib`'s `degrees(...)` */
  pdfRotateDeg: number;
  /** Uniform scale factor applied to the embedded content */
  scale: number;
  /** Visual bounding box left/bottom/width/height inside the target page */
  visualX: number;
  visualY: number;
  visualWidth: number;
  visualHeight: number;
}

/**
 * Computes exact `pdf-lib` `drawPage` / `drawImage` origin `(x, y)`, unrotated `(width, height)`,
 * and CCW rotation angle so that a rectangular content box rotated **clockwise** by `rotCw`
 * fits centered inside `(boxX, boxY, boxW, boxH)` without clipping.
 */
export function computeRotatedEmbedPlacement(
  contentW: number,
  contentH: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  rotCw: PageRotationDegrees = 0,
): RotatedEmbedPlacement {
  const safeW = Math.max(1, contentW);
  const safeH = Math.max(1, contentH);
  const rot = normalizePageRotation(rotCw);
  const effW = rot === 90 || rot === 270 ? safeH : safeW;
  const effH = rot === 90 || rot === 270 ? safeW : safeH;
  const scale = Math.min(Math.max(1, boxW) / effW, Math.max(1, boxH) / effH);
  const drawW = safeW * scale;
  const drawH = safeH * scale;
  const visualWidth = effW * scale;
  const visualHeight = effH * scale;
  const cx = boxX + boxW / 2;
  const cy = boxY + boxH / 2;
  const visualX = cx - visualWidth / 2;
  const visualY = cy - visualHeight / 2;

  if (rot === 90) {
    // 90° clockwise == -90° CCW in pdf-lib: (u,v) -> (v, -u), occupies [x, x+drawH] × [y-drawW, y]
    return {
      x: visualX,
      y: visualY + visualHeight,
      width: drawW,
      height: drawH,
      pdfRotateDeg: -90,
      scale,
      visualX,
      visualY,
      visualWidth,
      visualHeight,
    };
  }
  if (rot === 180) {
    // 180° clockwise == 180° CCW: (u,v) -> (-u, -v), occupies [x-drawW, x] × [y-drawH, y]
    return {
      x: visualX + visualWidth,
      y: visualY + visualHeight,
      width: drawW,
      height: drawH,
      pdfRotateDeg: 180,
      scale,
      visualX,
      visualY,
      visualWidth,
      visualHeight,
    };
  }
  if (rot === 270) {
    // 270° clockwise == +90° CCW in pdf-lib: (u,v) -> (-v, u), occupies [x-drawH, x] × [y, y+drawW]
    return {
      x: visualX + visualWidth,
      y: visualY,
      width: drawW,
      height: drawH,
      pdfRotateDeg: 90,
      scale,
      visualX,
      visualY,
      visualWidth,
      visualHeight,
    };
  }
  return {
    x: visualX,
    y: visualY,
    width: drawW,
    height: drawH,
    pdfRotateDeg: 0,
    scale,
    visualX,
    visualY,
    visualWidth,
    visualHeight,
  };
}

export function createEmptyCache(): SourceCache {
  return {
    rawBuffer: null,
    pdfJsDoc: null,
    extractedText: null,
    rawHtml: null,
    renderedWidth: 0,
    renderedBw: null,
    renderedOrientation: null,
    renderedRotation: 0,
    canvases: {},
    viewports: {},
  };
}

export function detectFileType(fileName: string, mimeType = ''): FileKind {
  const lower = fileName.toLowerCase();
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (
    mimeType.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|bmp)$/.test(lower)
  ) {
    return 'image';
  }
  if (lower.endsWith('.docx')) return 'docx';
  return 'text';
}

export function defaultModeForFile(
  fileType: FileKind,
  fileName: string,
  fileSizeBytes: number,
): { mode: ProcessingMode; bwScan: boolean } {
  const isHeavyPdf = fileType === 'pdf' && fileSizeBytes > 1100 * 1024;
  const isScanLike = /img_|scan|скан|ответ|письмо/i.test(fileName) && isHeavyPdf;

  if (fileType === 'text' || fileType === 'docx' || fileType === 'inline_text') {
    return { mode: 'vector_text', bwScan: false };
  }
  if (fileType === 'pdf') {
    if (isScanLike) {
      return { mode: 'hybrid_p1_vector', bwScan: true };
    }
    return {
      mode: isHeavyPdf ? 'smart_images' : 'vector',
      bwScan: false,
    };
  }
  return { mode: 'compress_all', bwScan: false };
}

export function parsePageRange(rangeStr: string, maxPages: number): number[] {
  if (maxPages <= 0) return [];
  const all = Array.from({ length: maxPages }, (_, i) => i + 1);
  if (!rangeStr || !rangeStr.trim()) {
    return all;
  }
  const pages = new Set<number>();
  for (const part of rangeStr.split(',')) {
    const trimmed = part.trim();
    const rangeMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, parseInt(rangeMatch[1], 10));
      const end = Math.min(maxPages, parseInt(rangeMatch[2], 10));
      if (start <= end) {
        for (let p = start; p <= end; p++) pages.add(p);
      }
    } else {
      const single = parseInt(trimmed, 10);
      if (!Number.isNaN(single) && single >= 1 && single <= maxPages) {
        pages.add(single);
      }
    }
  }
  const sorted = Array.from(pages).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : all;
}

export function htmlToStructuredText(htmlStr: string): string {
  return String(htmlStr || '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<(nav|header|footer|aside)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<li[^>]*>/gi, '— ')
    .replace(/<\/(tr|p|div|h[1-6]|li|section|article|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeRelativePath(rawPath: string): string {
  return String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/');
}

export function isChapterDivider(
  sec: Pick<SectionItem, 'sectionKind'> | null | undefined,
): boolean {
  return sec?.sectionKind === 'chapter_divider';
}

const APPENDIX_FOLDER_RE = /приложени|\b(?:appendix|appendices|annex|exhibit)s?\b/i;
const SIGNATURE_SHEET_RE =
  /подписн[а-яё]*[\s_-]*лист[а-яё]*|(?:^|[^a-z])signature[\s_-]*sheets?(?=$|[^a-z])|(?:^|[^a-z])petition[\s_-]*signatures?(?=$|[^a-z])/i;
const GENERIC_SIGNATURE_SHEET_TITLE_RE =
  /^(?:\d+[\s._-]*)?(?:подписн[а-яё]*[\s_-]*лист[а-яё]*|signature[\s_-]*sheets?)(?:[\s._-]*(?:№\s*|#\s*|no\.?\s*)?\d+)?$/i;

export function isAppendixFolderName(folderName: string): boolean {
  return APPENDIX_FOLDER_RE.test(String(folderName || '').trim());
}

export function isSignatureSheetName(name: string): boolean {
  return SIGNATURE_SHEET_RE.test(String(name || '').trim());
}

export function isGenericSignatureSheetTitle(title: string): boolean {
  return GENERIC_SIGNATURE_SHEET_TITLE_RE.test(String(title || '').trim());
}

function isEnglishSignatureText(text: string): boolean {
  return /signature|petition/i.test(text) && !/[а-яё]/i.test(text);
}

function normalizeSignatureFolderTitle(folderName: string, entryCount: number): string {
  const trimmed = String(folderName || '').trim();
  if (!trimmed) return entryCount > 1 ? 'Подписные листы' : 'Подписной лист';
  if (isEnglishSignatureText(trimmed)) {
    if (entryCount > 1 && isGenericSignatureSheetTitle(trimmed)) {
      return 'Signature Sheets';
    }
    return trimmed;
  }
  // Fix common typo "Подписной листы" or pluralize generic "Подписной лист" when multiple files
  if (/^подписн[а-яё]*[\s_-]*листы$/i.test(trimmed)) {
    return 'Подписные листы';
  }
  if (entryCount > 1 && isGenericSignatureSheetTitle(trimmed)) {
    return 'Подписные листы';
  }
  return trimmed;
}

/**
 * Inspects directory segments of a relative file path (and optional root folder name)
 * to check whether the file resides inside a folder whose name contains "Приложение".
 * Only folder segments are matched — standalone filenames are never merged together.
 */
export function findAppendixFolderGroup(
  relativePath?: string,
  rootFolderName?: string,
): { groupKey: string; title: string } | null {
  const norm = normalizeRelativePath(relativePath || '');
  const parts = norm ? norm.split('/').filter(Boolean) : [];
  const dirSegments = parts.length > 1 ? parts.slice(0, -1) : [];

  for (let i = 0; i < dirSegments.length; i++) {
    const seg = dirSegments[i].trim();
    if (isAppendixFolderName(seg)) {
      return {
        groupKey: dirSegments
          .slice(0, i + 1)
          .join('/')
          .toLowerCase(),
        title: seg,
      };
    }
  }

  const cleanRoot = String(rootFolderName || '').trim();
  if (cleanRoot && isAppendixFolderName(cleanRoot)) {
    return {
      groupKey: `__root__:${cleanRoot.toLowerCase()}`,
      title: cleanRoot,
    };
  }

  return null;
}

/**
 * Inspects directory segments of a relative file path (and optional root folder name)
 * to check whether the file resides inside a folder named "Подписной лист" / "Подписные листы"
 * (including variants like "Подписной листы").
 */
export function findSignatureSheetFolderGroup(
  relativePath?: string,
  rootFolderName?: string,
): { groupKey: string; title: string } | null {
  const norm = normalizeRelativePath(relativePath || '');
  const parts = norm ? norm.split('/').filter(Boolean) : [];
  const dirSegments = parts.length > 1 ? parts.slice(0, -1) : [];

  for (let i = 0; i < dirSegments.length; i++) {
    const seg = dirSegments[i].trim();
    if (isSignatureSheetName(seg)) {
      return {
        groupKey: dirSegments
          .slice(0, i + 1)
          .join('/')
          .toLowerCase(),
        title: seg,
      };
    }
  }

  const cleanRoot = String(rootFolderName || '').trim();
  if (cleanRoot && isSignatureSheetName(cleanRoot)) {
    return {
      groupKey: `__root__:${cleanRoot.toLowerCase()}`,
      title: cleanRoot,
    };
  }

  return null;
}

export interface IncomingFileEntryLike {
  file: { name: string };
  relativePath?: string;
}

export interface GroupedIncomingSection<T extends IncomingFileEntryLike> {
  title: string;
  isAppendixGroup: boolean;
  isSignatureSheetGroup: boolean;
  entries: T[];
}

const naturalRuCompare = (a: string, b: string): number =>
  a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' });

function compareRelativePaths(rawA: string, rawB: string): number {
  const partsA = normalizeRelativePath(rawA).split('/').filter(Boolean);
  const partsB = normalizeRelativePath(rawB).split('/').filter(Boolean);
  const commonLen = Math.min(partsA.length, partsB.length);
  for (let i = 0; i < commonLen; i++) {
    const isFileA = i === partsA.length - 1;
    const isFileB = i === partsB.length - 1;
    // In the same directory, direct files come before nested subdirectories
    if (isFileA !== isFileB) {
      return isFileA ? -1 : 1;
    }
    const cmp = naturalRuCompare(partsA[i], partsB[i]);
    if (cmp !== 0) return cmp;
  }
  return partsA.length - partsB.length;
}

/**
 * Groups incoming files so that:
 * 1. Files inside a folder containing "Приложение" are combined into a single composite section
 *    named after that folder.
 * 2. Files inside a folder named "Подписной лист" / "Подписные листы" (incl. "Подписной листы")
 *    AND/OR standalone files matching "Подписной лист" / "Подписные листы" are identified as
 *    signature sheets; when there are multiple signature sheets (or a signature-sheet folder),
 *    they are combined into one composite section.
 * 3. All other files remain standalone sections.
 * Preserves natural numeric Russian ordering within groups and across folder batches.
 */
export function groupIncomingFileEntries<T extends IncomingFileEntryLike>(
  entries: T[],
  rootFolderName?: string,
): GroupedIncomingSection<T>[] {
  if (entries.length === 0) return [];

  // Defensive guard: `rootFolderName` only applies when it encloses the entire batch.
  // If some entries already start with `${rootFolderName}/` while sibling entries do not
  // (e.g. a mixed drop of a folder + loose files), do not treat `rootFolderName` as the
  // parent of those unrelated loose files.
  let effectiveRootFolderName = rootFolderName;
  const cleanRoot = String(rootFolderName || '').trim();
  if (cleanRoot) {
    const rootPrefixLower = `${cleanRoot.toLowerCase()}/`;
    let hasPrefixed = false;
    let hasUnprefixed = false;
    for (const entry of entries) {
      const norm = normalizeRelativePath(entry.relativePath || entry.file.name).toLowerCase();
      if (norm.startsWith(rootPrefixLower)) {
        hasPrefixed = true;
      } else {
        hasUnprefixed = true;
      }
    }
    if (hasPrefixed && hasUnprefixed) {
      effectiveRootFolderName = undefined;
    }
  }

  const sortedEntries = [...entries].sort((a, b) =>
    compareRelativePaths(a.relativePath || a.file.name, b.relativePath || b.file.name),
  );

  const grouped: GroupedIncomingSection<T>[] = [];
  const appendixGroupByKey = new Map<string, GroupedIncomingSection<T>>();
  let signatureBucket: GroupedIncomingSection<T> | null = null;
  const signatureFolderTitles = new Set<string>();
  let hasLooseSignatureFile = false;

  for (const entry of sortedEntries) {
    const appendixMatch = findAppendixFolderGroup(entry.relativePath, effectiveRootFolderName);
    if (appendixMatch) {
      let bucket = appendixGroupByKey.get(appendixMatch.groupKey);
      if (!bucket) {
        bucket = {
          title: appendixMatch.title,
          isAppendixGroup: true,
          isSignatureSheetGroup: isSignatureSheetName(appendixMatch.title),
          entries: [],
        };
        appendixGroupByKey.set(appendixMatch.groupKey, bucket);
        grouped.push(bucket);
      }
      bucket.entries.push(entry);
      continue;
    }

    const baseTitle = entry.file.name.replace(/\.[^.]+$/, '') || entry.file.name;
    const sigFolderMatch = findSignatureSheetFolderGroup(
      entry.relativePath,
      effectiveRootFolderName,
    );
    const isSigFile = isSignatureSheetName(baseTitle);

    if (sigFolderMatch || isSigFile) {
      if (sigFolderMatch) {
        signatureFolderTitles.add(sigFolderMatch.title);
      } else {
        hasLooseSignatureFile = true;
      }
      if (!signatureBucket) {
        signatureBucket = {
          title: sigFolderMatch ? sigFolderMatch.title : baseTitle,
          isAppendixGroup: false,
          isSignatureSheetGroup: true,
          entries: [],
        };
        grouped.push(signatureBucket);
      }
      signatureBucket.entries.push(entry);
      continue;
    }

    grouped.push({
      title: baseTitle,
      isAppendixGroup: false,
      isSignatureSheetGroup: false,
      entries: [entry],
    });
  }

  if (signatureBucket) {
    const count = signatureBucket.entries.length;
    if (signatureFolderTitles.size === 1 && !hasLooseSignatureFile) {
      const onlyFolderTitle = Array.from(signatureFolderTitles)[0];
      signatureBucket.title = normalizeSignatureFolderTitle(onlyFolderTitle, count);
    } else if (count > 1) {
      // Multiple signature sheets (or mixed folders/loose files) -> single composite section
      const descriptiveFolder = Array.from(signatureFolderTitles).find(
        (t) => !isGenericSignatureSheetTitle(t),
      );
      const isEnSig = signatureBucket.entries.every((e) =>
        isEnglishSignatureText(e.relativePath || e.file.name),
      );
      signatureBucket.title =
        signatureFolderTitles.size === 1 && descriptiveFolder
          ? descriptiveFolder
          : isEnSig
            ? 'Signature Sheets'
            : 'Подписные листы';
    } else if (signatureFolderTitles.size === 1) {
      const onlyFolderTitle = Array.from(signatureFolderTitles)[0];
      signatureBucket.title = normalizeSignatureFolderTitle(onlyFolderTitle, count);
    }
  }

  return grouped;
}

/**
 * Finds an existing non-appendix signature-sheet section so subsequent drops of
 * "Подписной лист" / "Подписные листы" files or folders merge into one composite section.
 */
export function findExistingSignatureSheetSectionIndex(sections: SectionItem[]): number {
  return sections.findIndex(
    (sec) =>
      !isChapterDivider(sec) &&
      !isAppendixFolderName(sec.title) &&
      isSignatureSheetName(sec.title),
  );
}

export interface AppendixOrderKey {
  scheme: 'number' | 'cyrillic' | 'latin';
  major: number;
  subNumber: number;
  subLetter: string;
}

const RUSSIAN_ALPHABET = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ';
const LATIN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const RUSSIAN_SINGLE_LETTER_WORDS = new Set(['а', 'в', 'и', 'к', 'о', 'с', 'у']);
const LATIN_TO_CYRILLIC_HOMOGLYPHS: Record<string, string> = {
  A: 'А',
  B: 'В',
  C: 'С',
  E: 'Е',
  H: 'Н',
  K: 'К',
  M: 'М',
  O: 'О',
  P: 'Р',
  T: 'Т',
  X: 'Х',
};

/**
 * Extracts a comparable ordinal key from section titles like:
 * - "Приложение 3", "Приложение № 12 — Ответ", "Приложение 2.1", "Приложение 2а"
 * - "Приложение А", "Приложение Д(таблица)", "Прил. Е", "Приложение Ё", "Приложение Ж — Схема", "Приложение «Ж»"
 * - "Приложение A", "Appendix C — Report", "Exhibit No. 4"
 * Handles NBSP spaces and Latin lookalikes typed after Russian "Приложение" (e.g. "Приложение E" -> Cyrillic "Е").
 * Avoids false positives on Russian phrases like "Приложение к обращению" or "Приложение в суд".
 */
export function parseAppendixOrderKey(rawTitle: string): AppendixOrderKey | null {
  const title = String(rawTitle || '')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!title) return null;

  // Match Russian "Приложение / Прил." or English "Appendix / Annex / Exhibit" followed by optional separators and optional №/No./#/N (before digits)
  const headMatch = title.match(
    /(приложени[ея]|прил(?:ож)?\.?|\bappendix|\bannex|\bexhibit)(?:\s*|[._-]+)(?:(№|No\.?|#|N(?=\s*\d))\s*)?/i,
  );
  if (!headMatch || headMatch.index === undefined) return null;

  const isRussianPrefix = /^прил/i.test(headMatch[1]);
  const hasNumberSign = Boolean(headMatch[2]);
  const rest = title.slice(headMatch.index + headMatch[0].length);
  if (!rest) return null;

  // 1. Numeric appendix: "3", "10", "2.1", "2-3", "2а", "3b"
  const numMatch = rest.match(
    /^[«"'(\[]?\s*(\d+)(?:[.\-_](\d+))?([а-яёa-z])?(?:[»"')\]])?(?=$|[\s.,:;()\-—–_/\\])/i,
  );
  if (numMatch) {
    const major = parseInt(numMatch[1], 10);
    if (!Number.isFinite(major)) return null;
    const subNumber = numMatch[2] ? parseInt(numMatch[2], 10) : 0;
    const subLetter = (numMatch[3] || '').toLowerCase();
    return { scheme: 'number', major, subNumber, subLetter };
  }

  // 2. Single Cyrillic or Latin letter appendix: "Ж", "А", "Ё", "«Ж»", "A", "Б1"
  const letterMatch = rest.match(
    /^([«"'(\[])?([А-ЯЁа-яёA-Za-z])(\d+)?([»"')\]])?(?=$|[\s.,:;()\-—–_/\\])/,
  );
  if (!letterMatch) return null;

  const openQuote = Boolean(letterMatch[1]);
  const rawLetter = letterMatch[2];
  const subNumber = letterMatch[3] ? parseInt(letterMatch[3], 10) : 0;
  const closeQuote = Boolean(letterMatch[4]);
  const afterLetter = rest.slice(letterMatch[0].length);

  const isLowercase = rawLetter === rawLetter.toLowerCase() && rawLetter !== rawLetter.toUpperCase();
  // Guard against Russian prepositions/conjunctions: "Приложение к обращению", "Приложение_в_суд"
  if (
    isLowercase &&
    !hasNumberSign &&
    !openQuote &&
    !closeQuote &&
    subNumber === 0 &&
    RUSSIAN_SINGLE_LETTER_WORDS.has(rawLetter) &&
    /^[\s_]+[а-яёa-z0-9]/i.test(afterLetter)
  ) {
    return null;
  }

  const upper = rawLetter.toUpperCase();
  const ruIdx = RUSSIAN_ALPHABET.indexOf(upper);
  if (ruIdx >= 0) {
    return { scheme: 'cyrillic', major: ruIdx, subNumber, subLetter: '' };
  }

  // If preceded by Russian "Приложение" / "Прил." and user accidentally typed a Latin homoglyph
  // (e.g. "Приложение E" instead of Cyrillic "Приложение Е"), treat it as Cyrillic so А..З sort together.
  if (isRussianPrefix && LATIN_TO_CYRILLIC_HOMOGLYPHS[upper]) {
    const mappedIdx = RUSSIAN_ALPHABET.indexOf(LATIN_TO_CYRILLIC_HOMOGLYPHS[upper]);
    if (mappedIdx >= 0) {
      return { scheme: 'cyrillic', major: mappedIdx, subNumber, subLetter: '' };
    }
  }

  const latIdx = LATIN_ALPHABET.indexOf(upper);
  if (latIdx >= 0) {
    return { scheme: 'latin', major: latIdx, subNumber, subLetter: '' };
  }

  return null;
}

/**
 * Compares two appendix order keys of the same numbering scheme (numeric, Cyrillic, or Latin).
 * Returns null if the keys use different schemes and therefore aren't directly comparable.
 */
export function compareAppendixOrderKeys(
  a: AppendixOrderKey,
  b: AppendixOrderKey,
): number | null {
  if (a.scheme !== b.scheme) return null;
  if (a.major !== b.major) return a.major - b.major;
  if (a.subNumber !== b.subNumber) return a.subNumber - b.subNumber;
  if (a.subLetter !== b.subLetter) {
    const aRu = RUSSIAN_ALPHABET.indexOf(a.subLetter.toUpperCase());
    const bRu = RUSSIAN_ALPHABET.indexOf(b.subLetter.toUpperCase());
    if (aRu >= 0 && bRu >= 0) return aRu - bRu;
    return a.subLetter.localeCompare(b.subLetter, 'ru');
  }
  return 0;
}

/**
 * Inserts incoming sections into the existing list while automatically placing numbered/lettered
 * appendices (e.g. "Приложение 3", "Приложение Ж") in their proper ordinal position relative to
 * other appendices of the same numbering scheme.
 */
export function insertSectionsWithAppendixOrder(
  existing: SectionItem[],
  incoming: SectionItem[],
): { sections: SectionItem[]; autoOrderedCount: number } {
  const next = [...existing];
  let autoOrderedCount = 0;

  for (const item of incoming) {
    const incomingKey = isChapterDivider(item) ? null : parseAppendixOrderKey(item.title);
    if (!incomingKey) {
      next.push(item);
      continue;
    }

    let lastLessOrEqualIdx = -1;
    let firstGreaterIdx = -1;

    for (let i = 0; i < next.length; i++) {
      const cur = next[i];
      if (isChapterDivider(cur)) continue;
      const curKey = parseAppendixOrderKey(cur.title);
      if (!curKey) continue;
      const cmp = compareAppendixOrderKeys(curKey, incomingKey);
      if (cmp === null) continue;
      if (cmp <= 0) {
        lastLessOrEqualIdx = i;
      } else if (firstGreaterIdx === -1) {
        firstGreaterIdx = i;
      }
    }

    let insertAt = next.length;
    if (lastLessOrEqualIdx >= 0) {
      insertAt = lastLessOrEqualIdx + 1;
    } else if (firstGreaterIdx >= 0) {
      insertAt = firstGreaterIdx;
    }

    if (insertAt < next.length) {
      autoOrderedCount += 1;
    }
    next.splice(insertAt, 0, item);
  }

  return { sections: next, autoOrderedCount };
}

/**
 * Stably sorts comparable appendix sections (Cyrillic А–Я, Latin A–Z, numeric 1–9)
 * in-place within each chapter segment (bounded by chapter dividers), keeping
 * Main Appeal, Chapter Dividers, Signature Sheets, and non-appendix sections fixed.
 */
export function sortAppendixSectionsInPlace(
  sections: SectionItem[],
): { sections: SectionItem[]; movedCount: number } {
  const next = [...sections];
  let segmentStart = 0;

  const sortSegment = (start: number, end: number) => {
    const byScheme = new Map<
      AppendixOrderKey['scheme'],
      Array<{ idx: number; item: SectionItem; key: AppendixOrderKey }>
    >();

    for (let i = start; i < end; i++) {
      const item = next[i];
      if (isChapterDivider(item)) continue;
      const key = parseAppendixOrderKey(item.title);
      if (!key) continue;
      const bucket = byScheme.get(key.scheme) || [];
      bucket.push({ idx: i, item, key });
      byScheme.set(key.scheme, bucket);
    }

    for (const entries of byScheme.values()) {
      if (entries.length < 2) continue;
      const slots = entries.map((e) => e.idx);
      const sorted = [...entries].sort((a, b) => {
        const cmp = compareAppendixOrderKeys(a.key, b.key);
        if (cmp !== null && cmp !== 0) return cmp;
        return a.idx - b.idx;
      });
      for (let k = 0; k < slots.length; k++) {
        next[slots[k]] = sorted[k].item;
      }
    }
  };

  for (let i = 0; i < next.length; i++) {
    if (isChapterDivider(next[i])) {
      sortSegment(segmentStart, i);
      segmentStart = i + 1;
    }
  }
  sortSegment(segmentStart, next.length);

  let movedCount = 0;
  for (let i = 0; i < sections.length; i++) {
    if (sections[i].id !== next[i].id) movedCount += 1;
  }

  return { sections: next, movedCount };
}

/**
 * Collects titles of document sections immediately belonging to a chapter divider
 * (from dividerIndex + 1 until the next chapter divider or end of list).
 */
export function getChapterChildTitles(
  sections: SectionItem[],
  dividerIndex: number,
  locale: AppLocale = 'ru',
): string[] {
  if (dividerIndex < 0 || dividerIndex >= sections.length) return [];
  const isEn = locale === 'en';
  const titles: string[] = [];
  for (let i = dividerIndex + 1; i < sections.length; i++) {
    const cur = sections[i];
    if (isChapterDivider(cur)) {
      if (cur.excluded) continue;
      break;
    }
    if (cur.excluded) continue;
    const hasIncludedSource = cur.sources.some((src) => !src.excluded);
    if (hasIncludedSource) {
      titles.push(cur.title.trim() || (isEn ? `Section ${i + 1}` : `Раздел ${i + 1}`));
    }
  }
  return titles;
}

export function moveArrayItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    items.length <= 1 ||
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function mergeSections(
  sections: SectionItem[],
  sourceIndex: number,
  targetIndex: number,
): {
  next: SectionItem[];
  mergedTargetId: number | null;
  mergedSourceTitle: string;
  mergedTargetTitle: string;
  movedSourcesCount: number;
} {
  if (
    sourceIndex === targetIndex ||
    sourceIndex < 0 ||
    sourceIndex >= sections.length ||
    targetIndex < 0 ||
    targetIndex >= sections.length
  ) {
    return {
      next: sections,
      mergedTargetId: null,
      mergedSourceTitle: '',
      mergedTargetTitle: '',
      movedSourcesCount: 0,
    };
  }

  const sourceSec = sections[sourceIndex];
  const targetSec = sections[targetIndex];
  if (isChapterDivider(sourceSec) || isChapterDivider(targetSec)) {
    return {
      next: sections,
      mergedTargetId: null,
      mergedSourceTitle: '',
      mergedTargetTitle: '',
      movedSourcesCount: 0,
    };
  }

  const existingUrls = new Set(
    targetSec.cloudLinks
      .map((l) => l.url.trim().toLowerCase())
      .filter(Boolean),
  );
  const extraLinks = sourceSec.cloudLinks.filter((l) => {
    const u = l.url.trim().toLowerCase();
    return u.length > 0 && !existingUrls.has(u);
  });

  const mergedTarget: SectionItem = {
    ...targetSec,
    showCloudPanel: targetSec.showCloudPanel || extraLinks.length > 0,
    cloudLinks: [...targetSec.cloudLinks, ...extraLinks],
    lastSectionKB: null,
    sources: [...targetSec.sources, ...sourceSec.sources],
  };

  const next = sections
    .map((sec, idx) => (idx === targetIndex ? mergedTarget : sec))
    .filter((_, idx) => idx !== sourceIndex);

  return {
    next,
    mergedTargetId: targetSec.id,
    mergedSourceTitle: sourceSec.title,
    mergedTargetTitle: targetSec.title,
    movedSourcesCount: sourceSec.sources.length,
  };
}

export function extractSourceToSection(
  sections: SectionItem[],
  secIndex: number,
  srcIndex: number,
  allocateSecId: () => number,
  locale: AppLocale = 'ru',
): {
  next: SectionItem[];
  createdSectionId: number | null;
} {
  const parent = sections[secIndex];
  if (
    !parent ||
    isChapterDivider(parent) ||
    parent.sources.length <= 1 ||
    srcIndex < 0 ||
    srcIndex >= parent.sources.length
  ) {
    return { next: sections, createdSectionId: null };
  }

  const isEn = locale === 'en';
  const extractedSrc = parent.sources[srcIndex];
  const remainingSources = parent.sources.filter((_, idx) => idx !== srcIndex);

  const derivedTitle =
    extractedSrc.kind === 'inline_text'
      ? extractedSrc.inlineHeading.trim() || (isEn ? 'Text Section' : 'Текстовый раздел')
      : extractedSrc.outlineTitle?.trim() ||
        (extractedSrc.fileName || (isEn ? 'New Section' : 'Новый раздел')).replace(/\.[^.]+$/, '');

  const createdId = allocateSecId();
  const isSignatureSheet = isSignatureSheetName(derivedTitle);
  const newSection: SectionItem = {
    id: createdId,
    title: derivedTitle,
    printTitleInBanner: isSignatureSheet,
    headerMode: 'top_banner',
    showCloudPanel: isSignatureSheet,
    cloudIntro: getDefaultCloudIntro(locale),
    cloudLinks: createDefaultCloudLinks(locale),
    lastSectionKB: null,
    sources: [extractedSrc],
  };

  const updatedParent: SectionItem = {
    ...parent,
    lastSectionKB: null,
    sources: remainingSources,
  };

  const next = [...sections];
  next[secIndex] = updatedParent;
  next.splice(secIndex + 1, 0, newSection);

  return { next, createdSectionId: createdId };
}

export interface RelinkCandidate {
  file: File;
  handle: FileSystemFileHandle | null;
  relativePath: string;
}

export function matchFilesToMissingSlots(
  sections: SectionItem[],
  candidates: RelinkCandidate[],
): {
  sections: SectionItem[];
  matchedCount: number;
  remainingMissingCount: number;
  matchedDetails: Array<{ sectionTitle: string; fileName: string; relativePath: string }>;
} {
  const prepared = candidates.map((c, idx) => {
    const normRel = normalizeRelativePath(c.relativePath || c.file.name);
    return {
      ...c,
      idx,
      normRel,
      normRelLower: normRel.toLowerCase(),
      fileNameLower: c.file.name.toLowerCase(),
      sizeBytes: c.file.size,
    };
  });

  const usedIndices = new Set<number>();
  let matchedCount = 0;
  let remainingMissingCount = 0;
  const matchedDetails: Array<{ sectionTitle: string; fileName: string; relativePath: string }> =
    [];

  const pickBest = (
    slot: SourceItem,
  ): (typeof prepared)[number] | null => {
    const slotRel = normalizeRelativePath(slot.relativePath || '').toLowerCase();
    const slotName = (slot.fileName || '').trim().toLowerCase();
    const slotBytes = slot.fileSizeBytes;

    const pickFrom = (predicate: (c: (typeof prepared)[number]) => boolean) => {
      const unused = prepared.find((c) => !usedIndices.has(c.idx) && predicate(c));
      if (unused) return unused;
      return prepared.find(predicate) || null;
    };

    // Priority 1: Exact relativePath match
    if (slotRel && slotRel.includes('/')) {
      const exactRel = pickFrom((c) => c.normRelLower === slotRel);
      if (exactRel) return exactRel;

      // Priority 1b: Suffix match when user picked a parent folder (e.g. "Case/Docs/A.pdf" vs "Docs/A.pdf")
      const suffixRel = pickFrom(
        (c) => c.normRelLower.endsWith(`/${slotRel}`) || slotRel.endsWith(`/${c.normRelLower}`),
      );
      if (suffixRel) return suffixRel;
    }

    // Priority 2: Exact fileName + exact fileSizeBytes match
    if (slotName && typeof slotBytes === 'number' && slotBytes > 0) {
      const byNameAndSize = pickFrom(
        (c) => c.fileNameLower === slotName && c.sizeBytes === slotBytes,
      );
      if (byNameAndSize) return byNameAndSize;
    }

    // Priority 3: Exact fileName match (case-insensitive)
    if (slotName) {
      const byName = pickFrom((c) => c.fileNameLower === slotName);
      if (byName) return byName;
    }

    return null;
  };

  const nextSections = sections.map((sec) => ({
    ...sec,
    sources: sec.sources.map((src) => {
      if (src.kind !== 'missing_file') return src;
      const hit = pickBest(src);
      if (!hit) {
        remainingMissingCount += 1;
        return src;
      }
      usedIndices.add(hit.idx);
      matchedCount += 1;
      matchedDetails.push({
        sectionTitle: sec.title,
        fileName: hit.file.name,
        relativePath: hit.normRel,
      });
      const fType = detectFileType(hit.file.name, hit.file.type);
      return {
        ...src,
        kind: 'file' as const,
        file: hit.file,
        fileHandle: hit.handle,
        fileName: hit.file.name,
        relativePath: hit.normRel,
        fileSizeBytes: hit.file.size,
        lastModified: hit.file.lastModified,
        fileSizeKB: Math.max(1, Math.round(hit.file.size / 1024)),
        fileType: fType,
        cache: createEmptyCache(),
      };
    }),
  }));

  return {
    sections: nextSections,
    matchedCount,
    remainingMissingCount,
    matchedDetails,
  };
}

export function reorderArray<T>(
  items: T[],
  index: number,
  action: ReorderAction,
): { next: T[]; targetIndex: number } {
  if (items.length <= 1 || index < 0 || index >= items.length) {
    return { next: items, targetIndex: index };
  }
  let targetIndex = index;
  if (action === 'top') targetIndex = 0;
  else if (action === 'bottom') targetIndex = items.length - 1;
  else if (action === 'up') targetIndex = index - 1;
  else if (action === 'down') targetIndex = index + 1;

  if (targetIndex < 0 || targetIndex >= items.length || targetIndex === index) {
    return { next: items, targetIndex: index };
  }

  const copy = [...items];
  const [moved] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, moved);
  return { next: copy, targetIndex };
}

export function calculateAutoTuneStep(
  low: number,
  high: number,
  currentKB: number,
  limitKB: number,
  bestQ: number,
  bestKB: number,
): { low: number; high: number; bestQ: number; bestKB: number; mid: number } {
  const mid = Number(((low + high) / 2).toFixed(2));
  if (currentKB <= limitKB) {
    return {
      low: Number((mid + 0.01).toFixed(2)),
      high,
      bestQ: mid,
      bestKB: currentKB,
      mid,
    };
  }
  return {
    low,
    high: Number((mid - 0.01).toFixed(2)),
    bestQ,
    bestKB,
    mid,
  };
}

export const MIN_AUTO_TUNE_RES_PX = 600;
export const MAX_AUTO_TUNE_RES_PX = 2400;
export const MIN_AUTO_TUNE_QUALITY = 0.15;
export const COMFORT_AUTO_TUNE_QUALITY = 0.24;
export const MAX_AUTO_TUNE_QUALITY = 0.9;
export const AUTO_TUNE_MAX_ITERATIONS = 14;

export interface AutoFitStartCeiling {
  resPx: number;
  jpegQual: number;
}

/**
 * Computes a high-quality starting ceiling (width & JPEG quality) for auto-fit based on the
 * selected portal size budget. Prevents builds from staying stuck at previously squeezed
 * 2 MB settings (e.g. 800px / 0.24 -> 1.85 MB) when the user raises the target limit to 5 MB or 10 MB.
 */
export function getAutoFitCeilingForLimitKB(limitKB: number): AutoFitStartCeiling {
  const safe = Math.max(150, Number.isFinite(limitKB) ? limitKB : 1945);
  if (safe <= 2500) {
    return { resPx: 1650, jpegQual: 0.72 };
  }
  if (safe <= 6000) {
    return { resPx: 2050, jpegQual: 0.85 };
  }
  return { resPx: MAX_AUTO_TUNE_RES_PX, jpegQual: MAX_AUTO_TUNE_QUALITY };
}

export interface AutoTuneProbeMetrics {
  totalKB: number;
  vectorKB: number;
  rasterKB: number;
}

export interface AutoTuneCandidate extends AutoTuneProbeMetrics {
  resPx: number;
  jpegQual: number;
}

export interface AdaptiveAutoTuneResult {
  resPx: number;
  jpegQual: number;
  totalKB: number;
  vectorKB: number;
  rasterKB: number;
  reachedLimit: boolean;
  iterations: number;
}

/**
 * Computes the next lower width (in 25px increments) using area-based raster scaling:
 * `R_next ≈ R * sqrt((limit - vector) / raster)`.
 * Produces larger jumps when far from the limit and progressively finer steps (down to 25px)
 * as the PDF approaches the target limit, while guaranteeing strictly decreasing progress
 * so iteration always crosses the threshold and never loops infinitely.
 */
export function computeNextAutoTuneResolution(
  curResPx: number,
  totalKB: number,
  vectorKB: number,
  rasterKB: number,
  limitKB: number,
  minResPx = MIN_AUTO_TUNE_RES_PX,
): number {
  if (curResPx <= minResPx) return minResPx;
  const availableRasterKB = Math.max(0, limitKB - Math.max(0, vectorKB));

  let ratio: number;
  if (rasterKB > 0 && availableRasterKB > 0) {
    // 0.94 safety factor intentionally nudges just across the limit instead of creeping asymptotically
    ratio = Math.sqrt((availableRasterKB * 0.94) / rasterKB);
  } else if (totalKB > 0) {
    ratio = Math.sqrt((limitKB * 0.92) / totalKB);
  } else {
    ratio = 0.8;
  }

  const clampedRatio = Math.max(0.55, Math.min(0.96, ratio));
  const rawCandidate = Math.round((curResPx * clampedRatio) / 25) * 25;
  // Always step down by at least 25px so we strictly make progress and cross the threshold
  const strictlyLower = Math.min(curResPx - 25, rawCandidate);
  return Math.max(minResPx, strictlyLower);
}

/**
 * Quality-first, guaranteed-convergence adaptive auto-tune:
 * 1. Tests feasibility at comfortable quality (0.24) first; steps resolution down adaptively via
 *    area scaling (big jumps far from limit, fine 25-75px steps near limit) down to 600px.
 * 2. Once feasible at `resPx`, binary-searches `jpegQual` upward in narrowing steps with early
 *    exit once totalKB hits 96%-100% of limitKB.
 * 3. If even `(600px, 0.24)` exceeds limitKB, probes the hard floor `(600px, 0.15)` and refines
 *    `[0.15..0.23]` if feasible; otherwise returns the smallest achieved result (never rolling back
 *    to an unverified default). Strictly bounded by `maxIterations`.
 */
export async function runAdaptiveAutoTune(options: {
  initialResPx: number;
  limitKB: number;
  minResPx?: number;
  minQuality?: number;
  comfortQuality?: number;
  maxQuality?: number;
  maxIterations?: number;
  evaluate: (
    resPx: number,
    jpegQual: number,
    stepIndex: number,
    maxIterations: number,
    phase: 'resolution' | 'quality' | 'floor',
  ) => Promise<AutoTuneProbeMetrics>;
}): Promise<AdaptiveAutoTuneResult> {
  const minResPx = options.minResPx ?? MIN_AUTO_TUNE_RES_PX;
  const minQuality = options.minQuality ?? MIN_AUTO_TUNE_QUALITY;
  const comfortQuality = Math.max(minQuality, options.comfortQuality ?? COMFORT_AUTO_TUNE_QUALITY);
  const maxQuality = Math.max(comfortQuality, options.maxQuality ?? MAX_AUTO_TUNE_QUALITY);
  const maxIterations = Math.max(4, options.maxIterations ?? AUTO_TUNE_MAX_ITERATIONS);
  const limitKB = Math.max(50, options.limitKB);

  let curRes = Math.max(
    minResPx,
    Math.min(MAX_AUTO_TUNE_RES_PX, Math.round(options.initialResPx / 25) * 25),
  );
  let iterations = 0;
  const state: {
    bestUnder: AutoTuneCandidate | null;
    smallestOver: AutoTuneCandidate | null;
  } = {
    bestUnder: null,
    smallestOver: null,
  };

  const isBetterUnder = (a: AutoTuneCandidate, b: AutoTuneCandidate): boolean => {
    if (a.resPx !== b.resPx) return a.resPx > b.resPx;
    return a.jpegQual > b.jpegQual;
  };

  const probe = async (
    resPx: number,
    jpegQual: number,
    phase: 'resolution' | 'quality' | 'floor',
  ): Promise<AutoTuneCandidate> => {
    iterations++;
    const q = Number(jpegQual.toFixed(2));
    const metrics = await options.evaluate(resPx, q, iterations, maxIterations, phase);
    const cand: AutoTuneCandidate = { resPx, jpegQual: q, ...metrics };
    if (cand.totalKB <= limitKB) {
      if (!state.bestUnder || isBetterUnder(cand, state.bestUnder)) {
        state.bestUnder = cand;
      }
    } else if (!state.smallestOver || cand.totalKB < state.smallestOver.totalKB) {
      state.smallestOver = cand;
    }
    return cand;
  };

  // Reserve at least 3 probes for hard-floor/quality refinement
  const maxResolutionProbes = Math.max(2, maxIterations - 4);

  // Stage 1: Find highest resolution that fits at comfortQuality (0.24)
  let lastProbe = await probe(curRes, comfortQuality, 'resolution');
  while (
    lastProbe.totalKB > limitKB &&
    curRes > minResPx &&
    iterations < maxResolutionProbes
  ) {
    const nextRes = computeNextAutoTuneResolution(
      curRes,
      lastProbe.totalKB,
      lastProbe.vectorKB,
      lastProbe.rasterKB,
      limitKB,
      minResPx,
    );
    if (nextRes >= curRes) break;
    curRes = nextRes;
    lastProbe = await probe(curRes, comfortQuality, 'resolution');
  }

  // Stage 2: If feasible at comfortQuality, binary-search quality upward with narrowing steps
  if (state.bestUnder) {
    const targetGoodFloorKB = limitKB * 0.96;
    const baseResPx = state.bestUnder.resPx;
    let low = Number((state.bestUnder.jpegQual + 0.01).toFixed(2));
    let high = maxQuality;

    while (
      state.bestUnder.totalKB < targetGoodFloorKB &&
      low <= high &&
      iterations < maxIterations
    ) {
      const mid = Number(((low + high) / 2).toFixed(2));
      const res = await probe(baseResPx, mid, 'quality');
      if (res.totalKB <= limitKB) {
        if (res.totalKB >= targetGoodFloorKB) break;
        low = Number((mid + 0.01).toFixed(2));
      } else {
        high = Number((mid - 0.01).toFixed(2));
      }
    }
  } else {
    // Stage 3: Comfort quality didn't fit even at minResPx -> test hard floor (minResPx, minQuality)
    if (iterations < maxIterations) {
      let bestFloor = await probe(minResPx, minQuality, 'floor');
      if (bestFloor.totalKB <= limitKB) {
        let low = Number((minQuality + 0.01).toFixed(2));
        let high = Number((comfortQuality - 0.01).toFixed(2));
        const targetGoodFloorKB = limitKB * 0.96;
        while (
          bestFloor.totalKB < targetGoodFloorKB &&
          low <= high &&
          iterations < maxIterations
        ) {
          const mid = Number(((low + high) / 2).toFixed(2));
          const res = await probe(minResPx, mid, 'floor');
          if (res.totalKB <= limitKB) {
            bestFloor = res;
            if (res.totalKB >= targetGoodFloorKB) break;
            low = Number((mid + 0.01).toFixed(2));
          } else {
            high = Number((mid - 0.01).toFixed(2));
          }
        }
      }
    }
  }

  const chosen = state.bestUnder ?? state.smallestOver ?? lastProbe;
  return {
    resPx: chosen.resPx,
    jpegQual: chosen.jpegQual,
    totalKB: chosen.totalKB,
    vectorKB: chosen.vectorKB,
    rasterKB: chosen.rasterKB,
    reachedLimit: chosen.totalKB <= limitKB,
    iterations,
  };
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Pure-JS RFC 6234 SHA-256 implementation used when running locally via file://
 * or any non-secure browser context where window.crypto.subtle is unavailable.
 */
export function computeSha256HexFallback(bytes: Uint8Array): string {
  const len = bytes.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function buildSummaryText(params: {
  sections: SectionItem[];
  totalPages: number;
  totalKB: number;
  sha256Hex: string;
  locale?: AppLocale;
  buildAudience?: BuildAudience;
  redactedPiiSectionsCount?: number;
}): string {
  const {
    sections,
    totalPages,
    totalKB,
    sha256Hex,
    locale = 'ru',
    buildAudience = 'official',
    redactedPiiSectionsCount = 0,
  } = params;
  const isEn = locale === 'en';
  const lines: string[] = [];
  if (buildAudience === 'public_no_pii') {
    lines.push(
      isEn
        ? `Public Review Copy (Personal Data Redacted): Compiled PDF Package (${totalPages} pp., ${totalKB} KB, SHA-256 checksum: ${sha256Hex}).`
        : `Публичная копия для ознакомления (без ПДн): скомпилированный PDF-документ (${totalPages} л., ${totalKB} КБ, контрольная сумма SHA-256: ${sha256Hex}).`,
    );
    if (redactedPiiSectionsCount > 0) {
      lines.push(
        isEn
          ? `Privacy notice: ${redactedPiiSectionsCount} PII-marked ${redactedPiiSectionsCount === 1 ? 'section' : 'sections'} (such as signature sheets) were excluded from this public review copy under GDPR / 152-FZ and remain only in the Official submission PDF.`
          : `Защита ПДн: ${redactedPiiSectionsCount} ${
              redactedPiiSectionsCount === 1
                ? 'раздел с персональными данными'
                : 'раздела(ов) с персональными данными'
            } (в т.ч. подписные листы) исключены из публичной версии (ФЗ-152 / GDPR) и включены только в официальный пакет для ведомства.`,
      );
    }
  } else {
    lines.push(
      isEn
        ? `Petition Attachment: Compiled Single PDF Package (${totalPages} pp., ${totalKB} KB, SHA-256 checksum: ${sha256Hex}).`
        : `Приложение к обращению: Единый скомпилированный PDF-документ (${totalPages} л., ${totalKB} КБ, контрольная сумма SHA-256: ${sha256Hex}).`,
    );
  }

  const secsWithLinks = sections.filter(
    (s) =>
      !s.excluded &&
      !isSectionHiddenByAudience(s, buildAudience) &&
      s.sources.some((src) => isSourceCompilable(src)) &&
      (s.cloudLinks || []).some((l) => l.url && l.url.trim().length > 0),
  );

  if (secsWithLinks.length > 0) {
    lines.push(
      isEn
        ? 'Due to e-filing portal attachment size limits, full uncompressed source archives and high-resolution originals are mirrored in redundant cloud storage:'
        : 'В связи с техническим ограничением электронной приёмной на размер прикрепляемого файла полные архивы документов и оригиналы материалов в несжатом разрешении размещены в резервируемых облачных хранилищах:',
    );
    secsWithLinks.forEach((s) => {
      const valid = s.cloudLinks.filter((l) => l.url && l.url.trim().length > 0);
      const linksStr = valid
        .map((l, idx) => `${l.label || (isEn ? `Mirror ${idx + 1}` : `Зеркало ${idx + 1}`)}: ${l.url.trim()}`)
        .join(' ; ');
      lines.push(`— ${s.title}: ${linksStr}`);
    });
  }
  return lines.join('\n');
}

export function scanPrivacyRisks(
  sections: SectionItem[],
  locale: AppLocale = 'ru',
): PrivacyRisk[] {
  const isEn = locale === 'en';
  const risks: PrivacyRisk[] = [];
  const phoneRe =
    /(?:\+7|8)[\s(-]{0,3}\d{3}[\s)-]{0,3}\d{3}[\s-]?\d{2}[\s-]?\d{2}|\b89\d{9}\b|\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{2,4}(?:[\s.-]?\d{2})?/;
  const aptRe =
    /(?:^|[\s,(])(?:кв\.?\s*\d+|квартира\s*\d+|д\.\s*\d+\s*,\s*кв\.?\s*\d+|(?:apt\.?|apartment|suite|unit)\s*#?\d+[a-z]?)/i;
  const emailRe = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
  const signSheetRe =
    /подписн[а-яё]*[\s_-]*лист[а-яё]*|подпис[иь]\s*граждан|\bsignature[\s_-]*sheets?\b|\bpetition[\s_-]*signatures?\b/i;

  for (const sec of sections) {
    if (sec.excluded) continue;
    const includedSources = sec.sources.filter((s) => !s.excluded);
    if (!isChapterDivider(sec) && sec.sources.length > 0 && includedSources.length === 0) {
      continue;
    }
    const titleAndFiles = [
      sec.title,
      ...includedSources.map(
        (s) => `${s.fileName} ${s.outlineTitle || ''} ${s.relativePath || ''}`,
      ),
    ].join(' ');

    if (sec.containsPii !== false && (sec.containsPii === true || signSheetRe.test(titleAndFiles))) {
      risks.push({
        sectionId: sec.id,
        sectionTitle: sec.title,
        severity: 'high',
        code: 'signature_sheet',
        message: isEn
          ? sec.containsPii === true && !signSheetRe.test(titleAndFiles)
            ? 'Section is marked as containing Personal Data (PII). Use "Public (No PII)" build mode before sharing with supporters or publishing online.'
            : 'This section appears to be a Signature Sheet. Switch to "Public (No PII)" build mode when sharing with supporters or publishing online (GDPR / 152-FZ).'
          : sec.containsPii === true && !signSheetRe.test(titleAndFiles)
            ? 'Раздел помечен как содержащий ПДн. Для показа группе поддержки или публикации переключите сборку в режим «Публичная (без ПДн)».'
            : 'Раздел похож на «Подписной лист». Для ознакомления группы поддержки или публикации используйте режим «Публичная (без ПДн)» (ст. 10.1 ФЗ-152 / GDPR).',
      });
    }

    const inlineCorpus = [
      sec.bannerNote || '',
      ...includedSources.map((s) => {
        const outlinePart = s.outlineTitle?.trim() || '';
        if (s.kind === 'inline_text') return `${s.inlineHeading}\n${s.inlineText}`;
        if (s.kind === 'web_doc' && s.cache.extractedText) {
          return outlinePart ? `${outlinePart}\n${s.cache.extractedText}` : s.cache.extractedText;
        }
        return outlinePart;
      }),
    ]
      .filter((chunk) => chunk.trim().length > 0)
      .join('\n');

    if (inlineCorpus && phoneRe.test(inlineCorpus)) {
      risks.push({
        sectionId: sec.id,
        sectionTitle: sec.title,
        severity: 'high',
        code: 'phone',
        message: isEn
          ? 'A phone number was detected in this text block. Remove personal phone numbers before publishing to Open Source.'
          : 'В текстовом блоке обнаружен номер телефона. Удалите личные телефоны перед публикацией в Open Source.',
      });
    }

    if (inlineCorpus && aptRe.test(inlineCorpus)) {
      risks.push({
        sectionId: sec.id,
        sectionTitle: sec.title,
        severity: 'high',
        code: 'address',
        message: isEn
          ? 'A residential apartment/unit address was detected. Keep only the city for public Open Source editions.'
          : 'В тексте обнаружен точный домашний адрес (номер квартиры). Для публичной редакции оставьте только город.',
      });
    }

    if (inlineCorpus && emailRe.test(inlineCorpus)) {
      risks.push({
        sectionId: sec.id,
        sectionTitle: sec.title,
        severity: 'medium',
        code: 'email',
        message: isEn
          ? 'An email address was detected. Confirm it is a public coordinator contact rather than a private supporter email.'
          : 'В тексте найден e-mail. Убедитесь, что это публичный контакт инициатора, а не личная почта сторонников.',
      });
    }
  }

  return risks;
}

export interface FolderProjectJsonCandidate {
  fileName: string;
  relativePath: string;
  rawText: string;
  sourceVersion?: number;
  createdAtUnix?: number;
  savedAtUnix: number;
  projectTitle?: string;
  sectionsCount: number;
}

const DEFAULT_CLOUD_INTRO_RU =
  'Оригиналы материалов данного раздела в полном несжатом разрешении доступны в облачных хранилищах:';
const DEFAULT_CLOUD_INTRO_EN =
  'Full uncompressed originals for this section are hosted in redundant cloud mirrors:';

function getDefaultCloudIntro(locale: AppLocale = 'ru'): string {
  return locale === 'en' ? DEFAULT_CLOUD_INTRO_EN : DEFAULT_CLOUD_INTRO_RU;
}

function createDefaultCloudLinks(locale: AppLocale = 'ru'): CloudLink[] {
  if (locale === 'en') {
    return [
      { label: 'Google Drive (Primary Mirror)', url: '' },
      { label: 'Backup Cloud Mirror', url: '' },
    ];
  }
  return [
    { label: 'Яндекс.Диск (основной для госорганов РФ)', url: '' },
    { label: 'Google Диск (резерв)', url: '' },
  ];
}

function stripJsonBom(rawText: string): string {
  return rawText.replace(/^\uFEFF/, '').trim();
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function parseFiniteNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const cleaned = v.trim().replace(',', '.');
    if (!cleaned) return undefined;
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function parsePositiveNumber(v: unknown): number | undefined {
  const n = parseFiniteNumber(v);
  return n !== undefined && n > 0 ? n : undefined;
}

function parseUnixMs(v: unknown): number | undefined {
  const num = parsePositiveNumber(v);
  if (num !== undefined) {
    // Support both Unix seconds (10 digits) and Unix milliseconds (13 digits)
    if (num >= 1_000_000_000 && num < 100_000_000_000) {
      return Math.trunc(num * 1000);
    }
    if (num >= 100_000_000_000) {
      return Math.trunc(num);
    }
  }
  if (typeof v === 'string' && v.trim()) {
    const parsed = Date.parse(v.trim());
    if (!Number.isNaN(parsed) && parsed > 0) {
      return Math.trunc(parsed);
    }
  }
  return undefined;
}

function parseBooleanLike(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') {
    if (v === 1) return true;
    if (v === 0) return false;
  }
  if (typeof v === 'string') {
    const low = v.trim().toLowerCase();
    if (low === 'true' || low === '1' || low === 'yes') return true;
    if (low === 'false' || low === '0' || low === 'no') return false;
  }
  return undefined;
}

function readFirstString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string') {
      return val;
    }
  }
  return undefined;
}

function readFirstNonEmptyString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

function normalizePageNumberPos(v: unknown): PageNumberPosition | undefined {
  if (typeof v !== 'string') return undefined;
  const low = v.trim().toLowerCase().replace(/-/g, '_');
  if (low === 'bottom_right' || low === 'top_right' || low === 'bottom_center' || low === 'none') {
    return low;
  }
  if (low === 'off' || low === 'false' || low === 'disabled') return 'none';
  return undefined;
}

function normalizeBannerMode(v: unknown): BannerMode | undefined {
  if (typeof v !== 'string') return undefined;
  const low = v.trim().toLowerCase().replace(/-/g, '_');
  if (
    low === 'top_banner' ||
    low === 'bottom_banner' ||
    low === 'cover_page' ||
    low === 'none'
  ) {
    return low;
  }
  if (low === 'top' || low === 'header') return 'top_banner';
  if (low === 'bottom' || low === 'footer') return 'bottom_banner';
  if (low === 'cover' || low === 'title_page') return 'cover_page';
  if (low === 'off' || low === 'hidden') return 'none';
  return undefined;
}

function normalizePageOrientation(v: unknown): PageOrientationSetting | undefined {
  if (typeof v !== 'string') return undefined;
  const low = v.trim().toLowerCase();
  if (low === 'auto' || low === 'portrait' || low === 'landscape') return low;
  if (low === 'vertical' || low === 'book' || low === 'книжная') return 'portrait';
  if (low === 'horizontal' || low === 'album' || low === 'альбомная') return 'landscape';
  return undefined;
}

function normalizeSourceOrientation(v: unknown): SourceOrientationSetting | undefined {
  if (typeof v !== 'string') return undefined;
  const low = v.trim().toLowerCase();
  if (low === 'inherit' || low === 'section' || low === 'раздел' || low === 'как в разделе') {
    return 'inherit';
  }
  return normalizePageOrientation(low);
}

function normalizeCompileMode(v: unknown): CompileMode | undefined {
  if (typeof v !== 'string') return undefined;
  const low = v.trim().toLowerCase();
  if (low === 'compressed' || low === 'uncompressed') return low;
  if (low === 'master' || low === 'original' || low === 'archive') return 'uncompressed';
  return undefined;
}

function normalizeFileKind(v: unknown, fileName: string): FileKind {
  if (typeof v === 'string') {
    const low = v.trim().toLowerCase();
    if (
      low === 'pdf' ||
      low === 'image' ||
      low === 'docx' ||
      low === 'text' ||
      low === 'inline_text'
    ) {
      return low;
    }
    if (low === 'html' || low === 'htm' || low === 'txt' || low === 'md' || low === 'markdown') {
      return 'text';
    }
    if (low === 'img' || low === 'photo' || low === 'jpg' || low === 'jpeg' || low === 'png') {
      return 'image';
    }
    if (low === 'doc' || low === 'word') return 'docx';
  }
  return detectFileType(fileName || 'document.pdf');
}

function normalizeProcessingMode(
  v: unknown,
  fileType: FileKind,
  fileName: string,
  fileSizeBytes?: number,
): { mode: ProcessingMode; defaulted: boolean } {
  if (typeof v === 'string') {
    const low = v.trim().toLowerCase().replace(/-/g, '_');
    if (
      low === 'vector' ||
      low === 'smart_images' ||
      low === 'hybrid_p1_vector' ||
      low === 'compress_all' ||
      low === 'vector_text'
    ) {
      return { mode: low, defaulted: false };
    }
    if (
      low === 'smart' ||
      low === 'smart_compress' ||
      low === 'images_only' ||
      low === 'compress_images'
    ) {
      return { mode: 'smart_images', defaulted: false };
    }
    if (low === 'hybrid' || low === 'hybrid_p1') {
      return { mode: 'hybrid_p1_vector', defaulted: false };
    }
    if (low === 'compress' || low === 'raster' || low === 'jpeg' || low === 'scan') {
      return { mode: 'compress_all', defaulted: false };
    }
    if (low === 'text' || low === 'plain_text') {
      return { mode: 'vector_text', defaulted: false };
    }
  }
  return {
    mode: defaultModeForFile(fileType, fileName, fileSizeBytes || 0).mode,
    defaulted: true,
  };
}

function normalizeWebExportFormat(v: unknown): WebExportFormat {
  if (typeof v === 'string') {
    const clean = v.trim().toLowerCase();
    if (clean === 'txt') return 'txt';
    if (clean === 'html') return 'html';
  }
  return 'pdf';
}

function normalizeDetectedOrientation(v: unknown): DetectedOrientation | undefined {
  if (typeof v !== 'string') return undefined;
  const low = v.trim().toLowerCase();
  if (low === 'portrait' || low === 'landscape' || low === 'mixed') return low;
  return undefined;
}

function normalizeWebResolvedKind(v: unknown): 'pdf' | 'docx' | 'html' | 'text' | undefined {
  if (typeof v !== 'string') return undefined;
  const low = v.trim().toLowerCase();
  if (low === 'pdf' || low === 'docx' || low === 'html' || low === 'text') return low;
  return undefined;
}

function normalizeAppLocale(v: unknown): AppLocale | undefined {
  if (typeof v !== 'string') return undefined;
  const low = v.trim().toLowerCase();
  if (low === 'en' || low === 'ru') return low;
  return undefined;
}

function normalizePdfLayerDiagnostics(v: unknown): PdfLayerDiagnostics | undefined {
  if (!isPlainObject(v)) return undefined;
  const rawKind = typeof v.kind === 'string' ? v.kind.trim().toLowerCase() : '';
  if (
    rawKind !== 'vector_text' &&
    rawKind !== 'vector_with_photos' &&
    rawKind !== 'scanned_image'
  ) {
    return undefined;
  }
  const pageCount = Math.max(1, Math.trunc(parseFiniteNumber(v.pageCount) ?? 1));
  const hasSelectableText = parseBooleanLike(v.hasSelectableText) ?? rawKind !== 'scanned_image';
  const imageCount = Math.max(0, Math.trunc(parseFiniteNumber(v.imageCount) ?? 0));
  const recompressibleImageCount = Math.max(
    0,
    Math.trunc(parseFiniteNumber(v.recompressibleImageCount) ?? 0),
  );
  const imageBytesKB = Math.max(0, Math.round(parseFiniteNumber(v.imageBytesKB) ?? 0));
  return {
    kind: rawKind,
    pageCount,
    hasSelectableText,
    imageCount,
    recompressibleImageCount,
    imageBytesKB,
  };
}

function normalizePreset(rawPreset: unknown, resolvedLimitKB?: number): {
  preset: string;
  defaulted: boolean;
} {
  const validPresetIds = new Set(PORTAL_PRESETS.map((p) => p.id));
  if (typeof rawPreset === 'string' || typeof rawPreset === 'number') {
    const str = String(rawPreset).trim();
    if (validPresetIds.has(str)) {
      return { preset: str, defaulted: false };
    }
  }
  if (resolvedLimitKB !== undefined) {
    const byLimit = PORTAL_PRESETS.find((p) => p.id !== 'custom' && p.limitKB === resolvedLimitKB);
    if (byLimit) {
      return { preset: byLimit.id, defaulted: true };
    }
    return { preset: 'custom', defaulted: true };
  }
  return { preset: DEFAULT_SETTINGS.preset, defaulted: true };
}

function normalizeCloudLinks(
  raw: unknown,
  locale: AppLocale = 'ru',
): {
  links: CloudLink[];
  hasActiveUrl: boolean;
  wasProvided: boolean;
  defaulted: boolean;
} {
  const isEn = locale === 'en';
  const rawList: unknown[] = Array.isArray(raw)
    ? raw
    : isPlainObject(raw) || (typeof raw === 'string' && raw.trim())
      ? [raw]
      : [];

  if (rawList.length === 0) {
    return {
      links: createDefaultCloudLinks(locale),
      hasActiveUrl: false,
      wasProvided: false,
      defaulted: true,
    };
  }

  const normalized: CloudLink[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const entry = rawList[i];
    if (typeof entry === 'string') {
      const url = entry.trim();
      if (url) {
        normalized.push({
          label: isEn ? `Mirror #${normalized.length + 1}` : `Зеркало № ${normalized.length + 1}`,
          url,
        });
      }
      continue;
    }
    if (!isPlainObject(entry)) continue;
    const label = readFirstString(entry, ['label', 'name', 'title']) ?? '';
    const url = (readFirstString(entry, ['url', 'href', 'link']) ?? '').trim();
    if (label || url) {
      normalized.push({ label, url });
    }
  }

  if (normalized.length === 0) {
    return {
      links: createDefaultCloudLinks(locale),
      hasActiveUrl: false,
      wasProvided: true,
      defaulted: true,
    };
  }

  return {
    links: normalized,
    hasActiveUrl: normalized.some((l) => l.url.trim().length > 0),
    wasProvided: true,
    defaulted: false,
  };
}

function hasCompilerSectionSignature(item: unknown): boolean {
  if (!isPlainObject(item)) return false;
  const hasTitleOrSource =
    typeof item.title === 'string' ||
    typeof item.name === 'string' ||
    Array.isArray(item.sourcesMeta) ||
    Array.isArray(item.sources);
  if (!hasTitleOrSource) return false;
  return (
    Array.isArray(item.sourcesMeta) ||
    Array.isArray(item.cloudLinks) ||
    typeof item.headerMode === 'string' ||
    typeof item.printTitleInBanner === 'boolean' ||
    typeof item.cloudIntro === 'string' ||
    typeof item.showCloudPanel === 'boolean' ||
    item.sectionKind === 'chapter_divider' ||
    typeof item.pageOrientation === 'string'
  );
}

function hasCompilerSettingsSignature(settings: unknown): boolean {
  if (!isPlainObject(settings)) return false;
  const knownKeys = ['targetLimitKB', 'resPx', 'jpegQual', 'preset', 'pageNumberPos', 'embedTemplateInPdf'];
  let matched = 0;
  for (const key of knownKeys) {
    if (settings[key] !== undefined) matched += 1;
  }
  return matched >= 2 || parsePositiveNumber(settings.targetLimitKB) !== undefined;
}

function unwrapProjectRoot(parsed: unknown): {
  rootObj: Record<string, unknown> | null;
  sectionsRaw: unknown[] | null;
  isTopLevelArray: boolean;
} {
  if (Array.isArray(parsed)) {
    return { rootObj: null, sectionsRaw: parsed, isTopLevelArray: true };
  }
  if (!isPlainObject(parsed)) {
    return { rootObj: null, sectionsRaw: null, isTopLevelArray: false };
  }
  // Support wrapped payloads like { project: { settings, sections } }
  if (!Array.isArray(parsed.sections) && isPlainObject(parsed.project)) {
    const inner = parsed.project;
    if (Array.isArray(inner.sections) || isPlainObject(inner.settings)) {
      return {
        rootObj: { ...parsed, ...inner },
        sectionsRaw: Array.isArray(inner.sections) ? inner.sections : null,
        isTopLevelArray: false,
      };
    }
  }
  return {
    rootObj: parsed,
    sectionsRaw: Array.isArray(parsed.sections) ? parsed.sections : null,
    isTopLevelArray: false,
  };
}

/**
 * Validates whether a JSON file belongs to Appeal PDF Compiler (v1..v5+ including
 * legacy array exports and early standalone HTML JSONs) and extracts its exact
 * Unix timestamp (milliseconds) for selecting the most recent version.
 */
export function parseAppealProjectJsonCandidate(
  rawText: string,
  fileName: string,
  relativePath = fileName,
  fileLastModified = 0,
): FolderProjectJsonCandidate | null {
  if (!rawText || rawText.length > 5 * 1024 * 1024) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonBom(rawText));
  } catch {
    return null;
  }

  const { rootObj, sectionsRaw, isTopLevelArray } = unwrapProjectRoot(parsed);

  // Legacy v1: raw top-level array of section objects
  if (isTopLevelArray) {
    if (!sectionsRaw || sectionsRaw.length === 0) return null;
    const validSectionCount = sectionsRaw.filter((item) => hasCompilerSectionSignature(item)).length;
    if (validSectionCount === 0) return null;
    return {
      fileName,
      relativePath: normalizeRelativePath(relativePath) || fileName,
      rawText,
      sourceVersion: 1,
      savedAtUnix:
        typeof fileLastModified === 'number' && fileLastModified > 0
          ? Math.trunc(fileLastModified)
          : 0,
      sectionsCount: sectionsRaw.length,
    };
  }

  if (!rootObj) return null;

  const hasExplicitFormat = rootObj.format === PROJECT_CONFIG_FORMAT;
  const parsedVersion = parsePositiveNumber(rootObj.version);
  const hasSettingsSig = hasCompilerSettingsSignature(rootObj.settings);
  const hasSectionsSig =
    Array.isArray(sectionsRaw) && sectionsRaw.some((item) => hasCompilerSectionSignature(item));
  const hasLegacyVersionedSig =
    parsedVersion !== undefined &&
    parsedVersion >= 1 &&
    parsedVersion <= 20 &&
    Array.isArray(sectionsRaw) &&
    (hasSettingsSig || hasSectionsSig);
  const hasUnversionedSig =
    Array.isArray(sectionsRaw) && (hasSettingsSig || hasSectionsSig);

  if (!hasExplicitFormat && !hasLegacyVersionedSig && !hasUnversionedSig) {
    return null;
  }
  if (!Array.isArray(sectionsRaw) && !hasSettingsSig) return null;

  const createdAtUnix =
    parseUnixMs(rootObj.createdAtUnix) ?? parseUnixMs(rootObj.createdAt);

  let savedAtUnix =
    parseUnixMs(rootObj.savedAtUnix) ??
    parseUnixMs(rootObj.savedAtIso) ??
    parseUnixMs(rootObj.savedAt) ??
    parseUnixMs(rootObj.updatedAt) ??
    parseUnixMs(rootObj.exportedAt) ??
    parseUnixMs(rootObj.timestamp) ??
    createdAtUnix ??
    0;

  if (savedAtUnix === 0) {
    const nameTs = parseFileNameTimestamp(fileName);
    if (nameTs) {
      savedAtUnix = nameTs;
    } else if (typeof fileLastModified === 'number' && fileLastModified > 0) {
      savedAtUnix = Math.trunc(fileLastModified);
    }
  }

  const projectTitle = readFirstNonEmptyString(rootObj, [
    'projectTitle',
    'title',
    'name',
    'appealTitle',
  ]);

  return {
    fileName,
    relativePath: normalizeRelativePath(relativePath) || fileName,
    rawText,
    sourceVersion: parsedVersion !== undefined ? Math.trunc(parsedVersion) : undefined,
    createdAtUnix,
    savedAtUnix,
    projectTitle,
    sectionsCount: sectionsRaw ? sectionsRaw.length : 0,
  };
}

/**
 * Selects the newest valid Appeal PDF Compiler project JSON from a folder.
 * Prefers the highest savedAtUnix timestamp; ties prefer root-level files and the canonical filename.
 */
export function selectLatestProjectJsonCandidate(
  candidates: FolderProjectJsonCandidate[],
): FolderProjectJsonCandidate | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    if (b.savedAtUnix !== a.savedAtUnix) return b.savedAtUnix - a.savedAtUnix;
    const depthA = a.relativePath.split('/').length;
    const depthB = b.relativePath.split('/').length;
    if (depthA !== depthB) return depthA - depthB;
    const isCanonA = a.fileName.toLowerCase() === DEFAULT_FOLDER_PROJECT_FILENAME ? 1 : 0;
    const isCanonB = b.fileName.toLowerCase() === DEFAULT_FOLDER_PROJECT_FILENAME ? 1 : 0;
    if (isCanonB !== isCanonA) return isCanonB - isCanonA;
    return a.relativePath.localeCompare(b.relativePath, 'ru', { numeric: true });
  });
  return sorted[0] || null;
}

/**
 * Finds document files in an opened project folder that are not currently attached to any section.
 */
export function findUnreferencedFolderFiles<
  T extends { file: File; relativePath: string },
>(sections: SectionItem[], folderFiles: T[]): T[] {
  const attachedPaths = new Set<string>();
  const attachedNames = new Set<string>();

  for (const sec of sections) {
    for (const src of sec.sources) {
      if (src.kind === 'file' || src.kind === 'missing_file') {
        const rel = normalizeRelativePath(src.relativePath || '').toLowerCase();
        if (rel) {
          attachedPaths.add(rel);
          const firstSlash = rel.indexOf('/');
          if (firstSlash >= 0) {
            attachedPaths.add(rel.slice(firstSlash + 1));
          }
        }
        if (src.fileName) {
          attachedNames.add(src.fileName.trim().toLowerCase());
        }
      }
    }
  }

  return folderFiles.filter((item) => {
    const rel = normalizeRelativePath(item.relativePath || item.file.name).toLowerCase();
    if (attachedPaths.has(rel)) return false;
    const firstSlash = rel.indexOf('/');
    const withoutRoot = firstSlash >= 0 ? rel.slice(firstSlash + 1) : rel;
    if (attachedPaths.has(withoutRoot)) return false;
    for (const ap of attachedPaths) {
      if (ap.endsWith(`/${rel}`) || rel.endsWith(`/${ap}`)) return false;
    }
    if (!rel.includes('/') && attachedNames.has(item.file.name.trim().toLowerCase())) {
      return false;
    }
    return true;
  });
}

export function serializeProjectConfig(
  settings: CompilerSettings,
  sections: SectionItem[],
  projectTitle = '',
  projectFolderName = '',
  projectTitleLocked = false,
  timestamps?: { createdAtUnix?: number; savedAtUnix?: number },
  locale: AppLocale = 'ru',
): ProjectConfigExport {
  const savedAtUnix =
    typeof timestamps?.savedAtUnix === 'number' && timestamps.savedAtUnix > 0
      ? Math.trunc(timestamps.savedAtUnix)
      : Date.now();
  const createdAtUnix =
    typeof timestamps?.createdAtUnix === 'number' && timestamps.createdAtUnix > 0
      ? Math.trunc(timestamps.createdAtUnix)
      : savedAtUnix;

  const cleanBaseDir = (settings.projectBaseDir || '').trim();
  const cleanMaskPhrases = normalizePiiMaskPhrases(settings.piiMaskPhrases);
  const serializedSettings: CompilerSettings = { ...settings };
  if (cleanMaskPhrases.length > 0) {
    serializedSettings.piiMaskPhrases = cleanMaskPhrases;
  } else {
    delete serializedSettings.piiMaskPhrases;
  }
  return {
    format: PROJECT_CONFIG_FORMAT,
    version: 6,
    locale,
    createdAtUnix,
    savedAtUnix,
    savedAtIso: new Date(savedAtUnix).toISOString(),
    projectTitle: projectTitle.trim() || getDefaultProjectTitle(locale),
    ...(projectTitleLocked ? { projectTitleLocked: true } : {}),
    ...(projectFolderName.trim() ? { projectFolderName: projectFolderName.trim() } : {}),
    ...(cleanBaseDir ? { projectBaseDir: cleanBaseDir } : {}),
    settings: serializedSettings,
    sections: sections.map((s) => ({
      ...(isChapterDivider(s) ? { sectionKind: 'chapter_divider' as const } : {}),
      title: s.title,
      ...(s.chapterSubtitle ? { chapterSubtitle: s.chapterSubtitle } : {}),
      ...(typeof s.includeChapterToc === 'boolean'
        ? { includeChapterToc: s.includeChapterToc }
        : {}),
      ...(s.pageOrientation && s.pageOrientation !== 'auto'
        ? { pageOrientation: s.pageOrientation }
        : {}),
      printTitleInBanner: s.printTitleInBanner,
      headerMode: s.headerMode,
      ...(s.bannerNote && s.bannerNote.trim() ? { bannerNote: s.bannerNote } : {}),
      showCloudPanel: s.showCloudPanel,
      cloudIntro: s.cloudIntro,
      cloudLinks: s.cloudLinks.map((l) => ({ label: l.label, url: l.url })),
      ...(s.excluded ? { excluded: true } : {}),
      ...(typeof s.containsPii === 'boolean' ? { containsPii: s.containsPii } : {}),
      sourcesMeta: s.sources.map((src) => ({
        kind: src.kind,
        fileName: src.fileName,
        ...(src.outlineTitle && src.outlineTitle.trim()
          ? { outlineTitle: src.outlineTitle.trim() }
          : {}),
        ...(src.relativePath ? { relativePath: normalizeRelativePath(src.relativePath) } : {}),
        ...(src.absolutePath && src.absolutePath.trim()
          ? { absolutePath: src.absolutePath.trim() }
          : {}),
        ...(typeof src.fileSizeBytes === 'number' && src.fileSizeBytes > 0
          ? { fileSizeBytes: src.fileSizeBytes }
          : {}),
        ...(typeof src.lastModified === 'number' && src.lastModified > 0
          ? { lastModified: src.lastModified }
          : {}),
        ...(src.handleId ? { handleId: src.handleId } : {}),
        fileType: src.fileType,
        mode: src.mode,
        ...(src.modeUserModified ? { modeUserModified: true } : {}),
        bwScan: src.bwScan,
        ...(src.bwScanUserModified ? { bwScanUserModified: true } : {}),
        pageRange: src.pageRange,
        inlineHeading: src.inlineHeading,
        inlineText: src.inlineText,
        ...(src.detectedOrientation ? { detectedOrientation: src.detectedOrientation } : {}),
        ...(src.pageOrientation && src.pageOrientation !== 'inherit'
          ? { pageOrientation: src.pageOrientation }
          : {}),
        ...(src.rotation && normalizePageRotation(src.rotation) !== 0
          ? { rotation: normalizePageRotation(src.rotation) }
          : {}),
        ...(src.excluded ? { excluded: true } : {}),
        ...(src.pdfDiagnostics ? { pdfDiagnostics: { ...src.pdfDiagnostics } } : {}),
        ...(src.redactions && src.redactions.length > 0
          ? { redactions: src.redactions.map((r) => ({ ...r })) }
          : {}),
        ...(src.kind === 'web_doc'
          ? {
              sourceUrl: src.sourceUrl || '',
              webExportFormat: src.webExportFormat || 'pdf',
              ...(src.webResolvedKind ? { webResolvedKind: src.webResolvedKind } : {}),
            }
          : {}),
      })),
    })),
  };
}

function normalizeImportedSourceEntry(
  rawEntry: unknown,
  allocateSrcId: () => number,
  locale: AppLocale = 'ru',
  isLegacySchema = true,
): { source: SourceItem; isMissingFile: boolean; defaultsApplied: number } | null {
  const isEn = locale === 'en';
  let defaultsApplied = 0;

  if (typeof rawEntry === 'string') {
    const trimmed = rawEntry.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) {
      return {
        source: {
          id: allocateSrcId(),
          kind: 'web_doc',
          file: null,
          fileHandle: null,
          fileName: isEn ? 'Web Document' : 'Веб-документ',
          fileSizeKB: 0,
          fileType: 'pdf',
          mode: 'vector',
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          sourceUrl: trimmed,
          webExportFormat: 'pdf',
          webFetchStatus: 'idle',
          webError: '',
          cache: createEmptyCache(),
        },
        isMissingFile: false,
        defaultsApplied: 1,
      };
    }
    const normRel = normalizeRelativePath(trimmed);
    const fileName = normRel.split('/').pop() || trimmed;
    const inferredType = detectFileType(fileName);
    const def = defaultModeForFile(inferredType, fileName, 0);
    return {
      source: {
        id: allocateSrcId(),
        kind: 'missing_file',
        file: null,
        fileHandle: null,
        fileName,
        relativePath: normRel || fileName,
        fileSizeKB: 0,
        fileType: inferredType,
        mode: def.mode,
        bwScan: def.bwScan,
        pageRange: '',
        inlineHeading: '',
        inlineText: '',
        cache: createEmptyCache(),
      },
      isMissingFile: true,
      defaultsApplied: 1,
    };
  }

  if (!isPlainObject(rawEntry)) return null;

  const rawKind = (readFirstString(rawEntry, ['kind', 'sourceKind', 'type']) || '')
    .trim()
    .toLowerCase();
  const rawInlineHeading = readFirstString(rawEntry, ['inlineHeading', 'heading']) || '';
  const rawInlineText = readFirstString(rawEntry, ['inlineText', 'text', 'content', 'body']) || '';
  const rawSourceUrl = (
    readFirstString(rawEntry, ['sourceUrl', 'url', 'href', 'link']) || ''
  ).trim();
  const rawRelPath = readFirstString(rawEntry, ['relativePath', 'path', 'filePath']) || '';
  const normRel = rawRelPath ? normalizeRelativePath(rawRelPath) : '';
  const explicitFileName = readFirstNonEmptyString(rawEntry, ['fileName', 'filename', 'name']);
  const rawOutlineTitle = readFirstNonEmptyString(rawEntry, [
    'outlineTitle',
    'bookmarkTitle',
    'displayTitle',
  ]);
  const derivedFileName = explicitFileName || (normRel ? normRel.split('/').pop() || '' : '');
  const detectedOrientation = normalizeDetectedOrientation(rawEntry.detectedOrientation);
  const sourcePageOrientation = normalizeSourceOrientation(
    rawEntry.pageOrientation ?? rawEntry.orientation,
  );
  const sourceRotation = normalizePageRotation(rawEntry.rotation);
  const rawSrcExcluded = parseBooleanLike(
    rawEntry.excluded ?? rawEntry.disabled ?? rawEntry.skip,
  );
  const rawSrcIncluded = parseBooleanLike(rawEntry.included ?? rawEntry.enabled);
  const sourceExcluded =
    rawSrcExcluded !== undefined ? rawSrcExcluded : rawSrcIncluded === false;
  const pdfDiagnostics = normalizePdfLayerDiagnostics(rawEntry.pdfDiagnostics);
  const redactions = normalizeRedactionList(rawEntry.redactions);

  const isInlineKind =
    rawKind === 'inline_text' ||
    rawKind === 'inline' ||
    rawKind === 'text' ||
    (!rawKind && Boolean(rawInlineText || rawInlineHeading) && !derivedFileName && !rawSourceUrl);

  if (isInlineKind) {
    const inlineLabel = isEn ? 'Inline text' : 'Встроенный текст';
    const modeInfo = normalizeProcessingMode(rawEntry.mode, 'inline_text', inlineLabel);
    if (modeInfo.defaulted) defaultsApplied += 1;
    return {
      source: {
        id: allocateSrcId(),
        kind: 'inline_text',
        file: null,
        fileHandle: null,
        fileName: inlineLabel,
        fileSizeKB: Math.max(1, Math.ceil(rawInlineText.length / 1024)),
        fileType: 'inline_text',
        mode: modeInfo.mode === 'compress_all' ? 'compress_all' : 'vector_text',
        bwScan: false,
        pageRange: '',
        inlineHeading: rawInlineHeading,
        inlineText: rawInlineText,
        ...(detectedOrientation ? { detectedOrientation } : {}),
        ...(sourcePageOrientation && sourcePageOrientation !== 'inherit'
          ? { pageOrientation: sourcePageOrientation }
          : {}),
        ...(sourceRotation !== 0 ? { rotation: sourceRotation } : {}),
        ...(sourceExcluded ? { excluded: true } : {}),
        cache: createEmptyCache(),
      },
      isMissingFile: false,
      defaultsApplied,
    };
  }

  const isWebKind =
    rawKind === 'web_doc' ||
    rawKind === 'web' ||
    rawKind === 'url' ||
    rawKind === 'google_doc' ||
    (!rawKind && Boolean(rawSourceUrl));

  if (isWebKind) {
    const webDefaultName = isEn ? 'Web Document' : 'Веб-документ';
    const webExportFormat = normalizeWebExportFormat(
      rawEntry.webExportFormat ?? rawEntry.exportFormat,
    );
    const webResolvedKind = normalizeWebResolvedKind(rawEntry.webResolvedKind);
    const inferredType =
      rawEntry.fileType !== undefined
        ? normalizeFileKind(rawEntry.fileType, derivedFileName || 'document.pdf')
        : webExportFormat === 'txt' || webExportFormat === 'html'
          ? 'text'
          : 'pdf';
    const modeInfo = normalizeProcessingMode(
      rawEntry.mode,
      inferredType,
      derivedFileName || webDefaultName,
    );
    if (modeInfo.defaulted) defaultsApplied += 1;
    const bwParsed = parseBooleanLike(rawEntry.bwScan ?? rawEntry.bw ?? rawEntry.grayscale);
    const modeUserModifiedParsed = parseBooleanLike(rawEntry.modeUserModified);
    const bwScanUserModifiedParsed = parseBooleanLike(rawEntry.bwScanUserModified);
    const modeUserModified =
      modeUserModifiedParsed !== undefined
        ? modeUserModifiedParsed
        : isLegacySchema
          ? !modeInfo.defaulted
          : false;
    const bwScanUserModified =
      bwScanUserModifiedParsed !== undefined
        ? bwScanUserModifiedParsed
        : isLegacySchema
          ? bwParsed !== undefined
          : false;
    return {
      source: {
        id: allocateSrcId(),
        kind: 'web_doc',
        file: null,
        fileHandle: null,
        fileName: derivedFileName || webDefaultName,
        ...(rawOutlineTitle ? { outlineTitle: rawOutlineTitle } : {}),
        fileSizeKB: 0,
        fileType: inferredType,
        mode: modeInfo.mode,
        modeUserModified,
        bwScan: bwParsed ?? false,
        bwScanUserModified,
        pageRange: (readFirstString(rawEntry, ['pageRange', 'pages']) || '').trim(),
        inlineHeading: '',
        inlineText: '',
        sourceUrl: rawSourceUrl,
        webExportFormat,
        ...(webResolvedKind ? { webResolvedKind } : {}),
        ...(detectedOrientation ? { detectedOrientation } : {}),
        ...(sourcePageOrientation && sourcePageOrientation !== 'inherit'
          ? { pageOrientation: sourcePageOrientation }
          : {}),
        ...(sourceRotation !== 0 ? { rotation: sourceRotation } : {}),
        ...(sourceExcluded ? { excluded: true } : {}),
        ...(pdfDiagnostics ? { pdfDiagnostics } : {}),
        ...(redactions.length > 0 ? { redactions } : {}),
        webFetchStatus: 'idle',
        webError: '',
        cache: createEmptyCache(),
      },
      isMissingFile: false,
      defaultsApplied,
    };
  }

  // File / missing_file slot (skip completely empty junk entries)
  if (!derivedFileName && !normRel && !rawKind) {
    return null;
  }

  const fileName = derivedFileName || (isEn ? 'Unattached_file.pdf' : 'Неприкреплённый файл.pdf');
  if (!derivedFileName) defaultsApplied += 1;

  const sizeBytesFromBytes = parsePositiveNumber(
    rawEntry.fileSizeBytes ?? rawEntry.sizeBytes ?? rawEntry.size,
  );
  const sizeKBFromField = parsePositiveNumber(rawEntry.fileSizeKB);
  const sizeBytes =
    sizeBytesFromBytes !== undefined
      ? Math.trunc(sizeBytesFromBytes)
      : sizeKBFromField !== undefined
        ? Math.trunc(sizeKBFromField * 1024)
        : undefined;

  const inferredType = normalizeFileKind(rawEntry.fileType, fileName);
  if (rawEntry.fileType === undefined) defaultsApplied += 1;

  const modeInfo = normalizeProcessingMode(rawEntry.mode, inferredType, fileName, sizeBytes);
  if (modeInfo.defaulted) defaultsApplied += 1;

  const bwParsed = parseBooleanLike(rawEntry.bwScan ?? rawEntry.bw ?? rawEntry.grayscale);
  const defaultBw = defaultModeForFile(inferredType, fileName, sizeBytes || 0).bwScan;
  if (bwParsed === undefined) defaultsApplied += 1;

  // Preserve explicitly saved mode & bwScan across folder relink so async PDF probing
  // never silently clobbers the user's saved choices (including legacy v1..v5 project files).
  const modeUserModifiedParsed = parseBooleanLike(rawEntry.modeUserModified);
  const bwScanUserModifiedParsed = parseBooleanLike(rawEntry.bwScanUserModified);
  const modeUserModified =
    modeUserModifiedParsed !== undefined
      ? modeUserModifiedParsed
      : isLegacySchema
        ? !modeInfo.defaulted
        : false;
  const bwScanUserModified =
    bwScanUserModifiedParsed !== undefined
      ? bwScanUserModifiedParsed
      : isLegacySchema
        ? bwParsed !== undefined
        : false;

  const lastModified = parseUnixMs(rawEntry.lastModified);
  const handleId = readFirstNonEmptyString(rawEntry, ['handleId']);
  const absolutePath = readFirstNonEmptyString(rawEntry, ['absolutePath', 'fullPath']);

  return {
    source: {
      id: allocateSrcId(),
      kind: 'missing_file',
      file: null,
      fileHandle: null,
      fileName,
      ...(rawOutlineTitle ? { outlineTitle: rawOutlineTitle } : {}),
      relativePath: normRel || fileName,
      ...(absolutePath ? { absolutePath } : {}),
      fileSizeBytes: sizeBytes,
      lastModified,
      handleId,
      fileSizeKB:
        sizeBytes !== undefined
          ? Math.max(1, Math.round(sizeBytes / 1024))
          : sizeKBFromField !== undefined
            ? Math.max(1, Math.round(sizeKBFromField))
            : 0,
      fileType: inferredType,
      mode: modeInfo.mode,
      modeUserModified,
      bwScan: bwParsed ?? defaultBw,
      bwScanUserModified,
      pageRange: (readFirstString(rawEntry, ['pageRange', 'pages']) || '').trim(),
      inlineHeading: '',
      inlineText: '',
      ...(detectedOrientation ? { detectedOrientation } : {}),
      ...(sourcePageOrientation && sourcePageOrientation !== 'inherit'
        ? { pageOrientation: sourcePageOrientation }
        : {}),
      ...(sourceRotation !== 0 ? { rotation: sourceRotation } : {}),
      ...(sourceExcluded ? { excluded: true } : {}),
      ...(pdfDiagnostics ? { pdfDiagnostics } : {}),
      ...(redactions.length > 0 ? { redactions } : {}),
      cache: createEmptyCache(),
    },
    isMissingFile: true,
    defaultsApplied,
  };
}

export function mergeImportedProjectConfig(
  rawText: string,
  existingSections: SectionItem[],
  allocateSecId: () => number,
  allocateSrcId: () => number,
  locale: AppLocale = 'ru',
): {
  projectTitle?: string;
  projectTitleLocked?: boolean;
  projectFolderName?: string;
  projectLocale?: AppLocale;
  createdAtUnix?: number;
  savedAtUnix?: number;
  sourceVersion: number | null;
  upgradedFromLegacy: boolean;
  defaultsAppliedCount: number;
  skippedEntriesCount: number;
  settings: CompilerSettings;
  settingsPatch: Partial<CompilerSettings>;
  sections: SectionItem[];
  missingSlotsCount: number;
} {
  const isEn = locale === 'en';
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonBom(rawText));
  } catch {
    throw new Error(
      isEn
        ? 'File is not valid JSON (syntax error).'
        : 'Файл не является корректным JSON (синтаксическая ошибка).',
    );
  }

  const { rootObj, sectionsRaw, isTopLevelArray } = unwrapProjectRoot(parsed);
  if (!rootObj && !isTopLevelArray) {
    throw new Error(
      isEn
        ? 'No Appeal Compiler project structure found in JSON.'
        : 'В JSON не найдена структура проекта Appeal Compiler.',
    );
  }

  const hasSettingsObj = Boolean(rootObj && isPlainObject(rootObj.settings));
  if (!isTopLevelArray && !sectionsRaw && !hasSettingsObj) {
    throw new Error(
      isEn
        ? 'No Appeal Compiler project structure found in JSON (missing sections and settings).'
        : 'В JSON не найдена структура проекта Appeal Compiler (отсутствуют разделы и настройки).',
    );
  }

  let defaultsAppliedCount = 0;
  let skippedEntriesCount = 0;

  const rawVersion = rootObj ? parsePositiveNumber(rootObj.version) : undefined;
  const sourceVersion = isTopLevelArray
    ? 1
    : rawVersion !== undefined
      ? Math.trunc(rawVersion)
      : null;
  const hasCurrentFormat = Boolean(
    rootObj && rootObj.format === PROJECT_CONFIG_FORMAT && sourceVersion !== null && sourceVersion >= 6,
  );
  const upgradedFromLegacy = !hasCurrentFormat;

  const projectLocale = rootObj ? normalizeAppLocale(rootObj.locale) : undefined;
  const projectTitle = rootObj
    ? readFirstNonEmptyString(rootObj, ['projectTitle', 'title', 'name', 'appealTitle'])
    : undefined;
  const projectTitleLocked = rootObj
    ? parseBooleanLike(rootObj.projectTitleLocked)
    : undefined;
  const projectFolderName = rootObj
    ? readFirstNonEmptyString(rootObj, ['projectFolderName', 'folderName', 'rootFolder'])
    : undefined;
  const createdAtUnix = rootObj
    ? (parseUnixMs(rootObj.createdAtUnix) ?? parseUnixMs(rootObj.createdAt))
    : undefined;
  const savedAtUnix = rootObj
    ? (parseUnixMs(rootObj.savedAtUnix) ??
      parseUnixMs(rootObj.savedAtIso) ??
      parseUnixMs(rootObj.savedAt) ??
      parseUnixMs(rootObj.updatedAt) ??
      parseUnixMs(rootObj.exportedAt) ??
      parseUnixMs(rootObj.timestamp))
    : undefined;

  // Normalize settings with safe range clamping and default fallbacks for any missing/invalid fields
  const settingsPatch: Partial<CompilerSettings> = {};
  const st = rootObj && isPlainObject(rootObj.settings) ? rootObj.settings : null;
  if (st) {
    const rawLimit = parsePositiveNumber(st.targetLimitKB ?? st.limitKB);
    if (rawLimit !== undefined) {
      settingsPatch.targetLimitKB = Math.max(100, Math.min(200000, Math.round(rawLimit)));
    } else {
      defaultsAppliedCount += 1;
    }

    const presetInfo = normalizePreset(st.preset, settingsPatch.targetLimitKB);
    settingsPatch.preset = presetInfo.preset;
    if (presetInfo.defaulted) defaultsAppliedCount += 1;

    const rawRes = parsePositiveNumber(st.resPx ?? st.targetWidth ?? st.resolution);
    if (rawRes !== undefined) {
      settingsPatch.resPx = Math.max(600, Math.min(3000, Math.round(rawRes)));
    } else {
      defaultsAppliedCount += 1;
    }

    const rawQual = parsePositiveNumber(st.jpegQual ?? st.jpegQuality ?? st.quality);
    if (rawQual !== undefined) {
      // Handle legacy/hand-edited percentage values like 48 -> 0.48
      const normalizedQual = rawQual > 1 && rawQual <= 100 ? rawQual / 100 : rawQual;
      settingsPatch.jpegQual = Number(Math.max(0.15, Math.min(0.95, normalizedQual)).toFixed(2));
    } else {
      defaultsAppliedCount += 1;
    }

    const pos = normalizePageNumberPos(st.pageNumberPos ?? st.pageNumbers);
    if (pos !== undefined) {
      settingsPatch.pageNumberPos = pos;
    } else {
      defaultsAppliedCount += 1;
    }

    const embed = parseBooleanLike(st.embedTemplateInPdf ?? st.embedTemplate);
    if (embed !== undefined) {
      settingsPatch.embedTemplateInPdf = embed;
    } else {
      defaultsAppliedCount += 1;
    }

    const savedCompileMode = normalizeCompileMode(st.compileMode);
    if (savedCompileMode !== undefined) {
      settingsPatch.compileMode = savedCompileMode;
    }

    const savedAutoFit = parseBooleanLike(st.autoFit);
    if (savedAutoFit !== undefined) {
      settingsPatch.autoFit = savedAutoFit;
    }

    const rawAudience = readFirstString(st, ['buildAudience', 'audience'])?.trim().toLowerCase();
    if (rawAudience === 'public_no_pii' || rawAudience === 'public' || rawAudience === 'supporters') {
      settingsPatch.buildAudience = 'public_no_pii';
    } else if (rawAudience === 'official' || rawAudience === 'full') {
      settingsPatch.buildAudience = 'official';
    }

    const savedPlaceholders = parseBooleanLike(st.insertPiiPlaceholders);
    if (savedPlaceholders !== undefined) {
      settingsPatch.insertPiiPlaceholders = savedPlaceholders;
    }

    const rawRedactionStyle = readFirstString(st, ['redactionStyle']);
    if (rawRedactionStyle) {
      settingsPatch.redactionStyle = normalizeRedactionStyle(rawRedactionStyle);
    }

    const savedBaseDir =
      readFirstString(st, ['projectBaseDir'])?.trim() ||
      (rootObj ? readFirstString(rootObj, ['projectBaseDir'])?.trim() : undefined);
    if (savedBaseDir) {
      settingsPatch.projectBaseDir = savedBaseDir;
    }

    const savedProxyUrl = readFirstString(st, ['webDocProxyUrl', 'corsProxyUrl'])?.trim();
    if (savedProxyUrl) {
      settingsPatch.webDocProxyUrl = savedProxyUrl;
    }

    const savedMaskPhrases = normalizePiiMaskPhrases(st.piiMaskPhrases);
    if (savedMaskPhrases.length > 0) {
      settingsPatch.piiMaskPhrases = savedMaskPhrases;
    }
  } else {
    defaultsAppliedCount += 1;
  }

  const resolvedSettings: CompilerSettings = {
    ...DEFAULT_SETTINGS,
    ...settingsPatch,
  };

  const savedSections = sectionsRaw ?? [];
  const nextSections = existingSections.map((s) => ({
    ...s,
    cloudLinks: [...s.cloudLinks],
    sources: [...s.sources],
  }));

  let missingSlotsCount = 0;

  for (let secIdx = 0; secIdx < savedSections.length; secIdx++) {
    const rawSaved = savedSections[secIdx];
    if (!isPlainObject(rawSaved)) {
      skippedEntriesCount += 1;
      continue;
    }

    const savedTitle = readFirstString(rawSaved, ['title', 'name', 'heading'])?.trim();
    const savedPrintTitle = parseBooleanLike(rawSaved.printTitleInBanner);
    const savedHeaderMode = normalizeBannerMode(rawSaved.headerMode ?? rawSaved.bannerMode);
    const savedBannerNote = readFirstString(rawSaved, ['bannerNote']);
    const savedOrientation = normalizePageOrientation(
      rawSaved.pageOrientation ?? rawSaved.orientation,
    );
    const savedShowCloud = parseBooleanLike(rawSaved.showCloudPanel);
    const savedCloudIntro = readFirstString(rawSaved, ['cloudIntro']);
    const cloudInfo = normalizeCloudLinks(
      rawSaved.cloudLinks ?? rawSaved.mirrors ?? rawSaved.links,
      locale,
    );
    const chapterSubtitle = readFirstString(rawSaved, ['chapterSubtitle', 'subtitle']);
    const includeChapterToc = parseBooleanLike(rawSaved.includeChapterToc);
    const rawSecExcluded = parseBooleanLike(
      rawSaved.excluded ?? rawSaved.disabled ?? rawSaved.skip,
    );
    const rawSecIncluded = parseBooleanLike(rawSaved.included ?? rawSaved.enabled);
    const savedExcluded =
      rawSecExcluded !== undefined
        ? rawSecExcluded
        : rawSecIncluded !== undefined
          ? !rawSecIncluded
          : undefined;
    const savedContainsPii = parseBooleanLike(
      rawSaved.containsPii ?? rawSaved.hasPii ?? rawSaved.piiOnly,
    );

    const match = savedTitle ? nextSections.find((s) => s.title === savedTitle) : undefined;
    if (match) {
      if (savedPrintTitle !== undefined) match.printTitleInBanner = savedPrintTitle;
      if (savedHeaderMode !== undefined) match.headerMode = savedHeaderMode;
      if (savedBannerNote !== undefined) {
        match.bannerNote = savedBannerNote.trim() ? savedBannerNote : undefined;
      }
      if (savedOrientation !== undefined) match.pageOrientation = savedOrientation;
      if (chapterSubtitle !== undefined) match.chapterSubtitle = chapterSubtitle;
      if (includeChapterToc !== undefined) match.includeChapterToc = includeChapterToc;
      if (savedExcluded !== undefined) match.excluded = savedExcluded || undefined;
      if (savedContainsPii !== undefined) match.containsPii = savedContainsPii;
      if (savedShowCloud !== undefined) {
        match.showCloudPanel = savedShowCloud;
      } else if (cloudInfo.hasActiveUrl) {
        match.showCloudPanel = true;
      }
      if (savedCloudIntro !== undefined) match.cloudIntro = savedCloudIntro;
      if (cloudInfo.wasProvided) {
        match.cloudLinks = cloudInfo.links;
      }
      continue;
    }

    // Extract sources from sourcesMeta OR legacy aliases (sources, files, items), or direct section-level fields
    const rawSourcesList = Array.isArray(rawSaved.sourcesMeta)
      ? rawSaved.sourcesMeta
      : Array.isArray(rawSaved.sources)
        ? rawSaved.sources
        : Array.isArray(rawSaved.files)
          ? rawSaved.files
          : Array.isArray(rawSaved.items)
            ? rawSaved.items
            : null;

    const restoredSources: SourceItem[] = [];
    if (rawSourcesList) {
      for (const sm of rawSourcesList) {
        const res = normalizeImportedSourceEntry(sm, allocateSrcId, locale, upgradedFromLegacy);
        if (!res) {
          skippedEntriesCount += 1;
          continue;
        }
        restoredSources.push(res.source);
        if (res.isMissingFile) missingSlotsCount += 1;
        defaultsAppliedCount += res.defaultsApplied;
      }
    } else if (
      readFirstNonEmptyString(rawSaved, ['fileName', 'filename', 'relativePath', 'sourceUrl', 'inlineText'])
    ) {
      // Recover direct single-source fields placed on a legacy section object
      const directRes = normalizeImportedSourceEntry(
        rawSaved,
        allocateSrcId,
        locale,
        upgradedFromLegacy,
      );
      if (directRes) {
        restoredSources.push(directRes.source);
        if (directRes.isMissingFile) missingSlotsCount += 1;
        defaultsAppliedCount += directRes.defaultsApplied;
      }
    }

    const rawSectionKind = (
      readFirstString(rawSaved, ['sectionKind', 'kind', 'type']) || ''
    )
      .trim()
      .toLowerCase();
    const restoredKind =
      rawSectionKind === 'chapter_divider' ||
      rawSectionKind === 'divider' ||
      rawSectionKind === 'chapter' ||
      parseBooleanLike(rawSaved.isChapterDivider) === true
        ? ('chapter_divider' as const)
        : undefined;

    const fallbackTitleFromFirstSource =
      restoredSources[0] && restoredSources[0].kind !== 'inline_text'
        ? restoredSources[0].fileName.replace(/\.[^.]+$/, '')
        : restoredSources[0]?.inlineHeading?.trim() || '';

    const finalTitle =
      savedTitle ||
      fallbackTitleFromFirstSource ||
      (restoredKind
        ? isEn
          ? `Chapter ${secIdx + 1}`
          : `Глава ${secIdx + 1}`
        : isEn
          ? `Section ${secIdx + 1}`
          : `Раздел ${secIdx + 1}`);
    if (!savedTitle) defaultsAppliedCount += 1;

    const isSigSheet = !restoredKind && isSignatureSheetName(finalTitle);

    if (savedHeaderMode === undefined) defaultsAppliedCount += 1;
    if (savedPrintTitle === undefined) defaultsAppliedCount += 1;
    if (savedShowCloud === undefined) defaultsAppliedCount += 1;
    if (cloudInfo.defaulted && !restoredKind) defaultsAppliedCount += 1;

    nextSections.push({
      id: allocateSecId(),
      ...(restoredKind ? { sectionKind: restoredKind } : {}),
      title: finalTitle,
      ...(chapterSubtitle !== undefined ? { chapterSubtitle } : {}),
      ...(includeChapterToc !== undefined
        ? { includeChapterToc }
        : restoredKind
          ? { includeChapterToc: true }
          : {}),
      ...(savedOrientation && savedOrientation !== 'auto'
        ? { pageOrientation: savedOrientation }
        : {}),
      printTitleInBanner:
        savedPrintTitle ?? (restoredKind ? false : isSigSheet || cloudInfo.hasActiveUrl),
      headerMode: savedHeaderMode ?? (restoredKind ? 'none' : 'top_banner'),
      ...(!restoredKind && savedBannerNote && savedBannerNote.trim()
        ? { bannerNote: savedBannerNote }
        : {}),
      showCloudPanel: restoredKind
        ? false
        : (savedShowCloud ?? (isSigSheet || cloudInfo.hasActiveUrl)),
      cloudIntro:
        savedCloudIntro !== undefined && savedCloudIntro.length > 0
          ? savedCloudIntro
          : getDefaultCloudIntro(locale),
      cloudLinks: restoredKind ? [] : cloudInfo.links,
      lastSectionKB: null,
      ...(savedExcluded ? { excluded: true } : {}),
      ...(savedContainsPii !== undefined ? { containsPii: savedContainsPii } : {}),
      sources: restoredKind ? [] : restoredSources,
    });
  }

  return {
    projectTitle,
    projectTitleLocked,
    projectFolderName,
    projectLocale,
    createdAtUnix,
    savedAtUnix,
    sourceVersion,
    upgradedFromLegacy,
    defaultsAppliedCount,
    skippedEntriesCount,
    settings: resolvedSettings,
    settingsPatch,
    sections: nextSections,
    missingSlotsCount,
  };
}

export function createDemoSections(
  allocateSecId: () => number,
  allocateSrcId: () => number,
  locale: AppLocale = 'ru',
): SectionItem[] {
  if (locale === 'en') {
    return [
      {
        id: allocateSecId(),
        title: 'Collective Civic Petition (Anonymized Sample, Rev. 2)',
        printTitleInBanner: false,
        headerMode: 'top_banner',
        showCloudPanel: false,
        cloudIntro: 'Public case repository and full-resolution source originals:',
        cloudLinks: [
          { label: 'Google Drive (primary mirror)', url: '' },
          { label: 'Secondary Cloud Mirror', url: '' },
        ],
        lastSectionKB: null,
        sources: [
          {
            id: allocateSrcId(),
            kind: 'inline_text',
            file: null,
            fileHandle: null,
            fileName: 'Inline text',
            fileSizeKB: 2,
            fileType: 'inline_text',
            mode: 'vector_text',
            bwScan: false,
            pageRange: '',
            inlineHeading: 'SAMPLE LEGISLATIVE & REGULATORY PROPOSAL (4-LEVEL EVIDENCE PACKAGE)',
            inlineText: [
              'To: Parliamentary Committee & Relevant Regulatory Authority',
              'Submission Type: Collective Legislative / Regulatory Proposal (Public Consultation Docket)',
              '',
              '1. Systemic Issue & Evidence Base (4 Levels of Proof).',
              'Based on official written replies from 12 municipal authorities and verified incident data, local agencies lack direct statutory powers to enforce operator safety compliance and transparent public reporting.',
              '',
              '2. Concrete Proposed Amendments:',
              '- Establish mandatory operator accountability, verifiable identification, and safety standards in primary legislation.',
              '- Introduce proportionate administrative penalties for systemic non-compliance.',
              '- Guarantee transparent citizen oversight with verifiable response deadlines.',
              '',
              '3. Operative Requests (Anti-Deflection Routing):',
              '1) Attach this proposal and its analytical appendices to the committee legislative docket.',
              '2) Do not re-route this submission back to municipal bodies whose lack of statutory authority is already documented in Appendix A.',
              '3) Issue a reasoned written response within the statutory review period.',
            ].join('\n'),
            cache: createEmptyCache(),
          },
        ],
      },
      {
        id: allocateSecId(),
        title: 'Appendix A. Verified Evidence Registry & Cloud Mirrors (Demo)',
        printTitleInBanner: true,
        headerMode: 'top_banner',
        showCloudPanel: true,
        cloudIntro:
          'Uncompressed full-resolution source materials for this appendix are available in redundant cloud mirrors:',
        cloudLinks: [
          {
            label: 'Google Drive (Primary Mirror)',
            url: 'https://drive.google.com/drive/folders/demo-archive-mirror',
          },
          {
            label: 'GitHub Releases (Immutable Archive)',
            url: 'https://github.com/example/civic-appeal-demo/releases',
          },
        ],
        lastSectionKB: null,
        sources: [
          {
            id: allocateSrcId(),
            kind: 'inline_text',
            file: null,
            fileHandle: null,
            fileName: 'Inline text',
            fileSizeKB: 1,
            fileType: 'inline_text',
            mode: 'vector_text',
            bwScan: false,
            pageRange: '',
            inlineHeading: 'Registry of Verified Statutes, Agency Replies, and Audit Records',
            inlineText: [
              '[A-1] Constitutional Right of Petition & Administrative Procedure Statute — guarantees timely reasoned written review.',
              '[A-2] Municipal & Regional Authority Replies (12 jurisdictions) — Level 2 evidence confirming the statutory enforcement gap.',
              '[A-3] Four-Level Evidence Methodology: Level 1 (Norm) -> Level 2 (Enforcement) -> Level 3 (Outcome) -> Level 4 (Causal Effect).',
              '',
              'Note: Compiling this section automatically stamps a clickable vector cloud-mirror banner on Page 1 and computes a SHA-256 checksum for the document inventory.',
            ].join('\n'),
            cache: createEmptyCache(),
          },
        ],
      },
    ];
  }

  return [
    {
      id: allocateSecId(),
      title: 'Коллективное обращение (обезличенный образец, Редакция 2)',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: 'Публичный репозиторий кейса и оригиналы документов:',
      cloudLinks: [
        { label: 'Яндекс.Диск (основной для госорганов РФ)', url: '' },
        { label: 'Google Диск (резерв)', url: '' },
      ],
      lastSectionKB: null,
      sources: [
        {
          id: allocateSrcId(),
          kind: 'inline_text',
          file: null,
          fileHandle: null,
          fileName: 'Встроенный текст',
          fileSizeKB: 2,
          fileType: 'inline_text',
          mode: 'vector_text',
          bwScan: false,
          pageRange: '',
          inlineHeading: 'ОБРАЗЕЦ ПРЕДЛОЖЕНИЯ В ГОСУДАРСТВЕННУЮ ДУМУ ФС РФ (ПО ФЗ № 59-ФЗ)',
          inlineText: [
            'В профильные комитеты Государственной Думы Федерального Собрания Российской Федерации',
            'Вид обращения: Предложение о внесении изменений в федеральное законодательство (ко II чтению законопроекта)',
            '',
            '1. Суть системной проблемы и доказательная база (4 уровня доказательств).',
            'На основе официальных ответов муниципальных органов и анализа правоприменительной практики в 12 крупнейших городах РФ подтверждено, что без прямых федеральных норм органы местного самоуправления лишены законных полномочий по контролю и санкциям.',
            '',
            '2. Конкретные законодательные предложения:',
            '— Закрепить обязательные технические требования и идентификацию прямым федеральным законом.',
            '— Ввести соразмерную административную ответственность юридических лиц в КоАП РФ.',
            '— Обеспечить прозрачную государственную систему фиксации обращений граждан с контрольным сроком ответа.',
            '',
            '3. Просительная часть (маршрутизация по ч. 6 ст. 8 ФЗ № 59-ФЗ):',
            '1) Приобщить настоящее предложение с аналитическими приложениями к материалам профильного комитета.',
            '2) В силу ч. 6 ст. 8 ФЗ № 59-ФЗ не направлять обращение на рассмотрение в орган, отсутствие полномочий которого документально подтверждено в Приложении.',
            '3) Направить письменный ответ по существу в установленный законом 30-дневный срок.',
          ].join('\n'),
          cache: createEmptyCache(),
        },
      ],
    },
    {
      id: allocateSecId(),
      title: 'Приложение А. Сводный реестр источников и облачные зеркала (демо)',
      printTitleInBanner: true,
      headerMode: 'top_banner',
      showCloudPanel: true,
      cloudIntro:
        'Оригиналы материалов данного раздела в полном несжатом разрешении доступны в облачных хранилищах:',
      cloudLinks: [
        {
          label: 'Яндекс.Диск (основной для РФ)',
          url: 'https://disk.yandex.ru/d/demo-archive-mirror',
        },
        {
          label: 'Google Диск (резерв)',
          url: 'https://drive.google.com/drive/folders/demo-archive-mirror',
        },
      ],
      lastSectionKB: null,
      sources: [
        {
          id: allocateSrcId(),
          kind: 'inline_text',
          file: null,
          fileHandle: null,
          fileName: 'Встроенный текст',
          fileSizeKB: 1,
          fileType: 'inline_text',
          mode: 'vector_text',
          bwScan: false,
          pageRange: '',
          inlineHeading: 'Реестр верифицированных нормативных актов и ответов ведомств',
          inlineText: [
            '[Ж-1] Конституция РФ (ст. 2, 17, 20, 33, 41, 46, 55) и ФЗ от 02.05.2006 № 59-ФЗ «О порядке рассмотрения обращений граждан РФ».',
            '[Ж-2] Постановление Правительства РФ от 25.08.2012 № 851 — Правила проведения общественного обсуждения проектов НПА (включение замечаний в Сводку предложений).',
            '[Ж-3] Методика оценки силы доказательств: Уровень 1 (Норма) → Уровень 2 (Применение) → Уровень 3 (Результат) → Уровень 4 (Причинный эффект).',
            '',
            'Примечание: при компиляции данного раздела в PDF на 1-й странице автоматически формируется верхняя плашка с кликабельными ссылками на оба облачных зеркала и контрольной суммой SHA-256 в текстовой описи.',
          ].join('\n'),
          cache: createEmptyCache(),
        },
      ],
    },
  ];
}

const MAIN_APPEAL_TITLE_RE =
  /(?:^|[\s«"'(\[№\d._-])(?:обращени[а-яё]*|заявлени[а-яё]*|жалоб[а-яё]*|ходатайств[а-яё]*|исков[а-яё]*|петици[а-яё]*|сопроводительно[а-яё]*[\s_-]+письм[а-яё]*)|\b(?:(?:main|collective|civic|formal)\s+)?(?:appeal|petition|complaint|motion|submission)\b/i;

function isSignatureSheetSection(sec: SectionItem): boolean {
  if (isSignatureSheetName(sec.title)) return true;
  if (sec.sources.length === 0) return false;
  return sec.sources.every((src) =>
    isSignatureSheetName(src.fileName || src.relativePath || ''),
  );
}

function isAppendixSection(sec: SectionItem): boolean {
  return parseAppendixOrderKey(sec.title) !== null || isAppendixFolderName(sec.title);
}

function isExplicitMainAppealTitle(title: string): boolean {
  const trimmed = String(title || '').trim();
  if (!trimmed) return false;
  return MAIN_APPEAL_TITLE_RE.test(trimmed);
}

/**
 * Classifies a section into a semantic visual category for left-navigation color coding.
 * Priority: chapter_divider > signature_sheet > appendix > main_appeal > document.
 */
export function classifySectionVisualCategory(
  section: SectionItem,
  allSections: SectionItem[] = [],
  index = -1,
): SectionVisualCategory {
  if (isChapterDivider(section)) return 'chapter_divider';
  if (isSignatureSheetSection(section)) return 'signature_sheet';
  if (isAppendixSection(section)) return 'appendix';
  if (isExplicitMainAppealTitle(section.title)) return 'main_appeal';

  // Fallback: if no section in the project explicitly claims main_appeal by title,
  // treat the first non-divider, non-signature-sheet, non-appendix, non-placeholder section
  // as the primary appeal document.
  const trimmed = section.title.trim();
  if (
    trimmed &&
    !PLACEHOLDER_SECTION_TITLES.has(trimmed.toLowerCase()) &&
    allSections.length > 0
  ) {
    const hasExplicitAppealElsewhere = allSections.some(
      (candidate) =>
        !isChapterDivider(candidate) &&
        !isSignatureSheetSection(candidate) &&
        !isAppendixSection(candidate) &&
        isExplicitMainAppealTitle(candidate.title),
    );
    if (!hasExplicitAppealElsewhere) {
      const firstPrimaryIdx = allSections.findIndex((candidate) => {
        if (isChapterDivider(candidate)) return false;
        if (isSignatureSheetSection(candidate)) return false;
        if (isAppendixSection(candidate)) return false;
        const candidateTitle = candidate.title.trim();
        return Boolean(
          candidateTitle && !PLACEHOLDER_SECTION_TITLES.has(candidateTitle.toLowerCase()),
        );
      });
      const resolvedIdx =
        index >= 0 ? index : allSections.findIndex((candidate) => candidate.id === section.id);
      if (firstPrimaryIdx !== -1 && resolvedIdx === firstPrimaryIdx) {
        return 'main_appeal';
      }
    }
  }

  return 'document';
}

export function getSectionCategoryLabel(
  category: SectionVisualCategory,
  locale: AppLocale = 'ru',
): string {
  if (locale === 'en') {
    switch (category) {
      case 'main_appeal':
        return 'Main Appeal';
      case 'appendix':
        return 'Appendix';
      case 'signature_sheet':
        return 'Signature Sheet';
      case 'chapter_divider':
        return 'Chapter Divider';
      case 'document':
        return 'Document';
    }
  }
  switch (category) {
    case 'main_appeal':
      return 'Обращение';
    case 'appendix':
      return 'Приложение';
    case 'signature_sheet':
      return 'Подписной лист';
    case 'chapter_divider':
      return 'Глава';
    case 'document':
      return 'Документ';
  }
}

/**
 * Returns a provider-specific URL placeholder matching the cloud mirror label
 * (e.g. Yandex Disk vs Google Drive vs Mail.ru Cloud vs GitHub/GitVerse/GitLab).
 */
export function getCloudMirrorUrlPlaceholder(label: string, locale: AppLocale = 'ru'): string {
  const normalized = String(label || '').trim().toLowerCase();
  if (/яндекс|yandex/.test(normalized)) {
    return 'https://disk.yandex.ru/d/...';
  }
  if (/google|гугл/.test(normalized)) {
    return 'https://drive.google.com/drive/folders/...';
  }
  if (/mail\.ru|облако\s*mail|облако\s*мэйл/.test(normalized)) {
    return 'https://cloud.mail.ru/public/...';
  }
  if (/github/.test(normalized)) {
    return 'https://github.com/org/repo/releases';
  }
  if (/gitverse/.test(normalized)) {
    return 'https://gitverse.ru/org/repo/releases';
  }
  if (/gitlab/.test(normalized)) {
    return 'https://gitlab.com/org/repo/-/releases';
  }
  if (/archive\.org|internet\s*archive/.test(normalized)) {
    return 'https://archive.org/details/...';
  }
  return locale === 'en' ? 'https://example.org/archive/...' : 'https://.../ссылка-на-архив';
}

function formatAppendixOrderKeyLabel(key: AppendixOrderKey): string {
  const base =
    key.scheme === 'cyrillic'
      ? RUSSIAN_ALPHABET[key.major] || ''
      : key.scheme === 'latin'
        ? LATIN_ALPHABET[key.major] || ''
        : String(key.major);
  if (!base) return '';
  if (key.subNumber > 0) return `${base}.${key.subNumber}`;
  if (key.subLetter) return `${base}${key.subLetter}`;
  return base;
}

function estimateSectionSheetCount(sec: SectionItem): number {
  let total = 0;
  let activeCount = 0;
  const includedSources = sec.sources.filter((src) => !src.excluded);
  for (const src of includedSources) {
    if (src.kind === 'missing_file') continue;
    activeCount += 1;
    if (src.fileType === 'pdf') {
      const pdfJsDoc = src.cache.pdfJsDoc as { numPages?: number } | undefined;
      const pdfPages = pdfJsDoc?.numPages || src.pdfDiagnostics?.pageCount || 1;
      const selected = src.pageRange.trim() ? parsePageRange(src.pageRange, pdfPages).length : pdfPages;
      total += Math.max(1, selected);
    } else {
      total += 1;
    }
  }
  if (activeCount === 0 && includedSources.length > 0) {
    return includedSources.reduce((sum, src) => {
      if (src.pdfDiagnostics?.pageCount) return sum + src.pdfDiagnostics.pageCount;
      return sum + 1;
    }, 0);
  }
  return total;
}

function getDossierAudiencePhrase(presetId: string, locale: AppLocale): string {
  const isEn = locale === 'en';
  if (presetId === '1945' || presetId === '2035') {
    return isEn
      ? 'for parliamentary committee review'
      : 'для работы профильных комитетов ГД РФ';
  }
  if (presetId === '4850' || presetId === '5000') {
    return isEn
      ? 'for ministry and agency review'
      : 'для работы профильных ведомств и комиссий';
  }
  return isEn
    ? 'for reviewing authorities and regulatory bodies'
    : 'для работы профильных ведомств и органов власти';
}

/**
 * Generates a ready-to-edit Page-1 Legal Dossier Header banner text from the current
 * package structure and selected portal preset (bilingual RU / EN).
 */
export function buildDossierHeaderFromSections(
  sections: SectionItem[],
  targetSectionId: number | null,
  presetId = '1945',
  locale: AppLocale = 'ru',
): string {
  const isEn = locale === 'en';
  const docSections = sections.filter((s) => !isChapterDivider(s));
  const targetSec =
    (targetSectionId !== null ? docSections.find((s) => s.id === targetSectionId) : undefined) ||
    docSections.find((s) => !s.excluded) ||
    docSections[0];

  const rawTitle = (targetSec?.title || '').trim();
  const audiencePhrase = getDossierAudiencePhrase(presetId, locale);

  const isCollective = /коллективн|\bcollective\b/i.test(rawTitle);
  const isGenericTitle =
    !rawTitle || /^(раздел\s*\d*|section\s*\d*|текстовый раздел|text section)$/i.test(rawTitle);
  const trimmedTitle = rawTitle.length > 90 ? `${rawTitle.slice(0, 87).trimEnd()}...` : rawTitle;

  const appealPhrase = isEn
    ? isCollective
      ? 'the Collective Petition'
      : isGenericTitle
        ? 'the Petition'
        : `the petition "${trimmedTitle}"`
    : isCollective
      ? 'Коллективного обращения'
      : isGenericTitle
        ? 'обращения'
        : `обращения «${trimmedTitle}»`;

  const otherDocs = docSections.filter(
    (s) =>
      (!targetSec || s.id !== targetSec.id) &&
      !s.excluded &&
      (s.sources.length === 0 || s.sources.some((src) => !src.excluded)),
  );

  // Detect signature sheet sections
  const sigSections = otherDocs.filter(
    (s) =>
      isSignatureSheetName(s.title) ||
      s.sources.some((src) => !src.excluded && isSignatureSheetName(src.fileName)),
  );
  const sigIds = new Set(sigSections.map((s) => s.id));
  const sigSheetsTotal = sigSections.reduce((sum, s) => sum + estimateSectionSheetCount(s), 0);

  // Detect appendix sections and compute exact range (e.g. А–З, 1–5, A–H)
  const nonSigOtherDocs = otherDocs.filter((s) => !sigIds.has(s.id));
  const keyedAppendices: Array<{ sec: SectionItem; key: AppendixOrderKey; label: string }> = [];
  for (const s of nonSigOtherDocs) {
    const key = parseAppendixOrderKey(s.title);
    if (key) {
      const label = formatAppendixOrderKeyLabel(key);
      if (label) keyedAppendices.push({ sec: s, key, label });
    }
  }

  let appendixPhrase = '';
  let appendixIsSingular = false;
  if (keyedAppendices.length === 1) {
    appendixIsSingular = true;
    appendixPhrase = isEn
      ? `Appendix ${keyedAppendices[0].label}`
      : `Приложение ${keyedAppendices[0].label}`;
  } else if (keyedAppendices.length >= 2) {
    const schemes = new Set(keyedAppendices.map((a) => a.key.scheme));
    if (schemes.size === 1) {
      const sorted = [...keyedAppendices].sort(
        (a, b) => compareAppendixOrderKeys(a.key, b.key) ?? 0,
      );
      const uniqueLabels = Array.from(new Set(sorted.map((a) => a.label)));
      if (uniqueLabels.length === 1) {
        appendixIsSingular = true;
        appendixPhrase = isEn
          ? `Appendix ${uniqueLabels[0]}`
          : `Приложение ${uniqueLabels[0]}`;
      } else if (uniqueLabels.length === 2) {
        appendixPhrase = isEn
          ? `Appendices ${uniqueLabels[0]}–${uniqueLabels[1]}`
          : `Приложения ${uniqueLabels[0]}–${uniqueLabels[1]}`;
      } else {
        appendixPhrase = isEn
          ? `Appendices ${uniqueLabels[0]}–${uniqueLabels[uniqueLabels.length - 1]}`
          : `Приложения ${uniqueLabels[0]}–${uniqueLabels[uniqueLabels.length - 1]}`;
      }
    } else {
      const uniqueLabels = Array.from(new Set(keyedAppendices.map((a) => a.label)));
      appendixPhrase = isEn
        ? `Appendices ${uniqueLabels.join(', ')}`
        : `Приложения ${uniqueLabels.join(', ')}`;
    }
  } else if (nonSigOtherDocs.length > 0) {
    appendixIsSingular = nonSigOtherDocs.length === 1;
    appendixPhrase = isEn
      ? nonSigOtherDocs.length === 1
        ? 'Appendix (1 section)'
        : `Appendices (${nonSigOtherDocs.length} sections)`
      : nonSigOtherDocs.length === 1
        ? 'Приложение (1 разд.)'
        : `Приложения (${nonSigOtherDocs.length} разд.)`;
  }

  const parts: string[] = [];
  parts.push(
    isEn
      ? `1) Full formatted edition of ${appealPhrase} (with structured tables and citations ${audiencePhrase}, identical to the online submission text)`
      : `1) Полная форматированная редакция ${appealPhrase} (с таблично-ссылочной разметкой ${audiencePhrase}, идентичная тексту обращения в электронной анкете)`,
  );

  if (sigSections.length > 0) {
    const num = parts.length + 1;
    parts.push(
      isEn
        ? `${num}) Certified citizen signature sheets (${sigSheetsTotal > 0 ? `${sigSheetsTotal} ${sigSheetsTotal === 1 ? 'p.' : 'pp.'}, ` : ''}[N] signatures)`
        : `${num}) Удостоверенные подписные листы граждан (${sigSheetsTotal > 0 ? `на ${sigSheetsTotal} л., ` : ''}[N] подписей)`,
    );
  }

  if (appendixPhrase) {
    const num = parts.length + 1;
    parts.push(
      isEn
        ? `${num}) Analytical and evidentiary ${appendixPhrase}`
        : `${num}) ${appendixIsSingular ? 'Аналитическое и доказательственное' : 'Аналитические и доказательственные'} ${appendixPhrase}`,
    );
  }

  const headerLine = isEn
    ? 'DOCUMENTARY & ANALYTICAL DOSSIER SUPPORTING THE PETITION:'
    : 'ДОКУМЕНТАЛЬНО-АНАЛИТИЧЕСКОЕ ДОСЬЕ К ОБРАЩЕНИЮ (в порядке ч. 2 ст. 7 ФЗ № 59-ФЗ):';

  return `${headerLine}\n${parts.join('; ')}.`;
}



