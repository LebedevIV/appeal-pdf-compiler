/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardPaste,
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FileSearch,
  FileText,
  FolderOpen,
  FolderSync,
  FolderUp,
  Globe,
  Info,
  Layers,
  Loader2,
  PanelLeft,
  Redo2,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  BuildAudience,
  CompilationResult,
  CompilerSettings,
  DualBundleResult,
  MultiVolumeResult,
  PrivacyRisk,
  ReorderAction,
  SectionItem,
} from '../types/compiler';
import {
  DEFAULT_NAV_WIDTH,
  clampNavWidth,
  countExcludedItems,
  getChapterChildTitles,
  isChapterDivider,
  isSectionCompilable,
} from '../lib/compilerLogic';
import { collectFilesFromDirectoryHandle } from '../lib/handleVault';
import type { OptimizationActionKind } from '../lib/sizeBudget';
import {
  computeSectionFilterCounts,
  filterSectionIndices,
  type SectionQuickFilter,
} from '../lib/sectionFilter';
import { getUiModeFeatures, type UiMode } from '../lib/uiMode';
import type {
  UnifiedReviewQueueItem,
  UnifiedReviewQueueSummary,
} from '../lib/reviewQueue';
import {
  computeCompileEtaDisplay,
  type CompileProgressSnapshot,
} from '../lib/compileProgress';
import { getPortalPresets } from '../lib/compilerLogic';
import { CompileControlRail } from './CompileControlRail';
import { PagePreviewLightbox } from './PagePreviewLightbox';
import { PortalWebFormHelper } from './PortalWebFormHelper';
import { SectionCard } from './SectionCard';
import { SectionNavDrawer } from './SectionNavDrawer';
import { useLocale } from '../i18n/LocaleContext';
import { getIntlLocaleTag } from '../i18n/locale';

const NAV_WIDTH_STORAGE_KEY = 'appeal_compiler_nav_width_px';

function loadSavedNavWidth(): number {
  if (typeof window === 'undefined') return DEFAULT_NAV_WIDTH;
  try {
    const raw = window.localStorage.getItem(NAV_WIDTH_STORAGE_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        return clampNavWidth(parsed, window.innerWidth);
      }
    }
  } catch {
    // Ignore storage access errors in private/file:// contexts
  }
  return DEFAULT_NAV_WIDTH;
}

interface CompilerWorkspaceProps {
  projectTitle: string;
  isProjectTitleLocked: boolean;
  projectFolderName: string;
  sections: SectionItem[];
  settings: CompilerSettings;
  uiMode: UiMode;
  onChangeUiMode: (mode: UiMode) => void;
  onPasteClipboard: (targetSectionId?: number) => void;
  compilation: CompilationResult | null;
  dualBundle: DualBundleResult | null;
  multiVolume: MultiVolumeResult | null;
  compiledPdfUrl: string | null;
  isCompilationStale: boolean;
  summaryText: string;
  statusMessage: string;
  statusTone: 'neutral' | 'ok' | 'warn';
  actionToast: { tone: 'neutral' | 'ok' | 'warn'; text: string } | null;
  onDismissActionToast: () => void;
  isCompiling: boolean;
  compileProgress?: CompileProgressSnapshot | null;
  isExportingHtml: boolean;
  hasRestorableHandles: boolean;
  privacyRisks: PrivacyRisk[];
  selectedSectionId: number | null;
  highlightedSectionId: number | null;
  scrollRequest: { sectionId: number; seq: number } | null;
  onChangeProjectTitle: (title: string) => void;
  onToggleProjectTitleLock: () => void;
  onSelectSection: (sectionId: number) => void;
  onChangeSettings: (patch: Partial<CompilerSettings>) => void;
  onQuickAddFiles: (
    entries: Array<{ file: File; handle: FileSystemFileHandle | null; relativePath?: string }>,
    folderName?: string,
  ) => void;
  onQuickAddFolder: () => void;
  onOpenDroppedFolder: (dirHandle: FileSystemDirectoryHandle) => void;
  onRelinkFromFolder: () => void;
  onRestoreSavedHandles: () => void;
  folderAutoSaveState: 'off' | 'ready' | 'saving' | 'saved' | 'needs_permission' | 'error';
  folderAutoSaveNotice: string | null;
  onDismissFolderAutoSaveNotice: () => void;
  folderProjectFileName: string;
  lastAutoSavedAtUnix: number | null;
  onEnableFolderAutoSave: () => void;
  pendingFolderFilesCount: number;
  onAddPendingFolderFiles: () => void;
  onDismissPendingFolderFiles: () => void;
  onCreateCompositeSection: (defaultTitle: string) => void;
  onCreateChapterDivider: (defaultTitle: string) => void;
  onCreateWebDocSection: (defaultTitle: string) => void;
  onCreateTextSection: (defaultTitle: string) => void;
  onLoadDemoPackage: () => void;
  onClearAllSections: () => void;
  onExportProject: () => void;
  onExportStandaloneHtml: () => void;
  onImportProjectFile: (file: File) => void;
  onUpdateSection: (sectionId: number, patch: Partial<SectionItem>) => void;
  onMoveSection: (index: number, action: ReorderAction) => void;
  onReorderSection: (fromIndex: number, toIndex: number) => void;
  onMergeSectionInto: (sourceIndex: number, targetIndex: number) => void;
  onExtractSourceToSection: (secIndex: number, srcIndex: number) => void;
  lastMergeUndoLabel: string | null;
  onUndoLastMerge: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  onUndo: () => void;
  onRedo: () => void;
  onRemoveSection: (index: number) => void;
  onAddFilesToSection: (sectionId: number) => void;
  onDropFilesToSection: (
    sectionId: number,
    entries: Array<{ file: File; handle: FileSystemFileHandle | null; relativePath?: string }>,
    skippedUnsupportedCount?: number,
  ) => void;
  onAddWebDocToSection: (sectionId: number) => void;
  onAddInlineTextToSection: (sectionId: number) => void;
  onDownloadSingleSection: (index: number) => void;
  onAttachMissingFile: (sectionId: number, sourceId: number) => void;
  onFetchWebDocNow: (sectionId: number, sourceId: number) => void;
  onUpdateSource: (
    sectionId: number,
    sourceId: number,
    patch: Partial<SectionItem['sources'][number]>,
  ) => void;
  onMoveSource: (secIndex: number, srcIndex: number, action: ReorderAction) => void;
  onRemoveSource: (secIndex: number, srcIndex: number) => void;
  onEnableAllItems: () => void;
  onApplySectionOptimization: (sectionId: number, action: OptimizationActionKind) => void;
  onFlashSection: (sectionId: number) => void;
  onSortAppendices: () => void;
  onCompile: () => void;
  onCompileDualBundle: () => void;
  onCompileMultiVolume: () => void;
  onExportReleaseZip: () => void;
  isExportingZip?: boolean;
  onOpenRedaction: (sectionId: number, sourceId: number) => void;
  onCancelCompile: () => void;
  onDownloadPdf: () => void;
  onDownloadDualBundle: (target: 'official' | 'public_no_pii' | 'both') => void;
  onDownloadVolume: (volumeIndex: number | 'all') => void;
  extractSectionPlainText: (section: SectionItem) => Promise<string>;
  onOpenPrivacyView: () => void;
  reviewQueue?: UnifiedReviewQueueSummary | null;
  isScanningPii?: boolean;
  onScanAllPdfsForPii?: () => void;
  onOpenReviewItem?: (item: UnifiedReviewQueueItem) => void;
  onResolveReviewItem?: (itemId: string) => void;
  onClearReviewQueue?: () => void;
  piiMaskFocusSeq?: number;
  onFocusPiiMaskInput?: () => void;
  onExtractSuggestedPiiPhrases?: () => Promise<string[]>;
}

