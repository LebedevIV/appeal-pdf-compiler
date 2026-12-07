/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderSync,
  FolderUp,
  Globe,
  Info,
  Layers,
  Loader2,
  PanelLeft,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CompilationResult,
  CompileMode,
  CompilerSettings,
  PageNumberPosition,
  PrivacyRisk,
  ReorderAction,
  SectionItem,
} from '../types/compiler';
import {
  DEFAULT_NAV_WIDTH,
  clampNavWidth,
  countExcludedItems,
  formatSizeBadge,
  getChapterChildTitles,
  getPortalPresets,
  isChapterDivider,
  isSectionCompilable,
} from '../lib/compilerLogic';
import { collectFilesFromDirectoryHandle } from '../lib/handleVault';
import { groupPortalPresetsByRegion } from '../lib/portalPresets';
import {
  buildSizeBreakdown,
  type BreakdownColorToken,
  type OptimizationActionKind,
} from '../lib/sizeBudget';
import { SectionCard } from './SectionCard';
import { SectionNavDrawer } from './SectionNavDrawer';
import { useLocale } from '../i18n/LocaleContext';
import { getIntlLocaleTag } from '../i18n/locale';

const BREAKDOWN_BAR_COLORS: Record<BreakdownColorToken, string> = {
  navy: 'bg-[#0f2942]',
  sky: 'bg-sky-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  violet: 'bg-violet-600',
  slate: 'bg-slate-400',
};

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
  compilation: CompilationResult | null;
  compiledPdfUrl: string | null;
  isCompilationStale: boolean;
  summaryText: string;
  statusMessage: string;
  statusTone: 'neutral' | 'ok' | 'warn';
  actionToast: { tone: 'neutral' | 'ok' | 'warn'; text: string } | null;
  onDismissActionToast: () => void;
  isCompiling: boolean;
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
  onCancelCompile: () => void;
  onDownloadPdf: () => void;
  onOpenPrivacyView: () => void;
}

