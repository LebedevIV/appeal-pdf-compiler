/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type {
  CompilerSettings,
  ProcessingMode,
  SectionItem,
} from '../types/compiler';
import {
  buildDossierHeaderFromSections,
  compareAppendixOrderKeys,
  isSignatureSheetName,
  parseAppendixOrderKey,
  scanPrivacyRisks,
} from './compilerLogic';
import { buildPreflightReport, type PreflightReport } from './preflightCheck';
import { loadPortalPresets } from './portalPresets';

export const MAX_AGENT_UPLOAD_FILE_BYTES = 50 * 1024 * 1024; // 50 MB hard cap per injected file

export interface AgentFileUploadInput {
  fileName: string;
  mimeType?: string;
  /** Raw base64 string OR full `data:<mime>;base64,...` data URL. */
  base64?: string;
  /** Plain UTF-8 text or HTML content (for .html, .txt, .md, .csv files). */
  textContent?: string;
  /** Optional target section ID to append into instead of creating a new section. */
  sectionId?: number;
  /** Optional custom section title when creating a new section. */
  sectionTitle?: string;
  /** Optional processing mode override. */
  mode?: ProcessingMode;
  /** Optional 1-bit B&W Flate flag. */
  bwScan?: boolean;
  /** Optional PDF bookmark subtitle override. */
  outlineTitle?: string;
}

