/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { OptimizationActionKind } from './lib/sizeBudget';
import type { CompileProgressSnapshot, CompileProgressUpdate } from './lib/compileProgress';
import type {
  CompilationResult,
  CompilerSettings,
  DualBundleResult,
  MultiVolumeResult,
  ProcessingMode,
  RedactionRect,
  ReorderAction,
  SectionItem,
  SourceItem,
} from './types/compiler';
import {
  DEFAULT_FOLDER_PROJECT_FILENAME,
  DEFAULT_SETTINGS,
  MIN_AUTO_TUNE_QUALITY,
  MIN_AUTO_TUNE_RES_PX,
  buildProjectFileName,
  buildSummaryText,
  createDemoSections,
  createEmptyCache,
  defaultModeForFile,
  deriveAutoProjectTitle,
  detectFileType,
  extractSourceToSection,
  findExistingSignatureSheetSectionIndex,
  findUnreferencedFolderFiles,
  getAutoFitCeilingForLimitKB,
  getChapterChildTitles,
  groupIncomingFileEntries,
  insertSectionsWithAppendixOrder,
  isAppendixFolderName,
  isChapterDivider,
  isGenericSignatureSheetTitle,
  isSectionCompilable,
  isSectionMarkedPii,
  isSignatureSheetName,
  isSourceCompilable,
  matchFilesToMissingSlots,
  mergeImportedProjectConfig,
  mergeSections,
  moveArrayItem,
  normalizeRelativePath,
  parseAppendixOrderKey,
  parseAppealProjectJsonCandidate,
  reorderArray,
  runAdaptiveAutoTune,
  sanitizeProjectTemplateForPublicPdf,
  scanPrivacyRisks,
  selectLatestProjectJsonCandidate,
  serializeProjectConfig,
  sortAppendixSectionsInPlace,
} from './lib/compilerLogic';
import {
  canRequestHandlePermission,
  collectFilesFromDirectoryHandle,
  collectFilesFromInputList,
  collectProjectJsonFilesFromDirectoryHandle,
  collectProjectJsonFilesFromInputList,
  generateHandleId,
  getFileHandle,
  getProjectDirHandle,
  saveFileHandle,
  saveProjectDirHandle,
  verifyHandlePermission,
  writeTextFileToDirectoryHandle,
  type CollectedFolderFile,
  type CollectedJsonFile,
} from './lib/handleVault';
import {
  compileMultiVolumePackage,
  compilePackagePdf,
  compileSingleSectionPdf,
  compileStandaloneRedactedSourcePdf,
  extractSectionPlainText,
  fetchWebDocSource,
  probeSourceMetadata,
  refreshAllFilesFromDisk,
  triggerBlobDownload,
} from './lib/pdfEngine';
import {
  buildDualBundleFilenames,
  buildPortalWebFormReport,
  selectDefaultWebFormSectionId,
} from './lib/portalWebForm';
import {
  buildCustomizedSignatureSheetHtml,
  countFilledSignatureRows,
  getDefaultSignatureSheetParams,
  parseBulkSignatoriesInput,
  resolveExpandedSignatureRowCount,
  type SignatureTemplateParams,
} from './lib/signatureSheetBuilder';
import {
  buildCustomizedRebuttalHtml,
  getDefaultRebuttalParams,
  type RebuttalTemplateParams,
} from './lib/rebuttalTemplateBuilder';
import type {
  ExternalRebuttalDraftCommand,
  ExternalSignatureDraftCommand,
} from './components/TemplatesStudio';
import { buildReleaseZipBytes } from './lib/releaseZipBuilder';
import { inspectCompiledPdfBytes } from './lib/pdfInspector';
import {
  DEFAULT_REDACTION_STYLE,
  countRedactionsByScope,
  normalizeRedactionList,
  normalizeRedactionStyle,
} from './lib/pdfRedaction';
import { recommendModeFromPdfDiagnostics } from './lib/pdfSmartImageRecompress';
import {
  extractLegacyStructureFromPdf,
  extractProjectTemplateFromPdf,
} from './lib/pdfTemplateCodec';
import {
  AGENT_API_VERSION,
  buildAgentCapabilityManifest,
  buildAgentStateSnapshot,
  buildSafeDomLiveState,
  type AgentDetectPiiFinding,
  type AgentDetectPiiOptions,
  type AgentDetectPiiResult,
  type AgentReleaseZipResult,
  type AppealCompilerAgentApi,
} from './lib/agentApi';
import {
  buildUnifiedReviewQueue,
  encodeReviewDeepLinkHash,
  findNextPendingReviewItem,
  normalizeAgentReviewQueueInput,
  parseReviewDeepLinkHash,
  type AgentCustomReviewItem,
  type UnifiedReviewQueueItem,
} from './lib/reviewQueue';
import {
  extractSuggestedPiiPhrasesFromSources,
  renderSourcePageSnapshotLocally,
  scanSourcePdfForPiiLocally,
} from './lib/pdf/pdfPiiScan';
import { normalizePiiMaskPhrases, summarizeBlindPiiScan } from './lib/piiTextMasking';
import {
  getEmbeddedAgentPlaybook,
  getEmbeddedAgentPlaybooks,
} from './lib/agentPlaybooks';
import { computeSha256Hex } from './lib/pdf/pdfFonts';
import {
  buildAutoAssembledDossier,
  decodeAgentFileUpload,
} from './lib/dossierAutoAssembler';
import { registerWebMcpTools } from './lib/webMcpBridge';
import { TopNav, type AppView } from './components/TopNav';
import { CompilerWorkspace } from './components/CompilerWorkspace';
import { ClipboardPasteModal } from './components/ClipboardPasteModal';
import { RedactionModal } from './components/RedactionModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { buildClipboardDocument, type ParsedClipboardDocument } from './lib/clipboardHtml';
import { useUiMode } from './hooks/useUiMode';
import { useProjectHistory } from './hooks/useProjectHistory';

const TemplatesStudio = lazy(() =>
  import('./components/TemplatesStudio').then((m) => ({ default: m.TemplatesStudio })),
);
const MethodologyReader = lazy(() =>
  import('./components/MethodologyReader').then((m) => ({ default: m.MethodologyReader })),
);
const PrivacyReleaseChecklist = lazy(() =>
  import('./components/PrivacyReleaseChecklist').then((m) => ({
    default: m.PrivacyReleaseChecklist,
  })),
);
const HelpGuideView = lazy(() =>
  import('./components/HelpGuideView').then((m) => ({ default: m.HelpGuideView })),
);
import type { UiMode } from './lib/uiMode';
import { useLocale } from './i18n/LocaleContext';
import {
  type AppLocale,
  getDefaultProjectTitle,
  getIntlLocaleTag,
  isDefaultProjectTitle,
} from './i18n/locale';

const LAST_DIR_HANDLE_KEY = 'last-project-dir';

const INITIAL_STATUS_RU =
  'Добавьте файлы, Google Документ / веб-ссылку или загрузите демо-пакет, затем нажмите «Скомпилировать PDF».';
const INITIAL_STATUS_EN =
  'Add files, a Google Doc / web URL, or load the demo package, then click "Compile PDF".';

function getInitialStatusMessage(locale: AppLocale): string {
  return locale === 'en' ? INITIAL_STATUS_EN : INITIAL_STATUS_RU;
}

function getDefaultCloudMirrors(locale: AppLocale): Array<{ label: string; url: string }> {
  if (locale === 'en') {
    return [
      { label: 'Google Drive (primary)', url: '' },
      { label: 'Internet Archive / Nextcloud (backup)', url: '' },
    ];
  }
  return [
    { label: 'Яндекс.Диск (основной для госорганов РФ)', url: '' },
    { label: 'Google Диск (резерв)', url: '' },
  ];
}

function makeSourceFromFile(
  id: number,
  file: File,
  fileHandle: FileSystemFileHandle | null = null,
  relativePath?: string,
  existingHandleId?: string,
): SourceItem {
  const fileType = detectFileType(file.name, file.type);
  const { mode, bwScan } = defaultModeForFile(fileType, file.name, file.size);
  const handleId = fileHandle ? existingHandleId || generateHandleId(file.name) : existingHandleId;
  if (fileHandle && handleId) {
    void saveFileHandle(handleId, fileHandle);
  }
  const webRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
  const normRel = normalizeRelativePath(relativePath || webRel || file.name);
  return {
    id,
    kind: 'file',
    file,
    fileHandle,
    fileName: file.name,
    relativePath: normRel || file.name,
    fileSizeBytes: file.size,
    lastModified: file.lastModified,
    handleId,
    fileSizeKB: Math.max(1, Math.round(file.size / 1024)),
    fileType,
    mode,
    bwScan,
    pageRange: '',
    inlineHeading: '',
    inlineText: '',
    cache: createEmptyCache(),
  };
}