export const CompilerWorkspace: React.FC<CompilerWorkspaceProps> = ({
  projectTitle,
  isProjectTitleLocked,
  projectFolderName,
  sections,
  settings,
  uiMode,
  onChangeUiMode,
  onPasteClipboard,
  compilation,
  dualBundle,
  multiVolume,
  compiledPdfUrl,
  isCompilationStale,
  summaryText,
  statusMessage,
  statusTone,
  actionToast,
  onDismissActionToast,
  isCompiling,
  compileProgress = null,
  isExportingHtml,
  hasRestorableHandles,
  privacyRisks,
  selectedSectionId,
  highlightedSectionId,
  scrollRequest,
  onChangeProjectTitle,
  onToggleProjectTitleLock,
  onSelectSection,
  onChangeSettings,
  onQuickAddFiles,
  onQuickAddFolder,
  onOpenDroppedFolder,
  onRelinkFromFolder,
  onRestoreSavedHandles,
  folderAutoSaveState,
  folderAutoSaveNotice,
  onDismissFolderAutoSaveNotice,
  folderProjectFileName,
  lastAutoSavedAtUnix,
  onEnableFolderAutoSave,
  pendingFolderFilesCount,
  onAddPendingFolderFiles,
  onDismissPendingFolderFiles,
  onCreateCompositeSection,
  onCreateChapterDivider,
  onCreateWebDocSection,
  onCreateTextSection,
  onLoadDemoPackage,
  onClearAllSections,
  onExportProject,
  onExportStandaloneHtml,
  onImportProjectFile,
  onUpdateSection,
  onMoveSection,
  onReorderSection,
  onMergeSectionInto,
  onExtractSourceToSection,
  lastMergeUndoLabel,
  onUndoLastMerge,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onRemoveSection,
  onAddFilesToSection,
  onDropFilesToSection,
  onAddWebDocToSection,
  onAddInlineTextToSection,
  onDownloadSingleSection,
  onAttachMissingFile,
  onFetchWebDocNow,
  onUpdateSource,
  onMoveSource,
  onRemoveSource,
  onEnableAllItems,
  onApplySectionOptimization,
  onFlashSection,
  onSortAppendices,
  onCompile,
  onCompileDualBundle,
  onCompileMultiVolume,
  onExportReleaseZip,
  isExportingZip = false,
  onOpenRedaction,
  onCancelCompile,
  onDownloadPdf,
  onDownloadDualBundle,
  onDownloadVolume,
  extractSectionPlainText,
  onOpenPrivacyView,
  reviewQueue = null,
  isScanningPii = false,
  onScanAllPdfsForPii,
  onOpenReviewItem,
  onResolveReviewItem,
  onClearReviewQueue,
  piiMaskFocusSeq = 0,
  onFocusPiiMaskInput,
  onExtractSuggestedPiiPhrases,
}) => {
  const { locale, t } = useLocale();
  const uiFeatures = getUiModeFeatures(uiMode);
  const selectedPortalPreset = useMemo(
    () => getPortalPresets(locale).find((p) => p.id === settings.preset),
    [locale, settings.preset],
  );
  const intlTag = getIntlLocaleTag(locale);
  const [isDragging, setIsDragging] = useState(false);
  const [isWindowDraggingFiles, setIsWindowDraggingFiles] = useState(false);
  const windowDragDepthRef = useRef(0);
  const processDroppedDataTransferRef = useRef<((dt: DataTransfer) => Promise<void>) | null>(null);
  const [selectedPreviewIdx, setSelectedPreviewIdx] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [moreAddMenuOpen, setMoreAddMenuOpen] = useState(false);
  const moreAddMenuRef = useRef<HTMLDivElement | null>(null);
  const [section3Tab, setSection3Tab] = useState<'preview' | 'summary' | 'webform'>('summary');
  const [isSection3Expanded, setIsSection3Expanded] = useState<boolean>(() =>
    Boolean(compilation || summaryText),
  );
  const userToggledNavRef = useRef(false);
  const prevSectionCountRef = useRef(sections.length);
  const [isNavOpen, setIsNavOpen] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 1280 && !(uiMode === 'simple' && sections.length === 0)
      : true,
  );
  const [navWidth, setNavWidth] = useState<number>(() => loadSavedNavWidth());
  const [showIntroBanner, setShowIntroBanner] = useState(false);
  const [sectionSearchQuery, setSectionSearchQuery] = useState('');
  const [sectionQuickFilter, setSectionQuickFilter] = useState<SectionQuickFilter>('all');
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<Record<number, boolean>>({});
  const [mobileCompileNowMs, setMobileCompileNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isCompiling) return;
    setMobileCompileNowMs(Date.now());
    const id = window.setInterval(() => setMobileCompileNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isCompiling]);

  const mobileCompileEta = useMemo(
    () =>
      isCompiling
        ? computeCompileEtaDisplay(compileProgress, mobileCompileNowMs, locale)
        : null,
    [isCompiling, compileProgress, mobileCompileNowMs, locale],
  );

  // Auto-manage left nav drawer for a calmer Simple-mode empty state (respects manual user toggles)
  useEffect(() => {
    const prevCount = prevSectionCountRef.current;
    prevSectionCountRef.current = sections.length;
    if (userToggledNavRef.current) return;
    if (typeof window === 'undefined' || window.innerWidth < 1280) return;

    if (uiMode === 'simple' && sections.length === 0) {
      setIsNavOpen(false);
    } else if (
      (prevCount === 0 && sections.length > 0) ||
      uiMode === 'advanced'
    ) {
      setIsNavOpen(true);
    }
  }, [uiMode, sections.length]);

  // Auto-close the left nav drawer whenever the window shrinks across the 1280px desktop
  // breakpoint (e.g., snapping to split-screen), so it never pops a blocking modal backdrop.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let wasDesktop = window.innerWidth >= 1280;
    const handleResize = () => {
      const isDesktopNow = window.innerWidth >= 1280;
      if (wasDesktop && !isDesktopNow) {
        setIsNavOpen(false);
      }
      wasDesktop = isDesktopNow;
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Auto-expand Section 3 and pick the best initial tab right after compilation
  useEffect(() => {
    if (!compilation) return;
    setIsSection3Expanded(true);
    setSection3Tab(compilation.previews.length > 0 ? 'preview' : 'summary');
  }, [compilation]);

  // Close "+ More" quick-add dropdown on outside click or Escape
  useEffect(() => {
    if (!moreAddMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (moreAddMenuRef.current && !moreAddMenuRef.current.contains(e.target as Node)) {
        setMoreAddMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreAddMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreAddMenuOpen]);

  // Global window-level external file drag-and-drop miss protection & visual overlay.
  // Uses capture-phase dragenter/dragleave/drop so SectionCard stopPropagation() never
  // desynchronizes depth counting, while bubble-phase drop catches missed drops safely.
  useEffect(() => {
    const hasFilesTransfer = (e: DragEvent): boolean => {
      const types = e.dataTransfer?.types;
      return Boolean(types && Array.from(types).includes('Files'));
    };

    const resetOverlay = () => {
      windowDragDepthRef.current = 0;
      setIsWindowDraggingFiles(false);
    };

    const onDragEnterCapture = (e: DragEvent) => {
      if (!hasFilesTransfer(e)) return;
      windowDragDepthRef.current += 1;
      setIsWindowDraggingFiles(true);
    };

    const onDragLeaveCapture = (e: DragEvent) => {
      if (!hasFilesTransfer(e)) return;
      windowDragDepthRef.current = Math.max(0, windowDragDepthRef.current - 1);
      if (windowDragDepthRef.current === 0) {
        setIsWindowDraggingFiles(false);
      }
    };

    const onDropCapture = () => {
      resetOverlay();
    };

    const onDragOverBubble = (e: DragEvent) => {
      if (!hasFilesTransfer(e)) return;
      const alreadyHandled = e.defaultPrevented;
      e.preventDefault();
      if (e.dataTransfer && !alreadyHandled) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDropBubble = (e: DragEvent) => {
      if (!hasFilesTransfer(e)) return;
      if (e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer && processDroppedDataTransferRef.current) {
        void processDroppedDataTransferRef.current(e.dataTransfer);
      }
    };

    window.addEventListener('dragenter', onDragEnterCapture, true);
    window.addEventListener('dragleave', onDragLeaveCapture, true);
    window.addEventListener('drop', onDropCapture, true);
    window.addEventListener('dragover', onDragOverBubble, false);
    window.addEventListener('drop', onDropBubble, false);
    window.addEventListener('dragend', resetOverlay, true);
    window.addEventListener('blur', resetOverlay);

    return () => {
      window.removeEventListener('dragenter', onDragEnterCapture, true);
      window.removeEventListener('dragleave', onDragLeaveCapture, true);
      window.removeEventListener('drop', onDropCapture, true);
      window.removeEventListener('dragover', onDragOverBubble, false);
      window.removeEventListener('drop', onDropBubble, false);
      window.removeEventListener('dragend', resetOverlay, true);
      window.removeEventListener('blur', resetOverlay);
    };
  }, []);

  const sectionFilterCounts = useMemo(
    () => computeSectionFilterCounts(sections),
    [sections],
  );
  const visibleSectionIndices = useMemo(
    () =>
      filterSectionIndices(sections, {
        query: sectionSearchQuery,
        filter: sectionQuickFilter,
        projectFolderName,
        projectBaseDir: settings.projectBaseDir,
      }),
    [sections, sectionSearchQuery, sectionQuickFilter, projectFolderName, settings.projectBaseDir],
  );
  const collapsibleSections = useMemo(
    () => sections.filter((s) => !isChapterDivider(s)),
    [sections],
  );
  const allSectionsCollapsed =
    collapsibleSections.length > 0 &&
    collapsibleSections.every((s) => Boolean(collapsedSectionIds[s.id]));
  const isFilterActive =
    sectionSearchQuery.trim().length > 0 || sectionQuickFilter !== 'all';

  const handleToggleSectionCollapse = (sectionId: number) => {
    setCollapsedSectionIds((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }));
  };

  const handleToggleCollapseAll = () => {
    if (allSectionsCollapsed) {
      setCollapsedSectionIds({});
      return;
    }
    const next: Record<number, boolean> = {};
    for (const s of collapsibleSections) {
      next[s.id] = true;
    }
    setCollapsedSectionIds(next);
  };

  const handleResizeNavWidth = (nextWidth: number) => {
    const clamped = clampNavWidth(
      nextWidth,
      typeof window !== 'undefined' ? window.innerWidth : 1440,
    );
    setNavWidth(clamped);
    try {
      window.localStorage.setItem(NAV_WIDTH_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage failures
    }
  };

  useEffect(() => {
    const onResize = () => {
      setNavWidth((cur) => clampNavWidth(cur, window.innerWidth));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const quickFileInputRef = useRef<HTMLInputElement | null>(null);
  const importProjectInputRef = useRef<HTMLInputElement | null>(null);
  const centerScrollRef = useRef<HTMLDivElement | null>(null);

  const scrollCenterPaneToElement = (el: HTMLElement | null) => {
    if (!el) return;
    const container = centerScrollRef.current;
    if (container && window.innerWidth >= 1024) {
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const targetTop = container.scrollTop + (elRect.top - containerRect.top) - 16;
      container.scrollTo({ top: targetTop < 140 ? 0 : targetTop, behavior: 'smooth' });
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => {
    if (!scrollRequest) return;
    setCollapsedSectionIds((prev) =>
      prev[scrollRequest.sectionId] ? { ...prev, [scrollRequest.sectionId]: false } : prev,
    );
    const rafId = window.requestAnimationFrame(() => {
      scrollCenterPaneToElement(document.getElementById(`sec-card-${scrollRequest.sectionId}`));
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [scrollRequest]);

  const handleJumpToSection = (sectionId: number) => {
    onSelectSection(sectionId);
    setCollapsedSectionIds((prev) =>
      prev[sectionId] ? { ...prev, [sectionId]: false } : prev,
    );
    const isHiddenByFilter =
      isFilterActive && !visibleSectionIndices.some((idx) => sections[idx]?.id === sectionId);
    if (isHiddenByFilter) {
      setSectionSearchQuery('');
      setSectionQuickFilter('all');
      window.requestAnimationFrame(() => {
        scrollCenterPaneToElement(document.getElementById(`sec-card-${sectionId}`));
      });
    } else {
      scrollCenterPaneToElement(document.getElementById(`sec-card-${sectionId}`));
    }
    onFlashSection(sectionId);
  };

  const handleJumpToAnchor = (anchorId: string) => {
    if (anchorId === 'compiler-dropzone') {
      const container = centerScrollRef.current;
      if (container && window.innerWidth >= 1024) {
        container.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    if (anchorId === 'compiler-summary') {
      setIsSection3Expanded(true);
      setSection3Tab('summary');
      requestAnimationFrame(() => {
        scrollCenterPaneToElement(document.getElementById(anchorId));
      });
      return;
    }
    scrollCenterPaneToElement(document.getElementById(anchorId));
  };

  const handleOpenQuickPicker = async () => {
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
        const entries: Array<{ file: File; handle: FileSystemFileHandle | null }> = [];
        for (const h of handles) {
          const file = await h.getFile();
          entries.push({ file, handle: h });
        }
        if (entries.length > 0) onQuickAddFiles(entries);
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    quickFileInputRef.current?.click();
  };

  const processDroppedDataTransfer = async (dt: DataTransfer) => {
    // Browsers clear DataTransferItemList immediately when yielding on `await`.
    // Snapshot all items, files, and handle promises synchronously BEFORE awaiting.
    const rawItems = dt.items ? Array.from(dt.items) : [];
    const fallbackFiles = dt.files ? Array.from(dt.files) : [];

    const fileTasks: Array<{
      syncFile: File | null;
      handlePromise: Promise<FileSystemHandle | null>;
    }> = [];

    for (const item of rawItems) {
      if (!item || item.kind !== 'file') continue;
      const syncFile = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
      const itemWithHandle = item as DataTransferItem & {
        getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
      };
      const handlePromise: Promise<FileSystemHandle | null> =
        typeof itemWithHandle.getAsFileSystemHandle === 'function'
          ? itemWithHandle
              .getAsFileSystemHandle()
              .then((rawH) => rawH || null)
              .catch(() => null)
          : Promise.resolve(null);

      fileTasks.push({ syncFile, handlePromise });
    }

    if (fileTasks.length > 0) {
      const resolvedTasks: Array<{
        syncFile: File | null;
        handle: FileSystemHandle | null;
      }> = [];
      for (const { syncFile, handlePromise } of fileTasks) {
        const handle = await handlePromise;
        resolvedTasks.push({ syncFile, handle });
      }

      // If a single project folder was dropped directly, open it via the unified folder loader
      // so existing Appeal Compiler JSON files in that folder are detected and auto-loaded.
      if (
        resolvedTasks.length === 1 &&
        resolvedTasks[0].handle &&
        resolvedTasks[0].handle.kind === 'directory'
      ) {
        onOpenDroppedFolder(resolvedTasks[0].handle as FileSystemDirectoryHandle);
        return;
      }

      const collected: Array<{
        file: File;
        handle: FileSystemFileHandle | null;
        relativePath?: string;
      }> = [];

      for (const { syncFile, handle } of resolvedTasks) {
        if (handle && handle.kind === 'directory') {
          const dirHandle = handle as FileSystemDirectoryHandle;
          const nested = await collectFilesFromDirectoryHandle(dirHandle, dirHandle.name);
          collected.push(...nested);
          continue;
        }
        const fileHandle =
          handle && handle.kind === 'file' ? (handle as FileSystemFileHandle) : null;
        let file = syncFile;
        if (!file && fileHandle) {
          try {
            file = await fileHandle.getFile();
          } catch {
            file = null;
          }
        }
        if (file) {
          collected.push({ file, handle: fileHandle, relativePath: file.name });
        }
      }

      if (collected.length > 0) {
        // Multi-item drops (folder + loose files, or multiple folders) have no single
        // enclosing root folder: dropped directories already carry `dirHandle.name/...`
        // in each nested entry's relativePath, while loose files stay standalone.
        onQuickAddFiles(collected);
        return;
      }
    }

    if (fallbackFiles.length > 0) {
      onQuickAddFiles(
        fallbackFiles.map((file) => ({ file, handle: null, relativePath: file.name })),
      );
    }
  };

  processDroppedDataTransferRef.current = processDroppedDataTransfer;

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const dt = e.dataTransfer;
    if (!dt) return;
    await processDroppedDataTransfer(dt);
  };

  const handleCopySummary = async () => {
    if (!summaryText) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const buildAudience: BuildAudience = settings.buildAudience ?? 'official';
  const hasActiveSources = sections.some((s) => isSectionCompilable(s));
  const { excludedSections, excludedSources } = countExcludedItems(sections);
  const hasExcludedItems = excludedSections > 0 || excludedSources > 0;
  const missingFilesCount = sections.reduce(
    (acc, s) => acc + s.sources.filter((src) => src.kind === 'missing_file').length,
    0,
  );

  const previews = compilation?.previews ?? [];
  const safePreviewIndex = Math.min(selectedPreviewIdx, Math.max(0, previews.length - 1));

  return (
    <div className="flex flex-col lg:h-full lg:overflow-hidden">
      {/* Compact Collapsible Project Toolbar (saves vertical space) */}
      <div className="shrink-0 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2.5 px-4 py-2 sm:px-5">
          <div className="flex min-w-[280px] flex-1 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                userToggledNavRef.current = true;
                setIsNavOpen((prev) => !prev);
              }}
              aria-expanded={isNavOpen}
              data-testid="toggle-section-nav-btn"
              title={t(
                'Показать или скрыть меню навигации по разделам',
                'Show or hide sections navigation sidebar',
              )}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                isNavOpen
                  ? 'border-sky-300 bg-sky-50 text-sky-900'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">
                {t(`Разделы (${sections.length})`, `Sections (${sections.length})`)}
              </span>
            </button>

            <div className="relative flex min-w-[140px] max-w-lg flex-1 items-center gap-1.5">
              <label htmlFor="project-title-input" className="sr-only">
                {t(
                  'Название проекта обращения (используется для имени файла проекта и PDF)',
                  'Appeal project title (used for project JSON and PDF filenames)',
                )}
              </label>
              <input
                id="project-title-input"
                data-testid="project-title-input"
                type="text"
                value={projectTitle}
                onChange={(e) => onChangeProjectTitle(e.target.value)}
                placeholder={t(
                  'Название проекта обращения (для имени файла)...',
                  'Appeal project title (used for output filenames)...',
                )}
                className={`w-full min-w-0 rounded-md border px-2.5 py-1.5 text-xs font-semibold text-slate-900 transition-colors focus:border-[#0f2942] focus:bg-white focus:outline-none ${
                  isProjectTitleLocked
                    ? 'border-[#0f2942]/45 bg-white'
                    : 'border-slate-300 bg-slate-50/70'
                }`}
              />
              <button
                type="button"
                onClick={onToggleProjectTitleLock}
                aria-pressed={isProjectTitleLocked}
                data-testid="lock-project-title-btn"
                title={
                  isProjectTitleLocked
                    ? t(
                        'Название проекта зафиксировано и защищено от автоматических изменений. Нажмите, чтобы снять фиксацию и снова брать название из первого текстового раздела.',
                        'Project title is locked against automatic updates. Click to unlock and auto-sync from the first text section again.',
                      )
                    : t(
                        'Зафиксировать текущее название проекта, чтобы оно не изменялось автоматически при добавлении файлов',
                        'Lock the current project title so adding files does not overwrite it automatically',
                      )
                }
                className={`inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border transition-colors ${
                  isProjectTitleLocked
                    ? 'border-[#0f2942] bg-[#0f2942] text-white hover:bg-[#193d60]'
                    : 'border-slate-300 bg-white text-slate-500 hover:border-slate-400 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">
                  {isProjectTitleLocked
                    ? t('Снять фиксацию названия проекта', 'Unlock project title')
                    : t('Зафиксировать название проекта', 'Lock project title')}
                </span>
              </button>
            </div>

            <div
              className="inline-flex shrink-0 items-center rounded-md border border-slate-200 bg-slate-50 p-0.5"
              role="group"
              aria-label={t('История действий', 'Action history')}
            >
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo || isCompiling}
                data-testid="undo-btn"
                aria-label={t('Отменить последнее действие (Ctrl+Z)', 'Undo last action (Ctrl+Z)')}
                title={
                  undoLabel
                    ? t(`Отменить (Ctrl+Z): ${undoLabel}`, `Undo (Ctrl+Z): ${undoLabel}`)
                    : t('Отменить (Ctrl+Z)', 'Undo (Ctrl+Z)')
                }
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo || isCompiling}
                data-testid="redo-btn"
                aria-label={t('Повторить отменённое действие (Ctrl+Shift+Z)', 'Redo undone action (Ctrl+Shift+Z)')}
                title={
                  redoLabel
                    ? t(`Повторить (Ctrl+Shift+Z): ${redoLabel}`, `Redo (Ctrl+Shift+Z): ${redoLabel}`)
                    : t('Повторить (Ctrl+Shift+Z)', 'Redo (Ctrl+Shift+Z)')
                }
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowIntroBanner((v) => !v)}
              aria-expanded={showIntroBanner}
              data-testid="toggle-intro-btn"
              title={t('Показать или скрыть описание мастера', 'Show or hide studio summary')}
              className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 md:inline-flex"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('О мастере', 'About')}</span>
              {showIntroBanner ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {folderAutoSaveState === 'needs_permission' && (
              <button
                type="button"
                onClick={onEnableFolderAutoSave}
                data-testid="enable-folder-autosave-btn"
                title={t(
                  `Разрешить запись в папку «${projectFolderName || 'проекта'}», чтобы изменения автоматически сохранялись в ${folderProjectFileName}`,
                  `Grant write access to folder "${projectFolderName || 'project'}" to auto-save changes to ${folderProjectFileName}`,
                )}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-900 hover:bg-sky-100"
              >
                <FolderSync className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                {t('Включить автосохранение', 'Enable auto-save')}
              </button>
            )}
            {(folderAutoSaveState === 'ready' ||
              folderAutoSaveState === 'saving' ||
              folderAutoSaveState === 'saved') && (
              <span
                data-testid="folder-autosave-indicator"
                title={t(
                  `Изменения автоматически сохраняются в папку «${projectFolderName || 'проекта'}» → ${folderProjectFileName}`,
                  `Changes auto-save to folder "${projectFolderName || 'project'}" → ${folderProjectFileName}`,
                )}
                className="hidden items-center gap-1 text-[11px] font-medium text-emerald-700 sm:inline-flex"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                {folderAutoSaveState === 'saving'
                  ? t('Сохранение...', 'Saving...')
                  : lastAutoSavedAtUnix
                    ? `${t('Автосохранено', 'Auto-saved')} ${new Date(
                        lastAutoSavedAtUnix,
                      ).toLocaleTimeString(intlTag, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : t('Автосохранение', 'Auto-save')}
              </span>
            )}
            <button
              type="button"
              onClick={onExportProject}
              data-testid="save-project-btn"
              title={
                folderAutoSaveState === 'saved' || folderAutoSaveState === 'ready'
                  ? t(
                      `Проект автоматически сохраняется в ${folderProjectFileName}. Нажмите, чтобы дополнительно скачать копию JSON.`,
                      `Project auto-saves to ${folderProjectFileName}. Click to download an additional timestamped JSON copy.`,
                    )
                  : t(
                      'Сохранить структуру обращения в файл проекта (.json)',
                      'Save appeal structure to a timestamped project file (.json)',
                    )
              }
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Сохранить проект', 'Save project')}
            </button>
            <button
              type="button"
              onClick={() => importProjectInputRef.current?.click()}
              data-testid="open-project-btn"
              title={t(
                'Открыть сохранённый проект (.json) или восстановить структуру из ранее собранного PDF-шаблона',
                'Open a saved project (.json) or recover structure from a previously compiled PDF',
              )}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Открыть проект (JSON / PDF)', 'Open project (JSON / PDF)')}
            </button>
            {uiFeatures.showPdfInspectorShortcut && (
              <button
                type="button"
                onClick={onOpenPrivacyView}
                data-testid="verify-pdf-shortcut-btn"
                title={t(
                  'Открыть локальный верификатор SHA-256 и аудит метаданных PDF (ФЗ-152)',
                  'Open local PDF SHA-256 verifier & metadata privacy auditor',
                )}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileSearch className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {t('Проверить PDF', 'Verify PDF')}
              </button>
            )}
            {uiFeatures.showOfflineHtmlExport && (
              <button
                type="button"
                onClick={onExportStandaloneHtml}
                disabled={isExportingHtml}
                data-testid="export-html-btn"
                title={t(
                  'Скачать автономную HTML-страницу компилятора (работает локально двойным кликом без сервера)',
                  'Download a self-contained offline HTML compiler (runs locally via double-click with no server)',
                )}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {isExportingHtml ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" aria-hidden="true" />
                ) : (
                  <FileCode2 className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                )}
                {isExportingHtml
                  ? t('Сборка HTML...', 'Building HTML...')
                  : t('Локальный HTML', 'Offline HTML')}
              </button>
            )}
            <input
              ref={importProjectInputRef}
              type="file"
              accept=".json,.pdf,application/json,application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportProjectFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Optional collapsible hero description (hidden by default for maximum workspace height) */}
        {showIntroBanner && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 sm:px-5">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="font-semibold text-slate-900">
                {t(
                  'Универсальный мастер компиляции обращений граждан',
                  'Universal Civic Petition & Evidence Package Compiler',
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-500">
                <span>
                  {t(
                    '100% локально в браузере (ФЗ № 152-ФЗ)',
                    '100% local in your browser (zero uploads)',
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t('Векторный текст без картинок', 'Selectable vector text & tables')}
                </span>
                <span aria-hidden="true">·</span>
                <span>{t('Автоподгон под 2 / 5 / 10 МБ', 'Auto-fit for 2 / 5 / 10 MB portals')}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {t(
                    'Восстановление структуры и путей из JSON / PDF',
                    'Round-trip JSON & PDF project recovery',
                  )}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main 3-Pane Split Workstation with Independent Scrollbars */}
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:min-h-0 lg:flex-row lg:overflow-hidden">
        {/* PANE 1 (LEFT): Slide-out / Collapsible Section Navigation Drawer */}
        <SectionNavDrawer
          isOpen={isNavOpen}
          width={navWidth}
          sections={sections}
          activeSectionId={selectedSectionId ?? highlightedSectionId}
          privacyRisks={privacyRisks}
          buildAudience={buildAudience}
          showChapterDividerButton={uiFeatures.showAdvancedAddButtons}
          onResizeWidth={handleResizeNavWidth}
          onResetWidth={() => handleResizeNavWidth(DEFAULT_NAV_WIDTH)}
          onClose={() => {
            userToggledNavRef.current = true;
            setIsNavOpen(false);
          }}
          onJumpToSection={handleJumpToSection}
          onJumpToAnchor={handleJumpToAnchor}
          onQuickAddSection={() =>
            onCreateCompositeSection(
              t(
                'Приложение (составное из нескольких файлов)',
                'Appendix (composite multi-file section)',
              ),
            )
          }
          onQuickAddChapterDivider={() =>
            onCreateChapterDivider(
              t('Раздел II. Доказательная база', 'Part II. Evidentiary Exhibits'),
            )
          }
          onReorderSection={onReorderSection}
          onMergeSectionInto={onMergeSectionInto}
          onExtractSourceToSection={onExtractSourceToSection}
          onSortAppendices={onSortAppendices}
          onToggleSectionExcluded={(sectionId, excluded) =>
            onUpdateSection(sectionId, { excluded: excluded || undefined })
          }
          onToggleSourceExcluded={(sectionId, sourceId, excluded) =>
            onUpdateSource(sectionId, sourceId, { excluded: excluded || undefined })
          }
          onEnableAllItems={onEnableAllItems}
        />

        {/* PANE 2 (CENTER): Pinned Add-Section Dock + Independent Scrollable Document & Sections Area */}
        <div
          data-testid="center-pane-wrapper"
          className="relative flex min-w-0 flex-1 flex-col bg-slate-50 lg:h-full lg:min-h-0 lg:overflow-hidden"
        >
          {/* Pinned Add-Section Dock (compact 2-row dock once sections exist, full dropzone when empty) */}
          <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-sm sm:px-5 lg:static">
            <section
              id="compiler-dropzone"
              aria-label={t('Добавление разделов и файлов', 'Add sections and files')}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setIsDragging(false);
                }
              }}
              onDrop={handleDrop}
            >
              {sections.length === 0 ? (
                <div
                  className={`rounded-lg border-2 border-dashed p-4 text-center transition-colors ${
                    isDragging
                      ? 'border-sky-600 bg-sky-50'
                      : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
                  }`}
                >
                  <Upload className="mx-auto mb-1.5 h-5 w-5 text-slate-500" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-900">
                    {t(
                      'Перетащите файлы обращения и приложений сюда',
                      'Drag and drop petition files, folders, or exhibits here',
                    )}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {t(
                      'PDF, JPG, PNG, WebP, DOCX, TXT, MD, HTML · Google Документы и публичные веб-ссылки (текст в PDF остаётся текстом)',
                      'PDF, JPG, PNG, WebP, DOCX, TXT, MD, HTML · Google Docs and public web URLs (vector text preserved)',
                    )}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenQuickPicker}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#0f2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#193d60]"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Выбрать файлы с диска', 'Select local files')}
                    </button>
                    <button
                      type="button"
                      onClick={onQuickAddFolder}
                      data-testid="add-folder-btn"
                      title={t(
                        'Выбрать папку обращения целиком — сохранятся пути, а папки «Приложение» и файлы/папки «Подписной лист / Подписные листы» автоматически станут составными разделами',
                        'Open an entire project folder — preserves relative paths, auto-groups Appendix/Exhibit & Signature Sheet folders, and auto-loads/saves project JSON',
                      )}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      <FolderUp className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                      {t('Добавить папку', 'Open folder')}
                    </button>
                    <button
                      type="button"
                      data-testid="load-demo-btn"
                      onClick={onLoadDemoPackage}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                      {t('Загрузить демо-пакет', 'Load demo package')}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed px-2.5 py-1.5 transition-colors ${
                    isDragging
                      ? 'border-sky-600 bg-sky-50'
                      : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600">
                    <Upload className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                    <span className="truncate font-medium text-slate-700">
                      {t('Перетащите файлы или папки сюда', 'Drop files or folders here')}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleOpenQuickPicker}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#0f2942] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#193d60]"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Выбрать файлы', 'Add files')}
                    </button>
                    <button
                      type="button"
                      onClick={onQuickAddFolder}
                      data-testid="add-folder-btn"
                      title={t(
                        'Выбрать папку обращения целиком — сохранятся пути, а папки «Приложение» и файлы/папки «Подписной лист / Подписные листы» автоматически станут составными разделами',
                        'Open an entire project folder — preserves relative paths and auto-groups Appendix & Signature Sheet items',
                      )}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      <FolderUp className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                      {t('Папка', 'Folder')}
                    </button>
                    <button
                      type="button"
                      onClick={onLoadDemoPackage}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                      {t('Демо', 'Demo')}
                    </button>
                    <button
                      type="button"
                      onClick={onClearAllSections}
                      title={t('Очистить все разделы', 'Clear all sections')}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Очистить', 'Clear')}
                    </button>
                  </div>
                </div>
              )}

              <input
                ref={quickFileInputRef}
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.txt,.md,.html"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onQuickAddFiles(
                      Array.from(e.target.files).map((file) => ({ file, handle: null })),
                    );
                  }
                  e.target.value = '';
                }}
              />

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onPasteClipboard()}
                  data-testid="paste-clipboard-btn"
                  title={t(
                    'Скопируйте документ в Google Документах, Word или браузере (Ctrl+A → Ctrl+C) и вставьте прямо сюда как векторный HTML без скачивания и без CORS',
                    'Copy a document in Google Docs, Word, or a browser (Ctrl+A -> Ctrl+C) and paste it here as crisp vector HTML — no downloads and no CORS',
                  )}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-300 bg-emerald-50/80 px-2 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100/80"
                >
                  <ClipboardPaste className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  {t('+ Вставить (Docs/Word)', '+ Paste (Docs/Word)')}
                </button>
                {uiFeatures.showAdvancedAddButtons && (
                  <button
                    type="button"
                    onClick={() =>
                      onCreateWebDocSection(
                        t(
                          'Документ из Google Docs / Веб-источник',
                          'Google Doc / Web Document',
                        ),
                      )
                    }
                    data-testid="add-web-doc-section-btn"
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-sky-300 bg-sky-50/70 px-2 py-1 text-[11px] font-semibold text-sky-900 hover:bg-sky-100/80"
                  >
                    <Globe className="h-3 w-3 text-sky-700" aria-hidden="true" />
                    {t('+ Google Док / URL', '+ Google Doc / URL')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onCreateTextSection(
                      t(
                        'Текст обращения / Пояснительная записка',
                        'Petition Text / Explanatory Note',
                      ),
                    )
                  }
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                >
                  <FileText className="h-3 w-3 text-slate-600" aria-hidden="true" />
                  {t('+ Текстовый раздел', '+ Text section')}
                </button>
                {!uiFeatures.showAdvancedAddButtons ? (
                  <button
                    type="button"
                    onClick={() =>
                      onCreateCompositeSection(
                        t(
                          'Подписные листы к коллективному обращению',
                          'Signature Sheets for Collective Petition',
                        ),
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                  >
                    {t('+ Подписной лист', '+ Signature sheet')}
                  </button>
                ) : (
                  <div ref={moreAddMenuRef} className="relative">
                    <button
                      type="button"
                      data-testid="add-more-sections-btn"
                      aria-expanded={moreAddMenuOpen}
                      aria-haspopup="menu"
                      onClick={() => setMoreAddMenuOpen((v) => !v)}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <span>{t('+ Ещё', '+ More')}</span>
                      <ChevronDown className="h-3 w-3 text-slate-500" aria-hidden="true" />
                    </button>

                    {moreAddMenuOpen && (
                      <div
                        role="menu"
                        data-testid="add-more-sections-menu"
                        className="absolute left-0 top-full z-30 mt-1 min-w-[225px] rounded-md border border-slate-200 bg-white p-1 shadow-lg sm:left-auto sm:right-0"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="add-composite-section-btn"
                          onClick={() => {
                            setMoreAddMenuOpen(false);
                            onCreateCompositeSection(
                              t(
                                'Приложение (составное из нескольких файлов)',
                                'Appendix (composite multi-file section)',
                              ),
                            );
                          }}
                          className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100"
                        >
                          <Layers className="h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                          <span>{t('Составное приложение', 'Composite appendix')}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreAddMenuOpen(false);
                            onCreateCompositeSection(
                              t(
                                'Подписные листы к коллективному обращению',
                                'Signature Sheets for Collective Petition',
                              ),
                            );
                          }}
                          className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100"
                        >
                          <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                          <span>{t('Подписной лист (ПДн)', 'Signature sheet (PII)')}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="add-chapter-divider-btn"
                          onClick={() => {
                            setMoreAddMenuOpen(false);
                            onCreateChapterDivider(
                              t('Раздел II. Доказательная база', 'Part II. Evidentiary Exhibits'),
                            );
                          }}
                          className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs font-medium text-[#0f2942] hover:bg-slate-100"
                        >
                          <Bookmark className="h-3.5 w-3.5 shrink-0 text-[#0f2942]" aria-hidden="true" />
                          <span>{t('Глава-разделитель', 'Chapter divider')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>

          <div
            ref={centerScrollRef}
            data-testid="center-scroll-pane"
            className="pane-scroll relative min-h-0 flex-1 overflow-y-auto"
          >
            <div className="space-y-4 p-4 sm:p-5">
              {/* Independent feedback toast for background actions (Save JSON / Offline HTML) */}
              {actionToast && (
                <div
                  role="status"
                  aria-live="polite"
                  data-testid="action-toast-banner"
                  className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                    actionToast.tone === 'ok'
                      ? 'border-emerald-300 bg-emerald-50/90 text-emerald-950'
                      : actionToast.tone === 'warn'
                        ? 'border-red-300 bg-red-50/90 text-red-950'
                        : 'border-sky-200 bg-sky-50/90 text-sky-950'
                  }`}
                >
                  <span className="min-w-0 flex-1 break-words leading-relaxed [overflow-wrap:anywhere]">
                    {actionToast.text}
                  </span>
                  <button
                    type="button"
                    onClick={onDismissActionToast}
                    aria-label={t('Закрыть уведомление', 'Dismiss notification')}
                    className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Batch Auto-Relink Banner when project has unattached local file slots */}
              {missingFilesCount > 0 && (
                <div
                  data-testid="missing-relink-banner"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950"
                >
                  <div className="min-w-[min(100%,280px)] flex-1 basis-[280px]">
                    <div className="font-semibold text-amber-950">
                      {t(
                        `В проекте ожидают привязки локальные файлы (${missingFilesCount})`,
                        `Local files awaiting relink (${missingFilesCount})`,
                      )}
                      {projectFolderName
                        ? t(` · папка «${projectFolderName}»`, ` · folder "${projectFolderName}"`)
                        : ''}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-amber-900/90">
                      {t(
                        'Песочница браузера не даёт сайту читать диск без подтверждения, но вы можете подключить папку проекта один раз — все совпадающие файлы по сохранённым путям прикрепятся автоматически.',
                        'Browser sandboxing prevents silent disk reads, but selecting the project folder once automatically reattaches all matching files by their stored relative paths.',
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {hasRestorableHandles && (
                      <button
                        type="button"
                        onClick={onRestoreSavedHandles}
                        data-testid="restore-handles-btn"
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#193d60]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('Восстановить доступ (1 клик)', 'Restore access (1 click)')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onRelinkFromFolder}
                      data-testid="relink-folder-btn"
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <FolderSync className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Автопривязать из папки', 'Auto-relink from folder')}
                    </button>
                  </div>
                </div>
              )}

              {/* Folder write-permission prompt (e.g. after drag-and-drop folder in Chromium) */}
              {folderAutoSaveState === 'needs_permission' && sections.length > 0 && (
                <div
                  data-testid="folder-write-permission-banner"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/90 px-3.5 py-2.5 text-xs text-sky-950"
                >
                  <span className="min-w-[min(100%,260px)] flex-1 basis-[260px] leading-relaxed">
                    {locale === 'en' ? (
                      <>
                        Folder{projectFolderName ? ` "${projectFolderName}"` : ''} is open read-only
                        — grant write access to create{' '}
                        <strong className="font-mono">{folderProjectFileName}</strong> and auto-save
                        edits directly in the folder.
                      </>
                    ) : (
                      <>
                        Папка{projectFolderName ? ` «${projectFolderName}»` : ''} открыта только для
                        чтения — подтвердите запись, чтобы создать{' '}
                        <strong className="font-mono">{folderProjectFileName}</strong> и
                        автоматически сохранять изменения прямо в папку.
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={onEnableFolderAutoSave}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#193d60]"
                  >
                    <FolderSync className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('Разрешить запись в папку', 'Grant folder write access')}
                  </button>
                </div>
              )}

              {/* Clear notice when browser sandbox (iframe / file:// / Firefox/Safari) blocks direct folder writes */}
              {folderAutoSaveNotice && (
                <div
                  data-testid="folder-autosave-notice-banner"
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950"
                >
                  <div className="flex min-w-[min(100%,260px)] flex-1 basis-[260px] items-start gap-2">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <span className="leading-relaxed">{folderAutoSaveNotice}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onExportProject}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Сохранить JSON', 'Save JSON')}
                    </button>
                    <button
                      type="button"
                      onClick={onDismissFolderAutoSaveNotice}
                      className="rounded-md px-2 py-1 text-xs text-amber-800 hover:bg-amber-100"
                    >
                      {t('Скрыть', 'Dismiss')}
                    </button>
                  </div>
                </div>
              )}

              {/* New unreferenced files discovered when reopening a folder that already had a project JSON */}
              {pendingFolderFilesCount > 0 && (
                <div
                  data-testid="pending-folder-files-banner"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/90 px-3.5 py-2.5 text-xs text-sky-950"
                >
                  <span className="min-w-[min(100%,240px)] flex-1 basis-[240px] leading-relaxed">
                    {locale === 'en' ? (
                      <>
                        Folder{projectFolderName ? ` "${projectFolderName}"` : ''} contains{' '}
                        <strong>{pendingFolderFilesCount}</strong> additional{' '}
                        {pendingFolderFilesCount === 1 ? 'file not yet in' : 'files not yet in'} the
                        opened project.
                      </>
                    ) : (
                      <>
                        В папке{projectFolderName ? ` «${projectFolderName}»` : ''} есть ещё{' '}
                        <strong>{pendingFolderFilesCount}</strong>{' '}
                        {pendingFolderFilesCount === 1
                          ? 'файл, не включённый'
                          : 'файлов, не включённых'}{' '}
                        в открытый проект.
                      </>
                    )}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onAddPendingFolderFiles}
                      data-testid="add-pending-folder-files-btn"
                      className="inline-flex items-center gap-1 rounded-md bg-[#0f2942] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#193d60]"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Добавить в проект', 'Add to project')}
                    </button>
                    <button
                      type="button"
                      onClick={onDismissPendingFolderFiles}
                      className="rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-sky-100 hover:text-slate-900"
                    >
                      {t('Скрыть', 'Dismiss')}
                    </button>
                  </div>
                </div>
              )}

              {/* Undo notice after merging sections into a composite section */}
              {lastMergeUndoLabel && (
                <div
                  data-testid="merge-undo-banner"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs text-sky-950"
                >
                  <span className="min-w-[min(100%,240px)] flex-1 basis-[240px] leading-relaxed">
                    {lastMergeUndoLabel}
                  </span>
                  <button
                    type="button"
                    onClick={onUndoLastMerge}
                    data-testid="undo-merge-btn"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-sky-300 bg-white px-2.5 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-100"
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('Отменить объединение', 'Undo merge')}
                  </button>
                </div>
              )}

              {/* Sections List */}
              <section
                aria-label={t('Структура пакета обращения', 'Appeal package structure')}
                className="space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-sm font-semibold text-slate-900">
                      {t(
                        `1. Структура пакета (${sections.length})`,
                        `1. Package Structure (${sections.length})`,
                      )}
                    </h1>
                    {hasExcludedItems && (
                      <div className="inline-flex flex-wrap items-center gap-1.5">
                        <span
                          data-testid="excluded-summary-badge"
                          className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 tabular-nums"
                        >
                          {excludedSections > 0 && excludedSources > 0
                            ? t(
                                `Исключено: ${excludedSections} разд., ${excludedSources} эл.`,
                                `Excluded: ${excludedSections} sec., ${excludedSources} items`,
                              )
                            : excludedSections > 0
                              ? t(
                                  `Исключено разделов: ${excludedSections}`,
                                  `Excluded sections: ${excludedSections}`,
                                )
                              : t(
                                  `Исключено элементов: ${excludedSources}`,
                                  `Excluded items: ${excludedSources}`,
                                )}
                        </span>
                        <button
                          type="button"
                          onClick={onEnableAllItems}
                          data-testid="enable-all-items-btn"
                          className="rounded border border-[#0f2942]/30 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0f2942] transition-colors hover:bg-slate-100"
                        >
                          {t('Включить все', 'Enable all')}
                        </button>
                      </div>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">
                    {t(
                      'Выключатель слева позволяет исключить раздел или файл без удаления',
                      'Use the left switch to exclude any section or item without deleting it',
                    )}
                  </span>
                </div>

                {sections.length > 0 && (
                  <div
                    data-testid="section-filter-bar"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                  >
                    <div className="relative flex min-w-[200px] flex-1 items-center">
                      <Search
                        className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400"
                        aria-hidden="true"
                      />
                      <label htmlFor="section-search-input" className="sr-only">
                        {t(
                          'Поиск по разделам, файлам, путям и тексту',
                          'Search sections, filenames, paths, and text',
                        )}
                      </label>
                      <input
                        id="section-search-input"
                        data-testid="section-search-input"
                        type="text"
                        value={sectionSearchQuery}
                        onChange={(e) => setSectionSearchQuery(e.target.value)}
                        placeholder={t(
                          'Поиск по разделам, файлам, путям, URL...',
                          'Search sections, files, paths, URLs...',
                        )}
                        className="w-full rounded-md border border-slate-200 bg-slate-50/70 py-1 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0f2942] focus:bg-white focus:outline-none"
                      />
                      {sectionSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setSectionSearchQuery('')}
                          aria-label={t('Очистить поиск', 'Clear search')}
                          data-testid="section-search-clear-btn"
                          className="absolute right-1.5 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <div
                        className="inline-flex flex-wrap items-center rounded-md border border-slate-200 bg-slate-50 p-0.5"
                        role="group"
                        aria-label={t('Фильтр разделов по статусу', 'Filter sections by status')}
                      >
                        {(
                          [
                            {
                              key: 'all' as const,
                              label: t('Все', 'All'),
                              count: sectionFilterCounts.all,
                              show: true,
                            },
                            {
                              key: 'missing' as const,
                              label: t('Не привязаны', 'Missing'),
                              count: sectionFilterCounts.missing,
                              show: sectionFilterCounts.missing > 0 || sectionQuickFilter === 'missing',
                            },
                            {
                              key: 'pii' as const,
                              label: t('ПДн', 'PII'),
                              count: sectionFilterCounts.pii,
                              show: sectionFilterCounts.pii > 0 || sectionQuickFilter === 'pii',
                            },
                            {
                              key: 'excluded' as const,
                              label: t('Исключены', 'Excluded'),
                              count: sectionFilterCounts.excluded,
                              show:
                                sectionFilterCounts.excluded > 0 || sectionQuickFilter === 'excluded',
                            },
                          ] as const
                        )
                          .filter((item) => item.show)
                          .map((item) => {
                            const active = sectionQuickFilter === item.key;
                            return (
                              <button
                                key={item.key}
                                type="button"
                                data-testid={`section-filter-${item.key}`}
                                aria-pressed={active}
                                onClick={() => setSectionQuickFilter(item.key)}
                                className={`rounded px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                                  active
                                    ? 'bg-[#0f2942] text-white shadow-xs'
                                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                                }`}
                              >
                                {item.label} ({item.count})
                              </button>
                            );
                          })}
                      </div>

                      {collapsibleSections.length > 0 && (
                        <button
                          type="button"
                          onClick={handleToggleCollapseAll}
                          data-testid="toggle-collapse-all-btn"
                          title={
                            allSectionsCollapsed
                              ? t('Развернуть все карточки разделов', 'Expand all section cards')
                              : t(
                                  'Свернуть все карточки в компактный список заголовков',
                                  'Collapse all cards to compact headers',
                                )
                          }
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {allSectionsCollapsed ? (
                            <>
                              <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('Развернуть все', 'Expand all')}
                            </>
                          ) : (
                            <>
                              <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('Свернуть все', 'Collapse all')}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {sections.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-white px-6 py-8 text-center">
                    <p className="text-sm font-medium text-slate-900">
                      {t('Список разделов пока пуст', 'No sections yet')}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {t(
                        'Перетащите файлы обращения в область выше, добавьте Google Документ, откройте проект (JSON / PDF) или нажмите «Загрузить демо-пакет».',
                        'Drop petition files above, add a Google Doc, open a project (JSON / PDF), or click "Load demo package".',
                      )}
                    </p>
                  </div>
                ) : visibleSectionIndices.length === 0 ? (
                  <div
                    data-testid="sections-filter-empty"
                    className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-6 text-center"
                  >
                    <p className="text-xs font-medium text-slate-700">
                      {t(
                        'Нет разделов, подходящих под текущий поиск или фильтр.',
                        'No sections match the current search or filter.',
                      )}
                    </p>
                    <button
                      type="button"
                      data-testid="reset-section-filter-btn"
                      onClick={() => {
                        setSectionSearchQuery('');
                        setSectionQuickFilter('all');
                      }}
                      className="mt-2.5 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      {t('Сбросить фильтр', 'Reset filter')}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3" data-testid="sections-list">
                    {visibleSectionIndices.map((idx) => {
                      const sec = sections[idx];
                      return (
                        <SectionCard
                          key={sec.id}
                          section={sec}
                          allSections={sections}
                          portalPreset={settings.preset}
                          buildAudience={buildAudience}
                          uiMode={uiMode}
                          projectFolderName={projectFolderName}
                          projectBaseDir={settings.projectBaseDir}
                          index={idx}
                          totalSections={sections.length}
                          chapterChildCount={
                            isChapterDivider(sec) ? getChapterChildTitles(sections, idx).length : 0
                          }
                          sectionRisks={privacyRisks.filter((r) => r.sectionId === sec.id)}
                          isSelected={selectedSectionId === sec.id}
                          isHighlighted={highlightedSectionId === sec.id}
                          isCollapsed={Boolean(collapsedSectionIds[sec.id])}
                          onToggleCollapse={handleToggleSectionCollapse}
                          onSelectSection={onSelectSection}
                          onOpenPrivacyView={onOpenPrivacyView}
                          onUpdateSection={onUpdateSection}
                          onMoveSection={onMoveSection}
                          onRemoveSection={onRemoveSection}
                          onAddFiles={onAddFilesToSection}
                          onPasteClipboard={onPasteClipboard}
                          onDropFiles={onDropFilesToSection}
                          onAddWebDoc={onAddWebDocToSection}
                          onAddInlineText={onAddInlineTextToSection}
                          onDownloadSection={onDownloadSingleSection}
                          onAttachMissingFile={onAttachMissingFile}
                          onFetchWebDocNow={onFetchWebDocNow}
                          onUpdateSource={onUpdateSource}
                          onMoveSource={onMoveSource}
                          onRemoveSource={onRemoveSource}
                          onExtractSource={onExtractSourceToSection}
                          onOpenRedaction={onOpenRedaction}
                          piiMaskPhrasesCount={(settings.piiMaskPhrases ?? []).length}
                          onFocusPiiMaskInput={onFocusPiiMaskInput}
                        />
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Preview, SHA-256 Inventory & Portal Web-Form (Tabbed with Progressive Disclosure) */}
              <section
                id="compiler-summary"
                aria-label={t(
                  'Визуальный контроль, текстовая опись с SHA-256 и веб-анкета',
                  'Visual inspection, SHA-256 package inventory, and web-form text',
                )}
                className="rounded-lg border border-slate-200 bg-white p-4"
              >
                {!isSection3Expanded && !compilation && !summaryText ? (
                  <div
                    data-testid="section3-collapsed-placeholder"
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-800">
                        {t(
                          '3. Результаты сборки: Превью · Опись SHA-256 · Веб-анкета',
                          '3. Build Outputs: Preview · SHA-256 Inventory · Web Form',
                        )}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {t(
                          'Раскроется автоматически после компиляции PDF (или можно открыть сейчас для подготовки текста веб-анкеты).',
                          'Expands automatically after compiling PDF (or open now to prepare portal web-form plain text).',
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="section3-expand-btn"
                      onClick={() => {
                        setIsSection3Expanded(true);
                        setSection3Tab(sections.length > 0 ? 'webform' : 'summary');
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <span>{t('Развернуть', 'Expand')}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                      <h2 className="text-sm font-semibold text-slate-900">
                        {t(
                          '3. Контроль качества, опись SHA-256 и веб-анкета',
                          '3. Quality Check, SHA-256 Inventory & Web Form',
                        )}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        <div
                          role="tablist"
                          aria-label={t('Вкладки результатов сборки', 'Build output tabs')}
                          className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs"
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={section3Tab === 'preview'}
                            data-testid="section3-tab-preview"
                            onClick={() => setSection3Tab('preview')}
                            className={`rounded px-2.5 py-1 font-medium transition-colors ${
                              section3Tab === 'preview'
                                ? 'bg-white font-semibold text-[#0f2942] shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {t('Превью', 'Preview')}
                            {previews.length > 0 && (
                              <span className="ml-1 font-mono text-[10px] opacity-75">
                                ({previews.length})
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={section3Tab === 'summary'}
                            data-testid="section3-tab-summary"
                            onClick={() => setSection3Tab('summary')}
                            className={`rounded px-2.5 py-1 font-medium transition-colors ${
                              section3Tab === 'summary'
                                ? 'bg-white font-semibold text-[#0f2942] shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {t('Опись SHA-256', 'SHA-256')}
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={section3Tab === 'webform'}
                            data-testid="section3-tab-webform"
                            onClick={() => setSection3Tab('webform')}
                            className={`rounded px-2.5 py-1 font-medium transition-colors ${
                              section3Tab === 'webform'
                                ? 'bg-white font-semibold text-[#0f2942] shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {t('Веб-анкета', 'Web form')}
                          </button>
                        </div>
                        {!compilation && !summaryText && (
                          <button
                            type="button"
                            onClick={() => setIsSection3Expanded(false)}
                            title={t('Свернуть секцию', 'Collapse section')}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                          >
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Tab 1: Visual Page Preview */}
                    {section3Tab === 'preview' && (
                      <div role="tabpanel" className="mt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor="preview-select"
                            className="text-xs font-semibold text-slate-700"
                          >
                            {t('Визуальный контроль растровых страниц:', 'Visual check of rasterized pages:')}
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <select
                              id="preview-select"
                              value={previews.length > 0 ? String(safePreviewIndex) : ''}
                              onChange={(e) => setSelectedPreviewIdx(Number(e.target.value))}
                              disabled={previews.length === 0}
                              className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                            >
                              {previews.length === 0 ? (
                                <option value="">
                                  {compilation
                                    ? t(
                                        'Все страницы сохранены в чистом векторном качестве',
                                        'All pages preserved in pure vector quality',
                                      )
                                    : t('Сначала выполните компиляцию', 'Compile first to preview')}
                                </option>
                              ) : (
                                previews.map((p, idx) => (
                                  <option key={idx} value={String(idx)}>
                                    {p.label}
                                  </option>
                                ))
                              )}
                            </select>
                            <button
                              type="button"
                              onClick={() => setIsLightboxOpen(true)}
                              disabled={previews.length === 0}
                              data-testid="open-preview-lightbox-btn"
                              title={t(
                                'Открыть страницу на весь экран для проверки печатей и подписей (Esc — закрыть)',
                                'Open full-screen page inspection lightbox for stamps and signatures (Esc to close)',
                              )}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('Увеличить', 'Zoom')}
                            </button>
                          </div>
                        </div>

                        <div className="paper-preview mt-2.5 flex min-h-[110px] max-h-[440px] items-center justify-center overflow-auto rounded-md border border-slate-200 bg-slate-100 p-3">
                          {previews[safePreviewIndex] ? (
                            <img
                              src={previews[safePreviewIndex].dataUrl}
                              alt={previews[safePreviewIndex].label}
                              onClick={() => setIsLightboxOpen(true)}
                              title={t(
                                'Нажмите, чтобы увеличить страницу на весь экран',
                                'Click to open full-screen zoom view',
                              )}
                              className="max-w-full cursor-zoom-in bg-white shadow-sm transition-transform hover:ring-2 hover:ring-sky-400"
                            />
                          ) : (
                            <p className="text-xs text-slate-500">
                              {compilation
                                ? t(
                                    'В скомпилированном пакете нет растровых страниц — весь текст сохранён векторно.',
                                    'No rasterized pages in this compiled package — all text and tables are preserved as vector graphics.',
                                  )
                                : t(
                                    'Превью растровых страниц и сжатых фото появится здесь после компиляции.',
                                    'Previews of compressed scans and photos will appear here after compilation.',
                                  )}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Tab 2: SHA-256 Exhibit Inventory */}
                    {section3Tab === 'summary' && (
                      <div role="tabpanel" className="mt-3">
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor="summary-textarea"
                            className="block text-xs font-medium text-slate-600"
                          >
                            {t(
                              'Опись для вставки в конец текста обращения и в описание релиза (GitHub / GitVerse):',
                              'Ready-to-paste inventory for the petition body and release notes (GitHub / GitLab):',
                            )}
                          </label>
                          <button
                            type="button"
                            onClick={handleCopySummary}
                            disabled={!summaryText}
                            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40"
                          >
                            {copiedSummary ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                                {t('Скопировано', 'Copied')}
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('Копировать опись', 'Copy inventory')}
                              </>
                            )}
                          </button>
                        </div>
                        <textarea
                          id="summary-textarea"
                          data-testid="summary-textarea"
                          rows={6}
                          readOnly
                          value={summaryText}
                          placeholder={t(
                            'После компиляции здесь появится перечень разделов с облачными зеркалами и криптографическая контрольная сумма SHA-256...',
                            'After compilation, the numbered exhibit inventory, cloud mirrors, and SHA-256 digest will appear here...',
                          )}
                          className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
                        />
                      </div>
                    )}

                    {/* Tab 3: Portal Web-Form Plain Text Helper */}
                    {section3Tab === 'webform' && (
                      <div role="tabpanel">
                        <PortalWebFormHelper
                          sections={sections}
                          selectedPreset={selectedPortalPreset}
                          summaryText={summaryText}
                          extractPlainText={extractSectionPlainText}
                          piiMaskPhrases={settings.piiMaskPhrases}
                          isPublicNoPii={buildAudience === 'public_no_pii'}
                        />
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Quiet footer line inside center scroll pane */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 pb-2 text-[11px] text-slate-400">
                <span>
                  {t(
                    'Appeal PDF Compiler · Открытый компилятор обращений граждан',
                    'Appeal PDF Compiler · Open-Source Civic Petition Compiler',
                  )}
                </span>
                <span>MIT · Lebedev Igor Viktorovich + Gemini</span>
              </div>
            </div>
          </div>
        </div>

        {/* PANE 3 (RIGHT): Extracted CompileControlRail with Pre-Flight Check & Smart KB/MB Limit */}
        <CompileControlRail
          sections={sections}
          settings={settings}
          uiMode={uiMode}
          compilation={compilation}
          dualBundle={dualBundle}
          multiVolume={multiVolume}
          compiledPdfUrl={compiledPdfUrl}
          isCompilationStale={isCompilationStale}
          isCompiling={isCompiling}
          compileProgress={compileProgress}
          hasActiveSources={hasActiveSources}
          hasRestorableHandles={hasRestorableHandles}
          statusMessage={statusMessage}
          statusTone={statusTone}
          privacyRisks={privacyRisks}
          onChangeSettings={onChangeSettings}
          onCompile={onCompile}
          onCompileDualBundle={onCompileDualBundle}
          onCompileMultiVolume={onCompileMultiVolume}
          onExportReleaseZip={onExportReleaseZip}
          isExportingZip={isExportingZip}
          onChangeUiMode={onChangeUiMode}
          onCancelCompile={onCancelCompile}
          onDownloadPdf={onDownloadPdf}
          onDownloadDualBundle={onDownloadDualBundle}
          onDownloadVolume={onDownloadVolume}
          onApplySectionOptimization={onApplySectionOptimization}
          onJumpToSection={handleJumpToSection}
          onRelinkFromFolder={onRelinkFromFolder}
          onRestoreSavedHandles={onRestoreSavedHandles}
          onOpenPrivacyView={onOpenPrivacyView}
          reviewQueue={reviewQueue}
          isScanningPii={isScanningPii}
          onScanAllPdfsForPii={onScanAllPdfsForPii}
          onOpenReviewItem={onOpenReviewItem}
          onResolveReviewItem={onResolveReviewItem}
          onClearReviewQueue={onClearReviewQueue}
          piiMaskFocusSeq={piiMaskFocusSeq}
          onExtractSuggestedPiiPhrases={onExtractSuggestedPiiPhrases}
        />
      </div>

      {/* Mobile / Split-Screen (<1024px) Sticky Bottom Compile Bar */}
      <div
        data-testid="mobile-compile-bar"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-3 py-2 shadow-[0_-4px_16px_rgba(15,41,66,0.08)] backdrop-blur-sm lg:hidden"
      >
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              const rail = document.querySelector('[data-testid="right-pane"]');
              rail?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="flex min-w-0 flex-col text-left"
            title={t(
              'Перейти к лимиту приёмной и параметрам сборки',
              'Jump to portal limit and build settings',
            )}
          >
            {compilation ? (
              <span
                className={`truncate font-mono text-xs font-bold tabular-nums ${
                  compilation.totalKB > settings.targetLimitKB
                    ? 'text-red-700'
                    : isCompilationStale
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {compilation.totalKB.toLocaleString(intlTag)} /{' '}
                {settings.targetLimitKB.toLocaleString(intlTag)} {t('КБ', 'KB')}
              </span>
            ) : (
              <span className="truncate font-mono text-xs font-semibold text-slate-800 tabular-nums">
                {t(`Лимит ≤ ${settings.targetLimitKB} КБ`, `Cap ≤ ${settings.targetLimitKB} KB`)}
              </span>
            )}
            <span className="truncate text-[10px] text-slate-500">
              {compilation
                ? isCompilationStale
                  ? t('Есть правки — обновите PDF', 'Changes pending — rebuild PDF')
                  : t(
                      `${compilation.totalPages} стр. · Нажмите для параметров ↓`,
                      `${compilation.totalPages} pp. · Tap for settings ↓`,
                    )
                : t(
                    `Разделов: ${sections.length} · Нажмите для параметров ↓`,
                    `Sections: ${sections.length} · Tap for settings ↓`,
                  )}
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {isCompiling ? (
              <>
                <span
                  data-testid="mobile-compiling-indicator"
                  className="compile-btn-scarlet relative inline-flex items-center gap-1.5 overflow-hidden rounded-md px-2.5 py-2 text-xs font-semibold text-white tabular-nums"
                >
                  {mobileCompileEta && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 bg-white/25 transition-[width] duration-300 ease-out"
                      style={{ width: `${Math.max(8, Math.min(100, mobileCompileEta.percent))}%` }}
                    />
                  )}
                  <RefreshCw className="relative z-10 h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                  <span className="relative z-10 whitespace-nowrap">
                    {mobileCompileEta?.compactMobileText ?? t('Сборка...', 'Compiling...')}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onCancelCompile}
                  data-testid="mobile-cancel-compile-btn"
                  className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Отмена', 'Cancel')}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onCompile()}
                disabled={!hasActiveSources}
                data-testid="mobile-compile-btn"
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  isCompilationStale && compilation
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-[#0f2942] hover:bg-[#193d60]'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {isCompilationStale && compilation
                  ? t('Пересобрать', 'Rebuild')
                  : t('Собрать PDF', 'Compile PDF')}
              </button>
            )}

            {compilation && !isCompiling && (
              <button
                type="button"
                onClick={onDownloadPdf}
                data-testid="mobile-download-btn"
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                  isCompilationStale
                    ? 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'bg-emerald-700 text-white hover:bg-emerald-800'
                }`}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Скачать', 'Download')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Spacer on <lg screens so fixed bottom compile bar never overlaps right-pane footer */}
      <div className="h-16 shrink-0 lg:hidden" aria-hidden="true" />

      {/* Global Window Drag-and-Drop Miss Protection Overlay (non-blocking pointer-events-none) */}
      {isWindowDraggingFiles && (
        <div
          data-testid="window-drop-overlay"
          className="pointer-events-none fixed inset-3 z-50 flex items-end justify-center rounded-2xl border-2 border-dashed border-sky-500 bg-sky-900/10 pb-8 backdrop-blur-[1px]"
        >
          <div className="flex items-center gap-2.5 rounded-xl border border-sky-300 bg-white/95 px-4 py-2.5 text-xs font-semibold text-[#0f2942] shadow-lg">
            <Upload className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
            <span>
              {t(
                'Отпустите файлы или папку в любое место — они добавятся в пакет (или наведите на конкретный раздел)',
                'Drop files or a folder anywhere to add to your package (or target a specific section)',
              )}
            </span>
          </div>
        </div>
      )}

      {isLightboxOpen && previews.length > 0 && (
        <PagePreviewLightbox
          previews={previews}
          currentIndex={safePreviewIndex}
          onChangeIndex={setSelectedPreviewIdx}
          onClose={() => setIsLightboxOpen(false)}
        />
      )}
    </div>
  );
};