export const CompilerWorkspace: React.FC<CompilerWorkspaceProps> = ({
  projectTitle,
  isProjectTitleLocked,
  projectFolderName,
  sections,
  settings,
  compilation,
  compiledPdfUrl,
  isCompilationStale,
  summaryText,
  statusMessage,
  statusTone,
  actionToast,
  onDismissActionToast,
  isCompiling,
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
  onCancelCompile,
  onDownloadPdf,
  onOpenPrivacyView,
}) => {
  const { locale, t } = useLocale();
  const portalPresets = getPortalPresets(locale);
  const portalPresetGroups = useMemo(
    () => groupPortalPresetsByRegion(portalPresets),
    [portalPresets],
  );
  const sizeBreakdown = useMemo(
    () =>
      buildSizeBreakdown(
        sections,
        compilation?.sectionSizes ?? null,
        settings.targetLimitKB,
        locale,
      ),
    [sections, compilation?.sectionSizes, settings.targetLimitKB, locale],
  );
  const intlTag = getIntlLocaleTag(locale);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedPreviewIdx, setSelectedPreviewIdx] = useState(0);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [isNavOpen, setIsNavOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true,
  );
  const [navWidth, setNavWidth] = useState<number>(() => loadSavedNavWidth());
  const [showIntroBanner, setShowIntroBanner] = useState(false);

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
    const rafId = window.requestAnimationFrame(() => {
      scrollCenterPaneToElement(document.getElementById(`sec-card-${scrollRequest.sectionId}`));
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [scrollRequest]);

  const handleJumpToSection = (sectionId: number) => {
    onSelectSection(sectionId);
    scrollCenterPaneToElement(document.getElementById(`sec-card-${sectionId}`));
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

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const dt = e.dataTransfer;
    if (!dt) return;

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

  const totalKB = compilation ? compilation.totalKB : 0;
  const limitKB = settings.targetLimitKB || 1945;
  const compileMode: CompileMode = settings.compileMode ?? 'compressed';
  const autoFitEnabled = settings.autoFit ?? true;
  const isMasterModeSelected = compileMode === 'uncompressed';
  const isCompiledMaster = Boolean(compilation?.isUncompressed);
  const pct = compilation ? Math.min(100, Math.round((totalKB / limitKB) * 100)) : 0;
  const isOverLimit = compilation !== null && !isCompiledMaster && totalKB > limitKB;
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
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsNavOpen((prev) => !prev)}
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

            <div className="relative flex min-w-[200px] max-w-lg flex-1 items-center gap-1.5">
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
          onResizeWidth={handleResizeNavWidth}
          onResetWidth={() => handleResizeNavWidth(DEFAULT_NAV_WIDTH)}
          onClose={() => setIsNavOpen(false)}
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
                <button
                  type="button"
                  onClick={() =>
                    onCreateCompositeSection(
                      t(
                        'Приложение (составное из нескольких файлов)',
                        'Appendix (composite multi-file section)',
                      ),
                    )
                  }
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                >
                  <Layers className="h-3 w-3 text-slate-600" aria-hidden="true" />
                  {t('+ Составное приложение', '+ Composite appendix')}
                </button>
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
                <button
                  type="button"
                  onClick={() =>
                    onCreateChapterDivider(
                      t('Раздел II. Доказательная база', 'Part II. Evidentiary Exhibits'),
                    )
                  }
                  data-testid="add-chapter-divider-btn"
                  title={t(
                    'Вставить 1-страничный векторный титульный лист-разделитель с перечнем приложений этой главы',
                    'Insert a 1-page vector chapter title divider listing the sections that follow',
                  )}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#0f2942]/30 bg-slate-100/80 px-2 py-1 text-[11px] font-semibold text-[#0f2942] hover:bg-slate-200/70"
                >
                  <Bookmark className="h-3 w-3 text-[#0f2942]" aria-hidden="true" />
                  {t('+ Глава-разделитель', '+ Chapter divider')}
                </button>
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
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-amber-950">
                      {t(
                        `В проекте ожидают привязки локальные файлы (${missingFilesCount})`,
                        `Local files awaiting relink (${missingFilesCount})`,
                      )}
                      {projectFolderName
                        ? t(` · папка «${projectFolderName}»`, ` · folder "${projectFolderName}"`)
                        : ''}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-amber-900/90">
                      {t(
                        'Песочница браузера не даёт сайту читать диск без подтверждения, но вы можете подключить папку проекта один раз — все совпадающие файлы по сохранённым путям прикрепятся автоматически.',
                        'Browser sandboxing prevents silent disk reads, but selecting the project folder once automatically reattaches all matching files by their stored relative paths.',
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/90 px-3.5 py-2.5 text-xs text-sky-950"
                >
                  <span className="min-w-0 flex-1">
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
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <span className="leading-relaxed">{folderAutoSaveNotice}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/90 px-3.5 py-2.5 text-xs text-sky-950"
                >
                  <span>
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
                  <div className="flex shrink-0 items-center gap-2">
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
                  <span>{lastMergeUndoLabel}</span>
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
                ) : (
                  <div className="space-y-3" data-testid="sections-list">
                    {sections.map((sec, idx) => (
                      <SectionCard
                        key={sec.id}
                        section={sec}
                        allSections={sections}
                        portalPreset={settings.preset}
                        index={idx}
                        totalSections={sections.length}
                        chapterChildCount={
                          isChapterDivider(sec) ? getChapterChildTitles(sections, idx).length : 0
                        }
                        sectionRisks={privacyRisks.filter((r) => r.sectionId === sec.id)}
                        isSelected={selectedSectionId === sec.id}
                        isHighlighted={highlightedSectionId === sec.id}
                        onSelectSection={onSelectSection}
                        onOpenPrivacyView={onOpenPrivacyView}
                        onUpdateSection={onUpdateSection}
                        onMoveSection={onMoveSection}
                        onRemoveSection={onRemoveSection}
                        onAddFiles={onAddFilesToSection}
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
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* Preview & Automatic SHA-256 Summary */}
              <section
                id="compiler-summary"
                aria-label={t(
                  'Визуальный контроль и текстовая опись с SHA-256',
                  'Visual inspection and SHA-256 package inventory',
                )}
                className="rounded-lg border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {t(
                      '3. Контроль качества и текстовая опись приложений (SHA-256)',
                      '3. Quality Inspection & Exhibit Inventory (SHA-256)',
                    )}
                  </h2>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    disabled={!summaryText}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40"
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

                <div className="mt-3">
                  <label
                    htmlFor="summary-textarea"
                    className="mb-1.5 block text-xs font-medium text-slate-600"
                  >
                    {t(
                      'Опись для вставки в конец текста обращения и в описание релиза (GitHub / GitVerse):',
                      'Ready-to-paste inventory for the petition body and release notes (GitHub / GitLab):',
                    )}
                  </label>
                  <textarea
                    id="summary-textarea"
                    data-testid="summary-textarea"
                    rows={5}
                    readOnly
                    value={summaryText}
                    placeholder={t(
                      'После компиляции здесь появится перечень разделов с облачными зеркалами и криптографическая контрольная сумма SHA-256...',
                      'After compilation, the numbered exhibit inventory, cloud mirrors, and SHA-256 digest will appear here...',
                    )}
                    className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
                  />
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="preview-select"
                      className="text-xs font-semibold text-slate-700"
                    >
                      {t('Визуальный контроль растровых страниц:', 'Visual check of rasterized pages:')}
                    </label>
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
                  </div>

                  <div className="paper-preview mt-2.5 flex min-h-[110px] max-h-[440px] items-center justify-center overflow-auto rounded-md border border-slate-200 bg-slate-100 p-3">
                    {previews[safePreviewIndex] ? (
                      <img
                        src={previews[safePreviewIndex].dataUrl}
                        alt={previews[safePreviewIndex].label}
                        className="max-w-full bg-white shadow-sm"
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

        {/* PANE 3 (RIGHT): Pinned Top Action Dock + Independently Scrollable Settings, Telemetry & Privacy */}
        <aside
          aria-label={t(
            'Панель лимита приёмной, компиляции и проверки приватности',
            'Portal size budget, compilation, and privacy check panel',
          )}
          data-testid="right-pane"
          className="relative flex w-full shrink-0 flex-col border-t border-slate-200 bg-white lg:h-full lg:w-[375px] lg:overflow-hidden lg:border-l lg:border-t-0 xl:w-[405px]"
        >
          {/* STATIC ALWAYS-VISIBLE ACTION DOCK */}
          <div
            data-testid="compile-action-dock"
            className="shrink-0 space-y-2 border-b border-slate-200 bg-slate-50/70 p-3.5"
          >
            {/* Row 1: 2-Mode Segmented Compile Switch */}
            <div
              role="group"
              aria-label={t('Режим сборки PDF', 'PDF compilation mode')}
              className="grid grid-cols-2 gap-0.5 rounded-md border border-slate-300/90 bg-slate-200/70 p-0.5"
            >
              <button
                type="button"
                data-testid="compile-mode-compressed"
                aria-pressed={!isMasterModeSelected}
                disabled={isCompiling}
                onClick={() => onChangeSettings({ compileMode: 'compressed' })}
                title={t(
                  `Сжатие фото и сканов под лимит приёмной ${limitKB} КБ (векторный текст остаётся текстом)`,
                  `Compress photos & scans to fit the ${limitKB} KB portal limit (vector text stays selectable)`,
                )}
                className={`flex min-w-0 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-all disabled:opacity-60 ${
                  !isMasterModeSelected
                    ? 'bg-white text-[#0f2942] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate tabular-nums">
                  {t(`Сжатие ≤ ${limitKB} КБ`, `Fit ≤ ${limitKB} KB`)}
                </span>
              </button>

              <button
                type="button"
                data-testid="compile-mode-uncompressed"
                aria-pressed={isMasterModeSelected}
                disabled={isCompiling}
                onClick={() => onChangeSettings({ compileMode: 'uncompressed' })}
                title={t(
                  'Сборка эталонного PDF БЕЗ СЖАТИЯ (100% оригиналы для облачного архива)',
                  'Compile UNCOMPRESSED Master PDF (100% originals for cloud archive)',
                )}
                className={`flex min-w-0 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-all disabled:opacity-60 ${
                  isMasterModeSelected
                    ? 'bg-white text-[#0f2942] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileArchive className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {t('Без сжатия (эталон)', 'Master (100%)')}
                </span>
              </button>
            </div>

            {/* Row 2: Single Dominant Primary Compile CTA + Cancel */}
            <div className="flex items-stretch gap-1.5">
              <button
                type="button"
                onClick={onCompile}
                disabled={isCompiling || !hasActiveSources}
                data-testid="compile-pdf-btn"
                title={t(
                  'Обновить источники и скомпилировать PDF в выбранном режиме (Ctrl+Enter)',
                  'Refresh sources & compile PDF in the selected mode (Ctrl+Enter)',
                )}
                className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-md bg-[#0f2942] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#193d60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f2942] disabled:bg-slate-300"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${isCompiling ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {isCompiling
                    ? t('Идёт компиляция...', 'Compiling...')
                    : t('Скомпилировать PDF', 'Compile PDF')}
                </span>
                {!isCompiling && (
                  <span className="hidden rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-normal text-white/85 sm:inline">
                    Ctrl+Enter
                  </span>
                )}
              </button>
              {isCompiling && (
                <button
                  type="button"
                  onClick={onCancelCompile}
                  data-testid="cancel-compile-btn"
                  title={t('Прервать текущую сборку PDF', 'Cancel current PDF compilation')}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-md border border-red-300 bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Отменить', 'Cancel')}
                </button>
              )}
            </div>

            {/* Row 2b: Auto-fit toggle (in compressed mode) or Master mode caption */}
            {!isMasterModeSelected ? (
              <label
                className="flex cursor-pointer items-center justify-between gap-2 rounded px-0.5 text-[11px] text-slate-700"
                title={t(
                  `Если первая сборка превысит ${limitKB} КБ, автоматически подберёт ширину и JPEG для попадания в лимит`,
                  `If pass 1 exceeds ${limitKB} KB, automatically tunes width & JPEG quality to fit under the limit`,
                )}
              >
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <input
                    type="checkbox"
                    data-testid="autofit-checkbox"
                    checked={autoFitEnabled}
                    disabled={isCompiling}
                    onChange={(e) => onChangeSettings({ autoFit: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0f2942]"
                  />
                  <span className="truncate font-medium tabular-nums">
                    {t(`Автоподгон под лимит ${limitKB} КБ`, `Auto-fit to ${limitKB} KB limit`)}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-slate-400">
                  {autoFitEnabled ? t('авто', 'auto') : t('вручную', 'manual')}
                </span>
              </label>
            ) : (
              <p className="px-0.5 text-[11px] text-slate-600">
                {t(
                  'Эталон 100%: оригиналы фото и вектор без сжатия.',
                  '100% Master: original photos & vector without compression.',
                )}
              </p>
            )}

            {/* Row 3: Two Equal Output Actions (Download PDF + Open PDF) */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onDownloadPdf}
                disabled={!compilation || isCompiling}
                data-testid="download-pdf-btn"
                title={
                  !compilation
                    ? t('Активируется после компиляции PDF', 'Enabled after PDF compilation')
                    : isCompilationStale
                      ? t(
                          'Состав пакета изменился после последней сборки — рекомендуется перекомпилировать',
                          'Package changed since last build — recompile recommended',
                        )
                      : isCompiledMaster
                        ? t('Скачать эталонный PDF (без сжатия)', 'Download Master PDF (uncompressed)')
                        : t('Скачать скомпилированный PDF', 'Download compiled PDF')
                }
                className={`flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                  compilation && !isCompiling
                    ? isCompilationStale
                      ? 'border border-amber-400 bg-emerald-700 text-white hover:bg-emerald-800'
                      : 'bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'border border-slate-200 bg-slate-100 text-slate-400'
                }`}
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate tabular-nums">
                  {t('Скачать PDF', 'Download PDF')}
                </span>
              </button>

              {compiledPdfUrl && !isCompiling ? (
                <a
                  href={compiledPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="open-pdf-new-tab-btn"
                  title={t(
                    'Открыть скомпилированный PDF в новой вкладке браузера для просмотра',
                    'Open compiled PDF in a new browser tab for viewing',
                  )}
                  className="inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-700/45 bg-emerald-50/80 px-2.5 py-2 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100/90"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t('Открыть PDF', 'Open PDF')}</span>
                </a>
              ) : (
                <span
                  aria-disabled="true"
                  data-testid="open-pdf-new-tab-btn"
                  title={t(
                    'Открыть PDF в новой вкладке (активируется после компиляции)',
                    'Open PDF in new tab (enabled after compilation)',
                  )}
                  className="inline-flex min-w-0 cursor-not-allowed items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-400"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t('Открыть PDF', 'Open PDF')}</span>
                </span>
              )}
            </div>

            {/* Live Compact Size Budget Strip (always visible even while scrolled) */}
            <div data-testid="dock-budget-strip" className="pt-0.5">
              <div className="mb-1 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                <span className="truncate text-slate-600">
                  {compilation ? (
                    isCompiledMaster ? (
                      <>
                        <strong className="font-mono text-[#0f2942]">
                          {formatSizeBadge(compilation.totalKB, locale)}
                        </strong>
                        <span className="text-slate-400"> · </span>
                        <span className="font-medium text-slate-700">
                          {t('Эталон 100%', 'Master 100%')}
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-mono text-slate-700">
                          {compilation.totalPages} {t('стр.', 'pp.')}
                        </span>
                        {isCompilationStale && (
                          <span
                            className="ml-1.5 font-semibold text-amber-700"
                            title={t(
                              'Состав изменён после последней сборки',
                              'Changed since last compile',
                            )}
                          >
                            • {t('обновить', 'stale')}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <strong
                          className={`font-mono ${
                            isOverLimit ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatSizeBadge(compilation.totalKB, locale)}
                        </strong>
                        <span className="text-slate-400"> / {limitKB} {t('КБ', 'KB')}</span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-mono text-slate-700">
                          {compilation.totalPages} {t('стр.', 'pp.')}
                        </span>
                        {isCompilationStale && (
                          <span
                            className="ml-1.5 font-semibold text-amber-700"
                            title={t(
                              'Состав изменён после последней сборки',
                              'Changed since last compile',
                            )}
                          >
                            • {t('обновить', 'stale')}
                          </span>
                        )}
                      </>
                    )
                  ) : isMasterModeSelected ? (
                    <span>
                      {t('Режим эталона (без лимита) · не собрано', 'Master mode (no limit) · not built')}
                    </span>
                  ) : (
                    <span>
                      {t(`Лимит: ${limitKB} КБ · не собрано`, `Limit: ${limitKB} KB · not built`)}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-mono text-slate-500">
                  {isCompiledMaster ? '100%' : isMasterModeSelected && !compilation ? '—' : `${pct}%`}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full transition-all ${
                    isCompiledMaster
                      ? 'bg-[#0f2942]'
                      : isOverLimit
                        ? 'bg-red-600'
                        : 'bg-emerald-600'
                  }`}
                  style={{ width: `${isCompiledMaster ? 100 : pct}%` }}
                />
              </div>
            </div>
          </div>

          {/* SCROLLABLE SETTINGS, TELEMETRY & PRIVACY AREA */}
          <div
            data-testid="right-scroll-pane"
            className="pane-scroll flex-1 lg:overflow-y-auto"
          >
            <div className="space-y-4 p-4">
              <section aria-label={t('Параметры лимита и компиляция', 'Size budget & compilation')}>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-slate-700" aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      {t('2. Лимит приёмной и параметры', '2. Size Budget & Settings')}
                    </h2>
                  </div>
                </div>

                <div className="mt-3 space-y-3 text-xs">
                  <div>
                    <label
                      htmlFor="portal-preset"
                      className="mb-1 block font-medium text-slate-700"
                    >
                      {t('Целевая электронная приёмная', 'Target portal / upload limit')}
                    </label>
                    <select
                      id="portal-preset"
                      value={settings.preset}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = portalPresets.find((p) => p.id === val);
                        onChangeSettings({
                          preset: val,
                          ...(val !== 'custom' && found ? { targetLimitKB: found.limitKB } : {}),
                        });
                      }}
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                    >
                      {portalPresetGroups.map((group) => (
                        <optgroup key={group.regionLabel} label={group.regionLabel}>
                          {group.presets.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.shortLabel}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="target-limit-kb"
                        className="mb-1 block font-medium text-slate-700"
                      >
                        {t('Лимит (КБ)', 'Limit (KB)')}
                      </label>
                      <input
                        id="target-limit-kb"
                        type="number"
                        min={150}
                        max={100000}
                        value={settings.targetLimitKB}
                        onChange={(e) =>
                          onChangeSettings({
                            preset: 'custom',
                            targetLimitKB: Math.max(150, parseInt(e.target.value, 10) || 1945),
                          })
                        }
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 tabular-nums"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="page-num-pos"
                        className="mb-1 block font-medium text-slate-700"
                      >
                        {t('Нумерация листов', 'Page numbering')}
                      </label>
                      <select
                        id="page-num-pos"
                        value={settings.pageNumberPos}
                        onChange={(e) =>
                          onChangeSettings({
                            pageNumberPos: e.target.value as PageNumberPosition,
                          })
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
                      >
                        <option value="bottom_right">{t('Внизу справа', 'Bottom right')}</option>
                        <option value="top_right">{t('Вверху справа', 'Top right')}</option>
                        <option value="bottom_center">{t('Внизу по центру', 'Bottom center')}</option>
                        <option value="none">{t('Без номеров', 'No page numbers')}</option>
                      </select>
                    </div>
                  </div>

                  <div className={isMasterModeSelected ? 'opacity-55' : ''}>
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="res-slider" className="font-medium text-slate-700">
                        {t('Ширина фото/сканов', 'Scan / photo width')}
                      </label>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {settings.resPx} px
                      </span>
                    </div>
                    <input
                      id="res-slider"
                      type="range"
                      min={600}
                      max={2400}
                      step={25}
                      value={settings.resPx}
                      onChange={(e) =>
                        onChangeSettings({
                          resPx: parseInt(e.target.value, 10),
                          autoFit: false,
                        })
                      }
                      className="w-full accent-[#0f2942]"
                    />
                  </div>

                  <div className={isMasterModeSelected ? 'opacity-55' : ''}>
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="qual-slider" className="font-medium text-slate-700">
                        {t('Качество JPEG', 'JPEG quality')}
                      </label>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {settings.jpegQual.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id="qual-slider"
                      type="range"
                      min={0.15}
                      max={0.95}
                      step={0.01}
                      value={settings.jpegQual}
                      onChange={(e) =>
                        onChangeSettings({
                          jpegQual: parseFloat(e.target.value),
                          autoFit: false,
                        })
                      }
                      className="w-full accent-[#0f2942]"
                    />
                    {isMasterModeSelected && (
                      <p className="mt-1 text-[10px] text-slate-500">
                        {t(
                          'В режиме «Без сжатия (эталон)» ползунки сжатия не применяются.',
                          'Compression sliders are bypassed in Master (100%) mode.',
                        )}
                      </p>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-[11px] leading-snug text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.embedTemplateInPdf}
                      onChange={(e) =>
                        onChangeSettings({ embedTemplateInPdf: e.target.checked })
                      }
                      className="mt-0.5 rounded border-slate-300 text-[#0f2942]"
                    />
                    <span>
                      <strong className="text-slate-900">
                        {t(
                          'Вшить невидимый шаблон проекта в PDF',
                          'Embed invisible project template in PDF',
                        )}
                      </strong>{' '}
                      {t(
                        '— позволит позже открыть PDF как проект с ссылками на оригиналы',
                        '— lets you reopen the compiled PDF later to restore structure and mirror links',
                      )}
                    </span>
                  </label>
                </div>

                {/* Size Budget Breakdown & Status */}
                <div className="mt-4 border-t border-slate-200 pt-3.5">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <div className="text-slate-500">
                        {t('Вектор (текст/табл.)', 'Vector (text/tables)')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {compilation ? `${compilation.vectorKB} ${t('КБ', 'KB')}` : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">
                        {t('Растр (фото/сканы)', 'Raster (photos/scans)')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {compilation ? `${compilation.rasterKB} ${t('КБ', 'KB')}` : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">{t('Всего листов', 'Total pages')}</div>
                      <div
                        data-testid="metric-total-pages"
                        className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums"
                      >
                        {compilation
                          ? `${compilation.totalPages} ${t('стр.', 'pp.')}`
                          : t('0 стр.', '0 pp.')}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">{t('Итоговый PDF', 'Compiled PDF')}</div>
                      <div
                        data-testid="metric-total-kb"
                        className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                          isOverLimit
                            ? 'text-red-700'
                            : compilation
                              ? 'text-emerald-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {compilation ? formatSizeBadge(compilation.totalKB, locale) : '—'}
                      </div>
                    </div>
                  </div>

                  {/* Size Budget Breakdown Bar ("Карта бюджета мегабайт") */}
                  {compilation && sizeBreakdown.segments.length > 0 && (
                    <div
                      data-testid="size-breakdown-panel"
                      className="mt-3 rounded-md border border-slate-200 bg-slate-50/80 p-2.5 text-[11px]"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">
                          {t('Карта веса по разделам', 'Size breakdown by section')}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          {sizeBreakdown.segments.length}{' '}
                          {t('разд.', 'sec.')}
                        </span>
                      </div>
                      <div
                        className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200"
                        role="img"
                        aria-label={t(
                          'Распределение объёма PDF по разделам',
                          'Distribution of compiled PDF size across sections',
                        )}
                      >
                        {sizeBreakdown.segments.map((seg) => (
                          <div
                            key={seg.sectionId}
                            className={`${BREAKDOWN_BAR_COLORS[seg.color]} h-full transition-all`}
                            style={{ width: `${Math.max(2, seg.percentOfTotal)}%` }}
                            title={`${seg.title}: ${seg.sizeKB} ${t('КБ', 'KB')} (${seg.percentOfTotal}%)`}
                          />
                        ))}
                      </div>
                      <ul className="mt-2 space-y-1">
                        {sizeBreakdown.segments.slice(0, 4).map((seg) => (
                          <li
                            key={seg.sectionId}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <button
                              type="button"
                              onClick={() => handleJumpToSection(seg.sectionId)}
                              className="flex min-w-0 items-center gap-1.5 text-left text-slate-700 hover:text-slate-950 hover:underline"
                              title={seg.title}
                            >
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${BREAKDOWN_BAR_COLORS[seg.color]}`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{seg.title}</span>
                            </button>
                            <span className="shrink-0 font-mono text-[10px] font-medium text-slate-600 tabular-nums">
                              {seg.sizeKB} {t('КБ', 'KB')} ({seg.percentOfTotal}%)
                            </span>
                          </li>
                        ))}
                      </ul>
                      {sizeBreakdown.topHints.length > 0 && (
                        <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2">
                          {sizeBreakdown.topHints.map((hint) => (
                            <div
                              key={`${hint.sectionId}-${hint.action}`}
                              className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-amber-200 bg-amber-50/80 px-2 py-1.5 text-[10px] text-amber-950"
                            >
                              <span className="min-w-0 flex-1 leading-snug">
                                <strong className="font-semibold">{hint.sectionTitle}:</strong>{' '}
                                {hint.reason}
                              </span>
                              <button
                                type="button"
                                data-testid={`apply-opt-${hint.sectionId}`}
                                onClick={() =>
                                  onApplySectionOptimization(hint.sectionId, hint.action)
                                }
                                className="shrink-0 rounded bg-[#0f2942] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#193d60]"
                              >
                                {hint.label}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div
                    role="status"
                    aria-live="polite"
                    data-testid="status-banner"
                    className={`mt-3 break-words rounded-md border px-3 py-2 text-xs leading-relaxed [overflow-wrap:anywhere] ${
                      statusTone === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : statusTone === 'warn'
                          ? 'border-red-200 bg-red-50 text-red-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {statusMessage}
                    {compilation?.hasEmbeddedTemplate && statusTone === 'ok' && (
                      <div className="mt-1 flex items-center gap-1 text-[11px] text-emerald-800">
                        <FileCode2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>
                          {t(
                            'Структура проекта вшита в невидимые метаданные PDF',
                            'Project structure embedded in invisible PDF metadata',
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  {compilation && isCompilationStale && (
                    <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                      {t(
                        'Состав или настройки изменены после последней сборки — перекомпилируйте перед скачиванием.',
                        'Sections or settings changed after the last build — recompile before downloading.',
                      )}
                    </div>
                  )}
                </div>
              </section>

            {/* Privacy / PII Automated Advisory */}
            <section
              aria-label={t(
                'Проверка приватности перед публикацией',
                'Privacy & PII check before publishing',
              )}
              data-testid="privacy-advisory"
              className={`rounded-lg border p-3.5 text-xs ${
                privacyRisks.length > 0
                  ? 'border-amber-300 bg-amber-50/70 text-amber-950'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  {privacyRisks.length > 0 ? (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  )}
                  <span>
                    {privacyRisks.length > 0
                      ? t(
                          `Проверка ФЗ-152: рисков — ${privacyRisks.length}`,
                          `Privacy Check: ${privacyRisks.length} alert(s)`,
                        )
                      : t('Проверка ФЗ-152 для Open Source', 'Open-Source Privacy Check')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenPrivacyView}
                  className="shrink-0 whitespace-nowrap font-semibold underline hover:text-slate-950"
                >
                  {t('Чек-лист', 'Checklist')}
                </button>
              </div>

              {privacyRisks.length === 0 ? (
                <p className="mt-1.5 leading-relaxed text-slate-600">
                  {t(
                    'В названиях разделов и текстовых блоках персональные данные не обнаружены. При публикации в GitHub / GitVerse дополнительно проверяйте сканы и фото на наличие ФИО и подписей.',
                    'No personal data detected in section titles or inline text blocks. Before publishing to GitHub/GitLab, manually verify scanned images for names, addresses, or signatures.',
                  )}
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {privacyRisks.map((risk, idx) => (
                    <li key={`${risk.sectionId}-${risk.code}-${idx}`} className="leading-relaxed">
                      <strong>{risk.sectionTitle}:</strong> {risk.message}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