export interface DecodedAgentFile {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export function inferMimeTypeFromFileName(fileName: string): string {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html;charset=utf-8';
  if (lower.endsWith('.md')) return 'text/markdown;charset=utf-8';
  if (lower.endsWith('.txt')) return 'text/plain;charset=utf-8';
  return 'application/octet-stream';
}

function decodeBase64ToBytes(rawBase64: string): Uint8Array<ArrayBuffer> {
  const clean = rawBase64.replace(/\s+/g, '');
  if (!clean) return new Uint8Array(new ArrayBuffer(0));
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(clean, 'base64');
    const out = new Uint8Array(new ArrayBuffer(buf.byteLength));
    out.set(buf);
    return out;
  }
  const binary = atob(clean);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Pure, DOM-free decoder turning an AI agent's file payload (base64, data URL, or UTF-8 text)
 * into clean binary bytes + sanitized filename + MIME type.
 */
export function decodeAgentFileUpload(
  input: AgentFileUploadInput,
): { ok: true; file: DecodedAgentFile } | { ok: false; error: string } {
  const rawName = typeof input.fileName === 'string' ? input.fileName.trim() : '';
  const safeName = rawName.replace(/[\\/]+/g, '_').replace(/^\.+/, '').trim();
  if (!safeName) {
    return { ok: false, error: 'Missing or invalid fileName.' };
  }

  let mimeType =
    typeof input.mimeType === 'string' && input.mimeType.trim()
      ? input.mimeType.trim()
      : inferMimeTypeFromFileName(safeName);

  let bytes: Uint8Array<ArrayBuffer>;
  if (typeof input.base64 === 'string' && input.base64.trim().length > 0) {
    let b64Body = input.base64.trim();
    const dataUrlMatch = /^data:([^;,]+)?(?:;charset=[^;,]+)?;base64,([\s\S]*)$/i.exec(b64Body);
    if (dataUrlMatch) {
      if (dataUrlMatch[1] && !input.mimeType) {
        mimeType = dataUrlMatch[1].trim();
      }
      b64Body = dataUrlMatch[2];
    }
    try {
      bytes = decodeBase64ToBytes(b64Body);
    } catch {
      return { ok: false, error: `Invalid base64 payload for "${safeName}".` };
    }
  } else if (typeof input.textContent === 'string') {
    const encoded = new TextEncoder().encode(input.textContent);
    bytes = new Uint8Array(new ArrayBuffer(encoded.byteLength));
    bytes.set(encoded);
  } else {
    return {
      ok: false,
      error: `File "${safeName}" must provide either "base64" or "textContent".`,
    };
  }

  if (bytes.byteLength === 0) {
    return { ok: false, error: `File "${safeName}" is empty (0 bytes).` };
  }
  if (bytes.byteLength > MAX_AGENT_UPLOAD_FILE_BYTES) {
    return {
      ok: false,
      error: `File "${safeName}" exceeds the 50 MB per-file safety limit.`,
    };
  }

  return {
    ok: true,
    file: { fileName: safeName, mimeType, bytes },
  };
}

export interface AutoAssembleDossierOptions {
  projectTitle?: string;
  preset?: string;
  targetLimitKB?: number;
  sortOrder?: boolean;
  optimizeCompression?: boolean;
  flagSignatureSheetsPii?: boolean;
  applyDossierHeader?: boolean;
  enableAutoFit?: boolean;
}

export interface AutoAssembleDossierPlan {
  sections: SectionItem[];
  settingsPatch: Partial<CompilerSettings>;
  appliedChanges: string[];
  preflight: PreflightReport;
  privacyRisksCount: number;
  piiSectionsCount: number;
  missingFilesCount: number;
  readyToCompile: boolean;
  nextStepHint: string;
}

function isLikelyMainPetitionTitle(title: string): boolean {
  const low = title.trim().toLowerCase();
  if (!low) return false;
  if (/^(приложение|прил\.|appendix|annex|exhibit)\b/i.test(low)) return false;
  return (
    /(обращени|заявлени|жалоб|петици|ходатайств|основн|иск\b|petition|appeal|complaint|cover\s*letter|main\s*text|brief)/i.test(
      low,
    ) || /^0?1[\s._-]/.test(low)
  );
}

const PRESET_ALIASES: Record<string, string> = {
  duma_2mb_safe: '1945',
  duma_2mb: '1945',
  duma_2mib: '2035',
  ministry_5mb: '4850',
  foiv_5mb: '4850',
  pos_5mb: 'ru_pos_5mb',
  regulatory_10mb: '9700',
};

function resolvePortalPreset(rawPreset: string, locale: AppLocale) {
  const key = rawPreset.trim().toLowerCase();
  const normalizedId = PRESET_ALIASES[key] ?? rawPreset.trim();
  const presets = loadPortalPresets(locale);
  return presets.find((p) => p.id.toLowerCase() === normalizedId.toLowerCase()) ?? null;
}

/**
 * Pure deterministic dossier organizer that structures loaded sections into a portal-ready
 * appeal package: natural petition-first + appendix ordering, automatic PII & 1-bit B&W
 * detection for signature sheets, Smart Compress for heavy PDFs, optional Page-1 Dossier Header,
 * and a full Pre-Flight + Privacy readiness audit — leaving final review & Compile to the user.
 */
export function buildAutoAssembledDossier(params: {
  sections: SectionItem[];
  settings: CompilerSettings;
  options?: AutoAssembleDossierOptions;
  locale?: AppLocale;
}): AutoAssembleDossierPlan {
  const { settings, options = {}, locale = 'en' } = params;
  const isEn = locale === 'en';
  const appliedChanges: string[] = [];

  const shouldSort = options.sortOrder !== false;
  const shouldOptimize = options.optimizeCompression !== false;
  const shouldFlagPii = options.flagSignatureSheetsPii !== false;
  const shouldApplyDossierHeader = options.applyDossierHeader !== false;
  const shouldEnableAutoFit = options.enableAutoFit !== false;

  const settingsPatch: Partial<CompilerSettings> = {};
  if (typeof options.preset === 'string' && options.preset.trim()) {
    const presetObj = resolvePortalPreset(options.preset, locale);
    if (presetObj) {
      settingsPatch.preset = presetObj.id;
      settingsPatch.targetLimitKB = presetObj.limitKB;
      appliedChanges.push(
        isEn
          ? `Applied portal preset "${presetObj.shortLabel}" (${presetObj.limitKB} KB)`
          : `Применён пресет приёмной «${presetObj.shortLabel}» (${presetObj.limitKB} КБ)`,
      );
    }
  }
  if (typeof options.targetLimitKB === 'number' && Number.isFinite(options.targetLimitKB)) {
    const clamped = Math.round(Math.min(102400, Math.max(150, options.targetLimitKB)));
    settingsPatch.targetLimitKB = clamped;
    appliedChanges.push(
      isEn ? `Set portal limit to ${clamped} KB` : `Установлен лимит приёмной ${clamped} КБ`,
    );
  }
  if (shouldEnableAutoFit && !settings.autoFit) {
    settingsPatch.autoFit = true;
    appliedChanges.push(
      isEn ? 'Enabled automatic size-limit Auto-Fit' : 'Включён автоподгон под лимит приёмной',
    );
  }

  const effectiveSettings: CompilerSettings = { ...settings, ...settingsPatch };

  // Clone sections shallowly while preserving live File/Handle/cache references
  let nextSections: SectionItem[] = params.sections.map((sec) => ({
    ...sec,
    sources: sec.sources.map((src) => ({ ...src })),
  }));

  // 1. Optimize per-section & per-source compression and PII flags
  let piiTaggedCount = 0;
  let bwEnabledCount = 0;
  let smartPdfCount = 0;

  nextSections = nextSections.map((sec) => {
    if (sec.sectionKind === 'chapter_divider') return sec;
    const sectionSigHint =
      isSignatureSheetName(sec.title) ||
      sec.sources.some((src) => isSignatureSheetName(src.fileName));

    let containsPii = Boolean(sec.containsPii);
    if (shouldFlagPii && sectionSigHint && !containsPii) {
      containsPii = true;
      piiTaggedCount += 1;
    }

    const updatedSources = sec.sources.map((src) => {
      if (!shouldOptimize || src.excluded) return src;
      const isSigFile = sectionSigHint || isSignatureSheetName(src.fileName);

      // Signature sheets or scan-heuristic hits -> 1-bit B&W Flate
      if (
        (isSigFile || src.scanSuggestion?.isLikelyDocumentScan) &&
        (src.fileType === 'image' || src.fileType === 'pdf') &&
        !src.bwScanUserModified &&
        !src.bwScan
      ) {
        bwEnabledCount += 1;
        return {
          ...src,
          bwScan: true,
          mode:
            src.fileType === 'pdf' && (src.mode === 'vector' || src.mode === 'smart_images')
              ? ('compress_all' as ProcessingMode)
              : src.mode,
        };
      }

      // Heavy PDFs (>= 400 KB) that are not signature sheets -> Smart Compress (vector text + compressed photos)
      if (
        src.fileType === 'pdf' &&
        !isSigFile &&
        src.fileSizeKB >= 400 &&
        !src.modeUserModified &&
        src.mode === 'vector'
      ) {
        smartPdfCount += 1;
        return {
          ...src,
          mode: 'smart_images' as ProcessingMode,
        };
      }

      return src;
    });

    return {
      ...sec,
      containsPii,
      sources: updatedSources,
    };
  });

  if (piiTaggedCount > 0) {
    appliedChanges.push(
      isEn
        ? `Marked ${piiTaggedCount} signature/PII section(s) for Public No-PII protection`
        : `Помечено разделов с ПДн/подписями: ${piiTaggedCount} (защита для публичной сборки)`,
    );
  }
  if (bwEnabledCount > 0) {
    appliedChanges.push(
      isEn
        ? `Enabled 1-bit B&W Flate scan mode on ${bwEnabledCount} document/signature scan(s)`
        : `Включён режим Ч/Б 1-бит Flate для сканов/подписей (${bwEnabledCount} файл.)`,
    );
  }
  if (smartPdfCount > 0) {
    appliedChanges.push(
      isEn
        ? `Enabled Smart Compress (vector text + compressed photos) on ${smartPdfCount} heavy PDF(s)`
        : `Включено «Умное сжатие» (векторный текст + сжатие фото) для ${smartPdfCount} тяжёлых PDF`,
    );
  }

  // 2. Sort sections naturally: main petition first, then numbered/lettered appendices, then others, then signature sheets
  const hasDividers = nextSections.some((s) => s.sectionKind === 'chapter_divider');
  if (shouldSort && nextSections.length > 1 && !hasDividers) {
    const beforeOrder = nextSections.map((s) => s.id).join(',');
    const indexed = nextSections.map((sec, origIdx) => {
      const appKey = parseAppendixOrderKey(sec.title);
      const isMain = isLikelyMainPetitionTitle(sec.title);
      const isSig = Boolean(sec.containsPii) && isSignatureSheetName(sec.title);
      // Rank: 0 = Main petition, 1 = Numbered/lettered appendices, 2 = Other regular docs, 3 = Signature sheets at end (unless numbered)
      let rank = 2;
      if (isMain && !appKey) rank = 0;
      else if (appKey) rank = 1;
      else if (isSig) rank = 3;
      return { sec, origIdx, rank, appKey };
    });

    indexed.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.appKey && b.appKey) {
        const cmp = compareAppendixOrderKeys(a.appKey, b.appKey);
        if (cmp !== null && cmp !== 0) return cmp;
      }
      return a.origIdx - b.origIdx;
    });

    const sorted = indexed.map((item) => item.sec);
    if (sorted.map((s) => s.id).join(',') !== beforeOrder) {
      nextSections = sorted;
      appliedChanges.push(
        isEn
          ? 'Sorted sections into logical petition-first + appendix ordinal order'
          : 'Разделы отсортированы: основное обращение в начале, приложения по порядку',
      );
    }
  }

  // 3. Auto-fill Page-1 Dossier Header Frame on the first active document section (when 2+ active sections exist)
  const activeDocs = nextSections.filter(
    (s) => s.sectionKind !== 'chapter_divider' && !s.excluded && s.sources.length > 0,
  );
  if (shouldApplyDossierHeader && activeDocs.length >= 2) {
    const firstDoc = activeDocs[0];
    if (!firstDoc.bannerNote || !firstDoc.bannerNote.trim()) {
      const note = buildDossierHeaderFromSections(
        nextSections,
        firstDoc.id,
        effectiveSettings.preset,
        locale,
      );
      if (note.trim()) {
        nextSections = nextSections.map((s) =>
          s.id === firstDoc.id
            ? {
                ...s,
                bannerNote: note,
                headerMode: s.headerMode === 'none' ? 'top_banner' : s.headerMode,
              }
            : s,
        );
        appliedChanges.push(
          isEn
            ? `Added Page-1 Dossier Header Frame to "${firstDoc.title}"`
            : `Заполнена титульная рамка досье (стр. 1) в разделе «${firstDoc.title}»`,
        );
      }
    }
  }

  // 4. Pre-flight readiness & privacy audit
  const preflight = buildPreflightReport({
    sections: nextSections,
    settings: effectiveSettings,
    compilation: null,
    isCompilationStale: false,
    locale,
  });
  const privacyRisks = scanPrivacyRisks(nextSections, locale);
  const piiSectionsCount = nextSections.filter((s) => Boolean(s.containsPii)).length;
  const missingFilesCount = nextSections.reduce(
    (acc, sec) => acc + sec.sources.filter((src) => src.kind === 'missing_file' && !src.excluded).length,
    0,
  );
  const readyToCompile = activeDocs.length > 0 && preflight.blockerCount === 0;

  const nextStepHint = readyToCompile
    ? isEn
      ? `Dossier structure (${activeDocs.length} section(s)) is organized and passed pre-flight checks. Review the order/titles and click "Compile PDF".`
      : `Структура обращения (${activeDocs.length} разд.) собрана и прошла предполётную проверку. Проверьте порядок и заголовки, затем нажмите «Скомпилировать PDF».`
    : isEn
      ? 'Dossier requires attention before compiling (attach missing files or add at least one active document).'
      : 'Перед компиляцией устраните замечания предполётной проверки (подключите недостающие файлы или добавьте документ).';

  return {
    sections: nextSections,
    settingsPatch,
    appliedChanges,
    preflight,
    privacyRisksCount: privacyRisks.length,
    piiSectionsCount,
    missingFilesCount,
    readyToCompile,
    nextStepHint,
  };
}