export default function App() {
  const { locale, setLocale, t } = useLocale();
  const [activeView, setActiveView] = useState<AppView>('compiler');
  const [projectTitle, setProjectTitle] = useState(() => getDefaultProjectTitle(locale));
  const [isProjectTitleLocked, setIsProjectTitleLocked] = useState(false);
  const [projectFolderName, setProjectFolderName] = useState('');
  const [folderProjectFileName, setFolderProjectFileName] = useState(
    DEFAULT_FOLDER_PROJECT_FILENAME,
  );
  const [projectCreatedAtUnix, setProjectCreatedAtUnix] = useState<number>(() => Date.now());
  const [folderAutoSaveState, setFolderAutoSaveState] = useState<
    'off' | 'ready' | 'saving' | 'saved' | 'needs_permission' | 'error'
  >('off');
  const [folderAutoSaveNotice, setFolderAutoSaveNotice] = useState<string | null>(null);
  const [lastAutoSavedAtUnix, setLastAutoSavedAtUnix] = useState<number | null>(null);
  const [pendingFolderFiles, setPendingFolderFiles] = useState<CollectedFolderFile[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [settings, setSettings] = useState<CompilerSettings>(DEFAULT_SETTINGS);
  const { uiMode, setUiMode } = useUiMode();
  const [clipboardModalState, setClipboardModalState] = useState<{
    open: boolean;
    targetSectionId: number | null;
  }>({ open: false, targetSectionId: null });
  const [redactionTarget, setRedactionTarget] = useState<{
    sectionId: number;
    sourceId: number;
    initialPage?: number;
    focusRectId?: string | null;
  } | null>(null);
  const [agentReviewItems, setAgentReviewItems] = useState<AgentCustomReviewItem[]>([]);
  const agentReviewItemsRef = useRef<AgentCustomReviewItem[]>([]);
  agentReviewItemsRef.current = agentReviewItems;
  const [isScanningPii, setIsScanningPii] = useState(false);
  const [piiMaskFocusSeq, setPiiMaskFocusSeq] = useState(0);
  const [compilation, setCompilation] = useState<CompilationResult | null>(null);
  const [dualBundle, setDualBundle] = useState<DualBundleResult | null>(null);
  const [multiVolume, setMultiVolume] = useState<MultiVolumeResult | null>(null);
  const [compiledPdfUrl, setCompiledPdfUrl] = useState<string | null>(null);
  const [isCompilationStale, setIsCompilationStale] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [statusMessage, setStatusMessage] = useState(() => getInitialStatusMessage(locale));
  const [statusTone, setStatusTone] = useState<'neutral' | 'ok' | 'warn'>('neutral');
  const [actionToast, setActionToast] = useState<{
    tone: 'neutral' | 'ok' | 'warn';
    text: string;
  } | null>(null);
  const [isCompiling, setIsCompiling] = useState(false);
  const [compileProgress, setCompileProgress] = useState<CompileProgressSnapshot | null>(null);
  const [isExportingHtml, setIsExportingHtml] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [hasRestorableHandles, setHasRestorableHandles] = useState(false);
  const [selectedSectionId, setSelectedSectionId] = useState<number | null>(null);
  const [highlightedSectionId, setHighlightedSectionId] = useState<number | null>(null);
  const [scrollRequest, setScrollRequest] = useState<{ sectionId: number; seq: number } | null>(
    null,
  );
  const [lastMergeUndo, setLastMergeUndo] = useState<{
    previousSections: SectionItem[];
    label: string;
  } | null>(null);
  const [externalSignatureDraft, setExternalSignatureDraft] =
    useState<ExternalSignatureDraftCommand | null>(null);
  const [externalRebuttalDraft, setExternalRebuttalDraft] =
    useState<ExternalRebuttalDraftCommand | null>(null);
  const externalTemplateRevRef = useRef(0);
  const agentSigParamsRef = useRef<SignatureTemplateParams | null>(null);
  const agentRebuttalParamsRef = useRef<RebuttalTemplateParams | null>(null);

  const nextSecIdRef = useRef(1);
  const nextSrcIdRef = useRef(1);
  const scrollSeqRef = useRef(0);
  const stateRevisionRef = useRef(0);
  const isCompilingRef = useRef(isCompiling);
  isCompilingRef.current = isCompiling;
  const compileStartedAtRef = useRef<number>(0);
  const setCompilingState = (next: boolean) => {
    isCompilingRef.current = next;
    setIsCompiling(next);
    if (next) {
      const now = Date.now();
      compileStartedAtRef.current = now;
      setCompileProgress({
        startedAtMs: now,
        lastUpdatedAtMs: now,
        fraction: 0,
        completedUnits: 0,
        totalUnits: 0,
      });
    } else {
      compileStartedAtRef.current = 0;
      setCompileProgress(null);
    }
  };
  const reportCompileProgress = (
    update: CompileProgressUpdate,
    opts?: { stageLabel?: string; rangeStart?: number; rangeEnd?: number },
  ) => {
    const now = Date.now();
    const startedAtMs = compileStartedAtRef.current || now;
    const rangeStart = opts?.rangeStart ?? 0;
    const rangeEnd = opts?.rangeEnd ?? 1;
    const mappedFraction = Math.max(
      0,
      Math.min(1, rangeStart + Math.max(0, Math.min(1, update.fraction)) * (rangeEnd - rangeStart)),
    );
    setCompileProgress({
      startedAtMs,
      lastUpdatedAtMs: now,
      fraction: mappedFraction,
      completedUnits: update.completedUnits,
      totalUnits: update.totalUnits,
      stageLabel: opts?.stageLabel,
      isFinalizing: update.isFinalizing,
    });
  };
  const compileAbortControllerRef = useRef<AbortController | null>(null);
  const actionToastTimerRef = useRef<number | null>(null);
  const sectionsRef = useRef<SectionItem[]>(sections);
  sectionsRef.current = sections;
  const settingsRef = useRef<CompilerSettings>(settings);
  settingsRef.current = settings;
  const projectTitleRef = useRef(projectTitle);
  projectTitleRef.current = projectTitle;
  const isProjectTitleLockedRef = useRef(isProjectTitleLocked);
  isProjectTitleLockedRef.current = isProjectTitleLocked;
  const activeProjectDirHandleRef = useRef<FileSystemDirectoryHandle | null>(null);
  const folderFallbackReasonRef = useRef<
    'iframe_sandbox' | 'file_protocol' | 'unsupported_browser' | null
  >(null);
  const skipNextAutoSaveRef = useRef(false);
  const sectionFileInputRef = useRef<HTMLInputElement | null>(null);
  const missingSlotInputRef = useRef<HTMLInputElement | null>(null);
  const folderAddInputRef = useRef<HTMLInputElement | null>(null);
  const folderRelinkInputRef = useRef<HTMLInputElement | null>(null);
  const activeSectionTargetRef = useRef<number | null>(null);
  const activeMissingSlotRef = useRef<{ sectionId: number; sourceId: number } | null>(null);

  const allocateSecId = () => nextSecIdRef.current++;
  const allocateSrcId = () => nextSrcIdRef.current++;

  const privacyRisks = useMemo(() => scanPrivacyRisks(sections, locale), [sections, locale]);
  const hasActiveSources = useMemo(
    () => sections.some((s) => isSectionCompilable(s)),
    [sections],
  );
  const isFolderAutoSaveActive =
    folderAutoSaveState === 'ready' ||
    folderAutoSaveState === 'saving' ||
    folderAutoSaveState === 'saved';

  // Keep initial default greeting synced when user switches UI language before taking actions
  useEffect(() => {
    setStatusMessage((cur) => {
      if (cur === INITIAL_STATUS_RU || cur === INITIAL_STATUS_EN) {
        return getInitialStatusMessage(locale);
      }
      return cur;
    });
  }, [locale]);

  // Automatically sync project title from the first text/document section unless locked
  useEffect(() => {
    if (isProjectTitleLocked) return;
    const derived = deriveAutoProjectTitle(sections);
    setProjectTitle(derived || getDefaultProjectTitle(locale));
  }, [sections, isProjectTitleLocked, locale]);

  // Debounced auto-save into the linked project folder (Chromium File System Access API)
  useEffect(() => {
    const dirHandle = activeProjectDirHandleRef.current;
    if (!dirHandle || !isFolderAutoSaveActive) return;
    // Safety guard: never silently overwrite the project JSON with an empty sections list
    if (sections.length === 0) return;

    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    const timerId = window.setTimeout(() => {
      void (async () => {
        setFolderAutoSaveState('saving');
        const nowUnix = Date.now();
        const payload = serializeProjectConfig(
          settings,
          sections,
          projectTitle,
          projectFolderName,
          isProjectTitleLocked,
          { createdAtUnix: projectCreatedAtUnix, savedAtUnix: nowUnix },
          locale,
        );
        const ok = await writeTextFileToDirectoryHandle(
          dirHandle,
          folderProjectFileName || DEFAULT_FOLDER_PROJECT_FILENAME,
          JSON.stringify(payload, null, 2),
        );
        if (ok) {
          setLastAutoSavedAtUnix(nowUnix);
          setFolderAutoSaveState('saved');
        } else {
          setFolderAutoSaveState('needs_permission');
        }
      })();
    }, 850);

    return () => window.clearTimeout(timerId);
  }, [
    sections,
    settings,
    projectTitle,
    isProjectTitleLocked,
    projectFolderName,
    folderProjectFileName,
    projectCreatedAtUnix,
    isFolderAutoSaveActive,
    locale,
  ]);

  // Manage Blob Object URL lifecycle for "Open PDF in new tab"
  useEffect(() => {
    if (!compilation?.pdfBytes) {
      setCompiledPdfUrl(null);
      return;
    }
    const blob = new Blob([new Uint8Array(compilation.pdfBytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    setCompiledPdfUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [compilation]);

  useEffect(() => {
    return () => {
      if (actionToastTimerRef.current !== null) {
        window.clearTimeout(actionToastTimerRef.current);
      }
    };
  }, []);

  const showActionToast = (tone: 'neutral' | 'ok' | 'warn', text: string) => {
    setActionToast({ tone, text });
    if (actionToastTimerRef.current !== null) {
      window.clearTimeout(actionToastTimerRef.current);
    }
    actionToastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
      actionToastTimerRef.current = null;
    }, 5200);
  };

  const dismissActionToast = () => {
    if (actionToastTimerRef.current !== null) {
      window.clearTimeout(actionToastTimerRef.current);
      actionToastTimerRef.current = null;
    }
    setActionToast(null);
  };

  const handleCancelCompile = () => {
    compileAbortControllerRef.current?.abort();
  };

  const markStaleIfCompiled = () => {
    stateRevisionRef.current += 1;
    setIsCompilationStale((prev) => (compilation !== null ? true : prev));
    setDualBundle(null);
    setMultiVolume(null);
  };

  const { historyState, historyRef, recordHistory, handleUndo, handleRedo } = useProjectHistory({
    sectionsRef,
    projectTitleRef,
    isProjectTitleLockedRef,
    isCompilingRef,
    setSections,
    setProjectTitle,
    setIsProjectTitleLocked,
    clearLastMergeUndo: () => setLastMergeUndo(null),
    markStaleIfCompiled,
    showActionToast,
    setStatus: (tone, msg) => {
      setStatusTone(tone);
      setStatusMessage(msg);
    },
    t,
  });

  const flashSection = (secId: number) => {
    setHighlightedSectionId(secId);
    setTimeout(() => {
      setHighlightedSectionId((cur) => (cur === secId ? null : cur));
    }, 1150);
  };

  const focusAndScrollSection = (secId: number) => {
    setSelectedSectionId(secId);
    flashSection(secId);
    scrollSeqRef.current += 1;
    setScrollRequest({ sectionId: secId, seq: scrollSeqRef.current });
  };

  const probeAndStoreOrientations = (sourcesToProbe: SourceItem[]) => {
    const targets = sourcesToProbe.filter(
      (src): src is SourceItem & { file: File } => src.kind === 'file' && src.file !== null,
    );
    if (targets.length === 0) return;

    void (async () => {
      const results = await Promise.all(
        targets.map(async (src) => {
          try {
            const meta = await probeSourceMetadata(src.file, src.fileType);
            return [src.id, meta] as const;
          } catch {
            return [src.id, { detectedOrientation: 'portrait' as const }] as const;
          }
        }),
      );
      const map = new Map(results);
      if (map.size === 0) return;
      setSections((prev) => {
        let changed = false;
        const next = prev.map((sec) => {
          let secChanged = false;
          const nextSources = sec.sources.map((src) => {
            const meta = map.get(src.id);
            if (!meta) return src;
            let nextSrc = src;
            if (meta.detectedOrientation && nextSrc.detectedOrientation !== meta.detectedOrientation) {
              nextSrc = { ...nextSrc, detectedOrientation: meta.detectedOrientation };
            }
            if (meta.pdfDiagnostics) {
              const prevDiag = nextSrc.pdfDiagnostics;
              const diagChanged =
                !prevDiag ||
                prevDiag.kind !== meta.pdfDiagnostics.kind ||
                prevDiag.imageCount !== meta.pdfDiagnostics.imageCount ||
                prevDiag.recompressibleImageCount !==
                  meta.pdfDiagnostics.recompressibleImageCount ||
                prevDiag.imageBytesKB !== meta.pdfDiagnostics.imageBytesKB;
              if (diagChanged) {
                nextSrc = { ...nextSrc, pdfDiagnostics: meta.pdfDiagnostics };
              }
              if (
                nextSrc.fileType === 'pdf' &&
                (!nextSrc.modeUserModified || !nextSrc.bwScanUserModified)
              ) {
                const fileSizeBytes = nextSrc.file?.size ?? nextSrc.fileSizeKB * 1024;
                const rec = recommendModeFromPdfDiagnostics(
                  meta.pdfDiagnostics,
                  nextSrc.fileName,
                  fileSizeBytes,
                );
                const nextMode = nextSrc.modeUserModified ? nextSrc.mode : rec.mode;
                const nextBwScan = nextSrc.bwScanUserModified ? nextSrc.bwScan : rec.bwScan;
                if (nextSrc.mode !== nextMode || nextSrc.bwScan !== nextBwScan) {
                  nextSrc = { ...nextSrc, mode: nextMode, bwScan: nextBwScan };
                }
              }
            }
            if (meta.scanSuggestion) {
              const prevScan = nextSrc.scanSuggestion;
              if (
                !prevScan ||
                prevScan.isLikelyDocumentScan !== meta.scanSuggestion.isLikelyDocumentScan ||
                prevScan.hasBlueStamp !== meta.scanSuggestion.hasBlueStamp
              ) {
                nextSrc = { ...nextSrc, scanSuggestion: meta.scanSuggestion };
              }
            }
            if (nextSrc !== src) {
              secChanged = true;
            }
            return nextSrc;
          });
          if (secChanged) {
            changed = true;
            return { ...sec, sources: nextSources };
          }
          return sec;
        });
        if (changed) {
          sectionsRef.current = next;
          return next;
        }
        return prev;
      });
    })();
  };

  const handleToggleProjectTitleLock = () => {
    setIsProjectTitleLocked((prev) => {
      const nextLocked = !prev;
      if (!nextLocked) {
        const derived = deriveAutoProjectTitle(sections);
        setProjectTitle(derived || getDefaultProjectTitle(locale));
      }
      return nextLocked;
    });
  };

  const handleQuickAddFiles = (
    entries: Array<{ file: File; handle: FileSystemFileHandle | null; relativePath?: string }>,
    folderName?: string,
  ): {
    sectionsAdded: number;
    appendixGroupsCount: number;
    signatureSheetsGroupedCount: number;
    autoOrderedCount: number;
    nextSections: SectionItem[];
  } => {
    if (folderName) {
      setProjectFolderName(folderName);
    }
    const currentSections = sectionsRef.current;
    const grouped = groupIncomingFileEntries(entries, folderName);
    let focusSecId: number | null = null;
    let appendixGroupsCount = 0;
    let signatureSheetsGroupedCount = 0;
    let mergedIntoExistingSig = false;

    const existingSigIdx = findExistingSignatureSheetSectionIndex(currentSections);
    const existingSigSec = existingSigIdx >= 0 ? currentSections[existingSigIdx] : null;
    const sourcesToMergeIntoExistingSig: SourceItem[] = [];
    const added: SectionItem[] = [];

    for (const group of grouped) {
      if (group.isAppendixGroup) {
        appendixGroupsCount += 1;
      }

      const groupSources = group.entries.map(({ file, handle, relativePath }) =>
        makeSourceFromFile(allocateSrcId(), file, handle, relativePath),
      );

      // If an existing non-appendix signature-sheet section is already present,
      // append incoming non-appendix signature sheets into it so all sheets stay in one composite section.
      if (group.isSignatureSheetGroup && !group.isAppendixGroup && existingSigSec) {
        sourcesToMergeIntoExistingSig.push(...groupSources);
        signatureSheetsGroupedCount += groupSources.length;
        mergedIntoExistingSig = true;
        if (focusSecId === null) focusSecId = existingSigSec.id;
        continue;
      }

      if (group.isSignatureSheetGroup && group.entries.length > 1) {
        signatureSheetsGroupedCount += group.entries.length;
      }

      const hasHeavyFile = group.entries.some(({ file }) => {
        const fType = detectFileType(file.name, file.type);
        return (
          (file.size > 1100 * 1024 || fType === 'image') &&
          fType !== 'text' &&
          fType !== 'docx'
        );
      });
      const isMultiFile = group.entries.length > 1;
      const secId = allocateSecId();
      if (focusSecId === null) focusSecId = secId;
      added.push({
        id: secId,
        title: group.title,
        printTitleInBanner:
          group.isSignatureSheetGroup || (group.isAppendixGroup && isMultiFile),
        headerMode: 'top_banner',
        showCloudPanel:
          group.isSignatureSheetGroup ||
          hasHeavyFile ||
          (group.isAppendixGroup && isMultiFile),
        cloudIntro: t(
          'Оригиналы материалов данного раздела в полном несжатом разрешении доступны в облачных хранилищах:',
          'Full uncompressed originals for this section are available via the cloud mirrors below:',
        ),
        cloudLinks: getDefaultCloudMirrors(locale),
        lastSectionKB: null,
        sources: groupSources,
      });
    }

    const updatedBase =
      sourcesToMergeIntoExistingSig.length > 0 && existingSigSec
        ? currentSections.map((sec) => {
            if (sec.id !== existingSigSec.id) return sec;
            const combinedSources = [...sec.sources, ...sourcesToMergeIntoExistingSig];
            const nextTitle =
              combinedSources.length > 1 && isGenericSignatureSheetTitle(sec.title)
                ? t('Подписные листы', 'Signature Sheets')
                : sec.title;
            return {
              ...sec,
              title: nextTitle,
              lastSectionKB: null,
              sources: combinedSources,
            };
          })
        : currentSections;

    const { sections: nextSections, autoOrderedCount } = insertSectionsWithAppendixOrder(
      updatedBase,
      added,
    );

    sectionsRef.current = nextSections;
    setSections(nextSections);
    probeAndStoreOrientations([
      ...sourcesToMergeIntoExistingSig,
      ...added.flatMap((sec) => sec.sources),
    ]);
    markStaleIfCompiled();
    if (focusSecId !== null) focusAndScrollSection(focusSecId);

    const notes: string[] = [];
    if (appendixGroupsCount > 0) {
      notes.push(
        t(
          `из папок «Приложение» собрано составных разделов: ${appendixGroupsCount}`,
          `grouped ${appendixGroupsCount} composite appendix folder(s)`,
        ),
      );
    }
    if (autoOrderedCount > 0) {
      notes.push(
        t(
          `приложений расставлено по порядку номеров/букв: ${autoOrderedCount}`,
          `auto-ordered ${autoOrderedCount} appendix/exhibit section(s)`,
        ),
      );
    }
    if (mergedIntoExistingSig) {
      notes.push(
        t(
          `подписные листы (+${sourcesToMergeIntoExistingSig.length}) добавлены в единый составной раздел`,
          `merged +${sourcesToMergeIntoExistingSig.length} signature sheet(s) into the existing section`,
        ),
      );
    } else if (signatureSheetsGroupedCount > 1) {
      notes.push(
        t(
          `подписные листы (${signatureSheetsGroupedCount} шт.) объединены в один составной раздел`,
          `grouped ${signatureSheetsGroupedCount} signature sheets into one composite section`,
        ),
      );
    }

    if (notes.length > 0) {
      setStatusTone('ok');
      setStatusMessage(
        t(
          `Добавлено файлов: ${entries.length} → новых разделов: ${added.length} (${notes.join('; ')}).`,
          `Added ${entries.length} file(s) → ${added.length} new section(s) (${notes.join('; ')}).`,
        ),
      );
    }
    return {
      sectionsAdded: added.length,
      appendixGroupsCount,
      signatureSheetsGroupedCount,
      autoOrderedCount,
      nextSections,
    };
  };

  const buildUnavailableFolderNotice = (
    reason: 'iframe_sandbox' | 'file_protocol' | 'unsupported_browser' | null,
    folderLabel: string,
  ): string => {
    const folderPartRu = folderLabel ? ` «${folderLabel}»` : '';
    const folderPartEn = folderLabel ? ` "${folderLabel}"` : '';
    if (reason === 'iframe_sandbox') {
      return t(
        `Папка${folderPartRu} открыта в режиме чтения: приложение запущено во встроенном окне (iframe), где браузер запрещает прямую запись «${DEFAULT_FOLDER_PROJECT_FILENAME}» на диск. Чтобы JSON создавался и автосохранялся прямо в папке, откройте мастер в отдельной вкладке браузера (прямой URL) или сохраните файл кнопкой «Сохранить проект».`,
        `Folder${folderPartEn} opened in read-only mode: this app is running inside an embedded iframe where the browser blocks direct disk writes to "${DEFAULT_FOLDER_PROJECT_FILENAME}". Open the studio in a top-level browser tab for direct folder auto-save, or use "Save project".`,
      );
    }
    if (reason === 'file_protocol') {
      return t(
        `Папка${folderPartRu} открыта в режиме чтения: для локальных файлов file:// браузер запрещает прямую запись в папку. Для автосохранения в папку откройте веб-версию (https://) или используйте «Сохранить проект».`,
        `Folder${folderPartEn} opened in read-only mode: browsers block direct folder writes from local file:// pages. Use the web version (https://) for auto-save, or save via "Save project".`,
      );
    }
    return t(
      `Папка${folderPartRu} открыта в режиме чтения: этот браузер не поддерживает прямую запись файлов в папку (File System Access API работает в Chrome, Edge и Яндекс.Браузере). Сохраняйте проект кнопкой «Сохранить проект».`,
      `Folder${folderPartEn} opened in read-only mode: this browser does not support direct folder writes (File System Access API is supported in Chromium-based browsers). Save manually via "Save project".`,
    );
  };

  const openProjectFolder = async (
    collectedDocs: CollectedFolderFile[],
    collectedJsons: CollectedJsonFile[],
    folderName: string,
    dirHandle: FileSystemDirectoryHandle | null,
    options?: {
      requestWritePermission?: boolean;
      unavailableReason?: 'iframe_sandbox' | 'file_protocol' | 'unsupported_browser' | null;
    },
  ) => {
    if (folderName) {
      setProjectFolderName(folderName);
    }

    // Bind directory handle for folder auto-save when available
    activeProjectDirHandleRef.current = dirHandle;
    let canWrite = false;
    if (dirHandle) {
      canWrite = await verifyHandlePermission(
        dirHandle,
        Boolean(options?.requestWritePermission),
        'readwrite',
      );
      setFolderAutoSaveState(canWrite ? 'ready' : 'needs_permission');
      setFolderAutoSaveNotice(null);
    } else {
      setFolderAutoSaveState('off');
      let reason = options?.unavailableReason ?? null;
      if (!reason && typeof window !== 'undefined') {
        if (window.location.protocol === 'file:') {
          reason = 'file_protocol';
        } else if (window.self !== window.top) {
          reason = 'iframe_sandbox';
        } else if (typeof window.showDirectoryPicker !== 'function') {
          reason = 'unsupported_browser';
        }
      }
      setFolderAutoSaveNotice(buildUnavailableFolderNotice(reason, folderName));
    }

    // Detect valid Appeal PDF Compiler project JSON files and pick the newest by savedAtUnix
    const validCandidates = collectedJsons
      .map((j) =>
        parseAppealProjectJsonCandidate(j.rawText, j.fileName, j.relativePath, j.lastModified),
      )
      .filter((c): c is NonNullable<typeof c> => c !== null);
    const latestJson = selectLatestProjectJsonCandidate(validCandidates);

    if (latestJson) {
      try {
        const merged = mergeImportedProjectConfig(
          latestJson.rawText,
          [],
          allocateSecId,
          allocateSrcId,
          locale,
        );
        const matched = matchFilesToMissingSlots(merged.sections, collectedDocs);
        const sectionsWithHandles = matched.sections.map((sec) => ({
          ...sec,
          sources: sec.sources.map((src) => {
            if (src.kind === 'file' && src.fileHandle) {
              const hId = src.handleId || generateHandleId(src.fileName);
              void saveFileHandle(hId, src.fileHandle);
              return { ...src, handleId: hId };
            }
            return src;
          }),
        }));

        const isRootJson = !latestJson.relativePath.includes('/');
        const targetJsonName = isRootJson
          ? latestJson.fileName
          : DEFAULT_FOLDER_PROJECT_FILENAME;
        setFolderProjectFileName(targetJsonName);
        setProjectCreatedAtUnix(
          merged.createdAtUnix || latestJson.createdAtUnix || latestJson.savedAtUnix || Date.now(),
        );
        if (latestJson.savedAtUnix > 0) {
          setLastAutoSavedAtUnix(latestJson.savedAtUnix);
        }

        const importedLocked =
          typeof merged.projectTitleLocked === 'boolean'
            ? merged.projectTitleLocked
            : Boolean(merged.projectTitle && !isDefaultProjectTitle(merged.projectTitle));
        setIsProjectTitleLocked(importedLocked);
        if (merged.projectTitle) {
          setProjectTitle(merged.projectTitle);
        }
        setSettings(merged.settings);

        // Prevent immediate redundant rewrite before the user makes a change
        skipNextAutoSaveRef.current = true;
        sectionsRef.current = sectionsWithHandles;
        setSections(sectionsWithHandles);
        probeAndStoreOrientations(sectionsWithHandles.flatMap((sec) => sec.sources));
        setCompilation(null);
        setDualBundle(null);
        setMultiVolume(null);
        setIsCompilationStale(false);
        setSummaryText('');
        setHasRestorableHandles(false);

        const unreferenced = findUnreferencedFolderFiles(sectionsWithHandles, collectedDocs);
        setPendingFolderFiles(unreferenced);

        if (sectionsWithHandles[0]) {
          focusAndScrollSection(sectionsWithHandles[0].id);
        }

        const intlTag = getIntlLocaleTag(locale);
        const timeLabel =
          latestJson.savedAtUnix > 0
            ? `${t(' от ', ' from ')}${new Date(latestJson.savedAtUnix).toLocaleString(intlTag, {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}`
            : '';
        const extraVersionsNote =
          validCandidates.length > 1
            ? t(
                ` (выбрана самая свежая из ${validCandidates.length} версий JSON)`,
                ` (picked newest of ${validCandidates.length} JSON snapshots)`,
              )
            : '';
        const legacyNote = merged.upgradedFromLegacy
          ? t(
              ` (прежний формат${merged.sourceVersion ? ` v${merged.sourceVersion}` : ''} адаптирован, отсутствующие параметры заполнены по умолчанию)`,
              ` (legacy format${merged.sourceVersion ? ` v${merged.sourceVersion}` : ''} upgraded with defaults)`,
            )
          : '';
        const autoSaveNote = canWrite
          ? t(
              ` Автосохранение в «${targetJsonName}» активно.`,
              ` Auto-save to "${targetJsonName}" is active.`,
            )
          : dirHandle
            ? t(
                ' Нажмите «Включить автосохранение», чтобы сохранять правки прямо в папку.',
                ' Click "Enable auto-save" to write edits directly back to this folder.',
              )
            : '';

        setStatusTone('ok');
        setStatusMessage(
          t(
            `Подхвачен проект «${latestJson.fileName}»${timeLabel}${extraVersionsNote}${legacyNote}: разделов ${sectionsWithHandles.length}, автопривязано файлов ${matched.matchedCount}.${autoSaveNote}`,
            `Loaded project "${latestJson.fileName}"${timeLabel}${extraVersionsNote}${legacyNote}: ${sectionsWithHandles.length} section(s), ${matched.matchedCount} file(s) auto-linked.${autoSaveNote}`,
          ),
        );
        return;
      } catch {
        // Fall through to standard folder import if JSON could not be parsed cleanly
      }
    }

    setPendingFolderFiles([]);
    setFolderProjectFileName(DEFAULT_FOLDER_PROJECT_FILENAME);
    const createdNowUnix = Date.now();
    setProjectCreatedAtUnix(createdNowUnix);
    skipNextAutoSaveRef.current = false;

    if (collectedDocs.length === 0) {
      setStatusTone('warn');
      setStatusMessage(
        t(
          `В папке${folderName ? ` «${folderName}»` : ''} не найдено поддерживаемых документов или JSON-проекта.`,
          `No supported documents or project JSON found in folder${folderName ? ` "${folderName}"` : ''}.`,
        ),
      );
      return;
    }

    const {
      sectionsAdded,
      appendixGroupsCount,
      signatureSheetsGroupedCount,
      autoOrderedCount,
      nextSections,
    } = handleQuickAddFiles(collectedDocs, folderName);

    let createdJsonImmediately = false;
    if (dirHandle && canWrite && nextSections.length > 0) {
      const effectiveTitle = isProjectTitleLocked
        ? projectTitle
        : deriveAutoProjectTitle(nextSections) || getDefaultProjectTitle(locale);
      const initialPayload = serializeProjectConfig(
        settings,
        nextSections,
        effectiveTitle,
        folderName || projectFolderName,
        isProjectTitleLocked,
        { createdAtUnix: createdNowUnix, savedAtUnix: createdNowUnix },
        locale,
      );
      createdJsonImmediately = await writeTextFileToDirectoryHandle(
        dirHandle,
        DEFAULT_FOLDER_PROJECT_FILENAME,
        JSON.stringify(initialPayload, null, 2),
      );
      if (createdJsonImmediately) {
        skipNextAutoSaveRef.current = true;
        setLastAutoSavedAtUnix(createdNowUnix);
        setFolderAutoSaveState('saved');
      } else {
        setFolderAutoSaveState('needs_permission');
      }
    }

    const detailParts: string[] = [];
    if (appendixGroupsCount > 0) {
      detailParts.push(
        t(
          `папок «Приложение»: ${appendixGroupsCount}`,
          `appendix folders: ${appendixGroupsCount}`,
        ),
      );
    }
    if (autoOrderedCount > 0) {
      detailParts.push(
        t(`приложений по порядку: ${autoOrderedCount}`, `auto-ordered: ${autoOrderedCount}`),
      );
    }
    if (signatureSheetsGroupedCount > 0) {
      detailParts.push(
        t(
          `подписных листов в составном разделе: ${signatureSheetsGroupedCount}`,
          `grouped signature sheets: ${signatureSheetsGroupedCount}`,
        ),
      );
    }
    const autoSaveNote = createdJsonImmediately
      ? t(
          ` В папке создан «${DEFAULT_FOLDER_PROJECT_FILENAME}» — изменения сохраняются автоматически.`,
          ` Created "${DEFAULT_FOLDER_PROJECT_FILENAME}" in the folder — edits auto-save automatically.`,
        )
      : dirHandle
        ? t(
            ' Нажмите «Включить автосохранение», чтобы создать JSON прямо в папке.',
            ' Click "Enable auto-save" to create the project JSON directly inside the folder.',
          )
        : t(
            ' Прямая запись JSON в папку ограничена песочницей браузера (см. подсказку выше).',
            ' Direct folder writes are restricted by the browser sandbox (see notice above).',
          );
    setStatusTone('ok');
    setStatusMessage(
      detailParts.length > 0
        ? t(
            `Из папки${folderName ? ` «${folderName}»` : ''} добавлено файлов: ${collectedDocs.length} → разделов: ${sectionsAdded} (${detailParts.join('; ')}).${autoSaveNote}`,
            `Imported ${collectedDocs.length} file(s) from folder${folderName ? ` "${folderName}"` : ''} → ${sectionsAdded} section(s) (${detailParts.join('; ')}).${autoSaveNote}`,
          )
        : t(
            `Из папки${folderName ? ` «${folderName}»` : ''} добавлено файлов: ${collectedDocs.length} (относительные пути сохранены).${autoSaveNote}`,
            `Imported ${collectedDocs.length} file(s) from folder${folderName ? ` "${folderName}"` : ''} (relative paths preserved).${autoSaveNote}`,
          ),
    );
  };

  const handleOpenDroppedFolder = async (dirHandle: FileSystemDirectoryHandle) => {
    const [collectedDocs, collectedJsons] = await Promise.all([
      collectFilesFromDirectoryHandle(dirHandle),
      collectProjectJsonFilesFromDirectoryHandle(dirHandle),
    ]);

    // If a single appendix or signature-sheet subfolder (without a project JSON) is dropped
    // into an already-populated project, add it as a composite section in ordinal position
    // without overwriting the active project folder handle or project folder name.
    if (
      sectionsRef.current.length > 0 &&
      collectedJsons.length === 0 &&
      collectedDocs.length > 0 &&
      (isAppendixFolderName(dirHandle.name) || isSignatureSheetName(dirHandle.name))
    ) {
      const prefix = `${dirHandle.name}/`;
      const prefixedDocs = collectedDocs.map((doc) => {
        const rel = normalizeRelativePath(doc.relativePath || doc.file.name);
        return {
          ...doc,
          relativePath: rel.startsWith(prefix) ? rel : `${prefix}${rel}`,
        };
      });
      handleQuickAddFiles(prefixedDocs);
      return;
    }

    void saveProjectDirHandle(LAST_DIR_HANDLE_KEY, dirHandle);
    await openProjectFolder(collectedDocs, collectedJsons, dirHandle.name, dirHandle, {
      requestWritePermission: true,
    });
  };

  const handleEnableFolderAutoSave = async () => {
    const dirHandle = activeProjectDirHandleRef.current;
    if (!dirHandle) return;
    const granted = await verifyHandlePermission(dirHandle, true, 'readwrite');
    if (granted) {
      const targetName = folderProjectFileName || DEFAULT_FOLDER_PROJECT_FILENAME;
      const curSections = sectionsRef.current;
      if (curSections.length > 0) {
        setFolderAutoSaveState('saving');
        const nowUnix = Date.now();
        const effectiveTitle = isProjectTitleLocked
          ? projectTitle
          : deriveAutoProjectTitle(curSections) || getDefaultProjectTitle(locale);
        const payload = serializeProjectConfig(
          settings,
          curSections,
          effectiveTitle,
          projectFolderName || dirHandle.name,
          isProjectTitleLocked,
          { createdAtUnix: projectCreatedAtUnix, savedAtUnix: nowUnix },
          locale,
        );
        const written = await writeTextFileToDirectoryHandle(
          dirHandle,
          targetName,
          JSON.stringify(payload, null, 2),
        );
        if (written) {
          skipNextAutoSaveRef.current = true;
          setLastAutoSavedAtUnix(nowUnix);
          setFolderAutoSaveState('saved');
          setFolderAutoSaveNotice(null);
          setStatusTone('ok');
          setStatusMessage(
            t(
              `Файл «${targetName}» создан и сохранён в папке «${projectFolderName || dirHandle.name}». Автосохранение активно.`,
              `Saved "${targetName}" inside folder "${projectFolderName || dirHandle.name}". Auto-save is active.`,
            ),
          );
          return;
        }
      }
      skipNextAutoSaveRef.current = false;
      setFolderAutoSaveState('ready');
      setFolderAutoSaveNotice(null);
      setStatusTone('ok');
      setStatusMessage(
        t(
          `Автосохранение в папку «${projectFolderName || dirHandle.name}» (${targetName}) включено.`,
          `Auto-save to folder "${projectFolderName || dirHandle.name}" (${targetName}) enabled.`,
        ),
      );
    } else {
      setStatusTone('warn');
      setStatusMessage(
        t(
          'Доступ на запись в папку не выдан — вы по-прежнему можете сохранять проект вручную кнопкой «Сохранить проект».',
          'Folder write permission was not granted — you can still save manually via "Save project".',
        ),
      );
    }
  };

  const handleAddPendingFolderFiles = () => {
    if (pendingFolderFiles.length === 0) return;
    const batch = pendingFolderFiles;
    setPendingFolderFiles([]);
    handleQuickAddFiles(batch, projectFolderName);
  };

  const handleQuickAddFolder = async () => {
    folderFallbackReasonRef.current = null;
    if (typeof window.location !== 'undefined' && window.location.protocol === 'file:') {
      folderFallbackReasonRef.current = 'file_protocol';
    } else if (typeof window.showDirectoryPicker !== 'function') {
      folderFallbackReasonRef.current = 'unsupported_browser';
    } else {
      try {
        let dirHandle: FileSystemDirectoryHandle;
        try {
          dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        } catch (rwErr) {
          const errName = (rwErr as Error)?.name;
          if (errName === 'AbortError') return;
          if (errName === 'SecurityError') {
            folderFallbackReasonRef.current = 'iframe_sandbox';
            folderAddInputRef.current?.click();
            return;
          }
          dirHandle = await window.showDirectoryPicker({ mode: 'read' });
        }
        void saveProjectDirHandle(LAST_DIR_HANDLE_KEY, dirHandle);
        const [collectedDocs, collectedJsons] = await Promise.all([
          collectFilesFromDirectoryHandle(dirHandle),
          collectProjectJsonFilesFromDirectoryHandle(dirHandle),
        ]);
        await openProjectFolder(collectedDocs, collectedJsons, dirHandle.name, dirHandle, {
          requestWritePermission: true,
        });
        return;
      } catch (err) {
        const errName = (err as Error)?.name;
        if (errName === 'AbortError') return;
        if (errName === 'SecurityError') {
          folderFallbackReasonRef.current = 'iframe_sandbox';
        }
      }
    }
    folderAddInputRef.current?.click();
  };

  const applyCandidatesToMissingSlots = (
    candidates: CollectedFolderFile[],
    folderLabel?: string,
  ) => {
    if (folderLabel) {
      setProjectFolderName(folderLabel);
    }
    const res = matchFilesToMissingSlots(sections, candidates);
    if (res.matchedCount > 0) {
      // Save newly attached FileSystemFileHandles to IndexedDB
      const nextWithHandleIds = res.sections.map((sec) => ({
        ...sec,
        sources: sec.sources.map((src) => {
          if (src.kind === 'file' && src.fileHandle) {
            const hId = src.handleId || generateHandleId(src.fileName);
            void saveFileHandle(hId, src.fileHandle);
            return { ...src, handleId: hId };
          }
          return src;
        }),
      }));
      setSections(nextWithHandleIds);
      probeAndStoreOrientations(nextWithHandleIds.flatMap((sec) => sec.sources));
      markStaleIfCompiled();
      if (res.remainingMissingCount === 0) {
        setHasRestorableHandles(false);
        setStatusTone('ok');
        setStatusMessage(
          t(
            `Автоматически привязано файлов: ${res.matchedCount}${folderLabel ? ` (из папки «${folderLabel}»)` : ''}. Все источники проекта готовы к компиляции!`,
            `Auto-linked ${res.matchedCount} file(s)${folderLabel ? ` (from folder "${folderLabel}")` : ''}. All project sources are ready to compile!`,
          ),
        );
      } else {
        setStatusTone('neutral');
        setStatusMessage(
          t(
            `Привязано файлов: ${res.matchedCount}. Осталось не прикреплено: ${res.remainingMissingCount} — прикрепите их вручную или выберите другую папку.`,
            `Linked ${res.matchedCount} file(s). Remaining unattached: ${res.remainingMissingCount} — attach manually or select another folder.`,
          ),
        );
      }
    } else {
      setStatusTone('warn');
      setStatusMessage(
        t(
          `В выбранной папке${folderLabel ? ` «${folderLabel}»` : ''} не найдено файлов с совпадающими путями или именами.`,
          `No files matching stored paths or names were found in folder${folderLabel ? ` "${folderLabel}"` : ''}.`,
        ),
      );
    }
  };

  const handleRelinkFromFolder = async () => {
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
        void saveProjectDirHandle(LAST_DIR_HANDLE_KEY, dirHandle);
        const collected = await collectFilesFromDirectoryHandle(dirHandle);
        applyCandidatesToMissingSlots(collected, dirHandle.name);
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    folderRelinkInputRef.current?.click();
  };

  const restoreHandlesForSections = async (
    targetSections: SectionItem[],
    requestPermission: boolean,
  ): Promise<{
    nextSections: SectionItem[];
    restoredCount: number;
    remainingMissing: number;
    hasStoredButNeedsGesture: boolean;
  }> => {
    let restoredCount = 0;
    let hasStoredButNeedsGesture = false;
    const canPrompt = canRequestHandlePermission();

    // 1. Try per-file saved handles from IndexedDB
    const afterFileHandles = await Promise.all(
      targetSections.map(async (sec) => ({
        ...sec,
        sources: await Promise.all(
          sec.sources.map(async (src) => {
            if (src.kind !== 'missing_file' || !src.handleId) return src;
            const handle = await getFileHandle(src.handleId);
            if (!handle) return src;
            const allowed = await verifyHandlePermission(handle, requestPermission);
            if (!allowed) {
              if (canPrompt) hasStoredButNeedsGesture = true;
              return src;
            }
            try {
              const file = await handle.getFile();
              restoredCount += 1;
              const fType = detectFileType(file.name, file.type);
              return {
                ...src,
                kind: 'file' as const,
                file,
                fileHandle: handle,
                fileName: file.name,
                fileSizeBytes: file.size,
                lastModified: file.lastModified,
                fileSizeKB: Math.max(1, Math.round(file.size / 1024)),
                fileType: fType,
                cache: createEmptyCache(),
              };
            } catch {
              return src;
            }
          }),
        ),
      })),
    );

    let remainingMissing = afterFileHandles.reduce(
      (acc, s) => acc + s.sources.filter((src) => src.kind === 'missing_file').length,
      0,
    );

    // 2. If missing slots still remain, try saved project directory handle
    let finalSections = afterFileHandles;
    if (remainingMissing > 0) {
      const savedDir = await getProjectDirHandle(LAST_DIR_HANDLE_KEY);
      if (savedDir) {
        const dirAllowed = await verifyHandlePermission(savedDir, requestPermission);
        if (dirAllowed) {
          const collected = await collectFilesFromDirectoryHandle(savedDir);
          const matched = matchFilesToMissingSlots(finalSections, collected);
          if (matched.matchedCount > 0) {
            restoredCount += matched.matchedCount;
            remainingMissing = matched.remainingMissingCount;
            finalSections = matched.sections;
          }
        } else if (canPrompt) {
          hasStoredButNeedsGesture = true;
        }
      }
    }

    return {
      nextSections: finalSections,
      restoredCount,
      remainingMissing,
      hasStoredButNeedsGesture,
    };
  };

  const handleRestoreSavedHandles = async () => {
    if (!canRequestHandlePermission()) {
      setHasRestorableHandles(false);
      folderRelinkInputRef.current?.click();
      return;
    }
    const res = await restoreHandlesForSections(sections, true);
    setSections(res.nextSections);
    probeAndStoreOrientations(res.nextSections.flatMap((sec) => sec.sources));
    setHasRestorableHandles(res.remainingMissing > 0 && res.hasStoredButNeedsGesture);
    if (res.restoredCount > 0) {
      markStaleIfCompiled();
      setStatusTone(res.remainingMissing === 0 ? 'ok' : 'neutral');
      setStatusMessage(
        res.remainingMissing === 0
          ? t(
              `Доступ подтверждён — автоматически восстановлено файлов: ${res.restoredCount}.`,
              `Access restored — automatically reconnected ${res.restoredCount} file(s).`,
            )
          : t(
              `Восстановлено файлов: ${res.restoredCount}. Осталось не прикреплено: ${res.remainingMissing}.`,
              `Restored ${res.restoredCount} file(s). Remaining unattached: ${res.remainingMissing}.`,
            ),
      );
    } else {
      setStatusTone('warn');
      setStatusMessage(
        t(
          'Не удалось восстановить сохранённый доступ к файлам. Нажмите «Автопривязать из папки».',
          'Could not restore saved file handles. Click "Auto-relink from folder".',
        ),
      );
    }
  };

  const unifiedReviewQueue = useMemo(
    () =>
      buildUnifiedReviewQueue({
        sections,
        agentItems: agentReviewItems,
        locale,
      }),
    [sections, agentReviewItems, locale],
  );

  const handleFocusPiiMaskInput = () => {
    setActiveView('compiler');
    setPiiMaskFocusSeq((n) => n + 1);
  };

  const handleExtractSuggestedPiiPhrases = async (): Promise<string[]> => {
    const current = sectionsRef.current;
    // Best-effort auto-fetch of unfetched web docs that have URLs so contact extraction works in 1 click
    for (const sec of current) {
      if (sec.excluded) continue;
      for (const src of sec.sources) {
        if (src.excluded) continue;
        if (
          src.kind === 'web_doc' &&
          src.sourceUrl?.trim() &&
          src.webFetchStatus !== 'loading' &&
          !src.cache.rawBuffer?.byteLength &&
          !src.cache.rawHtml &&
          !src.cache.extractedText
        ) {
          await handleFetchWebDocNow(sec.id, src.id);
        }
      }
    }
    const suggested = await extractSuggestedPiiPhrasesFromSources(sectionsRef.current);
    return suggested.map((item) => item.value);
  };

  const handleOpenRedaction = (
    sectionId: number,
    sourceId: number,
    options?: { page?: number; rectId?: string | null },
  ) => {
    setActiveView('compiler');
    const sec = sectionsRef.current.find((s) => s.id === sectionId);
    const src = sec?.sources.find((item) => item.id === sourceId);

    if (
      src &&
      src.kind === 'web_doc' &&
      (!src.cache.rawBuffer || src.cache.rawBuffer.byteLength === 0)
    ) {
      if (!src.sourceUrl?.trim()) {
        showActionToast(
          'warn',
          t(
            'Сначала вставьте ссылку на Google Документ / веб-PDF, затем откройте «Замазка ПДн».',
            'Paste a Google Doc / web PDF URL first, then open "Redact PII".',
          ),
        );
        return;
      }
      showActionToast(
        'neutral',
        t(
          'Загружаем веб-документ для визуальной замазки ПДн...',
          'Fetching web document for visual PII redaction...',
        ),
      );
      void handleFetchWebDocNow(sectionId, sourceId).then((fetchedType) => {
        const refreshed = sectionsRef.current
          .find((s) => s.id === sectionId)
          ?.sources.find((item) => item.id === sourceId);
        if (
          fetchedType === 'pdf' &&
          refreshed &&
          refreshed.cache.rawBuffer &&
          refreshed.cache.rawBuffer.byteLength > 0
        ) {
          setRedactionTarget({
            sectionId,
            sourceId,
            ...(options?.page !== undefined ? { initialPage: options.page } : {}),
            ...(options?.rectId !== undefined ? { focusRectId: options.rectId } : {}),
          });
        } else if (fetchedType === 'text') {
          showActionToast(
            'neutral',
            t(
              'Этот веб-документ загружен в векторном HTML/тексте — используйте список «Скрыть мои контакты / строки» справа, чтобы замаскировать адрес/email без потери текста.',
              'This web document loaded as vector HTML/text — use "Mask my contacts / strings" on the right to mask address/email while keeping selectable text.',
            ),
          );
          handleFocusPiiMaskInput();
        }
      });
      return;
    }

    setRedactionTarget({
      sectionId,
      sourceId,
      ...(options?.page !== undefined ? { initialPage: options.page } : {}),
      ...(options?.rectId !== undefined ? { focusRectId: options.rectId } : {}),
    });
  };

  const handleOpenReviewItem = (item: UnifiedReviewQueueItem) => {
    setActiveView('compiler');
    if (item.sourceId !== undefined && item.canOpenRedaction) {
      setRedactionTarget({
        sectionId: item.sectionId,
        sourceId: item.sourceId,
        ...(item.page !== undefined ? { initialPage: item.page } : {}),
        ...(item.rectId !== undefined ? { focusRectId: item.rectId } : {}),
      });
      return;
    }
    focusAndScrollSection(item.sectionId);
  };

  const handleResolveCustomReviewItem = (itemId: string) => {
    setAgentReviewItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, resolved: true } : it)),
    );
  };

  const handleClearReviewQueue = () => {
    setAgentReviewItems([]);
  };

  const handleScanPiiCandidates = async (
    options?: AgentDetectPiiOptions,
  ): Promise<AgentDetectPiiResult> => {
    const scope = options?.scope === 'all_builds' ? 'all_builds' : 'public_only';
    const applyToSources = options?.applyToSources !== false;
    const activeLocale = localeRef.current;
    const currentSections = sectionsRef.current;

    const targets: Array<{ sec: SectionItem; src: SourceItem }> = [];
    for (const sec of currentSections) {
      if (options?.sectionId !== undefined && sec.id !== options.sectionId) continue;
      for (const src of sec.sources) {
        if (options?.sourceId !== undefined && src.id !== options.sourceId) continue;
        const isWebDocPdfCandidate =
          src.kind === 'web_doc' &&
          Boolean(src.sourceUrl?.trim()) &&
          (src.fileType === 'pdf' || (src.webExportFormat || 'pdf') === 'pdf');
        if ((src.fileType === 'pdf' && src.kind !== 'missing_file') || isWebDocPdfCandidate) {
          targets.push({ sec, src });
        }
      }
    }

    if (targets.length === 0) {
      const msg =
        activeLocale === 'ru'
          ? 'В пакете нет прикреплённых PDF-документов для автопоиска ПДн.'
          : 'No attached PDF documents found to scan for PII.';
      showActionToast('neutral', msg);
      return {
        ok: true,
        scannedSourcesCount: 0,
        scannedPagesCount: 0,
        pagesWithoutTextCount: 0,
        addedCount: 0,
        appliedToSources: applyToSources,
        findings: [],
      };
    }

    setIsScanningPii(true);
    try {
      let scannedPagesCount = 0;
      let pagesWithoutTextCount = 0;
      const findings: AgentDetectPiiFinding[] = [];
      const additionsByKey = new Map<string, RedactionRect[]>();

      for (const { sec, src } of targets) {
        let activeSrc = src;
        if (
          activeSrc.kind === 'web_doc' &&
          activeSrc.sourceUrl?.trim() &&
          (!activeSrc.cache.rawBuffer || activeSrc.cache.rawBuffer.byteLength === 0)
        ) {
          await handleFetchWebDocNow(sec.id, activeSrc.id);
          activeSrc =
            sectionsRef.current
              .find((s) => s.id === sec.id)
              ?.sources.find((item) => item.id === activeSrc.id) ?? activeSrc;
        }
        if (activeSrc.fileType !== 'pdf') continue;
        const res = await scanSourcePdfForPiiLocally(activeSrc, {
          existingRedactions: activeSrc.redactions ?? [],
          scope,
          locale: activeLocale,
        });
        scannedPagesCount += res.totalPages;
        pagesWithoutTextCount += res.pagesWithoutText;
        if (res.candidates.length > 0) {
          const key = `${sec.id}:${src.id}`;
          additionsByKey.set(
            key,
            res.candidates.map((c) => c.rect),
          );
          for (const c of res.candidates) {
            findings.push({
              sectionId: sec.id,
              sectionTitle: sec.title,
              sourceId: src.id,
              fileName: src.fileName,
              page: c.rect.page,
              rectId: c.rect.id,
              category: c.category,
              reason: c.reason,
              deepLinkHash: encodeReviewDeepLinkHash({
                sectionId: sec.id,
                sourceId: src.id,
                page: c.rect.page,
                rectId: c.rect.id,
              }),
              rect: c.rect,
            });
          }
        }
      }

      if (applyToSources && findings.length > 0) {
        recordHistory(
          activeLocale === 'ru'
            ? `Автопоиск ПДн (${findings.length})`
            : `Auto-detect PII (${findings.length})`,
        );
        const nextSections = sectionsRef.current.map((sec) => ({
          ...sec,
          sources: sec.sources.map((src) => {
            const added = additionsByKey.get(`${sec.id}:${src.id}`);
            if (!added || added.length === 0) return src;
            const merged = normalizeRedactionList([...(src.redactions ?? []), ...added]);
            return {
              ...src,
              redactions: merged.length > 0 ? merged : undefined,
            };
          }),
        }));
        sectionsRef.current = nextSections;
        setSections(nextSections);
        markStaleIfCompiled();
      }

      if (findings.length > 0) {
        showActionToast(
          'ok',
          activeLocale === 'ru'
            ? `Найдено кандидатов ПДн: ${findings.length}. Они добавлены в «Витрину проверки» справа — нажмите на любой пункт для проверки.`
            : `Found ${findings.length} PII candidate(s). Added to the Review Queue on the right — click any item to verify.`,
        );
        if (options?.openFirstInModal) {
          const first = findings[0];
          handleOpenRedaction(first.sectionId, first.sourceId, {
            page: first.page,
            rectId: first.rectId,
          });
        }
      } else {
        showActionToast(
          'neutral',
          pagesWithoutTextCount > 0
            ? activeLocale === 'ru'
              ? `В текстовом слое PDF новых ПДн не найдено (листов без текстового слоя / сканов: ${pagesWithoutTextCount} — их можно закрасить вручную или через opt-in ИИ-скан).`
              : `No new PII found in PDF text layers (${pagesWithoutTextCount} scanned page(s) without text layer — redact manually or via opt-in AI scan).`
            : activeLocale === 'ru'
              ? 'В текстовом слое PDF новых кандидатов ПДн не найдено.'
              : 'No new PII candidates found in PDF text layers.',
        );
      }

      return {
        ok: true,
        scannedSourcesCount: targets.length,
        scannedPagesCount,
        pagesWithoutTextCount,
        addedCount: findings.length,
        appliedToSources: applyToSources,
        findings,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Local PII scan failed.';
      showActionToast('warn', msg);
      return {
        ok: false,
        scannedSourcesCount: targets.length,
        scannedPagesCount: 0,
        pagesWithoutTextCount: 0,
        addedCount: 0,
        appliedToSources: applyToSources,
        findings: [],
        error: msg,
      };
    } finally {
      setIsScanningPii(false);
    }
  };

  // Support `#review=s<sec>[-src<src>][-p<page>][-r<rect>]` deep links (e.g. clicked from external AI chat)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyReviewHash = () => {
      const parsed = parseReviewDeepLinkHash(window.location.hash);
      if (!parsed) return;
      const sec = sectionsRef.current.find((s) => s.id === parsed.sectionId);
      if (!sec) return;
      setActiveView('compiler');
      if (parsed.sourceId !== undefined) {
        const src = sec.sources.find((item) => item.id === parsed.sourceId);
        if (src && (src.fileType === 'pdf' || src.fileType === 'image')) {
          setRedactionTarget({
            sectionId: sec.id,
            sourceId: src.id,
            ...(parsed.page !== undefined ? { initialPage: parsed.page } : {}),
            ...(parsed.rectId !== undefined ? { focusRectId: parsed.rectId } : {}),
          });
          return;
        }
      }
      focusAndScrollSection(sec.id);
    };
    applyReviewHash();
    window.addEventListener('hashchange', applyReviewHash);
    return () => window.removeEventListener('hashchange', applyReviewHash);
  }, []);

  const handleSaveRedactions = (nextRedactions: RedactionRect[]) => {
    if (!redactionTarget) return;
    recordHistory(
      t('Редактирование замазки ПДн', 'Edit PII redaction masks'),
    );
    const { sectionId, sourceId } = redactionTarget;
    const nextSections = sectionsRef.current.map((sec) =>
      sec.id !== sectionId
        ? sec
        : {
            ...sec,
            sources: sec.sources.map((src) =>
              src.id !== sourceId
                ? src
                : {
                    ...src,
                    redactions: nextRedactions.length > 0 ? nextRedactions : undefined,
                  },
            ),
          },
    );
    sectionsRef.current = nextSections;
    setSections(nextSections);
    markStaleIfCompiled();
    setRedactionTarget(null);
    const scopeSummary = countRedactionsByScope(nextRedactions);
    const toastMsg =
      scopeSummary.total === 0
        ? t('Все маски замазки сняты с этого файла.', 'Cleared all redaction masks on this file.')
        : scopeSummary.allBuilds > 0 && scopeSummary.publicOnly > 0
          ? t(
              `Сохранено масок: ${scopeSummary.total} (${scopeSummary.allBuilds} — во все сборки, включая ведомство; ${scopeSummary.publicOnly} — только в публичную).`,
              `Saved ${scopeSummary.total} redaction mask(s): ${scopeSummary.allBuilds} for ALL builds (incl. Official) and ${scopeSummary.publicOnly} for Public only.`,
            )
          : scopeSummary.allBuilds > 0
            ? t(
                `Сохранено масок: ${scopeSummary.allBuilds}. Они необратимо впекутся ВО ВСЕ сборки (включая ведомство и публичную).`,
                `Saved ${scopeSummary.allBuilds} redaction mask(s). Permanently burned into ALL builds (both Official and Public).`,
              )
            : t(
                `Сохранено масок ПДн: ${scopeSummary.publicOnly}. Они необратимо впекутся в сборке «Публичный без ПДн».`,
                `Saved ${scopeSummary.publicOnly} PII redaction mask(s). Permanently burned into "Public (No PII)" builds.`,
              );
    showActionToast('ok', toastMsg);
  };

  const handleConfirmAndNextRedaction = (
    updatedRects: RedactionRect[],
    confirmedRectId: string,
  ) => {
    if (!redactionTarget) return;
    recordHistory(t('Подтверждение маски ПДн', 'Confirm PII redaction mask'));
    const { sectionId, sourceId } = redactionTarget;
    const nextSections = sectionsRef.current.map((sec) =>
      sec.id !== sectionId
        ? sec
        : {
            ...sec,
            sources: sec.sources.map((src) =>
              src.id !== sourceId
                ? src
                : {
                    ...src,
                    redactions: updatedRects.length > 0 ? updatedRects : undefined,
                  },
            ),
          },
    );
    sectionsRef.current = nextSections;
    setSections(nextSections);
    markStaleIfCompiled();

    const refreshedQueue = buildUnifiedReviewQueue({
      sections: nextSections,
      agentItems: agentReviewItemsRef.current,
      locale: localeRef.current,
    });
    const nextItem = findNextPendingReviewItem(refreshedQueue.items, {
      sectionId,
      sourceId,
      rectId: confirmedRectId,
    });

    if (nextItem) {
      if (nextItem.sourceId !== undefined && nextItem.canOpenRedaction) {
        setRedactionTarget({
          sectionId: nextItem.sectionId,
          sourceId: nextItem.sourceId,
          ...(nextItem.page !== undefined ? { initialPage: nextItem.page } : {}),
          ...(nextItem.rectId !== undefined ? { focusRectId: nextItem.rectId } : {}),
        });
      } else {
        setRedactionTarget(null);
        focusAndScrollSection(nextItem.sectionId);
      }
      return;
    }

    setRedactionTarget(null);
    showActionToast(
      'ok',
      t(
        'Все найденные ПДн проверены и подтверждены!',
        'All detected PII items have been reviewed and confirmed!',
      ),
    );
  };

  const handleCreateCompositeSection = (defaultTitle: string) => {
    recordHistory(t(`Создание раздела «${defaultTitle}»`, `Create section "${defaultTitle}"`));
    const secId = allocateSecId();
    const newSec: SectionItem = {
      id: secId,
      title: defaultTitle,
      printTitleInBanner: true,
      headerMode: 'top_banner',
      showCloudPanel: true,
      cloudIntro: t(
        'Полный архив документов и оригиналы материалов данного раздела в несжатом качестве доступны по ссылкам:',
        'Full uncompressed originals and supporting archive for this section are available via:',
      ),
      cloudLinks: getDefaultCloudMirrors(locale),
      lastSectionKB: null,
      sources: [],
    };
    const next = insertSectionsWithAppendixOrder(sectionsRef.current, [newSec]).sections;
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
    focusAndScrollSection(secId);
  };

  const handleCreateChapterDivider = (defaultTitle: string) => {
    const existingDividers = sectionsRef.current.filter((s) => isChapterDivider(s)).length;
    const secId = allocateSecId();
    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][
      existingDividers
    ];
    const title =
      existingDividers === 0
        ? defaultTitle
        : t(
            `Раздел ${roman || existingDividers + 1}. Материалы и приложения`,
            `Part ${roman || existingDividers + 1}. Exhibits & Appendices`,
          );
    recordHistory(t(`Добавление разделителя «${title}»`, `Add chapter divider "${title}"`));
    const newDivider: SectionItem = {
      id: secId,
      sectionKind: 'chapter_divider',
      title,
      chapterSubtitle: '',
      includeChapterToc: true,
      printTitleInBanner: false,
      headerMode: 'none',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    };
    const next = [...sectionsRef.current, newDivider];
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
    focusAndScrollSection(secId);
    setStatusTone('ok');
    setStatusMessage(
      t(
        `Добавлен титульный разделитель-глава «${title}». Перетащите его в левом меню перед нужными приложениями.`,
        `Added chapter title divider "${title}". Drag it in the left sidebar above its exhibits.`,
      ),
    );
  };

  const handleCreateWebDocSection = (defaultTitle: string) => {
    recordHistory(t(`Добавление веб-документа «${defaultTitle}»`, `Add web doc "${defaultTitle}"`));
    const secId = allocateSecId();
    const newSec: SectionItem = {
      id: secId,
      title: defaultTitle,
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: t('Оригиналы материалов доступны по ссылкам:', 'Original files are available at:'),
      cloudLinks: getDefaultCloudMirrors(locale),
      lastSectionKB: null,
      sources: [
        {
          id: allocateSrcId(),
          kind: 'web_doc',
          file: null,
          fileHandle: null,
          fileName: t('Веб-документ', 'Web document'),
          fileSizeKB: 0,
          fileType: 'pdf',
          mode: 'vector',
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          sourceUrl: '',
          webExportFormat: 'pdf',
          webFetchStatus: 'idle',
          webError: '',
          cache: createEmptyCache(),
        },
      ],
    };
    const next = [...sectionsRef.current, newSec];
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
    focusAndScrollSection(secId);
  };

  const handleCreateTextSection = (defaultTitle: string) => {
    recordHistory(t(`Добавление текстового раздела «${defaultTitle}»`, `Add text section "${defaultTitle}"`));
    const secId = allocateSecId();
    const newSec: SectionItem = {
      id: secId,
      title: defaultTitle,
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: t('Оригиналы материалов доступны по ссылкам:', 'Original files are available at:'),
      cloudLinks: getDefaultCloudMirrors(locale),
      lastSectionKB: null,
      sources: [
        {
          id: allocateSrcId(),
          kind: 'inline_text',
          file: null,
          fileHandle: null,
          fileName: t('Встроенный текст', 'Inline text'),
          fileSizeKB: 1,
          fileType: 'inline_text',
          mode: 'vector_text',
          bwScan: false,
          pageRange: '',
          inlineHeading: defaultTitle,
          inlineText: '',
          cache: createEmptyCache(),
        },
      ],
    };
    const next = [...sectionsRef.current, newSec];
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
    focusAndScrollSection(secId);
  };

  const handleLoadDemoPackage = () => {
    if (sectionsRef.current.length > 0) {
      recordHistory(t('Загрузка демо-пакета', 'Load demo package'));
    }
    const demo = createDemoSections(allocateSecId, allocateSrcId, locale);
    sectionsRef.current = demo;
    setSections(demo);
    setCompilation(null);
    setDualBundle(null);
    setMultiVolume(null);
    setIsCompilationStale(false);
    setSummaryText('');
    setStatusTone('neutral');
    setStatusMessage(
      t(
        'Демо-пакет загружен (2 обезличенных раздела + облачные зеркала). Нажмите «Скомпилировать PDF».',
        'Demo package loaded (2 anonymized sections + cloud mirrors). Click "Compile PDF".',
      ),
    );
    if (demo[0]) focusAndScrollSection(demo[0].id);
  };

  const handleClearAll = () => {
    if (sectionsRef.current.length > 0) {
      recordHistory(t('Очистка всех разделов', 'Clear all sections'));
    }
    sectionsRef.current = [];
    setSections([]);
    setSelectedSectionId(null);
    setPendingFolderFiles([]);
    setCompilation(null);
    setDualBundle(null);
    setMultiVolume(null);
    setIsCompilationStale(false);
    setSummaryText('');
    setStatusTone('neutral');
    setStatusMessage(t('Список разделов очищен.', 'All sections cleared.'));
  };

  const handleAddFilesToSection = async (sectionId: number) => {
    activeSectionTargetRef.current = sectionId;
    if (typeof window.showOpenFilePicker === 'function') {
      try {
        const handles = await window.showOpenFilePicker({
          multiple: true,
          types: [
            {
              description: t(
                'Документы и изображения (PDF, JPG, PNG, DOCX, TXT, HTML)',
                'Documents & Images (PDF, JPG, PNG, DOCX, TXT, HTML)',
              ),
              accept: {
                'application/pdf': ['.pdf'],
                'image/*': ['.jpg', '.jpeg', '.png', '.webp', '.bmp'],
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [
                  '.docx',
                ],
                'text/plain': ['.txt', '.md'],
                'text/html': ['.html', '.htm'],
              },
            },
          ],
        });
        const newSources: SourceItem[] = [];
        for (const h of handles) {
          const f = await h.getFile();
          newSources.push(makeSourceFromFile(allocateSrcId(), f, h));
        }
        setSections((prev) =>
          prev.map((s) =>
            s.id === sectionId ? { ...s, sources: [...s.sources, ...newSources] } : s,
          ),
        );
        probeAndStoreOrientations(newSources);
        markStaleIfCompiled();
        flashSection(sectionId);
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    sectionFileInputRef.current?.click();
  };

  const handleDropFilesToSection = (
    sectionId: number,
    entries: Array<{ file: File; handle: FileSystemFileHandle | null; relativePath?: string }>,
    skippedUnsupportedCount = 0,
  ) => {
    const targetSec = sectionsRef.current.find((s) => s.id === sectionId);
    if (!targetSec || isChapterDivider(targetSec)) return;

    if (entries.length === 0) {
      if (skippedUnsupportedCount > 0) {
        setStatusTone('warn');
        setStatusMessage(
          t(
            'Перетащенные файлы имеют неподдерживаемый формат. Поддерживаются PDF, JPG, PNG, WebP, DOCX, TXT, MD и HTML.',
            'Dropped files are in an unsupported format. Supported formats: PDF, JPG, PNG, WebP, DOCX, TXT, MD, and HTML.',
          ),
        );
      }
      return;
    }

    const newSources = entries.map(({ file, handle, relativePath }) =>
      makeSourceFromFile(allocateSrcId(), file, handle, relativePath),
    );
    setSections((prev) =>
      prev.map((s) =>
        s.id === sectionId ? { ...s, sources: [...s.sources, ...newSources] } : s,
      ),
    );
    probeAndStoreOrientations(newSources);
    markStaleIfCompiled();
    setSelectedSectionId(sectionId);
    flashSection(sectionId);

    const secLabel = targetSec.title.trim() || t('выбранный раздел', 'selected section');
    setStatusTone(skippedUnsupportedCount > 0 ? 'warn' : 'ok');
    setStatusMessage(
      skippedUnsupportedCount > 0
        ? t(
            `В раздел «${secLabel}» добавлено файлов: ${newSources.length} (пропущено неподдерживаемых: ${skippedUnsupportedCount}).`,
            `Added ${newSources.length} file(s) to "${secLabel}" (skipped unsupported: ${skippedUnsupportedCount}).`,
          )
        : t(
            `В раздел «${secLabel}» добавлено файлов: ${newSources.length}.`,
            `Added ${newSources.length} file(s) to "${secLabel}".`,
          ),
    );
  };

  const handleAttachMissingFile = async (sectionId: number, sourceId: number) => {
    activeMissingSlotRef.current = { sectionId, sourceId };
    if (typeof window.showOpenFilePicker === 'function') {
      try {
        const handles = await window.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: t(
                'Документы и изображения (PDF, JPG, PNG, DOCX, TXT, HTML)',
                'Documents & Images (PDF, JPG, PNG, DOCX, TXT, HTML)',
              ),
              accept: {
                'application/pdf': ['.pdf'],
                'image/*': ['.jpg', '.jpeg', '.png', '.webp', '.bmp'],
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [
                  '.docx',
                ],
                'text/plain': ['.txt', '.md'],
                'text/html': ['.html', '.htm'],
              },
            },
          ],
        });
        const handle = handles[0];
        if (handle) {
          const file = await handle.getFile();
          const hId = generateHandleId(file.name);
          void saveFileHandle(hId, handle);
          const fType = detectFileType(file.name, file.type);
          setSections((prev) =>
            prev.map((s) =>
              s.id === sectionId
                ? {
                    ...s,
                    sources: s.sources.map((src) =>
                      src.id === sourceId
                        ? {
                            ...src,
                            kind: 'file',
                            file,
                            fileHandle: handle,
                            handleId: hId,
                            fileName: file.name,
                            relativePath: src.relativePath || file.name,
                            fileSizeBytes: file.size,
                            lastModified: file.lastModified,
                            fileSizeKB: Math.max(1, Math.round(file.size / 1024)),
                            fileType: fType,
                            cache: createEmptyCache(),
                          }
                        : src,
                    ),
                  }
                : s,
            ),
          );
          markStaleIfCompiled();
          probeAndStoreOrientations([
            {
              id: sourceId,
              kind: 'file',
              file,
              fileHandle: handle,
              fileName: file.name,
              fileSizeKB: Math.max(1, Math.round(file.size / 1024)),
              fileType: fType,
              mode: 'vector',
              bwScan: false,
              pageRange: '',
              inlineHeading: '',
              inlineText: '',
              cache: createEmptyCache(),
            },
          ]);
          return;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    missingSlotInputRef.current?.click();
  };

  const handleAddWebDocToSection = (sectionId: number) => {
    const src: SourceItem = {
      id: allocateSrcId(),
      kind: 'web_doc',
      file: null,
      fileHandle: null,
      fileName: t('Веб-документ', 'Web document'),
      fileSizeKB: 0,
      fileType: 'pdf',
      mode: 'vector',
      bwScan: false,
      pageRange: '',
      inlineHeading: '',
      inlineText: '',
      sourceUrl: '',
      webExportFormat: 'pdf',
      webFetchStatus: 'idle',
      webError: '',
      cache: createEmptyCache(),
    };
    setSections((prev) =>
      prev.map((s) => (s.id === sectionId ? { ...s, sources: [...s.sources, src] } : s)),
    );
    markStaleIfCompiled();
  };

  const handleFetchWebDocNow = async (
    sectionId: number,
    sourceId: number,
  ): Promise<SourceItem['fileType'] | null> => {
    const sec = sectionsRef.current.find((s) => s.id === sectionId);
    const src = sec?.sources.find((item) => item.id === sourceId);
    if (!sec || !src) return null;

    handleUpdateSource(sectionId, sourceId, {
      webFetchStatus: 'loading',
      webError: '',
    });

    try {
      const meta = await fetchWebDocSource(src, locale, settings.webDocProxyUrl);
      let autoOrderedNotice = false;
      setSections((prev) => {
        let updatedTarget: SectionItem | null = null;
        let replacedPlaceholderWithAppendix = false;
        const mapped = prev.map((s) => {
          if (s.id !== sectionId) return s;
          const isPlaceholderTitle =
            s.title === 'Документ из Google Docs / Веб-источник' ||
            s.title === 'Google Doc / Web Document';
          const resolvedTitle =
            isPlaceholderTitle && meta.fileName
              ? meta.fileName.replace(/\.(pdf|txt|html?|docx)$/i, '')
              : s.title;
          if (
            isPlaceholderTitle &&
            resolvedTitle !== s.title &&
            parseAppendixOrderKey(resolvedTitle) !== null
          ) {
            replacedPlaceholderWithAppendix = true;
          }
          updatedTarget = {
            ...s,
            title: resolvedTitle,
            sources: s.sources.map((item) => {
              if (item.id !== sourceId) return item;
              const keepUserMode =
                Boolean(item.modeUserModified) &&
                (meta.fileType === 'pdf'
                  ? item.mode === 'vector' ||
                    item.mode === 'smart_images' ||
                    item.mode === 'hybrid_p1_vector' ||
                    item.mode === 'compress_all'
                  : meta.fileType === item.fileType);
              return {
                ...item,
                fileName: meta.fileName,
                fileSizeKB: meta.fileSizeKB,
                fileType: meta.fileType,
                mode: keepUserMode ? item.mode : meta.mode,
                detectedOrientation: meta.detectedOrientation,
                pdfDiagnostics: meta.pdfDiagnostics,
                webResolvedKind: meta.resolvedKind,
                webFetchStatus: 'loaded',
                webError: '',
              };
            }),
          };
          return updatedTarget;
        });

        if (replacedPlaceholderWithAppendix && updatedTarget) {
          const withoutTarget = mapped.filter((s) => s.id !== sectionId);
          const inserted = insertSectionsWithAppendixOrder(withoutTarget, [updatedTarget]);
          if (inserted.autoOrderedCount > 0) autoOrderedNotice = true;
          sectionsRef.current = inserted.sections;
          return inserted.sections;
        }
        sectionsRef.current = mapped;
        return mapped;
      });
      markStaleIfCompiled();
      if (!isCompilingRef.current) {
        setStatusTone('ok');
        setStatusMessage(
          t(
            `Веб-документ «${meta.fileName}» (${meta.fileSizeKB} КБ) загружен${autoOrderedNotice ? ' и автоматически вставлен по порядку приложений' : ''} — готов к компиляции в векторный PDF.`,
            `Web document "${meta.fileName}" (${meta.fileSizeKB} KB) loaded${autoOrderedNotice ? ' and auto-placed in appendix order' : ''} — ready to compile as vector PDF.`,
          ),
        );
      }
      return meta.fileType;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('Не удалось загрузить документ.', 'Failed to fetch document.');
      handleUpdateSource(sectionId, sourceId, {
        webFetchStatus: 'error',
        webError: msg,
      });
      setStatusTone('warn');
      setStatusMessage(
        t(`Ошибка загрузки веб-источника: ${msg}`, `Web document fetch failed: ${msg}`),
      );
      return null;
    }
  };

  const handleAddInlineTextToSection = (sectionId: number) => {
    const src: SourceItem = {
      id: allocateSrcId(),
      kind: 'inline_text',
      file: null,
      fileHandle: null,
      fileName: t('Встроенный текст', 'Inline text'),
      fileSizeKB: 1,
      fileType: 'inline_text',
      mode: 'vector_text',
      bwScan: false,
      pageRange: '',
      inlineHeading: '',
      inlineText: '',
      cache: createEmptyCache(),
    };
    setSections((prev) =>
      prev.map((s) => (s.id === sectionId ? { ...s, sources: [...s.sources, src] } : s)),
    );
    markStaleIfCompiled();
  };

  const handleUpdateSection = (sectionId: number, patch: Partial<SectionItem>) => {
    if ('excluded' in patch || 'containsPii' in patch) {
      const cur = sectionsRef.current.find((s) => s.id === sectionId);
      const secTitle = cur?.title || `#${sectionId}`;
      recordHistory(
        'excluded' in patch
          ? t(`Переключение раздела «${secTitle}»`, `Toggle section "${secTitle}"`)
          : t(`Метка ПДн для «${secTitle}»`, `Toggle PII flag for "${secTitle}"`),
      );
    }
    const next = sectionsRef.current.map((s) => (s.id === sectionId ? { ...s, ...patch } : s));
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
  };

  const handleMoveSection = (index: number, action: ReorderAction) => {
    const movedSec = sectionsRef.current[index];
    const movedId = movedSec?.id;
    const { next } = reorderArray(sectionsRef.current, index, action);
    if (next === sectionsRef.current) return;
    recordHistory(
      t(
        `Перемещение раздела «${movedSec?.title || `#${index + 1}`}»`,
        `Move section "${movedSec?.title || `#${index + 1}`}"`,
      ),
    );
    sectionsRef.current = next;
    if (movedId !== undefined) flashSection(movedId);
    setSections(next);
    markStaleIfCompiled();
  };

  const handleReorderSection = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    const movedSec = sectionsRef.current[fromIndex];
    recordHistory(
      t(
        `Порядок раздела «${movedSec?.title || `#${fromIndex + 1}`}»`,
        `Reorder section "${movedSec?.title || `#${fromIndex + 1}`}"`,
      ),
    );
    setLastMergeUndo(null);
    const movedId = movedSec?.id;
    const next = moveArrayItem(sectionsRef.current, fromIndex, toIndex);
    sectionsRef.current = next;
    if (movedId !== undefined) flashSection(movedId);
    setSections(next);
    markStaleIfCompiled();
  };

  const handleMergeSectionInto = (sourceIndex: number, targetIndex: number) => {
    if (sourceIndex === targetIndex) return;
    const res = mergeSections(sectionsRef.current, sourceIndex, targetIndex);
    if (res.mergedTargetId === null) return;
    const label = t(
      `Раздел «${res.mergedSourceTitle || `#${sourceIndex + 1}`}» вложен в составной раздел «${res.mergedTargetTitle || `#${targetIndex + 1}`}» (+${res.movedSourcesCount} эл.).`,
      `Merged "${res.mergedSourceTitle || `#${sourceIndex + 1}`}" into composite section "${res.mergedTargetTitle || `#${targetIndex + 1}`}" (+${res.movedSourcesCount} item(s)).`,
    );
    recordHistory(t('Объединение разделов', 'Merge sections'));
    setLastMergeUndo({ previousSections: sectionsRef.current, label });
    sectionsRef.current = res.next;
    setSections(res.next);
    flashSection(res.mergedTargetId);
    markStaleIfCompiled();
    setStatusTone('ok');
    setStatusMessage(label);
  };

  const handleUndoLastMerge = () => {
    if (!lastMergeUndo) return;
    sectionsRef.current = lastMergeUndo.previousSections;
    setSections(lastMergeUndo.previousSections);
    setLastMergeUndo(null);
    markStaleIfCompiled();
    setStatusTone('neutral');
    setStatusMessage(
      t(
        'Объединение разделов отменено — прежняя структура восстановлена.',
        'Section merge undone — previous structure restored.',
      ),
    );
  };

  const handleExtractSourceToSection = (secIndex: number, srcIndex: number) => {
    setLastMergeUndo(null);
    const res = extractSourceToSection(sectionsRef.current, secIndex, srcIndex, allocateSecId, locale);
    if (res.createdSectionId === null) return;
    recordHistory(t('Вынос элемента в отдельный раздел', 'Extract item to new section'));
    sectionsRef.current = res.next;
    setSections(res.next);
    focusAndScrollSection(res.createdSectionId);
    markStaleIfCompiled();
    setStatusTone('ok');
    setStatusMessage(
      t(
        'Элемент вынесен из составного раздела в отдельный раздел.',
        'Extracted item from composite section into its own section.',
      ),
    );
  };

  const handleRemoveSection = (index: number) => {
    const removedSec = sectionsRef.current[index];
    if (!removedSec) return;
    recordHistory(
      t(
        `Удаление раздела «${removedSec.title || `#${index + 1}`}»`,
        `Remove section "${removedSec.title || `#${index + 1}`}"`,
      ),
    );
    const removedId = removedSec.id;
    const next = sectionsRef.current.filter((_, idx) => idx !== index);
    sectionsRef.current = next;
    setSections(next);
    setSelectedSectionId((cur) => (cur === removedId ? null : cur));
    markStaleIfCompiled();
  };

  const handleUpdateSource = (
    sectionId: number,
    sourceId: number,
    patch: Partial<SourceItem>,
  ) => {
    if ('excluded' in patch) {
      const sec = sectionsRef.current.find((s) => s.id === sectionId);
      const src = sec?.sources.find((item) => item.id === sourceId);
      recordHistory(
        t(
          `Переключение элемента «${src?.fileName || `#${sourceId}`}»`,
          `Toggle item "${src?.fileName || `#${sourceId}`}"`,
        ),
      );
    }
    const next = sectionsRef.current.map((s) =>
      s.id === sectionId
        ? {
            ...s,
            sources: s.sources.map((src) =>
              src.id === sourceId ? { ...src, ...patch } : src,
            ),
          }
        : s,
    );
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
  };

  const handleMoveSource = (secIndex: number, srcIndex: number, action: ReorderAction) => {
    recordHistory(t('Перемещение элемента внутри раздела', 'Reorder item in section'));
    const next = sectionsRef.current.map((s, idx) =>
      idx === secIndex ? { ...s, sources: reorderArray(s.sources, srcIndex, action).next } : s,
    );
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
  };

  const handleRemoveSource = (secIndex: number, srcIndex: number) => {
    const src = sectionsRef.current[secIndex]?.sources[srcIndex];
    recordHistory(
      t(
        `Удаление элемента «${src?.fileName || `#${srcIndex + 1}`}»`,
        `Remove item "${src?.fileName || `#${srcIndex + 1}`}"`,
      ),
    );
    const next = sectionsRef.current.map((s, idx) =>
      idx === secIndex
        ? { ...s, sources: s.sources.filter((_, j) => j !== srcIndex) }
        : s,
    );
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
  };

  const handleEnableAllItems = () => {
    recordHistory(t('Включение всех разделов и элементов', 'Enable all sections and items'));
    const next = sectionsRef.current.map((s) => ({
      ...s,
      excluded: undefined,
      sources: s.sources.map((src) =>
        src.excluded ? { ...src, excluded: undefined } : src,
      ),
    }));
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
    const msg = t(
      'Все разделы и элементы снова включены в компиляцию PDF.',
      'All sections and items re-enabled for PDF compilation.',
    );
    showActionToast('ok', msg);
    if (!isCompilingRef.current) {
      setStatusTone('ok');
      setStatusMessage(msg);
    }
  };

  const handleApplySectionOptimization = (
    sectionId: number,
    action: OptimizationActionKind,
  ) => {
    const targetSec = sectionsRef.current.find((s) => s.id === sectionId);
    if (!targetSec) return;
    recordHistory(
      t(
        `Оптимизация раздела «${targetSec.title}»`,
        `Optimize section "${targetSec.title}"`,
      ),
    );
    const next: SectionItem[] = sectionsRef.current.map((s) => {
      if (s.id !== sectionId) return s;
      return {
        ...s,
        sources: s.sources.map((src): SourceItem => {
          if (src.kind === 'missing_file' || src.kind === 'inline_text' || src.excluded) return src;
          if (action === 'enable_bw_1bit' && (src.fileType === 'pdf' || src.fileType === 'image')) {
            const nextMode: ProcessingMode =
              src.fileType === 'pdf' && src.mode === 'vector' ? 'compress_all' : src.mode;
            return {
              ...src,
              mode: nextMode,
              modeUserModified: true,
              bwScan: true,
              bwScanUserModified: true,
            };
          }
          if (action === 'enable_smart_images' && src.fileType === 'pdf') {
            return {
              ...src,
              mode: 'smart_images' as ProcessingMode,
              modeUserModified: true,
            };
          }
          return src;
        }),
      };
    });
    sectionsRef.current = next;
    setSections(next);
    markStaleIfCompiled();
    focusAndScrollSection(sectionId);
    const msg =
      action === 'enable_bw_1bit'
        ? t(
            `Для раздела «${targetSec.title}» включён режим «Ч/Б скан 1-бит Flate» — нажмите «Скомпилировать PDF» для оценки экономии.`,
            `Enabled "1-bit B&W Flate" for "${targetSec.title}" — click "Compile PDF" to apply size savings.`,
          )
        : t(
            `Для раздела «${targetSec.title}» включено «Умное сжатие фото» (текст остаётся векторным) — перекомпилируйте PDF.`,
            `Enabled "Smart Compress" (vector text preserved) for "${targetSec.title}" — recompile PDF to apply.`,
          );
    showActionToast('ok', msg);
    if (!isCompilingRef.current) {
      setStatusTone('ok');
      setStatusMessage(msg);
    }
  };

  const handleSortAppendices = () => {
    const res = sortAppendixSectionsInPlace(sectionsRef.current);
    if (res.movedCount === 0) {
      const alreadyMsg = t(
        'Приложения уже расположены в правильном порядке.',
        'Appendices are already in order.',
      );
      showActionToast('neutral', alreadyMsg);
      if (!isCompilingRef.current) {
        setStatusTone('neutral');
        setStatusMessage(alreadyMsg);
      }
      return;
    }
    recordHistory(t('Сортировка приложений', 'Sort appendices'));
    sectionsRef.current = res.sections;
    setSections(res.sections);
    markStaleIfCompiled();
    const msg = t(
      `Приложения упорядочены по алфавиту и номерам (перемещено разделов: ${res.movedCount}).`,
      `Appendices sorted in ordinal order (${res.movedCount} section(s) repositioned).`,
    );
    showActionToast('ok', msg);
    if (!isCompilingRef.current) {
      setStatusTone('ok');
      setStatusMessage(msg);
    }
  };

  const handleExportProject = () => {
    const nowUnix = Date.now();
    const payload = serializeProjectConfig(
      settings,
      sectionsRef.current,
      projectTitle,
      projectFolderName,
      isProjectTitleLocked,
      { createdAtUnix: projectCreatedAtUnix, savedAtUnix: nowUnix },
      locale,
    );
    const jsonString = JSON.stringify(payload, null, 2);
    const fileName = buildProjectFileName(projectTitle, 'project_json', undefined, nowUnix, locale);
    triggerBlobDownload(jsonString, fileName, 'application/json;charset=utf-8');

    // Also flush immediately to linked project folder when write access is active
    const dirHandle = activeProjectDirHandleRef.current;
    if (dirHandle && isFolderAutoSaveActive && sectionsRef.current.length > 0) {
      void writeTextFileToDirectoryHandle(
        dirHandle,
        folderProjectFileName || DEFAULT_FOLDER_PROJECT_FILENAME,
        jsonString,
      ).then((ok) => {
        if (ok) {
          setLastAutoSavedAtUnix(nowUnix);
          setFolderAutoSaveState('saved');
        }
      });
    }

    const msg = t(
      `Проект обращения (включая относительные пути, настройки и точную метку времени) сохранён в файл «${fileName}».`,
      `Project saved (with relative paths, settings, and timestamp) to "${fileName}".`,
    );
    showActionToast('ok', msg);
    if (!isCompilingRef.current) {
      setStatusTone('ok');
      setStatusMessage(msg);
    }
  };

  const handleExportStandaloneHtml = async () => {
    setIsExportingHtml(true);
    const startMsg = t(
      'Сборка автономной локальной HTML-версии компилятора (со встроенными шрифтами и PDF-движком)...',
      'Building self-contained offline HTML compiler (with embedded fonts and PDF engine)...',
    );
    showActionToast('neutral', startMsg);
    if (!isCompilingRef.current) {
      setStatusTone('neutral');
      setStatusMessage(startMsg);
    }
    try {
      const isAlreadyOffline =
        typeof window !== 'undefined' &&
        (window.location.protocol === 'file:' ||
          Boolean(window.__APPEAL_EMBEDDED_ASSETS__?.isStandaloneHtml));

      if (isAlreadyOffline) {
        const clone = document.documentElement.cloneNode(true) as HTMLElement;
        clone.classList.remove('compiler-viewport-locked');
        const rootEl = clone.querySelector('#root');
        if (rootEl) rootEl.innerHTML = '';
        const htmlContent = `<!doctype html>\n${clone.outerHTML}`;
        triggerBlobDownload(htmlContent, 'Appeal_Compiler_Local.html', 'text/html;charset=utf-8');
        const doneMsg = t(
          'Локальная копия «Appeal_Compiler_Local.html» сохранена.',
          'Saved local copy "Appeal_Compiler_Local.html".',
        );
        showActionToast('ok', doneMsg);
        if (!isCompilingRef.current) {
          setStatusTone('ok');
          setStatusMessage(doneMsg);
        }
        return;
      }

      const resp = await fetch(`/api/export-standalone-html?lang=${locale}`, { method: 'GET' });
      if (!resp.ok) {
        let errMsg = t(
          `Ошибка сборки локального HTML (HTTP ${resp.status}).`,
          `Failed to build offline HTML (HTTP ${resp.status}).`,
        );
        try {
          const data = (await resp.json()) as { error?: string };
          if (data?.error) errMsg = data.error;
        } catch {
          // Keep default error message
        }
        throw new Error(errMsg);
      }

      const htmlBytes = await resp.arrayBuffer();
      const sizeMB = (htmlBytes.byteLength / (1024 * 1024)).toFixed(2);
      triggerBlobDownload(
        new Uint8Array(htmlBytes),
        'Appeal_Compiler_Local.html',
        'text/html;charset=utf-8',
      );
      const doneMsg = t(
        `Автономная HTML-версия «Appeal_Compiler_Local.html» (${sizeMB} МБ) скачана — открывайте локально двойным кликом в любом браузере без интернета и сервера.`,
        `Offline HTML bundle "Appeal_Compiler_Local.html" (${sizeMB} MB) downloaded — double-click to run locally in any browser without internet or a server.`,
      );
      showActionToast('ok', doneMsg);
      if (!isCompilingRef.current) {
        setStatusTone('ok');
        setStatusMessage(doneMsg);
      }
    } catch (err) {
      const failMsg = t(
        `Не удалось экспортировать локальный HTML: ${(err as Error).message}`,
        `Failed to export offline HTML: ${(err as Error).message}`,
      );
      showActionToast('warn', failMsg);
      if (!isCompilingRef.current) {
        setStatusTone('warn');
        setStatusMessage(failMsg);
      }
    } finally {
      setIsExportingHtml(false);
    }
  };

  const handleImportProjectFile = async (file: File) => {
    try {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      let rawJson: string | null = null;
      let originLabel = t('файла проекта JSON', 'project JSON file');
      let recoveredLegacyPdfMeta: {
        sectionsRecovered: number;
        cloudLinksRecovered: number;
        usedOutlines: boolean;
      } | null = null;

      if (isPdf) {
        originLabel = t(`PDF-шаблона «${file.name}»`, `PDF template "${file.name}"`);
        const buf = await file.arrayBuffer();
        rawJson = await extractProjectTemplateFromPdf(buf);
        if (!rawJson) {
          const legacyRecovery = await extractLegacyStructureFromPdf(buf, file.name, locale);
          if (legacyRecovery) {
            rawJson = legacyRecovery.rawJson;
            recoveredLegacyPdfMeta = {
              sectionsRecovered: legacyRecovery.sectionsRecovered,
              cloudLinksRecovered: legacyRecovery.cloudLinksRecovered,
              usedOutlines: legacyRecovery.usedOutlines,
            };
            originLabel = t(`старого PDF «${file.name}»`, `legacy PDF "${file.name}"`);
          } else {
            setStatusTone('warn');
            setStatusMessage(
              t(
                `В файле «${file.name}» не найдена структура проекта Appeal Compiler, закладки или облачные ссылки. Чтобы добавить этот PDF как документ в обращение, перетащите его в область добавления файлов.`,
                `No Appeal Compiler project metadata, PDF bookmarks, or cloud links were found in "${file.name}". To include this PDF as a regular exhibit, drag it into the file dropzone instead.`,
              ),
            );
            return;
          }
        }
      } else {
        rawJson = await file.text();
      }

      const merged = mergeImportedProjectConfig(
        rawJson,
        sections,
        allocateSecId,
        allocateSrcId,
        locale,
      );
      const importedLocked =
        typeof merged.projectTitleLocked === 'boolean'
          ? merged.projectTitleLocked
          : Boolean(merged.projectTitle && !isDefaultProjectTitle(merged.projectTitle));
      setIsProjectTitleLocked(importedLocked);
      if (merged.createdAtUnix) {
        setProjectCreatedAtUnix(merged.createdAtUnix);
      }
      if (merged.projectTitle) {
        setProjectTitle(merged.projectTitle);
      }
      if (merged.projectFolderName) {
        setProjectFolderName(merged.projectFolderName);
      }
      setSettings((prev) => ({ ...prev, ...merged.settingsPatch }));

      const legacyNote = recoveredLegacyPdfMeta
        ? t(
            ` (извлечена структура старого PDF: разделов ${recoveredLegacyPdfMeta.sectionsRecovered}${
              recoveredLegacyPdfMeta.cloudLinksRecovered > 0
                ? `, облачных зеркал ${recoveredLegacyPdfMeta.cloudLinksRecovered}`
                : ''
            }${recoveredLegacyPdfMeta.usedOutlines ? ', по закладкам' : ''}; недостающие настройки заполнены по умолчанию)`,
            ` (recovered legacy PDF structure: ${recoveredLegacyPdfMeta.sectionsRecovered} section(s)${
              recoveredLegacyPdfMeta.cloudLinksRecovered > 0
                ? `, ${recoveredLegacyPdfMeta.cloudLinksRecovered} cloud mirror(s)`
                : ''
            }${recoveredLegacyPdfMeta.usedOutlines ? ', from bookmarks' : ''}; missing fields defaulted)`,
          )
        : merged.upgradedFromLegacy
          ? t(
              ` (прежний формат${merged.sourceVersion ? ` v${merged.sourceVersion}` : ''} адаптирован, отсутствующие поля заполнены по умолчанию)`,
              ` (legacy format${merged.sourceVersion ? ` v${merged.sourceVersion}` : ''} upgraded with defaults)`,
            )
          : '';

      // If structure was recovered directly from a legacy compiled PDF without embedded JSON,
      // bind the opened PDF file itself into the recovered page-range slots immediately.
      if (recoveredLegacyPdfMeta && isPdf) {
        const bound = matchFilesToMissingSlots(merged.sections, [
          { file, handle: null, relativePath: file.name },
        ]);
        setSections(bound.sections);
        probeAndStoreOrientations(bound.sections.flatMap((sec) => sec.sources));
        setHasRestorableHandles(false);
        markStaleIfCompiled();
        setStatusTone('ok');
        setStatusMessage(
          t(
            `Проект восстановлен из ${originLabel}${legacyNote}. Файл PDF привязан к восстановленным разделам.`,
            `Project recovered from ${originLabel}${legacyNote}. The PDF file has been bound to the recovered sections.`,
          ),
        );
        return;
      }

      // Attempt automatic silent restoration of saved FileSystemHandles from IndexedDB
      if (merged.missingSlotsCount > 0) {
        const autoRestore = await restoreHandlesForSections(merged.sections, false);
        setSections(autoRestore.nextSections);
        probeAndStoreOrientations(autoRestore.nextSections.flatMap((sec) => sec.sources));
        setHasRestorableHandles(
          autoRestore.remainingMissing > 0 && autoRestore.hasStoredButNeedsGesture,
        );
        markStaleIfCompiled();

        if (autoRestore.remainingMissing === 0) {
          setStatusTone('ok');
          setStatusMessage(
            t(
              `Проект полностью восстановлен из ${originLabel}${legacyNote}: автоматически подключено ${autoRestore.restoredCount} локальных файлов по сохранённым путям!`,
              `Project fully restored from ${originLabel}${legacyNote}: automatically reconnected ${autoRestore.restoredCount} local file(s)!`,
            ),
          );
        } else {
          setStatusTone('neutral');
          setStatusMessage(
            autoRestore.restoredCount > 0
              ? t(
                  `Проект восстановлен из ${originLabel}${legacyNote}: автоподключено ${autoRestore.restoredCount} файлов, осталось привязать ${autoRestore.remainingMissing} (нажмите «Автопривязать из папки»).`,
                  `Project restored from ${originLabel}${legacyNote}: reconnected ${autoRestore.restoredCount} file(s), ${autoRestore.remainingMissing} awaiting relink (click "Auto-relink from folder").`,
                )
              : autoRestore.hasStoredButNeedsGesture
                ? t(
                    `Проект восстановлен из ${originLabel}${legacyNote}. Структура извлечена; ожидают привязки ${autoRestore.remainingMissing} локальных файлов — нажмите «Автопривязать из папки» или «Восстановить доступ».`,
                    `Project restored from ${originLabel}${legacyNote}. Structure extracted; ${autoRestore.remainingMissing} local file(s) awaiting relink — click "Auto-relink from folder" or "Restore access".`,
                  )
                : t(
                    `Проект восстановлен из ${originLabel}${legacyNote}. Структура извлечена; ожидают привязки ${autoRestore.remainingMissing} локальных файлов — нажмите «Автопривязать из папки».`,
                    `Project restored from ${originLabel}${legacyNote}. Structure extracted; ${autoRestore.remainingMissing} local file(s) awaiting relink — click "Auto-relink from folder".`,
                  ),
          );
        }
      } else {
        setSections(merged.sections);
        setHasRestorableHandles(false);
        markStaleIfCompiled();
        setStatusTone('ok');
        setStatusMessage(
          t(
            `Проект обращения успешно восстановлен из ${originLabel}${legacyNote}.`,
            `Appeal project restored from ${originLabel}${legacyNote}.`,
          ),
        );
      }
    } catch (err) {
      setStatusTone('warn');
      setStatusMessage(
        t(
          `Ошибка открытия проекта: ${(err as Error).message}`,
          `Failed to open project: ${(err as Error).message}`,
        ),
      );
    }
  };

  const runCompile = async (
    overrideSettings?: CompilerSettings,
    skipDiskRefresh = false,
    uncompressedOverride?: boolean,
  ): Promise<{ result: CompilationResult | null; aborted: boolean }> => {
    const activeSettings = overrideSettings || settings;
    const uncompressedMode =
      uncompressedOverride !== undefined
        ? uncompressedOverride
        : (activeSettings.compileMode ?? 'compressed') === 'uncompressed';
    const sectionsSnapshot = sectionsRef.current;
    const startRev = stateRevisionRef.current;
    const controller = new AbortController();
    compileAbortControllerRef.current = controller;
    setCompilingState(true);
    setStatusTone('neutral');
    try {
      const templatePayload = activeSettings.embedTemplateInPdf
        ? serializeProjectConfig(
            activeSettings,
            sectionsSnapshot,
            projectTitle,
            projectFolderName,
            isProjectTitleLocked,
            { createdAtUnix: projectCreatedAtUnix },
            locale,
          )
        : null;

      const activeAudience = activeSettings.buildAudience ?? 'official';
      const activePlaceholders = activeSettings.insertPiiPlaceholders ?? true;

      const result = await compilePackagePdf({
        sections: sectionsSnapshot,
        targetWidth: uncompressedMode ? 2200 : activeSettings.resPx,
        jpegQuality: uncompressedMode ? 0.98 : activeSettings.jpegQual,
        pageNumberPos: activeSettings.pageNumberPos,
        uncompressedMode,
        skipDiskRefresh,
        buildAudience: activeAudience,
        insertPiiPlaceholders: activePlaceholders,
        redactionStyle: normalizeRedactionStyle(activeSettings.redactionStyle),
        piiMaskPhrases: activeSettings.piiMaskPhrases,
        webDocProxyUrl: activeSettings.webDocProxyUrl,
        projectTemplate: templatePayload,
        projectTitle,
        locale,
        signal: controller.signal,
        onStatus: (msg) => setStatusMessage(msg),
        onProgress: (u) => reportCompileProgress(u),
      });

      setCompilation(result);
      setIsCompilationStale(stateRevisionRef.current !== startRev);
      setSections((prev) =>
        prev.map((s) =>
          result.sectionSizes[s.id] !== undefined
            ? { ...s, lastSectionKB: result.sectionSizes[s.id] }
            : !isSectionCompilable(s)
              ? { ...s, lastSectionKB: null }
              : s,
        ),
      );

      const summary = buildSummaryText({
        sections: sectionsSnapshot,
        totalPages: result.totalPages,
        totalKB: result.totalKB,
        sha256Hex: result.sha256Hex,
        locale,
        buildAudience: activeAudience,
        redactedPiiSectionsCount: result.redactedPiiSectionsCount ?? 0,
      });
      setSummaryText(summary);

      const publicTag =
        activeAudience === 'public_no_pii'
          ? t(
              ` [Публичная без ПДн · скрыто разделов: ${result.redactedPiiSectionsCount ?? 0}]`,
              ` [Public · No PII · ${result.redactedPiiSectionsCount ?? 0} redacted]`,
            )
          : '';
      const totalMB = (result.pdfBytes.byteLength / (1024 * 1024)).toFixed(2);
      if (uncompressedMode) {
        setStatusTone('ok');
        setStatusMessage(
          t(
            `Эталонный PDF БЕЗ СЖАТИЯ собран${publicTag}: ${result.totalKB} КБ (${totalMB} МБ, ${result.totalPages} стр.). Вы можете открыть его в браузере или скачать.`,
            `Uncompressed Master PDF compiled${publicTag}: ${result.totalKB} KB (${totalMB} MB, ${result.totalPages} pp.). You can now open or download it.`,
          ),
        );
      } else {
        const limitKB = activeSettings.targetLimitKB;
        const totalMB3 = (result.pdfBytes.byteLength / (1024 * 1024)).toFixed(3);
        if (result.totalKB <= limitKB) {
          setStatusTone('ok');
          setStatusMessage(
            t(
              `Успешно скомпилировано${publicTag}: ${result.totalKB} КБ (${totalMB3} МБ, ${result.totalPages} стр.). Запас до лимита (${limitKB} КБ): ${limitKB - result.totalKB} КБ.`,
              `Compiled successfully${publicTag}: ${result.totalKB} KB (${totalMB3} MB, ${result.totalPages} pp.). Margin below ${limitKB} KB limit: ${limitKB - result.totalKB} KB.`,
            ),
          );
        } else {
          setStatusTone('warn');
          setStatusMessage(
            t(
              `Превышение лимита (${limitKB} КБ) на ${result.totalKB - limitKB} КБ (итого ${result.totalKB} КБ)${publicTag}. Включите «Автоподгон» или уменьшите ширину/качество JPEG.`,
              `Exceeds ${limitKB} KB limit by ${result.totalKB - limitKB} KB (total ${result.totalKB} KB)${publicTag}. Enable "Auto-fit" or lower width/JPEG quality.`,
            ),
          );
        }
      }
      return { result, aborted: false };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setStatusTone('neutral');
        setStatusMessage(t('Компиляция отменена.', 'Compilation cancelled.'));
        return { result: null, aborted: true };
      }
      setStatusTone('warn');
      setStatusMessage(
        t(
          `Ошибка компиляции: ${(err as Error).message}`,
          `Compilation error: ${(err as Error).message}`,
        ),
      );
      return { result: null, aborted: false };
    } finally {
      if (compileAbortControllerRef.current === controller) {
        compileAbortControllerRef.current = null;
      }
      setCompilingState(false);
    }
  };

  const runAdaptiveAutoFit = async (
    skipInitialDiskRefresh: boolean,
    baseSettingsOverride?: CompilerSettings,
  ) => {
    if (!sectionsRef.current.some((s) => isSectionCompilable(s))) return;
    const baseSettings = baseSettingsOverride || settings;
    const activeAudience = baseSettings.buildAudience ?? 'official';
    const activePlaceholders = baseSettings.insertPiiPlaceholders ?? true;
    const controller = new AbortController();
    compileAbortControllerRef.current = controller;
    setCompilingState(true);
    setStatusTone('neutral');
    const limitKB = baseSettings.targetLimitKB;
    const sectionsSnapshot = sectionsRef.current;

    try {
      if (!skipInitialDiskRefresh) {
        setStatusMessage(
          t(
            'Обновление источников перед автоподгоном...',
            'Refreshing sources before auto-fit...',
          ),
        );
        await refreshAllFilesFromDisk(
          sectionsSnapshot,
          (msg) => setStatusMessage(msg),
          locale,
          baseSettings.webDocProxyUrl,
        );
        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
      }

      const tuneResult = await runAdaptiveAutoTune({
        initialResPx: baseSettings.resPx,
        limitKB,
        minResPx: MIN_AUTO_TUNE_RES_PX,
        minQuality: MIN_AUTO_TUNE_QUALITY,
        evaluate: async (resPx, jpegQual, stepIndex, maxIterations, phase) => {
          const phaseLabelRu =
            phase === 'resolution'
              ? 'подбор ширины'
              : phase === 'floor'
                ? 'дожатие к минимуму'
                : 'точная доводка JPEG';
          const phaseLabelEn =
            phase === 'resolution'
              ? 'width fit'
              : phase === 'floor'
                ? 'minimum-floor squeeze'
                : 'fine JPEG tuning';
          setStatusMessage(
            t(
              `Автоподгон (${phaseLabelRu}, шаг ${stepIndex}/${maxIterations}): ${resPx} px, JPEG = ${jpegQual.toFixed(2)}...`,
              `Auto-fit (${phaseLabelEn}, step ${stepIndex}/${maxIterations}): ${resPx} px, JPEG = ${jpegQual.toFixed(2)}...`,
            ),
          );
          const res = await compilePackagePdf({
            sections: sectionsSnapshot,
            targetWidth: resPx,
            jpegQuality: jpegQual,
            pageNumberPos: baseSettings.pageNumberPos,
            uncompressedMode: false,
            skipDiskRefresh: true,
            buildAudience: activeAudience,
            webDocProxyUrl: baseSettings.webDocProxyUrl,
            insertPiiPlaceholders: activePlaceholders,
            redactionStyle: normalizeRedactionStyle(baseSettings.redactionStyle),
            piiMaskPhrases: baseSettings.piiMaskPhrases,
            projectTitle,
            locale,
            signal: controller.signal,
            onProgress: (u) => {
              const passStart = ((stepIndex - 1) / Math.max(1, maxIterations)) * 0.85;
              const passEnd = (stepIndex / Math.max(1, maxIterations)) * 0.85;
              reportCompileProgress(u, {
                stageLabel: t(`Автоподгон ${stepIndex}/${maxIterations}`, `Auto-fit ${stepIndex}/${maxIterations}`),
                rangeStart: passStart,
                rangeEnd: passEnd,
              });
            },
          });
          return {
            totalKB: res.totalKB,
            vectorKB: res.vectorKB,
            rasterKB: res.rasterKB,
          };
        },
      });

      const tunedSettings: CompilerSettings = {
        ...baseSettings,
        resPx: tuneResult.resPx,
        jpegQual: tuneResult.jpegQual,
      };
      setSettings(tunedSettings);
      await runCompile(tunedSettings, true, false);

      if (!tuneResult.reachedLimit && !controller.signal.aborted) {
        const vectorExceeds = tuneResult.vectorKB >= limitKB;
        setStatusTone('warn');
        setStatusMessage(
          vectorExceeds
            ? t(
                `Достигнут минимум (${tuneResult.resPx} px, JPEG ${tuneResult.jpegQual.toFixed(2)}), итого ${tuneResult.totalKB} КБ > ${limitKB} КБ: векторный слой сам занимает ${tuneResult.vectorKB} КБ (растр ${tuneResult.rasterKB} КБ). Переведите тяжёлые PDF с фото в режим «Умное сжатие».`,
                `Reached floor (${tuneResult.resPx} px, JPEG ${tuneResult.jpegQual.toFixed(2)}), total ${tuneResult.totalKB} KB > ${limitKB} KB: vector layer alone is ${tuneResult.vectorKB} KB (raster ${tuneResult.rasterKB} KB). Switch heavy photo PDFs to "Smart compress".`,
              )
            : t(
                `Достигнут минимум (${tuneResult.resPx} px, JPEG ${tuneResult.jpegQual.toFixed(2)}), итого ${tuneResult.totalKB} КБ > ${limitKB} КБ (вектор ${tuneResult.vectorKB} КБ, растр ${tuneResult.rasterKB} КБ). Включите «Ч/Б скан» (1-бит) для сканов документов или «Умное сжатие» для PDF с фото.`,
                `Reached floor (${tuneResult.resPx} px, JPEG ${tuneResult.jpegQual.toFixed(2)}), total ${tuneResult.totalKB} KB > ${limitKB} KB (vector ${tuneResult.vectorKB} KB, raster ${tuneResult.rasterKB} KB). Enable "B&W scan" (1-bit) for document scans or "Smart compress" for photo PDFs.`,
              ),
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setStatusTone('neutral');
        setStatusMessage(t('Автоподгон отменён.', 'Auto-fit cancelled.'));
      } else {
        setStatusTone('warn');
        setStatusMessage(
          t(
            `Ошибка автоподгона: ${(err as Error).message}`,
            `Auto-fit error: ${(err as Error).message}`,
          ),
        );
      }
      if (compileAbortControllerRef.current === controller) {
        compileAbortControllerRef.current = null;
      }
      setCompilingState(false);
    }
  };

  const handlePrimaryCompile = async () => {
    if (!hasActiveSources || isCompilingRef.current) return;
    const mode = settings.compileMode ?? 'compressed';
    if (mode === 'uncompressed') {
      await runCompile(settings, false, true);
      return;
    }
    const autoFitOn = settings.autoFit ?? true;
    let pass1Settings = settings;
    if (autoFitOn) {
      const ceiling = getAutoFitCeilingForLimitKB(settings.targetLimitKB);
      if (settings.resPx !== ceiling.resPx || settings.jpegQual !== ceiling.jpegQual) {
        pass1Settings = {
          ...settings,
          resPx: ceiling.resPx,
          jpegQual: ceiling.jpegQual,
        };
      }
    }
    const { result, aborted } = await runCompile(pass1Settings, false, false);
    if (aborted || !result) return;
    if (autoFitOn && result.totalKB > pass1Settings.targetLimitKB) {
      await runAdaptiveAutoFit(true, pass1Settings);
    } else if (autoFitOn && pass1Settings !== settings) {
      setSettings(pass1Settings);
    }
  };

  const handleCompileDualBundle = async () => {
    if (!sectionsRef.current.some((s) => isSectionCompilable(s)) || isCompilingRef.current) {
      return {
        ok: false,
        error: t('Нет активных источников для сборки.', 'No active sources to compile.'),
      };
    }

    const startRev = stateRevisionRef.current;
    const isMaster = (settings.compileMode ?? 'compressed') === 'uncompressed';
    const autoFitOn = !isMaster && (settings.autoFit ?? true);
    const limitKB = settings.targetLimitKB;
    const sectionsSnapshot = sectionsRef.current;
    const activePlaceholders = settings.insertPiiPlaceholders ?? true;

    const controller = new AbortController();
    compileAbortControllerRef.current = controller;
    setCompilingState(true);
    setDualBundle(null);
    setMultiVolume(null);
    setStatusTone('neutral');

    try {
      setStatusMessage(
        t(
          'Комплектная сборка (1/2): обновление источников и компиляция Официального PDF...',
          'Dual build (1/2): refreshing sources and compiling Official PDF...',
        ),
      );

      await refreshAllFilesFromDisk(
        sectionsSnapshot,
        (msg) => setStatusMessage(msg),
        locale,
        settings.webDocProxyUrl,
      );
      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const compileForAudience = async (
        audience: 'official' | 'public_no_pii',
        stepLabelRu: string,
        stepLabelEn: string,
      ): Promise<{ result: CompilationResult; tunedResPx: number; tunedQual: number }> => {
        let baseResPx = settings.resPx;
        let baseQual = settings.jpegQual;
        if (autoFitOn) {
          const ceiling = getAutoFitCeilingForLimitKB(limitKB);
          baseResPx = ceiling.resPx;
          baseQual = ceiling.jpegQual;
        }

        const buildTemplate = (resPx: number, jpegQual: number) =>
          settings.embedTemplateInPdf
            ? serializeProjectConfig(
                {
                  ...settings,
                  resPx,
                  jpegQual,
                  buildAudience: audience,
                },
                sectionsSnapshot,
                projectTitle,
                projectFolderName,
                isProjectTitleLocked,
                { createdAtUnix: projectCreatedAtUnix },
                locale,
              )
            : null;

        setStatusMessage(t(stepLabelRu, stepLabelEn));
        let res = await compilePackagePdf({
          sections: sectionsSnapshot,
          targetWidth: isMaster ? 2200 : baseResPx,
          jpegQuality: isMaster ? 0.98 : baseQual,
          pageNumberPos: settings.pageNumberPos,
          uncompressedMode: isMaster,
          skipDiskRefresh: true,
          buildAudience: audience,
          insertPiiPlaceholders: activePlaceholders,
          redactionStyle: normalizeRedactionStyle(settings.redactionStyle),
          piiMaskPhrases: settings.piiMaskPhrases,
          webDocProxyUrl: settings.webDocProxyUrl,
          projectTemplate: buildTemplate(baseResPx, baseQual),
          projectTitle,
          locale,
          signal: controller.signal,
          onStatus: (msg) => setStatusMessage(msg),
          onProgress: (u) => {
            const isFirst = audience === 'official';
            reportCompileProgress(u, {
              stageLabel: isFirst ? t('1/2 Ведомству', '1/2 Official') : t('2/2 Без ПДн', '2/2 No PII'),
              rangeStart: isFirst ? 0 : 0.5,
              rangeEnd: isFirst ? 0.5 : 1,
            });
          },
        });

        let tunedResPx = baseResPx;
        let tunedQual = baseQual;

        if (autoFitOn && res.totalKB > limitKB) {
          const tuneResult = await runAdaptiveAutoTune({
            initialResPx: baseResPx,
            limitKB,
            minResPx: MIN_AUTO_TUNE_RES_PX,
            minQuality: MIN_AUTO_TUNE_QUALITY,
            evaluate: async (resPx, jpegQual, stepIndex, maxIterations) => {
              setStatusMessage(
                t(
                  `${stepLabelRu} автоподгон (${stepIndex}/${maxIterations}): ${resPx} px, JPEG ${jpegQual.toFixed(2)}...`,
                  `${stepLabelEn} auto-fit (${stepIndex}/${maxIterations}): ${resPx} px, JPEG ${jpegQual.toFixed(2)}...`,
                ),
              );
              const probeRes = await compilePackagePdf({
                sections: sectionsSnapshot,
                targetWidth: resPx,
                jpegQuality: jpegQual,
                pageNumberPos: settings.pageNumberPos,
                uncompressedMode: false,
                skipDiskRefresh: true,
                buildAudience: audience,
                insertPiiPlaceholders: activePlaceholders,
                redactionStyle: normalizeRedactionStyle(settings.redactionStyle),
                piiMaskPhrases: settings.piiMaskPhrases,
                webDocProxyUrl: settings.webDocProxyUrl,
                projectTitle,
                locale,
                signal: controller.signal,
                onProgress: (u) => {
                  const isFirst = audience === 'official';
                  reportCompileProgress(u, {
                    stageLabel: isFirst
                      ? t(`1/2 Подгон ${stepIndex}`, `1/2 Fit ${stepIndex}`)
                      : t(`2/2 Подгон ${stepIndex}`, `2/2 Fit ${stepIndex}`),
                    rangeStart: isFirst ? 0.15 : 0.65,
                    rangeEnd: isFirst ? 0.45 : 0.95,
                  });
                },
              });
              return {
                totalKB: probeRes.totalKB,
                vectorKB: probeRes.vectorKB,
                rasterKB: probeRes.rasterKB,
              };
            },
          });
          tunedResPx = tuneResult.resPx;
          tunedQual = tuneResult.jpegQual;
          res = await compilePackagePdf({
            sections: sectionsSnapshot,
            targetWidth: tunedResPx,
            jpegQuality: tunedQual,
            pageNumberPos: settings.pageNumberPos,
            uncompressedMode: false,
            skipDiskRefresh: true,
            buildAudience: audience,
            insertPiiPlaceholders: activePlaceholders,
            redactionStyle: normalizeRedactionStyle(settings.redactionStyle),
            piiMaskPhrases: settings.piiMaskPhrases,
            webDocProxyUrl: settings.webDocProxyUrl,
            projectTemplate: buildTemplate(tunedResPx, tunedQual),
            projectTitle,
            locale,
            signal: controller.signal,
          });
        }

        return { result: res, tunedResPx, tunedQual };
      };

      const officialPass = await compileForAudience(
        'official',
        'Комплектная сборка (1/2): Официальный PDF для ведомства...',
        'Dual build (1/2): Official agency PDF...',
      );
      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const publicPass = await compileForAudience(
        'public_no_pii',
        'Комплектная сборка (2/2): Публичный PDF без ПДн...',
        'Dual build (2/2): Public No-PII PDF...',
      );
      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const { officialFileName, publicFileName } = buildDualBundleFilenames(
        projectTitle,
        isMaster,
        locale,
      );

      const bundle: DualBundleResult = {
        official: officialPass.result,
        publicNoPii: publicPass.result,
        officialFileName,
        publicFileName,
        isUncompressed: isMaster,
      };
      setDualBundle(bundle);

      const preferredAudience = settings.buildAudience ?? 'official';
      const primaryResult =
        preferredAudience === 'public_no_pii' ? publicPass.result : officialPass.result;
      setCompilation(primaryResult);
      setIsCompilationStale(stateRevisionRef.current !== startRev);

      if (!isMaster && autoFitOn) {
        setSettings((prev) => ({
          ...prev,
          resPx: officialPass.tunedResPx,
          jpegQual: officialPass.tunedQual,
        }));
      }

      setSections((prev) =>
        prev.map((s) =>
          primaryResult.sectionSizes[s.id] !== undefined
            ? { ...s, lastSectionKB: primaryResult.sectionSizes[s.id] }
            : !isSectionCompilable(s)
              ? { ...s, lastSectionKB: null }
              : s,
        ),
      );

      const summary = buildSummaryText({
        sections: sectionsSnapshot,
        totalPages: primaryResult.totalPages,
        totalKB: primaryResult.totalKB,
        sha256Hex: primaryResult.sha256Hex,
        locale,
        buildAudience: preferredAudience,
        redactedPiiSectionsCount: primaryResult.redactedPiiSectionsCount ?? 0,
      });
      setSummaryText(summary);

      const overOfficial = !isMaster && officialPass.result.totalKB > limitKB;
      const overPublic = !isMaster && publicPass.result.totalKB > limitKB;
      setStatusTone(overOfficial || overPublic ? 'warn' : 'ok');
      setStatusMessage(
        t(
          `Комплект из 2 PDF собран: Ведомству — ${officialPass.result.totalKB} КБ (${officialPass.result.totalPages} стр.), Публичный без ПДн — ${publicPass.result.totalKB} КБ (${publicPass.result.totalPages} стр., скрыто ПДн-разделов: ${publicPass.result.redactedPiiSectionsCount ?? 0}).`,
          `Dual PDF bundle ready: Official — ${officialPass.result.totalKB} KB (${officialPass.result.totalPages} pp.), Public No PII — ${publicPass.result.totalKB} KB (${publicPass.result.totalPages} pp., ${publicPass.result.redactedPiiSectionsCount ?? 0} PII section(s) redacted).`,
        ),
      );

      return {
        ok: true,
        bundle,
        official: {
          fileName: officialFileName,
          totalKB: officialPass.result.totalKB,
          totalPages: officialPass.result.totalPages,
          sha256Hex: officialPass.result.sha256Hex,
        },
        publicNoPii: {
          fileName: publicFileName,
          totalKB: publicPass.result.totalKB,
          totalPages: publicPass.result.totalPages,
          sha256Hex: publicPass.result.sha256Hex,
          redactedPiiSectionsCount: publicPass.result.redactedPiiSectionsCount ?? 0,
        },
      };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setStatusTone('neutral');
        setStatusMessage(t('Комплектная сборка отменена.', 'Dual build cancelled.'));
        return { ok: false, aborted: true };
      }
      const msg = (err as Error)?.message || String(err);
      setStatusTone('warn');
      setStatusMessage(
        t(`Ошибка комплектной сборки: ${msg}`, `Dual build error: ${msg}`),
      );
      return { ok: false, error: msg };
    } finally {
      if (compileAbortControllerRef.current === controller) {
        compileAbortControllerRef.current = null;
      }
      setCompilingState(false);
    }
  };

  const handleDownloadDualBundle = (target: 'official' | 'public_no_pii' | 'both') => {
    if (!dualBundle) return;
    if (target === 'official' || target === 'both') {
      triggerBlobDownload(
        new Uint8Array(dualBundle.official.pdfBytes),
        dualBundle.officialFileName,
        'application/pdf',
      );
    }
    if (target === 'public_no_pii') {
      triggerBlobDownload(
        new Uint8Array(dualBundle.publicNoPii.pdfBytes),
        dualBundle.publicFileName,
        'application/pdf',
      );
    } else if (target === 'both') {
      window.setTimeout(() => {
        triggerBlobDownload(
          new Uint8Array(dualBundle.publicNoPii.pdfBytes),
          dualBundle.publicFileName,
          'application/pdf',
        );
      }, 260);
    }
  };

  const handleExportReleaseZip = async (): Promise<AgentReleaseZipResult> => {
    if (!hasActiveSources || isCompilingRef.current || isExportingZip) {
      return { ok: false, error: 'No active sources or export already in progress.' };
    }

    try {
      let activeBundle: DualBundleResult | null =
        dualBundle && !isCompilationStale ? dualBundle : null;

      if (!activeBundle) {
        const dualRes = await handleCompileDualBundle();
        if (!dualRes.ok || !('bundle' in dualRes) || !dualRes.bundle) {
          return { ok: false, error: dualRes.error || 'Dual bundle compilation did not complete.' };
        }
        activeBundle = dualRes.bundle;
      }

      setIsExportingZip(true);
      setStatusTone('neutral');
      setStatusMessage(
        t(
          'Упаковка оффлайн ZIP-релиза (Official + Public PDF, опись SHA-256, текст веб-формы, шаблон JSON)...',
          'Packaging offline Release ZIP (Official + Public PDFs, SHA-256 inventory, web-form text, JSON template)...',
        ),
      );

      const sectionsSnapshot = sectionsRef.current;
      const officialSummary = buildSummaryText({
        sections: sectionsSnapshot,
        totalPages: activeBundle.official.totalPages,
        totalKB: activeBundle.official.totalKB,
        sha256Hex: activeBundle.official.sha256Hex,
        locale,
        buildAudience: 'official',
        redactedPiiSectionsCount: 0,
      });
      const publicHashBlock =
        locale === 'en'
          ? `\n\n--- PUBLIC (NO PII) PDF ---\nFile: ${activeBundle.publicFileName}\nPages: ${activeBundle.publicNoPii.totalPages} | Size: ${activeBundle.publicNoPii.totalKB} KB\nSHA-256: ${activeBundle.publicNoPii.sha256Hex}\nRedacted PII sections: ${activeBundle.publicNoPii.redactedPiiSectionsCount ?? 0} | Visually redacted pages: ${activeBundle.publicNoPii.redactedPagesCount ?? 0}`
          : `\n\n--- ПУБЛИЧНЫЙ PDF (БЕЗ ПДн) ---\nФайл: ${activeBundle.publicFileName}\nСтраниц: ${activeBundle.publicNoPii.totalPages} | Размер: ${activeBundle.publicNoPii.totalKB} КБ\nSHA-256: ${activeBundle.publicNoPii.sha256Hex}\nСкрыто ПДн-разделов: ${activeBundle.publicNoPii.redactedPiiSectionsCount ?? 0} | Страниц с замазкой ПДн: ${activeBundle.publicNoPii.redactedPagesCount ?? 0}`;
      const combinedSummary = `${officialSummary}${publicHashBlock}`;

      let webFormText = '';
      const activeNonDividers = sectionsSnapshot.filter(
        (sec) => !sec.excluded && !isChapterDivider(sec) && isSectionCompilable(sec),
      );
      const preferredTextSec =
        activeNonDividers.find(
          (sec) =>
            !sec.containsPii &&
            sec.sources.some(
              (src) =>
                !src.excluded &&
                (src.fileType === 'text' ||
                  src.fileType === 'docx' ||
                  src.fileType === 'inline_text' ||
                  src.kind === 'web_doc' ||
                  src.kind === 'inline_text'),
            ),
        ) ?? activeNonDividers.find((sec) => !sec.containsPii) ?? activeNonDividers[0];

      if (preferredTextSec) {
        try {
          const rawBody = await extractSectionPlainText(preferredTextSec);
          if (rawBody.trim()) {
            const report = buildPortalWebFormReport({
              bodyText: rawBody,
              summaryText: combinedSummary,
              includeSummary: false,
              locale,
            });
            webFormText = report.combinedText;
          }
        } catch {
          // Non-fatal: omit web-form plain text if the primary section has no extractable text
        }
      }

      const rawConfig = serializeProjectConfig(
        { ...settings, buildAudience: 'public_no_pii' },
        sectionsSnapshot,
        projectTitle,
        projectFolderName,
        isProjectTitleLocked,
        { createdAtUnix: projectCreatedAtUnix },
        locale,
      );
      const sanitizedConfig = sanitizeProjectTemplateForPublicPdf(rawConfig, locale);

      const zipResult = await buildReleaseZipBytes({
        projectTitle,
        locale,
        official: {
          fileName: activeBundle.officialFileName,
          result: activeBundle.official,
        },
        publicNoPii: {
          fileName: activeBundle.publicFileName,
          result: activeBundle.publicNoPii,
        },
        multiVolume: !isCompilationStale ? multiVolume : null,
        summaryText: combinedSummary,
        webFormText: webFormText || undefined,
        sanitizedProjectConfig: sanitizedConfig,
      });

      triggerBlobDownload(
        new Uint8Array(zipResult.zipBytes),
        zipResult.fileName,
        'application/zip',
      );

      const okMsg = t(
        `ZIP-релиз «${zipResult.fileName}» (${zipResult.sizeKB} КБ, файлов: ${zipResult.entryPaths.length}) собран локально и скачан.`,
        `Release ZIP "${zipResult.fileName}" (${zipResult.sizeKB} KB, ${zipResult.entryPaths.length} files) built locally and downloaded.`,
      );
      setStatusTone('ok');
      setStatusMessage(okMsg);
      showActionToast('ok', okMsg);
      return {
        ok: true,
        fileName: zipResult.fileName,
        sizeKB: zipResult.sizeKB,
        entryPaths: zipResult.entryPaths,
        officialSha256: activeBundle.official.sha256Hex,
        publicSha256: activeBundle.publicNoPii.sha256Hex,
      };
    } catch (err) {
      const msg = (err as Error)?.message || String(err);
      setStatusTone('warn');
      setStatusMessage(
        t(`Ошибка упаковки ZIP-релиза: ${msg}`, `Release ZIP error: ${msg}`),
      );
      return { ok: false, error: msg };
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleCompileMultiVolume = async (overrideLimitKB?: number) => {
    if (isCompilingRef.current) {
      return { ok: false, error: 'Compilation already in progress.' };
    }
    if (!sectionsRef.current.some((s) => isSectionCompilable(s))) {
      return {
        ok: false,
        error: t(
          'Нет включённых разделов для разбиения на тома.',
          'No enabled sections to split into volumes.',
        ),
      };
    }

    const startRev = stateRevisionRef.current;
    const isMaster = (settings.compileMode ?? 'compressed') === 'uncompressed';
    const effectiveLimitKB = Math.max(
      150,
      Math.floor(overrideLimitKB ?? settings.targetLimitKB ?? 1945),
    );
    const buildAudience = settings.buildAudience ?? 'official';
    const insertPiiPlaceholders = settings.insertPiiPlaceholders ?? true;
    const sectionsSnapshot = sectionsRef.current;

    const controller = new AbortController();
    compileAbortControllerRef.current = controller;
    setCompilingState(true);
    setMultiVolume(null);
    setStatusTone('neutral');

    try {
      const templatePayload = settings.embedTemplateInPdf
        ? serializeProjectConfig(
            settings,
            sectionsSnapshot,
            projectTitle,
            projectFolderName,
            isProjectTitleLocked,
          )
        : null;

      const measuredSizes =
        compilation &&
        !isCompilationStale &&
        (compilation.buildAudience ?? 'official') === buildAudience &&
        Boolean(compilation.isUncompressed) === isMaster
          ? compilation.sectionSizes
          : undefined;

      const res = await compileMultiVolumePackage({
        sections: sectionsSnapshot,
        targetLimitKB: effectiveLimitKB,
        targetWidth: settings.resPx,
        jpegQuality: settings.jpegQual,
        pageNumberPos: settings.pageNumberPos,
        uncompressedMode: isMaster,
        buildAudience,
        insertPiiPlaceholders,
        redactionStyle: normalizeRedactionStyle(settings.redactionStyle),
        piiMaskPhrases: settings.piiMaskPhrases,
        webDocProxyUrl: settings.webDocProxyUrl,
        projectTemplate: templatePayload,
        projectTitle,
        measuredSectionSizes: measuredSizes,
        locale,
        signal: controller.signal,
        onStatus: (msg) => setStatusMessage(msg),
        onProgress: (u) =>
          reportCompileProgress(u, {
            stageLabel: t('Тома', 'Volumes'),
          }),
      });

      setMultiVolume(res);
      setSummaryText(res.combinedSummaryText);
      if (stateRevisionRef.current === startRev) {
        setIsCompilationStale(false);
      }

      const anyOver = res.volumes.some((v) => v.exceedsLimit);
      setStatusTone(anyOver ? 'warn' : 'ok');
      setStatusMessage(
        anyOver
          ? t(
              `Разбито на ${res.volumes.length} тома(ов) (${res.totalPages} стр., ${res.totalKB} КБ). Внимание: отдельные страницы превышают ${effectiveLimitKB} КБ — понизьте ширину/JPEG.`,
              `Split into ${res.volumes.length} volume(s) (${res.totalPages} pp., ${res.totalKB} KB). Warning: an individual page still exceeds ${effectiveLimitKB} KB — lower width/JPEG.`,
            )
          : t(
              `Готово ${res.volumes.length} тома(ов) ≤ ${effectiveLimitKB} КБ (всего ${res.totalPages} стр., ${res.totalKB} КБ). Сводная SHA-256 опись обновлена.`,
              `Built ${res.volumes.length} volume(s) ≤ ${effectiveLimitKB} KB (${res.totalPages} pp., ${res.totalKB} KB total). Combined SHA-256 inventory updated.`,
            ),
      );

      return {
        ok: true,
        targetLimitKB: res.targetLimitKB,
        totalPages: res.totalPages,
        totalKB: res.totalKB,
        combinedSummaryText: res.combinedSummaryText,
        volumes: res.volumes.map((v) => ({
          volumeIndex: v.volumeIndex,
          totalVolumes: v.totalVolumes,
          fileName: v.fileName,
          totalKB: v.totalKB,
          totalPages: v.totalPages,
          sha256Hex: v.sha256Hex,
          sectionTitles: v.sectionTitles,
          exceedsLimit: v.exceedsLimit,
        })),
      };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setStatusTone('neutral');
        setStatusMessage(t('Разбиение на тома отменено.', 'Multi-volume split cancelled.'));
        return { ok: false, aborted: true };
      }
      const msg = (err as Error)?.message || String(err);
      setStatusTone('warn');
      setStatusMessage(
        t(`Ошибка разбиения на тома: ${msg}`, `Multi-volume split error: ${msg}`),
      );
      return { ok: false, error: msg };
    } finally {
      if (compileAbortControllerRef.current === controller) {
        compileAbortControllerRef.current = null;
      }
      setCompilingState(false);
    }
  };

  const handleDownloadVolume = (volumeIndex: number | 'all') => {
    if (!multiVolume) return;
    if (volumeIndex === 'all') {
      multiVolume.volumes.forEach((vol, idx) => {
        window.setTimeout(() => {
          triggerBlobDownload(new Uint8Array(vol.pdfBytes), vol.fileName, 'application/pdf');
        }, idx * 260);
      });
      return;
    }
    const found = multiVolume.volumes.find((v) => v.volumeIndex === volumeIndex);
    if (!found) return;
    triggerBlobDownload(new Uint8Array(found.pdfBytes), found.fileName, 'application/pdf');
  };

  // Keyboard shortcuts: Ctrl+Enter compiles; Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo & redo workspace structure
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 'Enter') {
        if (activeView === 'compiler' && hasActiveSources && !isCompiling) {
          e.preventDefault();
          void handlePrimaryCompile();
        }
        return;
      }
      if (activeView !== 'compiler' || isCompiling) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toUpperCase() || '';
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        activeEl?.isContentEditable
      ) {
        return;
      }
      const lower = e.key.toLowerCase();
      if (lower === 'z' && !e.shiftKey && !e.altKey) {
        if (historyRef.current.past.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((lower === 'z' && e.shiftKey && !e.altKey) || (lower === 'y' && !e.shiftKey && !e.altKey)) {
        if (historyRef.current.future.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleDownloadPdf = () => {
    if (!compilation) return;
    const audience = compilation.buildAudience ?? 'official';
    if (compilation.isUncompressed) {
      const sizeMB = (compilation.pdfBytes.byteLength / (1024 * 1024)).toFixed(2);
      const fileName = buildProjectFileName(
        projectTitle,
        'uncompressed_pdf',
        `${sizeMB}MB`,
        undefined,
        locale,
        audience,
      );
      triggerBlobDownload(new Uint8Array(compilation.pdfBytes), fileName, 'application/pdf');
      return;
    }
    const fileName = buildProjectFileName(
      projectTitle,
      'compressed_pdf',
      `${compilation.totalKB}KB`,
      undefined,
      locale,
      audience,
    );
    triggerBlobDownload(new Uint8Array(compilation.pdfBytes), fileName, 'application/pdf');
  };

  const handleDownloadSingleSection = async (secIndex: number) => {
    const sec = sectionsRef.current[secIndex];
    if (
      !sec ||
      (!isChapterDivider(sec) && !sec.sources.some((s) => isSourceCompilable(s)))
    ) {
      setStatusTone('warn');
      setStatusMessage(
        t(
          'В выбранном разделе нет включённых файлов или текста.',
          'This section has no enabled files or text.',
        ),
      );
      return;
    }
    const controller = new AbortController();
    compileAbortControllerRef.current = controller;
    setCompilingState(true);
    setStatusTone('neutral');
    try {
      const chapterChildTitles = isChapterDivider(sec)
        ? getChapterChildTitles(sectionsRef.current, secIndex, locale)
        : [];
      const { bytes, sizeKB } = await compileSingleSectionPdf({
        section: sec,
        targetWidth: settings.resPx,
        jpegQuality: settings.jpegQual,
        chapterChildTitles,
        webDocProxyUrl: settings.webDocProxyUrl,
        redactionStyle: normalizeRedactionStyle(settings.redactionStyle),
        locale,
        signal: controller.signal,
        onStatus: (msg) => setStatusMessage(msg),
      });
      const safeName = (sec.title || t('Razdel', 'Section'))
        .replace(/[^\wа-яА-ЯёЁ0-9_-]+/g, '_')
        .slice(0, 60);
      triggerBlobDownload(new Uint8Array(bytes), `${safeName}_${sizeKB}KB.pdf`, 'application/pdf');
      setSections((prev) =>
        prev.map((s) => (s.id === sec.id ? { ...s, lastSectionKB: sizeKB } : s)),
      );
      setStatusTone('ok');
      setStatusMessage(
        t(
          `Раздел «${sec.title}» (${sizeKB} КБ) скачан отдельным PDF.`,
          `Section "${sec.title}" (${sizeKB} KB) downloaded as a standalone PDF.`,
        ),
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setStatusTone('neutral');
        setStatusMessage(t('Сборка раздела отменена.', 'Section compilation cancelled.'));
      } else {
        setStatusTone('warn');
        setStatusMessage(
          t(
            `Ошибка сборки раздела: ${(err as Error).message}`,
            `Section compilation failed: ${(err as Error).message}`,
          ),
        );
      }
    } finally {
      if (compileAbortControllerRef.current === controller) {
        compileAbortControllerRef.current = null;
      }
      setCompilingState(false);
    }
  };

  const isCompilerView = activeView === 'compiler';

  const handleChangeUiMode = (nextMode: UiMode) => {
    setUiMode(nextMode);
  };

  const handleInsertClipboardDocument = (
    doc: ParsedClipboardDocument,
    targetSectionId: number | null,
  ) => {
    recordHistory(
      t(
        `Вставка из буфера «${doc.suggestedTitle}»`,
        `Paste from clipboard "${doc.suggestedTitle}"`,
      ),
    );

    const newSource: SourceItem =
      doc.kind === 'html' && doc.htmlDocument
        ? (() => {
            const htmlFile = new File([doc.htmlDocument], doc.fileName, {
              type: 'text/html;charset=utf-8',
            });
            const src = makeSourceFromFile(allocateSrcId(), htmlFile, null, doc.fileName);
            src.mode = 'vector_text';
            return src;
          })()
        : {
            id: allocateSrcId(),
            kind: 'inline_text',
            file: null,
            fileHandle: null,
            fileName: t('Текст из буфера', 'Clipboard text'),
            fileSizeKB: Math.max(1, Math.round(doc.plainText.length / 1024)),
            fileType: 'inline_text',
            mode: 'vector_text',
            bwScan: false,
            pageRange: '',
            inlineHeading: doc.suggestedTitle,
            inlineText: doc.plainText,
            cache: createEmptyCache(),
          };

    const existingTarget =
      targetSectionId !== null
        ? sectionsRef.current.find((s) => s.id === targetSectionId)
        : null;

    if (existingTarget) {
      setSections((prev) =>
        prev.map((s) =>
          s.id === existingTarget.id ? { ...s, sources: [...s.sources, newSource] } : s,
        ),
      );
      setSelectedSectionId(existingTarget.id);
      flashSection(existingTarget.id);
    } else {
      const secId = allocateSecId();
      const newSec: SectionItem = {
        id: secId,
        title: doc.suggestedTitle,
        printTitleInBanner: false,
        headerMode: 'none',
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        lastSectionKB: null,
        sources: [newSource],
      };
      setSections((prev) => [...prev, newSec]);
      setSelectedSectionId(secId);
      flashSection(secId);
    }

    markStaleIfCompiled();
    showActionToast(
      'ok',
      doc.kind === 'html'
        ? t(
            `Вставлено из буфера как векторный HTML («${doc.suggestedTitle}») — заголовки, таблицы и ссылки сохранены.`,
            `Pasted from clipboard as vector HTML ("${doc.suggestedTitle}") — headings, tables, and links preserved.`,
          )
        : t(
            `Текст из буфера добавлен («${doc.suggestedTitle}»).`,
            `Clipboard text inserted ("${doc.suggestedTitle}").`,
          ),
    );
  };

  const handleRequestClipboardPaste = async (targetSectionId?: number) => {
    const resolvedTarget = targetSectionId ?? null;
    const isFileProto = typeof window !== 'undefined' && window.location.protocol === 'file:';

    if (
      !isFileProto &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.read === 'function'
    ) {
      try {
        const items = await navigator.clipboard.read();
        let html = '';
        let plain = '';
        for (const item of items) {
          if (!html && item.types.includes('text/html')) {
            const blob = await item.getType('text/html');
            html = await blob.text();
          }
          if (!plain && item.types.includes('text/plain')) {
            const blob = await item.getType('text/plain');
            plain = await blob.text();
          }
        }
        const built = buildClipboardDocument({ html, plainText: plain, locale });
        if (built) {
          handleInsertClipboardDocument(built, resolvedTarget);
          return;
        }
      } catch {
        // Permission denied or unsupported — fall back seamlessly to Ctrl+V paste modal
      }
    }

    setClipboardModalState({ open: true, targetSectionId: resolvedTarget });
  };

  // Expose local-first programmatic AI-Agent Bridge API on window.__APPEAL_COMPILER_API__
  // (works both on localhost and inside the standalone offline Appeal_Compiler_Local.html).
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const agentBridgeRef = useRef<AppealCompilerAgentApi | null>(null);
  agentBridgeRef.current = {
    version: AGENT_API_VERSION,
    getManifest: () => buildAgentCapabilityManifest(localeRef.current),
    getPlaybook: (id) => {
      const activeLocale = localeRef.current;
      if (!id || !String(id).trim()) {
        return getEmbeddedAgentPlaybooks(activeLocale);
      }
      return getEmbeddedAgentPlaybook(String(id), activeLocale);
    },
    getState: () =>
      buildAgentStateSnapshot({
        locale: localeRef.current,
        uiMode,
        activeView,
        projectTitle,
        isProjectTitleLocked,
        settings: settingsRef.current,
        isCompiling,
        statusTone,
        statusMessage,
        sections: sectionsRef.current,
        privacyRisks,
        compilation,
        summaryText,
        isCompilationStale,
        undoDepth: historyRef.current.past.length,
        redoDepth: historyRef.current.future.length,
        reviewQueue: buildUnifiedReviewQueue({
          sections: sectionsRef.current,
          agentItems: agentReviewItemsRef.current,
          locale: localeRef.current,
        }),
      }),
    setLocale: (next) => {
      if (next === 'en' || next === 'ru') {
        localeRef.current = next;
        setLocale(next);
      }
    },
    setUiMode: (nextMode) => {
      handleChangeUiMode(nextMode);
    },
    setView: (view) => {
      if (
        view === 'compiler' ||
        view === 'templates' ||
        view === 'methodology' ||
        view === 'publish' ||
        view === 'help'
      ) {
        setActiveView(view);
      }
    },
    setProjectTitle: (title, lock) => {
      setProjectTitle(String(title ?? ''));
      if (lock !== undefined) {
        setIsProjectTitleLocked(Boolean(lock));
      } else if (String(title ?? '').trim()) {
        setIsProjectTitleLocked(true);
      }
      markStaleIfCompiled();
    },
    setSettings: (patch) => {
      if (!patch || typeof patch !== 'object') return;
      const sanitizedPatch: Partial<CompilerSettings> = {
        ...patch,
        ...(patch.redactionStyle !== undefined
          ? { redactionStyle: normalizeRedactionStyle(patch.redactionStyle) }
          : {}),
        ...(patch.allowAgentPageInspection !== undefined
          ? { allowAgentPageInspection: Boolean(patch.allowAgentPageInspection) }
          : {}),
        ...(patch.piiMaskPhrases !== undefined
          ? (() => {
              const cleaned = normalizePiiMaskPhrases(patch.piiMaskPhrases);
              return { piiMaskPhrases: cleaned.length > 0 ? cleaned : undefined };
            })()
          : {}),
      };
      const nextSettings = { ...settingsRef.current, ...sanitizedPatch };
      settingsRef.current = nextSettings;
      setSettings((prev) => ({ ...prev, ...sanitizedPatch }));
      markStaleIfCompiled();
    },
    setPiiMaskPhrases: (phrases) => {
      const cleaned = normalizePiiMaskPhrases(Array.isArray(phrases) ? phrases : []);
      settingsRef.current = {
        ...settingsRef.current,
        piiMaskPhrases: cleaned.length > 0 ? cleaned : undefined,
      };
      setSettings((prev) => ({
        ...prev,
        piiMaskPhrases: cleaned.length > 0 ? cleaned : undefined,
      }));
      markStaleIfCompiled();
      return { ok: true, count: cleaned.length };
    },
    scanAndMaskTextPii: async (options) => {
      try {
        const shouldFetch = options?.fetchWebDocs !== false;
        const autoApply = options?.autoApply !== false;
        if (shouldFetch) {
          for (const sec of sectionsRef.current) {
            if (sec.excluded) continue;
            for (const src of sec.sources) {
              if (src.excluded) continue;
              if (
                src.kind === 'web_doc' &&
                src.sourceUrl?.trim() &&
                src.webFetchStatus !== 'loading' &&
                !src.cache.rawBuffer?.byteLength &&
                !src.cache.rawHtml &&
                !src.cache.extractedText
              ) {
                await handleFetchWebDocNow(sec.id, src.id);
              }
            }
          }
        }
        const suggested = await extractSuggestedPiiPhrasesFromSources(sectionsRef.current);
        const { nextPhrases, summary } = summarizeBlindPiiScan({
          suggested,
          existingPhrases: settingsRef.current.piiMaskPhrases,
          autoApply,
        });
        if (autoApply && summary.addedCount > 0) {
          settingsRef.current = {
            ...settingsRef.current,
            piiMaskPhrases: nextPhrases.length > 0 ? nextPhrases : undefined,
          };
          setSettings((prev) => ({
            ...prev,
            piiMaskPhrases: nextPhrases.length > 0 ? nextPhrases : undefined,
          }));
          markStaleIfCompiled();
        }
        return summary;
      } catch (err) {
        return {
          ok: false,
          foundCount: 0,
          addedCount: 0,
          totalConfiguredCount: normalizePiiMaskPhrases(settingsRef.current.piiMaskPhrases).length,
          applied: false,
          byCategory: {},
          privacyGuarantee:
            '100% browser-local scan; raw personal strings are never returned to AI agents or serialized to DOM.',
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    addFiles: (files) => {
      if (!Array.isArray(files) || files.length === 0) {
        return {
          ok: false,
          addedCount: 0,
          createdSectionIds: [],
          affectedSectionIds: [],
          items: [],
          errors: ['No files provided.'],
        };
      }
      recordHistory(
        t(
          `Добавление файлов через ИИ-агента (${files.length})`,
          `Add files via AI agent (${files.length})`,
        ),
      );
      let workingSections = sectionsRef.current.map((s) => ({
        ...s,
        sources: [...s.sources],
      }));
      const createdSectionIds: number[] = [];
      const affectedSectionSet = new Set<number>();
      const items: Array<{
        fileName: string;
        sectionId: number;
        sourceId: number;
        fileType: SourceItem['fileType'];
        mode: SourceItem['mode'];
        bwScan: boolean;
        fileSizeKB: number;
      }> = [];
      const errors: string[] = [];

      for (const rawInput of files) {
        const decoded = decodeAgentFileUpload(rawInput);
        if (!decoded.ok) {
          errors.push(decoded.error);
          continue;
        }
        const { fileName, mimeType, bytes } = decoded.file;
        const fileObj = new File([bytes], fileName, { type: mimeType });
        const fileType = detectFileType(fileName, mimeType);
        const fileSizeKB = Math.max(1, Math.round(bytes.byteLength / 1024));
        const isSig = isSignatureSheetName(fileName) || Boolean(rawInput.sectionTitle && isSignatureSheetName(rawInput.sectionTitle));
        const defaultChoice = defaultModeForFile(fileType, fileName, bytes.byteLength);
        const mode: ProcessingMode =
          rawInput.mode ??
          (fileType === 'pdf' && fileSizeKB >= 400 && !isSig ? 'smart_images' : defaultChoice.mode);
        const bwScan =
          typeof rawInput.bwScan === 'boolean'
            ? rawInput.bwScan
            : defaultChoice.bwScan || (isSig && (fileType === 'image' || fileType === 'pdf'));
        const srcId = allocateSrcId();
        const newSource: SourceItem = {
          id: srcId,
          kind: 'file',
          file: fileObj,
          fileHandle: null,
          fileName,
          ...(rawInput.outlineTitle && rawInput.outlineTitle.trim()
            ? { outlineTitle: rawInput.outlineTitle.trim() }
            : {}),
          fileSizeKB,
          fileType,
          mode,
          ...(rawInput.mode ? { modeUserModified: true } : {}),
          bwScan,
          ...(typeof rawInput.bwScan === 'boolean' ? { bwScanUserModified: true } : {}),
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: createEmptyCache(),
        };

        const targetExistingIdx =
          typeof rawInput.sectionId === 'number'
            ? workingSections.findIndex(
                (s) => s.id === rawInput.sectionId && !isChapterDivider(s),
              )
            : -1;

        if (targetExistingIdx >= 0) {
          const targetSec = workingSections[targetExistingIdx];
          workingSections[targetExistingIdx] = {
            ...targetSec,
            ...(isSig ? { containsPii: true } : {}),
            sources: [...targetSec.sources, newSource],
          };
          affectedSectionSet.add(targetSec.id);
          items.push({
            fileName,
            sectionId: targetSec.id,
            sourceId: srcId,
            fileType,
            mode,
            bwScan,
            fileSizeKB,
          });
        } else {
          const secId = allocateSecId();
          const derivedTitle =
            (typeof rawInput.sectionTitle === 'string' && rawInput.sectionTitle.trim()) ||
            fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() ||
            fileName;
          const newSec: SectionItem = {
            id: secId,
            title: derivedTitle,
            printTitleInBanner: false,
            headerMode: 'top_banner',
            ...(isSig ? { containsPii: true } : {}),
            showCloudPanel: false,
            cloudIntro: '',
            cloudLinks: [],
            lastSectionKB: null,
            sources: [newSource],
          };
          workingSections = [...workingSections, newSec];
          createdSectionIds.push(secId);
          affectedSectionSet.add(secId);
          items.push({
            fileName,
            sectionId: secId,
            sourceId: srcId,
            fileType,
            mode,
            bwScan,
            fileSizeKB,
          });
        }
      }

      if (items.length > 0) {
        sectionsRef.current = workingSections;
        setSections(workingSections);
        if (!isProjectTitleLocked) {
          const autoTitle = deriveAutoProjectTitle(workingSections);
          if (autoTitle) setProjectTitle(autoTitle);
        }
        markStaleIfCompiled();
        setStatusTone('ok');
        setStatusMessage(
          t(
            `ИИ-агент загрузил файлов: ${items.length}`,
            `AI agent added ${items.length} file(s)`,
          ),
        );
      }

      return {
        ok: items.length > 0 && errors.length === 0,
        addedCount: items.length,
        createdSectionIds,
        affectedSectionIds: Array.from(affectedSectionSet),
        items,
        errors,
      };
    },
    addTextSection: ({ title, heading, text, headerMode, bannerNote }) => {
      recordHistory(t(`Добавление раздела «${title || 'Текстовый раздел'}»`, `Add text section "${title || 'Text section'}"`));
      const secId = allocateSecId();
      const srcId = allocateSrcId();
      const newSec: SectionItem = {
        id: secId,
        title: title || t('Текстовый раздел', 'Text section'),
        printTitleInBanner: false,
        headerMode: headerMode ?? (bannerNote ? 'top_banner' : 'none'),
        ...(bannerNote ? { bannerNote } : {}),
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        lastSectionKB: null,
        sources: [
          {
            id: srcId,
            kind: 'inline_text',
            file: null,
            fileHandle: null,
            fileName: t('Встроенный текст', 'Inline text'),
            fileSizeKB: Math.max(1, Math.round((text || '').length / 1024)),
            fileType: 'inline_text',
            mode: 'vector_text',
            bwScan: false,
            pageRange: '',
            inlineHeading: heading || '',
            inlineText: text || '',
            cache: createEmptyCache(),
          },
        ],
      };
      const nextList = [...sectionsRef.current, newSec];
      sectionsRef.current = nextList;
      setSections(nextList);
      markStaleIfCompiled();
      return { sectionId: secId, index: nextList.length - 1 };
    },
    addWebDocSection: ({ title, url, exportFormat }) => {
      recordHistory(t(`Добавление веб-документа «${title || 'Веб-документ'}»`, `Add web doc "${title || 'Web document'}"`));
      const secId = allocateSecId();
      const srcId = allocateSrcId();
      const newSec: SectionItem = {
        id: secId,
        title: title || t('Веб-документ', 'Web document'),
        printTitleInBanner: false,
        headerMode: 'top_banner',
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        lastSectionKB: null,
        sources: [
          {
            id: srcId,
            kind: 'web_doc',
            file: null,
            fileHandle: null,
            fileName: title || t('Веб-документ', 'Web document'),
            fileSizeKB: 0,
            fileType: 'pdf',
            mode: 'smart_images',
            bwScan: false,
            pageRange: '',
            inlineHeading: '',
            inlineText: '',
            sourceUrl: url || '',
            webExportFormat: exportFormat || 'pdf',
            webFetchStatus: 'idle',
            cache: createEmptyCache(),
          },
        ],
      };
      const nextList = [...sectionsRef.current, newSec];
      sectionsRef.current = nextList;
      setSections(nextList);
      markStaleIfCompiled();
      return { sectionId: secId, index: nextList.length - 1 };
    },
    addChapterDivider: ({ title, subtitle, includeToc }) => {
      recordHistory(t(`Добавление разделителя «${title || 'Раздел'}»`, `Add chapter divider "${title || 'Part'}"`));
      const secId = allocateSecId();
      const newSec: SectionItem = {
        id: secId,
        sectionKind: 'chapter_divider',
        title: title || t('Раздел', 'Part'),
        chapterSubtitle: subtitle || '',
        includeChapterToc: includeToc !== false,
        printTitleInBanner: false,
        headerMode: 'none',
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        lastSectionKB: null,
        sources: [],
      };
      const nextList = [...sectionsRef.current, newSec];
      sectionsRef.current = nextList;
      setSections(nextList);
      markStaleIfCompiled();
      return { sectionId: secId, index: nextList.length - 1 };
    },
    updateSection: (sectionId, patch) => {
      const exists = sectionsRef.current.some((s) => s.id === sectionId);
      if (!exists) return false;
      handleUpdateSection(sectionId, patch);
      return true;
    },
    updateSource: (sectionId, sourceId, patch) => {
      const sec = sectionsRef.current.find((s) => s.id === sectionId);
      if (!sec || !sec.sources.some((src) => src.id === sourceId)) return false;
      handleUpdateSource(sectionId, sourceId, patch);
      return true;
    },
    mergeSections: (targetSectionId, sourceSectionIds) => {
      if (!Array.isArray(sourceSectionIds) || sourceSectionIds.length === 0) {
        return {
          ok: false,
          targetSectionId: null,
          mergedCount: 0,
          sourceCount: 0,
          error: 'Provide at least one sourceSectionId to merge.',
        };
      }
      const uniqueSourceIds = Array.from(
        new Set(sourceSectionIds.filter((id) => id !== targetSectionId)),
      );
      if (uniqueSourceIds.length === 0) {
        return {
          ok: false,
          targetSectionId: null,
          mergedCount: 0,
          sourceCount: 0,
          error: 'No distinct source sections to merge.',
        };
      }
      let working = sectionsRef.current;
      if (!working.some((s) => s.id === targetSectionId && !isChapterDivider(s))) {
        return {
          ok: false,
          targetSectionId: null,
          mergedCount: 0,
          sourceCount: 0,
          error: `Target section ${targetSectionId} not found or is a chapter divider.`,
        };
      }
      let mergedCount = 0;
      for (const srcSecId of uniqueSourceIds) {
        const srcIdx = working.findIndex((s) => s.id === srcSecId);
        const tgtIdx = working.findIndex((s) => s.id === targetSectionId);
        if (srcIdx < 0 || tgtIdx < 0 || srcIdx === tgtIdx) continue;
        const res = mergeSections(working, srcIdx, tgtIdx);
        if (res.mergedTargetId !== null) {
          working = res.next;
          mergedCount += 1;
        }
      }
      if (mergedCount === 0) {
        return {
          ok: false,
          targetSectionId: null,
          mergedCount: 0,
          sourceCount: 0,
          error: 'No eligible sections were merged.',
        };
      }
      recordHistory(
        t(
          `Объединение разделов (${mergedCount + 1})`,
          `Merge sections (${mergedCount + 1})`,
        ),
      );
      sectionsRef.current = working;
      setSections(working);
      markStaleIfCompiled();
      const targetAfter = working.find((s) => s.id === targetSectionId);
      return {
        ok: true,
        targetSectionId,
        mergedCount,
        sourceCount: targetAfter ? targetAfter.sources.length : 0,
      };
    },
    extractSource: (sectionId, sourceId) => {
      const secIndex = sectionsRef.current.findIndex((s) => s.id === sectionId);
      if (secIndex < 0) {
        return {
          ok: false,
          createdSectionId: null,
          sourceId,
          error: `Section ${sectionId} not found.`,
        };
      }
      const srcIndex = sectionsRef.current[secIndex].sources.findIndex((s) => s.id === sourceId);
      if (srcIndex < 0) {
        return {
          ok: false,
          createdSectionId: null,
          sourceId,
          error: `Source ${sourceId} not found in section ${sectionId}.`,
        };
      }
      if (sectionsRef.current[secIndex].sources.length <= 1) {
        return {
          ok: false,
          createdSectionId: null,
          sourceId,
          error: 'Section must contain at least 2 sources before extracting one.',
        };
      }
      const activeLocale = localeRef.current;
      const res = extractSourceToSection(
        sectionsRef.current,
        secIndex,
        srcIndex,
        allocateSecId,
        activeLocale,
      );
      if (res.createdSectionId === null) {
        return {
          ok: false,
          createdSectionId: null,
          sourceId,
          error: 'Unable to extract source.',
        };
      }
      recordHistory(
        activeLocale === 'ru'
          ? 'Вынос элемента в отдельный раздел (ИИ-агент)'
          : 'Extract item to new section (AI agent)',
      );
      sectionsRef.current = res.next;
      setSections(res.next);
      markStaleIfCompiled();
      return {
        ok: true,
        createdSectionId: res.createdSectionId,
        sourceId,
      };
    },
    setSectionCloudLinks: (sectionId, options) => {
      const idx = sectionsRef.current.findIndex((s) => s.id === sectionId);
      if (idx < 0) return false;
      const activeLocale = localeRef.current;
      recordHistory(
        activeLocale === 'ru'
          ? 'Обновление облачных зеркал раздела'
          : 'Update section cloud mirrors',
      );
      const next = sectionsRef.current.map((s) => {
        if (s.id !== sectionId) return s;
        return {
          ...s,
          ...(typeof options.showCloudPanel === 'boolean'
            ? { showCloudPanel: options.showCloudPanel }
            : {}),
          ...(typeof options.cloudIntro === 'string' ? { cloudIntro: options.cloudIntro } : {}),
          ...(Array.isArray(options.cloudLinks)
            ? {
                cloudLinks: options.cloudLinks.map((link) => ({
                  label: String(link.label ?? '').trim(),
                  url: String(link.url ?? '').trim(),
                })),
              }
            : {}),
        };
      });
      sectionsRef.current = next;
      setSections(next);
      markStaleIfCompiled();
      return true;
    },
    autoAssembleDossier: (options) => {
      recordHistory(
        t(
          'Автосборка структуры обращения (ИИ-агент)',
          'Auto-assemble appeal dossier (AI agent)',
        ),
      );
      const activeLocale = localeRef.current;
      const plan = buildAutoAssembledDossier({
        sections: sectionsRef.current,
        settings,
        options,
        locale: activeLocale,
      });
      sectionsRef.current = plan.sections;
      setSections(plan.sections);
      if (Object.keys(plan.settingsPatch).length > 0) {
        setSettings((prev) => ({ ...prev, ...plan.settingsPatch }));
      }
      if (options?.projectTitle && options.projectTitle.trim()) {
        setProjectTitle(options.projectTitle.trim());
        setIsProjectTitleLocked(true);
      } else if (!isProjectTitleLocked) {
        const autoTitle = deriveAutoProjectTitle(plan.sections);
        if (autoTitle) setProjectTitle(autoTitle);
      }
      markStaleIfCompiled();
      setStatusTone(plan.readyToCompile ? 'ok' : 'warn');
      setStatusMessage(plan.nextStepHint);
      return {
        ok: true,
        sectionCount: plan.sections.length,
        appliedChanges: plan.appliedChanges,
        preflightStatus: plan.preflight.status,
        blockerCount: plan.preflight.blockerCount,
        warnCount: plan.preflight.warnCount,
        privacyRisksCount: plan.privacyRisksCount,
        piiSectionsCount: plan.piiSectionsCount,
        missingFilesCount: plan.missingFilesCount,
        readyToCompile: plan.readyToCompile,
        nextStepHint: plan.nextStepHint,
      };
    },
    setSectionExcluded: (sectionId, excluded) => {
      const exists = sectionsRef.current.some((s) => s.id === sectionId);
      if (!exists) return false;
      handleUpdateSection(sectionId, { excluded: excluded ? true : undefined });
      return true;
    },
    setSectionContainsPii: (sectionId, containsPii) => {
      const exists = sectionsRef.current.some((s) => s.id === sectionId);
      if (!exists) return false;
      handleUpdateSection(sectionId, { containsPii });
      return true;
    },
    setSourceExcluded: (sectionId, sourceId, excluded) => {
      const sec = sectionsRef.current.find((s) => s.id === sectionId);
      if (!sec || !sec.sources.some((src) => src.id === sourceId)) return false;
      handleUpdateSource(sectionId, sourceId, { excluded: excluded ? true : undefined });
      return true;
    },
    setSourceOutlineTitle: (sectionId, sourceId, outlineTitle) => {
      const sec = sectionsRef.current.find((s) => s.id === sectionId);
      if (!sec || !sec.sources.some((src) => src.id === sourceId)) return false;
      const trimmed = typeof outlineTitle === 'string' ? outlineTitle.trim() : '';
      handleUpdateSource(sectionId, sourceId, {
        outlineTitle: trimmed || undefined,
      });
      return true;
    },
    setSourceRedactions: (sectionId, sourceId, rects) => {
      const sec = sectionsRef.current.find((s) => s.id === sectionId);
      if (!sec || !sec.sources.some((src) => src.id === sourceId)) return false;
      const cleaned = normalizeRedactionList(rects);
      handleUpdateSource(sectionId, sourceId, {
        redactions: cleaned.length > 0 ? cleaned : undefined,
      });
      return true;
    },
    detectPiiCandidates: (options) => handleScanPiiCandidates(options),
    setReviewQueue: (rawItems) => {
      const normalized = normalizeAgentReviewQueueInput(rawItems);
      agentReviewItemsRef.current = normalized;
      setAgentReviewItems(normalized);
      const summary = buildUnifiedReviewQueue({
        sections: sectionsRef.current,
        agentItems: normalized,
        locale: localeRef.current,
      });
      return {
        ok: true,
        customCount: normalized.length,
        totalPendingCount: summary.pendingCount,
        items: summary.items.map((item) => ({
          id: item.id,
          sectionId: item.sectionId,
          ...(item.sourceId !== undefined ? { sourceId: item.sourceId } : {}),
          ...(item.page !== undefined ? { page: item.page } : {}),
          ...(item.rectId !== undefined ? { rectId: item.rectId } : {}),
          title: item.title,
          deepLinkHash: item.deepLinkHash,
        })),
      };
    },
    clearReviewQueue: () => {
      agentReviewItemsRef.current = [];
      setAgentReviewItems([]);
      return { ok: true };
    },
    openRedactionReview: (sectionId, sourceId, options) => {
      const sec = sectionsRef.current.find((s) => s.id === sectionId);
      const src = sec?.sources.find((item) => item.id === sourceId);
      if (!sec || !src) {
        return { ok: false, sectionId, sourceId, error: 'Section or source not found.' };
      }
      if (src.fileType !== 'pdf' && src.fileType !== 'image') {
        return {
          ok: false,
          sectionId,
          sourceId,
          error: 'Visual redaction review is supported only for PDF and image sources.',
        };
      }
      handleOpenRedaction(sectionId, sourceId, {
        ...(options?.page !== undefined ? { page: options.page } : {}),
        ...(options?.rectId !== undefined ? { rectId: options.rectId } : {}),
      });
      return {
        ok: true,
        sectionId,
        sourceId,
        ...(options?.page !== undefined ? { page: options.page } : {}),
        ...(options?.rectId !== undefined ? { rectId: options.rectId } : {}),
        deepLinkHash: encodeReviewDeepLinkHash({
          sectionId,
          sourceId,
          ...(options?.page !== undefined ? { page: options.page } : {}),
          ...(options?.rectId !== undefined ? { rectId: options.rectId } : {}),
        }),
      };
    },
    inspectSourcePage: async (sectionId, sourceId, options) => {
      if (!settings.allowAgentPageInspection) {
        return {
          ok: false,
          optInRequired: true,
          error:
            'Page snapshot inspection is disabled by default (FZ-152 / GDPR). Ask the user to enable "Allow external AI agent to inspect page snapshots (opt-in)" in Disk paths, CORS proxy & AI scan settings.',
        };
      }
      const sec = sectionsRef.current.find((s) => s.id === sectionId);
      const src = sec?.sources.find((item) => item.id === sourceId);
      if (!sec || !src) {
        return { ok: false, error: 'Section or source not found.' };
      }
      try {
        const snap = await renderSourcePageSnapshotLocally(src, {
          page: options?.page,
          maxWidth: options?.maxWidth,
        });
        return {
          ok: true,
          sectionId,
          sourceId,
          fileName: src.fileName,
          page: snap.page,
          totalPages: snap.totalPages,
          width: snap.width,
          height: snap.height,
          hasTextLayer: snap.hasTextLayer,
          imageDataUrl: snap.imageDataUrl,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to render page snapshot.',
        };
      }
    },
    exportRedactedSourcePdf: async (sectionId, sourceId, options) => {
      const sec = sectionsRef.current.find((s) => s.id === sectionId);
      const src = sec?.sources.find((item) => item.id === sourceId);
      if (!src) {
        return { ok: false, error: 'Source not found.' };
      }
      if (!src.redactions || src.redactions.length === 0) {
        return { ok: false, error: 'Source has no redaction boxes defined.' };
      }
      try {
        const res = await compileStandaloneRedactedSourcePdf({
          source: src,
          redactions: src.redactions,
          redactionStyle: normalizeRedactionStyle(settings.redactionStyle),
          bwScan: options?.bwScan,
          locale,
        });
        const shouldDownload = options?.download !== false;
        if (shouldDownload) {
          triggerBlobDownload(res.pdfBytes, res.fileName, 'application/pdf');
        }
        return {
          ok: true,
          fileName: res.fileName,
          totalKB: res.totalKB,
          totalPages: res.totalPages,
          redactedPagesCount: res.redactedPagesCount,
          sha256Hex: res.sha256Hex,
          downloaded: shouldDownload,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Standalone redacted PDF export failed.',
        };
      }
    },
    enableAll: () => handleEnableAllItems(),
    reorderSection: (fromIndex, toIndex) => {
      const len = sectionsRef.current.length;
      if (fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex >= len) return false;
      handleReorderSection(fromIndex, toIndex);
      return true;
    },
    removeSection: (sectionId) => {
      const idx = sectionsRef.current.findIndex((s) => s.id === sectionId);
      if (idx === -1) return false;
      handleRemoveSection(idx);
      return true;
    },
    sortAppendices: () => handleSortAppendices(),
    loadDemoPackage: () => handleLoadDemoPackage(),
    clearAll: () => handleClearAll(),
    undo: () => handleUndo(),
    redo: () => handleRedo(),
    exportProjectJson: () =>
      serializeProjectConfig(
        settings,
        sectionsRef.current,
        projectTitle,
        projectFolderName,
        isProjectTitleLocked,
        { createdAtUnix: projectCreatedAtUnix },
        locale,
      ),
    importProjectJson: (payload) => {
      try {
        const jsonStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
        const imported = mergeImportedProjectConfig(
          jsonStr,
          sectionsRef.current,
          allocateSecId,
          allocateSrcId,
          locale,
        );
        if (sectionsRef.current.length > 0) {
          recordHistory(t('Импорт проекта JSON', 'Import project JSON'));
        }
        sectionsRef.current = imported.sections;
        setSections(imported.sections);
        setSettings(imported.settings);
        if (imported.projectTitle) {
          setProjectTitle(imported.projectTitle);
          setIsProjectTitleLocked(Boolean(imported.projectTitleLocked));
        }
        markStaleIfCompiled();
        const matchedCount = imported.sections.reduce(
          (acc, sec) => acc + sec.sources.filter((src) => src.kind === 'file').length,
          0,
        );
        return {
          ok: true,
          sectionCount: imported.sections.length,
          matchedCount,
          missingCount: imported.missingSlotsCount,
        };
      } catch (err) {
        return {
          ok: false,
          sectionCount: sectionsRef.current.length,
          matchedCount: 0,
          missingCount: 0,
          error: (err as Error).message,
        };
      }
    },
    compile: async (options) => {
      if (isCompilingRef.current) {
        return { ok: false, error: 'Compilation already in progress.' };
      }
      const effectiveSettings: CompilerSettings = {
        ...settings,
        ...(options?.mode ? { compileMode: options.mode } : {}),
        ...(options?.autoFit !== undefined ? { autoFit: options.autoFit } : {}),
      };
      const uncompressed = (effectiveSettings.compileMode ?? 'compressed') === 'uncompressed';
      const { result, aborted } = await runCompile(effectiveSettings, false, uncompressed);
      if (aborted) return { ok: false, aborted: true };
      if (!result) return { ok: false, error: 'Compilation failed.' };
      const summary = buildSummaryText({
        sections: sectionsRef.current,
        totalPages: result.totalPages,
        totalKB: result.totalKB,
        sha256Hex: result.sha256Hex,
        locale,
      });
      return {
        ok: true,
        totalKB: result.totalKB,
        totalPages: result.totalPages,
        vectorKB: result.vectorKB,
        rasterKB: result.rasterKB,
        sha256Hex: result.sha256Hex,
        summaryText: summary,
        sectionSizes: result.sectionSizes,
      };
    },
    compileSingleSection: async (sectionId, options) => {
      if (isCompilingRef.current) {
        return { ok: false, error: 'Compilation already in progress.' };
      }
      const secIndex = sectionsRef.current.findIndex((s) => s.id === sectionId);
      const sec = secIndex >= 0 ? sectionsRef.current[secIndex] : undefined;
      if (
        !sec ||
        (!isChapterDivider(sec) && !sec.sources.some((s) => isSourceCompilable(s)))
      ) {
        return {
          ok: false,
          sectionId,
          error: 'Section not found or has no enabled sources.',
        };
      }
      const activeLocale = localeRef.current;
      const controller = new AbortController();
      compileAbortControllerRef.current = controller;
      setCompilingState(true);
      setStatusTone('neutral');
      try {
        const chapterChildTitles = isChapterDivider(sec)
          ? getChapterChildTitles(sectionsRef.current, secIndex, activeLocale)
          : [];
        const { bytes, sizeKB } = await compileSingleSectionPdf({
          section: sec,
          targetWidth: settings.resPx,
          jpegQuality: settings.jpegQual,
          chapterChildTitles,
          webDocProxyUrl: settings.webDocProxyUrl,
          redactionStyle: normalizeRedactionStyle(settings.redactionStyle),
          locale: activeLocale,
          signal: controller.signal,
          onStatus: (msg) => setStatusMessage(msg),
        });
        const pdfBytes = new Uint8Array(bytes);
        const sha256Hex = await computeSha256Hex(pdfBytes);
        const safeName = (sec.title || (activeLocale === 'ru' ? 'Razdel' : 'Section'))
          .replace(/[^\wа-яА-ЯёЁ0-9_-]+/g, '_')
          .slice(0, 60);
        const fileName = `${safeName}_${sizeKB}KB.pdf`;
        const shouldDownload = options?.download !== false;
        if (shouldDownload) {
          triggerBlobDownload(pdfBytes, fileName, 'application/pdf');
        }
        setSections((prev) =>
          prev.map((s) => (s.id === sec.id ? { ...s, lastSectionKB: sizeKB } : s)),
        );
        setStatusTone('ok');
        setStatusMessage(
          activeLocale === 'ru'
            ? `Раздел «${sec.title}» (${sizeKB} КБ) собран отдельным PDF.`
            : `Section "${sec.title}" (${sizeKB} KB) compiled as a standalone PDF.`,
        );
        return {
          ok: true,
          sectionId: sec.id,
          fileName,
          sizeKB,
          sha256Hex,
          downloaded: shouldDownload,
        };
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          return { ok: false, aborted: true, sectionId: sec.id };
        }
        return {
          ok: false,
          sectionId: sec.id,
          error: (err as Error)?.message || String(err),
        };
      } finally {
        if (compileAbortControllerRef.current === controller) {
          compileAbortControllerRef.current = null;
        }
        setCompilingState(false);
      }
    },
    compileDualBundle: async () => handleCompileDualBundle(),
    compileMultiVolume: async (targetLimitKB) => handleCompileMultiVolume(targetLimitKB),
    exportReleaseZip: async () => handleExportReleaseZip(),
    inspectCurrentPdf: async (expectedSha256) => {
      if (!compilation?.pdfBytes) {
        return {
          ok: false,
          error: t(
            'Сначала скомпилируйте PDF, чтобы проверить его контрольную сумму и метаданные.',
            'Compile a PDF first before inspecting its SHA-256 and metadata.',
          ),
        };
      }
      try {
        const names = buildDualBundleFilenames(
          projectTitle,
          Boolean(compilation.isUncompressed),
          locale,
        );
        const fileName =
          (compilation.buildAudience ?? 'official') === 'public_no_pii'
            ? names.publicFileName
            : names.officialFileName;
        const report = await inspectCompiledPdfBytes(compilation.pdfBytes, fileName, {
          expectedSha256,
          locale,
        });
        return { ok: true, report };
      } catch (err) {
        return { ok: false, error: (err as Error)?.message || String(err) };
      }
    },
    downloadPdf: () => {
      if (!compilation) return false;
      handleDownloadPdf();
      return true;
    },
    fillSignatureSheet: (input) => {
      const opts = input ?? {};
      const base = agentSigParamsRef.current ?? getDefaultSignatureSheetParams(locale);
      const parsedBulk =
        typeof opts.bulkText === 'string' && opts.bulkText.trim()
          ? parseBulkSignatoriesInput(opts.bulkText)
          : [];
      const structuredRows = Array.isArray(opts.rows)
        ? opts.rows.map((r) => {
            const date = typeof r.date === 'string' ? r.date.trim() : '';
            return {
              fullName: String(r.fullName ?? '').trim(),
              contact: String(r.contact ?? '').trim(),
              ...(date ? { date } : {}),
            };
          })
        : [];
      const hasIncomingRows = opts.rows !== undefined || opts.bulkText !== undefined;
      const nextRows = hasIncomingRows
        ? [...structuredRows, ...parsedBulk]
        : (base.prefilledRows ?? []);
      const requestedRowCount =
        typeof opts.rowCount === 'number' && Number.isFinite(opts.rowCount)
          ? opts.rowCount
          : base.rowCount;
      const effectiveRowCount = resolveExpandedSignatureRowCount(
        requestedRowCount,
        nextRows.length,
      );
      const effectiveRegistryRowCount =
        typeof opts.registryRowCount === 'number' && Number.isFinite(opts.registryRowCount)
          ? Math.min(20, Math.max(10, Math.round(opts.registryRowCount)))
          : base.registryRowCount;

      const nextParams: SignatureTemplateParams = {
        ...base,
        ...(typeof opts.addressees === 'string' ? { addressees: opts.addressees } : {}),
        ...(typeof opts.initiator === 'string' ? { initiator: opts.initiator } : {}),
        ...(typeof opts.initiatorShort === 'string' ? { initiatorShort: opts.initiatorShort } : {}),
        ...(typeof opts.subject === 'string' ? { subject: opts.subject } : {}),
        ...(typeof opts.sheetNumber === 'string' ? { sheetNumber: opts.sheetNumber } : {}),
        ...(typeof opts.blankMode === 'boolean' ? { blankMode: opts.blankMode } : {}),
        ...(typeof opts.year === 'string' ? { year: opts.year } : {}),
        ...(typeof opts.signingMonth === 'string' ? { signingMonth: opts.signingMonth } : {}),
        ...(typeof opts.signingDay === 'string' ? { signingDay: opts.signingDay } : {}),
        rowCount: effectiveRowCount,
        registryRowCount: effectiveRegistryRowCount,
        showZRuleFromRow: Math.min(base.showZRuleFromRow, effectiveRowCount),
        prefilledRows: nextRows,
        ...(opts.registryRows !== undefined
          ? {
              prefilledRegistryRows: opts.registryRows.map((r) => ({
                datePeriod: String(r.datePeriod ?? '').trim(),
                countText: String(r.countText ?? '').trim(),
                note: String(r.note ?? '').trim(),
              })),
            }
          : {}),
      };

      agentSigParamsRef.current = nextParams;
      const nextRev = ++externalTemplateRevRef.current;
      setExternalSignatureDraft({
        revision: nextRev,
        params: nextParams,
        ...(typeof opts.bulkText === 'string' ? { bulkText: opts.bulkText } : {}),
      });
      if (opts.openTemplatesView !== false) {
        setActiveView('templates');
      }

      const html = buildCustomizedSignatureSheetHtml(nextParams, locale, {
        hideEmbeddedToolbar: false,
      });
      let downloaded = false;
      if (opts.downloadHtml) {
        triggerBlobDownload(
          html,
          'universal_signature_sheets_custom.html',
          'text/html;charset=utf-8',
        );
        downloaded = true;
      }

      const filledRowCount = countFilledSignatureRows(nextRows);
      return {
        ok: true,
        filledRowCount,
        rowCount: effectiveRowCount,
        registryRowCount: effectiveRegistryRowCount,
        containsPii: filledRowCount > 0,
        bytes: new TextEncoder().encode(html).byteLength,
        html,
        downloaded,
      };
    },
    clearSignatureSheetRows: () => {
      const base = agentSigParamsRef.current ?? getDefaultSignatureSheetParams(locale);
      const cleared: SignatureTemplateParams = {
        ...base,
        prefilledRows: [],
        prefilledRegistryRows: [],
      };
      agentSigParamsRef.current = cleared;
      const nextRev = ++externalTemplateRevRef.current;
      setExternalSignatureDraft({
        revision: nextRev,
        params: cleared,
        bulkText: '',
      });
      return { ok: true };
    },
    generateRebuttalMatrix: (input) => {
      const opts = input ?? {};
      const base = agentRebuttalParamsRef.current ?? getDefaultRebuttalParams(locale);
      const nextParams: RebuttalTemplateParams = {
        ...base,
        ...(typeof opts.title === 'string' && opts.title.trim() ? { title: opts.title } : {}),
        ...(typeof opts.oversightBody === 'string' && opts.oversightBody.trim()
          ? { oversightBody: opts.oversightBody }
          : {}),
        ...(typeof opts.originalFilingRef === 'string' && opts.originalFilingRef.trim()
          ? { originalFilingRef: opts.originalFilingRef }
          : {}),
        ...(typeof opts.agencyReplyRef === 'string' && opts.agencyReplyRef.trim()
          ? { agencyReplyRef: opts.agencyReplyRef }
          : {}),
        ...(typeof opts.dateLabel === 'string' && opts.dateLabel.trim()
          ? { dateLabel: opts.dateLabel }
          : {}),
        ...(Array.isArray(opts.rows) && opts.rows.length > 0 ? { rows: opts.rows } : {}),
        ...(Array.isArray(opts.questions) && opts.questions.length > 0
          ? { questions: opts.questions }
          : {}),
      };
      agentRebuttalParamsRef.current = nextParams;
      const nextRev = ++externalTemplateRevRef.current;
      setExternalRebuttalDraft({
        revision: nextRev,
        params: nextParams,
      });
      if (opts.openTemplatesView !== false) {
        setActiveView('templates');
      }
      const html = buildCustomizedRebuttalHtml(nextParams, locale, {
        hideEmbeddedToolbar: false,
      });
      let downloaded = false;
      if (opts.downloadHtml) {
        triggerBlobDownload(
          html,
          'rebuttal_brushoff_matrix_custom.html',
          'text/html;charset=utf-8',
        );
        downloaded = true;
      }
      return {
        ok: true,
        bytes: new TextEncoder().encode(html).byteLength,
        html,
        downloaded,
      };
    },
    getPortalWebFormText: async (options) => {
      const opts = options ?? {};
      const allSections = sectionsRef.current;
      const targetId =
        typeof opts.sectionId === 'number'
          ? opts.sectionId
          : selectDefaultWebFormSectionId(allSections);
      const targetSec =
        targetId !== null ? allSections.find((s) => s.id === targetId) ?? null : null;

      if (!targetSec) {
        const emptyReport = buildPortalWebFormReport({
          bodyText: '',
          summaryText,
          includeSummary: Boolean(opts.includeSummary),
          maxTextChars: opts.charLimit ?? null,
          locale,
        });
        return {
          ok: emptyReport.charCount > 0,
          sectionId: null,
          sectionTitle: null,
          text: emptyReport.combinedText,
          charCount: emptyReport.charCount,
          wordCount: emptyReport.wordCount,
          limitChars: emptyReport.limitChars,
          remainingChars: emptyReport.remainingChars,
          percentUsed: emptyReport.percentUsed,
          status: emptyReport.status,
          fitsLimit: emptyReport.status !== 'over_limit',
          ...(emptyReport.charCount === 0
            ? {
                error: t(
                  'Нет активного текстового раздела для извлечения текста веб-формы.',
                  'No active text section available to extract web-form plain text.',
                ),
              }
            : {}),
        };
      }

      try {
        const rawBody = await extractSectionPlainText(targetSec);
        const report = buildPortalWebFormReport({
          bodyText: rawBody,
          summaryText,
          includeSummary: Boolean(opts.includeSummary),
          maxTextChars: opts.charLimit ?? null,
          locale: localeRef.current,
          piiMaskPhrases:
            (settingsRef.current.buildAudience ?? 'official') === 'public_no_pii'
              ? settingsRef.current.piiMaskPhrases
              : undefined,
        });
        return {
          ok: true,
          sectionId: targetSec.id,
          sectionTitle: targetSec.title,
          text: report.combinedText,
          charCount: report.charCount,
          wordCount: report.wordCount,
          limitChars: report.limitChars,
          remainingChars: report.remainingChars,
          percentUsed: report.percentUsed,
          status: report.status,
          fitsLimit: report.status !== 'over_limit',
        };
      } catch (err) {
        return {
          ok: false,
          sectionId: targetSec.id,
          sectionTitle: targetSec.title,
          text: '',
          charCount: 0,
          wordCount: 0,
          limitChars: opts.charLimit ?? null,
          remainingChars: opts.charLimit ?? null,
          percentUsed: 0,
          status: 'empty',
          fitsLimit: true,
          error: (err as Error)?.message || String(err),
        };
      }
    },
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const proxy: AppealCompilerAgentApi = {
      version: AGENT_API_VERSION,
      getManifest: () => agentBridgeRef.current!.getManifest(),
      getPlaybook: (id) => agentBridgeRef.current!.getPlaybook(id),
      getState: () => agentBridgeRef.current!.getState(),
      setLocale: (next) => agentBridgeRef.current!.setLocale(next),
      setUiMode: (nextMode) => agentBridgeRef.current!.setUiMode(nextMode),
      setView: (view) => agentBridgeRef.current!.setView(view),
      setProjectTitle: (title, lock) => agentBridgeRef.current!.setProjectTitle(title, lock),
      setSettings: (patch) => agentBridgeRef.current!.setSettings(patch),
      addFiles: (files) => agentBridgeRef.current!.addFiles(files),
      addTextSection: (input) => agentBridgeRef.current!.addTextSection(input),
      addWebDocSection: (input) => agentBridgeRef.current!.addWebDocSection(input),
      addChapterDivider: (input) => agentBridgeRef.current!.addChapterDivider(input),
      updateSection: (id, patch) => agentBridgeRef.current!.updateSection(id, patch),
      updateSource: (secId, srcId, patch) =>
        agentBridgeRef.current!.updateSource(secId, srcId, patch),
      mergeSections: (targetId, sourceIds) =>
        agentBridgeRef.current!.mergeSections(targetId, sourceIds),
      extractSource: (secId, srcId) => agentBridgeRef.current!.extractSource(secId, srcId),
      setSectionCloudLinks: (secId, opts) =>
        agentBridgeRef.current!.setSectionCloudLinks(secId, opts),
      autoAssembleDossier: (opts) => agentBridgeRef.current!.autoAssembleDossier(opts),
      setSectionExcluded: (id, excl) => agentBridgeRef.current!.setSectionExcluded(id, excl),
      setSectionContainsPii: (id, pii) => agentBridgeRef.current!.setSectionContainsPii(id, pii),
      setSourceExcluded: (secId, srcId, excl) =>
        agentBridgeRef.current!.setSourceExcluded(secId, srcId, excl),
      setSourceOutlineTitle: (secId, srcId, title) =>
        agentBridgeRef.current!.setSourceOutlineTitle(secId, srcId, title),
      setSourceRedactions: (secId, srcId, rects) =>
        agentBridgeRef.current!.setSourceRedactions(secId, srcId, rects),
      setPiiMaskPhrases: (phrases) => agentBridgeRef.current!.setPiiMaskPhrases(phrases),
      scanAndMaskTextPii: (opts) => agentBridgeRef.current!.scanAndMaskTextPii(opts),
      detectPiiCandidates: (opts) => agentBridgeRef.current!.detectPiiCandidates(opts),
      setReviewQueue: (items) => agentBridgeRef.current!.setReviewQueue(items),
      clearReviewQueue: () => agentBridgeRef.current!.clearReviewQueue(),
      openRedactionReview: (secId, srcId, opts) =>
        agentBridgeRef.current!.openRedactionReview(secId, srcId, opts),
      inspectSourcePage: (secId, srcId, opts) =>
        agentBridgeRef.current!.inspectSourcePage(secId, srcId, opts),
      exportRedactedSourcePdf: (secId, srcId, opts) =>
        agentBridgeRef.current!.exportRedactedSourcePdf(secId, srcId, opts),
      enableAll: () => agentBridgeRef.current!.enableAll(),
      reorderSection: (from, to) => agentBridgeRef.current!.reorderSection(from, to),
      removeSection: (id) => agentBridgeRef.current!.removeSection(id),
      sortAppendices: () => agentBridgeRef.current!.sortAppendices(),
      loadDemoPackage: () => agentBridgeRef.current!.loadDemoPackage(),
      clearAll: () => agentBridgeRef.current!.clearAll(),
      undo: () => agentBridgeRef.current!.undo(),
      redo: () => agentBridgeRef.current!.redo(),
      exportProjectJson: () => agentBridgeRef.current!.exportProjectJson(),
      importProjectJson: (payload) => agentBridgeRef.current!.importProjectJson(payload),
      compile: (opts) => agentBridgeRef.current!.compile(opts),
      compileSingleSection: (secId, opts) =>
        agentBridgeRef.current!.compileSingleSection(secId, opts),
      compileDualBundle: () => agentBridgeRef.current!.compileDualBundle(),
      compileMultiVolume: (limitKB) => agentBridgeRef.current!.compileMultiVolume(limitKB),
      exportReleaseZip: () => agentBridgeRef.current!.exportReleaseZip(),
      inspectCurrentPdf: (expectedSha) => agentBridgeRef.current!.inspectCurrentPdf(expectedSha),
      downloadPdf: () => agentBridgeRef.current!.downloadPdf(),
      fillSignatureSheet: (input) => agentBridgeRef.current!.fillSignatureSheet(input),
      clearSignatureSheetRows: () => agentBridgeRef.current!.clearSignatureSheetRows(),
      generateRebuttalMatrix: (input) => agentBridgeRef.current!.generateRebuttalMatrix(input),
      getPortalWebFormText: (opts) => agentBridgeRef.current!.getPortalWebFormText(opts),
    };
    window.__APPEAL_COMPILER_API__ = proxy;
    const webMcp = registerWebMcpTools(proxy);
    return () => {
      webMcp.unregister();
      if (window.__APPEAL_COMPILER_API__ === proxy) {
        delete window.__APPEAL_COMPILER_API__;
      }
    };
  }, []);

  // Keep a privacy-safe JSON state summary updated in the DOM for read-only browser side-panel AI chats.
  // Uses textContent on a non-executing application/json script node (strictly omits raw text, PII & disk paths).
  const liveAgentStateScriptRef = useRef<HTMLScriptElement | null>(null);
  useEffect(() => {
    const el = liveAgentStateScriptRef.current;
    if (!el || !agentBridgeRef.current) return;
    try {
      const safeState = buildSafeDomLiveState(agentBridgeRef.current.getState());
      el.textContent = JSON.stringify(safeState);
    } catch {
      // Ignore serialization errors cleanly
    }
  }, [
    locale,
    uiMode,
    activeView,
    projectTitle,
    isProjectTitleLocked,
    settings,
    isCompiling,
    statusTone,
    statusMessage,
    sections,
    privacyRisks,
    compilation,
    summaryText,
    isCompilationStale,
    unifiedReviewQueue,
  ]);

  // Lock root viewport height on desktop compiler view so only the 3 panes scroll
  // and no outer page scrollbar or empty bottom void can ever appear.
  useEffect(() => {
    const htmlEl = document.documentElement;
    if (isCompilerView) {
      htmlEl.classList.add('compiler-viewport-locked');
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    } else {
      htmlEl.classList.remove('compiler-viewport-locked');
    }
    return () => {
      htmlEl.classList.remove('compiler-viewport-locked');
    };
  }, [isCompilerView]);

  return (
    <div
      onScroll={(e) => {
        if (isCompilerView && window.innerWidth >= 1024 && e.currentTarget.scrollTop !== 0) {
          e.currentTarget.scrollTop = 0;
        }
      }}
      className={`flex min-h-screen flex-col bg-slate-50 text-slate-900 ${
        isCompilerView ? 'lg:fixed lg:inset-0 lg:h-full lg:min-h-0 lg:overflow-hidden' : ''
      }`}
    >
      <TopNav
        activeView={activeView}
        onSelectView={setActiveView}
        uiMode={uiMode}
        onChangeUiMode={handleChangeUiMode}
      />

      {/* Hidden inputs for section-specific file selection and missing-slot attachment */}
      <input
        ref={sectionFileInputRef}
        type="file"
        multiple
        accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.txt,.md,.html"
        className="hidden"
        onChange={(e) => {
          const targetId = activeSectionTargetRef.current;
          if (targetId !== null && e.target.files && e.target.files.length > 0) {
            const added = Array.from(e.target.files).map((f) =>
              makeSourceFromFile(allocateSrcId(), f, null),
            );
            setSections((prev) =>
              prev.map((s) =>
                s.id === targetId ? { ...s, sources: [...s.sources, ...added] } : s,
              ),
            );
            probeAndStoreOrientations(added);
            markStaleIfCompiled();
            flashSection(targetId);
          }
          e.target.value = '';
        }}
      />

      <input
        ref={missingSlotInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.txt,.md,.html"
        className="hidden"
        onChange={(e) => {
          const slot = activeMissingSlotRef.current;
          const file = e.target.files?.[0];
          if (slot && file) {
            const fType = detectFileType(file.name, file.type);
            setSections((prev) =>
              prev.map((s) =>
                s.id === slot.sectionId
                  ? {
                      ...s,
                      sources: s.sources.map((src) =>
                        src.id === slot.sourceId
                          ? {
                              ...src,
                              kind: 'file',
                              file,
                              fileHandle: null,
                              fileName: file.name,
                              relativePath: src.relativePath || file.name,
                              fileSizeBytes: file.size,
                              lastModified: file.lastModified,
                              fileSizeKB: Math.max(1, Math.round(file.size / 1024)),
                              fileType: fType,
                              cache: createEmptyCache(),
                            }
                          : src,
                      ),
                    }
                  : s,
              ),
            );
            markStaleIfCompiled();
            probeAndStoreOrientations([
              {
                id: slot.sourceId,
                kind: 'file',
                file,
                fileHandle: null,
                fileName: file.name,
                fileSizeKB: Math.max(1, Math.round(file.size / 1024)),
                fileType: fType,
                mode: 'vector',
                bwScan: false,
                pageRange: '',
                inlineHeading: '',
                inlineText: '',
                cache: createEmptyCache(),
              },
            ]);
          }
          e.target.value = '';
        }}
      />

      {/* Fallback directory inputs for Firefox/Safari/iframes without showDirectoryPicker */}
      <input
        ref={folderAddInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          const fileList = e.target.files;
          if (fileList && fileList.length > 0) {
            const filesArr = Array.from(fileList);
            void (async () => {
              const collectedDocs = collectFilesFromInputList(filesArr);
              const collectedJsons = await collectProjectJsonFilesFromInputList(filesArr);
              const firstRel =
                collectedDocs[0]?.relativePath || collectedJsons[0]?.relativePath || '';
              const inferredFolder = firstRel.includes('/') ? firstRel.split('/')[0] : '';
              await openProjectFolder(collectedDocs, collectedJsons, inferredFolder, null, {
                unavailableReason: folderFallbackReasonRef.current,
              });
            })();
          }
          e.target.value = '';
        }}
      />

      <input
        ref={folderRelinkInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            const collected = collectFilesFromInputList(e.target.files);
            const firstRel = collected[0]?.relativePath || '';
            const inferredFolder = firstRel.includes('/') ? firstRel.split('/')[0] : '';
            applyCandidatesToMissingSlots(collected, inferredFolder);
          }
          e.target.value = '';
        }}
      />

      <main className={`flex-1 ${isCompilerView ? 'lg:min-h-0 lg:overflow-hidden' : ''}`}>
        {isCompilerView && (
          <CompilerWorkspace
            projectTitle={projectTitle}
            isProjectTitleLocked={isProjectTitleLocked}
            projectFolderName={projectFolderName}
            sections={sections}
            settings={settings}
            uiMode={uiMode}
            onChangeUiMode={handleChangeUiMode}
            onPasteClipboard={(targetId) => void handleRequestClipboardPaste(targetId)}
            compilation={compilation}
            dualBundle={dualBundle}
            multiVolume={multiVolume}
            compiledPdfUrl={compiledPdfUrl}
            isCompilationStale={isCompilationStale}
            summaryText={summaryText}
            statusMessage={statusMessage}
            statusTone={statusTone}
            actionToast={actionToast}
            onDismissActionToast={dismissActionToast}
            isCompiling={isCompiling}
            isExportingHtml={isExportingHtml}
            isExportingZip={isExportingZip}
            compileProgress={compileProgress}
            hasRestorableHandles={hasRestorableHandles}
            privacyRisks={privacyRisks}
            selectedSectionId={selectedSectionId}
            highlightedSectionId={highlightedSectionId}
            scrollRequest={scrollRequest}
            onChangeProjectTitle={(nextTitle) => {
              setProjectTitle(nextTitle);
              setIsProjectTitleLocked(true);
              markStaleIfCompiled();
            }}
            onToggleProjectTitleLock={handleToggleProjectTitleLock}
            onSelectSection={setSelectedSectionId}
            onChangeSettings={(patch) => {
              setSettings((prev) => {
                const next: CompilerSettings = { ...prev, ...patch };
                const autoFitActive = next.autoFit ?? true;
                const limitChanged =
                  patch.targetLimitKB !== undefined && patch.targetLimitKB !== prev.targetLimitKB;
                const manualQualityUntouched =
                  patch.resPx === undefined && patch.jpegQual === undefined;
                if (autoFitActive && limitChanged && manualQualityUntouched) {
                  const ceiling = getAutoFitCeilingForLimitKB(next.targetLimitKB);
                  next.resPx = ceiling.resPx;
                  next.jpegQual = ceiling.jpegQual;
                }
                return next;
              });
              markStaleIfCompiled();
            }}
            onQuickAddFiles={handleQuickAddFiles}
            onQuickAddFolder={() => void handleQuickAddFolder()}
            onOpenDroppedFolder={(dirHandle) => void handleOpenDroppedFolder(dirHandle)}
            onRelinkFromFolder={() => void handleRelinkFromFolder()}
            onRestoreSavedHandles={() => void handleRestoreSavedHandles()}
            folderAutoSaveState={folderAutoSaveState}
            folderAutoSaveNotice={folderAutoSaveNotice}
            onDismissFolderAutoSaveNotice={() => setFolderAutoSaveNotice(null)}
            folderProjectFileName={folderProjectFileName}
            lastAutoSavedAtUnix={lastAutoSavedAtUnix}
            onEnableFolderAutoSave={() => void handleEnableFolderAutoSave()}
            pendingFolderFilesCount={pendingFolderFiles.length}
            onAddPendingFolderFiles={handleAddPendingFolderFiles}
            onDismissPendingFolderFiles={() => setPendingFolderFiles([])}
            onCreateCompositeSection={handleCreateCompositeSection}
            onCreateChapterDivider={handleCreateChapterDivider}
            onCreateWebDocSection={handleCreateWebDocSection}
            onCreateTextSection={handleCreateTextSection}
            onLoadDemoPackage={handleLoadDemoPackage}
            onClearAllSections={handleClearAll}
            onExportProject={handleExportProject}
            onExportStandaloneHtml={() => void handleExportStandaloneHtml()}
            onImportProjectFile={(f) => void handleImportProjectFile(f)}
            onUpdateSection={handleUpdateSection}
            onMoveSection={handleMoveSection}
            onReorderSection={handleReorderSection}
            onMergeSectionInto={handleMergeSectionInto}
            onExtractSourceToSection={handleExtractSourceToSection}
            lastMergeUndoLabel={lastMergeUndo?.label ?? null}
            onUndoLastMerge={handleUndoLastMerge}
            canUndo={historyState.past.length > 0}
            canRedo={historyState.future.length > 0}
            undoLabel={historyState.past[historyState.past.length - 1]?.label ?? null}
            redoLabel={historyState.future[historyState.future.length - 1]?.label ?? null}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onRemoveSection={handleRemoveSection}
            onAddFilesToSection={handleAddFilesToSection}
            onDropFilesToSection={handleDropFilesToSection}
            onAddWebDocToSection={handleAddWebDocToSection}
            onAddInlineTextToSection={handleAddInlineTextToSection}
            onDownloadSingleSection={handleDownloadSingleSection}
            onAttachMissingFile={(secId, srcId) => void handleAttachMissingFile(secId, srcId)}
            onFetchWebDocNow={(secId, srcId) => void handleFetchWebDocNow(secId, srcId)}
            onUpdateSource={handleUpdateSource}
            onMoveSource={handleMoveSource}
            onRemoveSource={handleRemoveSource}
            onOpenRedaction={handleOpenRedaction}
            onEnableAllItems={handleEnableAllItems}
            onApplySectionOptimization={handleApplySectionOptimization}
            onFlashSection={flashSection}
            onSortAppendices={handleSortAppendices}
            onCompile={() => void handlePrimaryCompile()}
            onCompileDualBundle={() => void handleCompileDualBundle()}
            onCompileMultiVolume={() => void handleCompileMultiVolume()}
            onExportReleaseZip={() => void handleExportReleaseZip()}
            onCancelCompile={handleCancelCompile}
            onDownloadPdf={handleDownloadPdf}
            onDownloadDualBundle={handleDownloadDualBundle}
            onDownloadVolume={handleDownloadVolume}
            extractSectionPlainText={extractSectionPlainText}
            onOpenPrivacyView={() => setActiveView('publish')}
            reviewQueue={unifiedReviewQueue}
            isScanningPii={isScanningPii}
            onScanAllPdfsForPii={() => void handleScanPiiCandidates({ applyToSources: true })}
            onOpenReviewItem={handleOpenReviewItem}
            onResolveReviewItem={handleResolveCustomReviewItem}
            onClearReviewQueue={handleClearReviewQueue}
            piiMaskFocusSeq={piiMaskFocusSeq}
            onFocusPiiMaskInput={handleFocusPiiMaskInput}
            onExtractSuggestedPiiPhrases={handleExtractSuggestedPiiPhrases}
          />
        )}

        {activeView !== 'compiler' && (
          <Suspense
            fallback={
              <div className="mx-auto flex max-w-[1380px] items-center justify-center px-6 py-16 text-sm text-slate-500">
                {t('Загрузка раздела…', 'Loading view…')}
              </div>
            }
          >
            {activeView === 'templates' && (
              <TemplatesStudio
                externalSignatureDraft={externalSignatureDraft}
                externalRebuttalDraft={externalRebuttalDraft}
              />
            )}

            {activeView === 'methodology' && <MethodologyReader />}

            {activeView === 'publish' && (
              <PrivacyReleaseChecklist
                privacyRisks={privacyRisks}
                compilation={compilation}
                projectTitle={projectTitle}
              />
            )}

            {activeView === 'help' && (
              <HelpGuideView onOpenCompiler={() => setActiveView('compiler')} />
            )}
          </Suspense>
        )}
      </main>

      {!isCompilerView && (
        <footer className="mt-10 border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-slate-500 sm:px-6">
            <span>
              {t(
                'Appeal PDF Compiler · Открытое ядро для подготовки обращений граждан',
                'Appeal PDF Compiler · Open-Source Studio for Civic Petitions & Evidence Packages',
              )}
            </span>
            <span>
              {t('Лицензия:', 'License:')} MIT · Lebedev Igor Viktorovich + Gemini
            </span>
          </div>
        </footer>
      )}
      <ClipboardPasteModal
        open={clipboardModalState.open}
        targetSectionTitle={
          clipboardModalState.targetSectionId !== null
            ? sections.find((s) => s.id === clipboardModalState.targetSectionId)?.title ?? null
            : null
        }
        onClose={() => setClipboardModalState({ open: false, targetSectionId: null })}
        onInsertDocument={(doc) =>
          handleInsertClipboardDocument(doc, clipboardModalState.targetSectionId)
        }
      />
      <RedactionModal
        isOpen={redactionTarget !== null}
        sectionTitle={
          redactionTarget !== null
            ? sections.find((s) => s.id === redactionTarget.sectionId)?.title ?? ''
            : ''
        }
        isSectionPii={
          redactionTarget !== null
            ? isSectionMarkedPii(sections.find((s) => s.id === redactionTarget.sectionId))
            : false
        }
        source={
          redactionTarget !== null
            ? sections
                .find((s) => s.id === redactionTarget.sectionId)
                ?.sources.find((src) => src.id === redactionTarget.sourceId) ?? null
            : null
        }
        redactionStyle={settings.redactionStyle ?? DEFAULT_REDACTION_STYLE}
        initialPage={redactionTarget?.initialPage}
        focusRectId={redactionTarget?.focusRectId ?? null}
        reviewQueuePosition={
          redactionTarget && unifiedReviewQueue.pendingCount > 0
            ? (() => {
                const pending = unifiedReviewQueue.items.filter((it) => !it.resolved);
                const idx = pending.findIndex(
                  (it) =>
                    it.sectionId === redactionTarget.sectionId &&
                    it.sourceId === redactionTarget.sourceId &&
                    (!redactionTarget.focusRectId || it.rectId === redactionTarget.focusRectId),
                );
                return idx >= 0 ? { index: idx + 1, total: pending.length } : null;
              })()
            : null
        }
        hasNextReviewItem={
          redactionTarget !== null &&
          findNextPendingReviewItem(unifiedReviewQueue.items, {
            sectionId: redactionTarget.sectionId,
            sourceId: redactionTarget.sourceId,
            rectId: redactionTarget.focusRectId ?? undefined,
          }) !== null
        }
        onChangeRedactionStyle={(nextStyle) => {
          setSettings((prev) => ({
            ...prev,
            redactionStyle: normalizeRedactionStyle(nextStyle),
          }));
          markStaleIfCompiled();
        }}
        onClose={() => setRedactionTarget(null)}
        onSave={handleSaveRedactions}
        onConfirmAndNext={handleConfirmAndNextRedaction}
      />
      <OfflineIndicator />
      <script ref={liveAgentStateScriptRef} id="appeal-agent-live-state" type="application/json" />
    </div>
  );
}
