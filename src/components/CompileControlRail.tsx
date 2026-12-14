/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookCopy,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  FileArchive,
  FileCode2,
  FolderSync,
  Globe,
  HardDrive,
  Info,
  Layers,
  Loader2,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BuildAudience,
  CompilationResult,
  CompileMode,
  CompilerSettings,
  DualBundleResult,
  MultiVolumeResult,
  PageNumberPosition,
  PrivacyRisk,
  SectionItem,
} from '../types/compiler';
import {
  countPiiSections,
  formatSizeBadge,
  getPortalPresets,
} from '../lib/compilerLogic';
import { groupPortalPresetsByRegion } from '../lib/portalPresets';
import {
  buildSizeBreakdown,
  type BreakdownColorToken,
  type OptimizationActionKind,
} from '../lib/sizeBudget';
import {
  MAX_TARGET_LIMIT_KB,
  MIN_TARGET_LIMIT_KB,
  commitTargetLimitInput,
  formatLimitMBHint,
  parseTargetLimitInput,
} from '../lib/limitInput';
import { buildPreflightReport } from '../lib/preflightCheck';
import {
  computeCompileEtaDisplay,
  type CompileProgressSnapshot,
} from '../lib/compileProgress';
import { getUiModeFeatures, type UiMode } from '../lib/uiMode';
import type {
  UnifiedReviewQueueItem,
  UnifiedReviewQueueSummary,
} from '../lib/reviewQueue';
import { normalizeCustomProxyUrl } from '../lib/webDocUtils';
import { normalizePiiMaskPhrases, parsePiiMaskPhrasesInput } from '../lib/piiTextMasking';
import { useLocale } from '../i18n/LocaleContext';
import { ReviewQueuePanel } from './ReviewQueuePanel';

const BREAKDOWN_BAR_COLORS: Record<BreakdownColorToken, string> = {
  navy: 'bg-[#0f2942]',
  sky: 'bg-sky-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  violet: 'bg-violet-600',
  slate: 'bg-slate-400',
};

interface CompileControlRailProps {
  sections: SectionItem[];
  settings: CompilerSettings;
  uiMode?: UiMode;
  compilation: CompilationResult | null;
  dualBundle: DualBundleResult | null;
  multiVolume: MultiVolumeResult | null;
  compiledPdfUrl: string | null;
  isCompilationStale: boolean;
  isCompiling: boolean;
  compileProgress?: CompileProgressSnapshot | null;
  hasActiveSources: boolean;
  hasRestorableHandles?: boolean;
  statusMessage: string;
  statusTone: 'neutral' | 'ok' | 'warn';
  privacyRisks: PrivacyRisk[];
  onChangeSettings: (patch: Partial<CompilerSettings>) => void;
  onCompile: () => void;
  onCompileDualBundle: () => void;
  onCompileMultiVolume: () => void;
  onExportReleaseZip: () => void;
  isExportingZip?: boolean;
  onChangeUiMode?: (mode: UiMode) => void;
  onCancelCompile: () => void;
  onDownloadPdf: () => void;
  onDownloadDualBundle: (target: 'official' | 'public_no_pii' | 'both') => void;
  onDownloadVolume: (volumeIndex: number | 'all') => void;
  onApplySectionOptimization: (sectionId: number, action: OptimizationActionKind) => void;
  onJumpToSection: (sectionId: number) => void;
  onRelinkFromFolder?: () => void;
  onRestoreSavedHandles?: () => void;
  onOpenPrivacyView: () => void;
  reviewQueue?: UnifiedReviewQueueSummary | null;
  isScanningPii?: boolean;
  onScanAllPdfsForPii?: () => void;
  onOpenReviewItem?: (item: UnifiedReviewQueueItem) => void;
  onResolveReviewItem?: (itemId: string) => void;
  onClearReviewQueue?: () => void;
  piiMaskFocusSeq?: number;
  onExtractSuggestedPiiPhrases?: () => Promise<string[]>;
}

export const CompileControlRail: React.FC<CompileControlRailProps> = ({
  sections,
  settings,
  uiMode = 'advanced',
  compilation,
  dualBundle,
  multiVolume,
  compiledPdfUrl,
  isCompilationStale,
  isCompiling,
  compileProgress = null,
  hasActiveSources,
  hasRestorableHandles = false,
  statusMessage,
  statusTone,
  privacyRisks,
  onChangeSettings,
  onCompile,
  onCompileDualBundle,
  onCompileMultiVolume,
  onExportReleaseZip,
  isExportingZip = false,
  onChangeUiMode,
  onCancelCompile,
  onDownloadPdf,
  onDownloadDualBundle,
  onDownloadVolume,
  onApplySectionOptimization,
  onJumpToSection,
  onRelinkFromFolder,
  onRestoreSavedHandles,
  onOpenPrivacyView,
  reviewQueue = null,
  isScanningPii = false,
  onScanAllPdfsForPii,
  onOpenReviewItem,
  onResolveReviewItem,
  onClearReviewQueue,
  piiMaskFocusSeq = 0,
  onExtractSuggestedPiiPhrases,
}) => {
  const { locale, t } = useLocale();
  const uiFeatures = getUiModeFeatures(uiMode);
  const rawProxyDraft = (settings.webDocProxyUrl ?? '').trim();
  const isProxyUrlInvalid = rawProxyDraft.length > 0 && !normalizeCustomProxyUrl(rawProxyDraft);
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
  const preflight = useMemo(
    () =>
      buildPreflightReport({
        sections,
        settings,
        compilation,
        isCompilationStale,
        locale,
      }),
    [sections, settings, compilation, isCompilationStale, locale],
  );

  // Free-form draft state for Target Limit input (allows clearing/typing "3" -> "3500" or "3.5 мб" without mid-keystroke clamping)
  const [limitDraft, setLimitDraft] = useState<string>(() => String(settings.targetLimitKB || 1945));
  const [isEditingLimit, setIsEditingLimit] = useState(false);
  const limitSessionRef = useRef<{
    prevKB: number;
    prevPreset: string;
    skipNextBlur: boolean;
  }>({
    prevKB: settings.targetLimitKB || 1945,
    prevPreset: settings.preset,
    skipNextBlur: false,
  });
  const [preflightExpanded, setPreflightExpanded] = useState(false);
  const [batchExportOpen, setBatchExportOpen] = useState(false);
  const [pathsProxyOpen, setPathsProxyOpen] = useState(false);
  const [copiedQuickSha, setCopiedQuickSha] = useState(false);
  const [compileTickNowMs, setCompileTickNowMs] = useState(() => Date.now());
  const rightScrollRef = useRef<HTMLDivElement | null>(null);

  const normalizedMaskPhrases = useMemo(
    () => normalizePiiMaskPhrases(settings.piiMaskPhrases),
    [settings.piiMaskPhrases],
  );
  const [piiMaskOpen, setPiiMaskOpen] = useState(() => normalizedMaskPhrases.length > 0);
  const [phrasesDraft, setPhrasesDraft] = useState(() => normalizedMaskPhrases.join('\n'));
  const [isEditingPhrases, setIsEditingPhrases] = useState(false);
  const [isSuggestingContacts, setIsSuggestingContacts] = useState(false);
  const [suggestedContacts, setSuggestedContacts] = useState<string[] | null>(null);
  const piiMaskPanelRef = useRef<HTMLDivElement | null>(null);
  const piiMaskTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isEditingPhrases) {
      setPhrasesDraft(normalizedMaskPhrases.join('\n'));
    }
  }, [normalizedMaskPhrases, isEditingPhrases]);

  useEffect(() => {
    if (!piiMaskFocusSeq) return;
    setPiiMaskOpen(true);
    window.requestAnimationFrame(() => {
      piiMaskPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      piiMaskTextareaRef.current?.focus();
    });
  }, [piiMaskFocusSeq]);

  const handleSuggestContacts = async () => {
    if (!onExtractSuggestedPiiPhrases || isSuggestingContacts) return;
    setIsSuggestingContacts(true);
    try {
      const found = await onExtractSuggestedPiiPhrases();
      setSuggestedContacts(found);
      setPiiMaskOpen(true);
    } finally {
      setIsSuggestingContacts(false);
    }
  };

  const handleAddSuggestedPhrase = (phrase: string) => {
    const next = normalizePiiMaskPhrases([...normalizedMaskPhrases, phrase]);
    setPhrasesDraft(next.join('\n'));
    onChangeSettings({ piiMaskPhrases: next.length > 0 ? next : undefined });
  };

  useEffect(() => {
    if (!isCompiling) return;
    setCompileTickNowMs(Date.now());
    const id = window.setInterval(() => {
      setCompileTickNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [isCompiling]);

  const compileEta = useMemo(
    () =>
      isCompiling
        ? computeCompileEtaDisplay(compileProgress, compileTickNowMs, locale)
        : null,
    [isCompiling, compileProgress, compileTickNowMs, locale],
  );

  useEffect(() => {
    if (!isEditingLimit) {
      setLimitDraft(String(settings.targetLimitKB || 1945));
    }
  }, [settings.targetLimitKB, isEditingLimit]);

  const parsedDraft = useMemo(() => parseTargetLimitInput(limitDraft), [limitDraft]);
  const limitKB = settings.targetLimitKB || 1945;
  const totalKB = compilation?.totalKB ?? 0;
  const compileMode: CompileMode = settings.compileMode ?? 'compressed';
  const autoFitEnabled = settings.autoFit ?? true;
  const isMasterModeSelected = compileMode === 'uncompressed';
  const isCompiledMaster = Boolean(compilation?.isUncompressed);
  const buildAudience: BuildAudience = settings.buildAudience ?? 'official';
  const isPublicNoPii = buildAudience === 'public_no_pii';
  const insertPiiPlaceholders = settings.insertPiiPlaceholders ?? true;
  const { activePii } = countPiiSections(sections);
  const pct = compilation ? Math.min(100, Math.round((totalKB / limitKB) * 100)) : 0;
  const isOverLimit = compilation !== null && !isCompiledMaster && totalKB > limitKB;
  const hasCustomPathsOrProxy = Boolean(
    (settings.projectBaseDir ?? '').trim() ||
      rawProxyDraft ||
      settings.allowAgentPageInspection,
  );
  const hasPdfSources = useMemo(
    () =>
      sections.some((sec) =>
        sec.sources.some((src) => src.fileType === 'pdf' && src.kind !== 'missing_file'),
      ),
    [sections],
  );
  const showBatchExport = batchExportOpen || isOverLimit || isExportingZip;
  const showPathsProxy = pathsProxyOpen || isProxyUrlInvalid;

  const commitLimitDraft = () => {
    setIsEditingLimit(false);
    const committed = commitTargetLimitInput(limitDraft, settings.targetLimitKB || 1945);
    setLimitDraft(String(committed.valueKB));
    if (committed.valueKB !== settings.targetLimitKB) {
      onChangeSettings({
        preset: 'custom',
        targetLimitKB: committed.valueKB,
      });
    }
  };

  const handleCompileWithCommittedLimit = () => {
    if (isEditingLimit) {
      limitSessionRef.current.skipNextBlur = true;
      commitLimitDraft();
    }
    onCompile();
  };

  const handleCopyQuickSha = async () => {
    if (!compilation?.sha256Hex) return;
    try {
      await navigator.clipboard.writeText(compilation.sha256Hex);
      setCopiedQuickSha(true);
      window.setTimeout(() => setCopiedQuickSha(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const handleFocusModeSettings = () => {
    rightScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showPreflightDetails =
    preflightExpanded || (preflight.blockerCount > 0 && preflight.issues.length <= 3);

  return (
    <aside
      aria-label={t(
        'Панель лимита приёмной, компиляции и проверки приватности',
        'Portal size budget, compilation, and privacy check panel',
      )}
      data-testid="right-pane"
      className="relative flex w-full shrink-0 flex-col border-t border-slate-200 bg-white lg:h-full lg:w-[375px] lg:overflow-hidden lg:border-l lg:border-t-0 xl:w-[405px]"
    >
      {/* SCROLLABLE SETTINGS, PRE-FLIGHT, TELEMETRY & PRIVACY AREA (top-to-bottom workflow: configure first, export at bottom) */}
      <div
        ref={rightScrollRef}
        data-testid="right-scroll-pane"
        className="pane-scroll flex-1 lg:overflow-y-auto"
      >
        <div className="space-y-4 p-4">
          {/* Pre-Flight Portal Readiness Panel */}
          {preflight.status !== 'empty' && (
            <section
              data-testid="preflight-panel"
              data-preflight-status={preflight.status}
              aria-label={t('Предполётная проверка пакета', 'Pre-flight portal readiness check')}
              className={`rounded-lg border px-3 py-2 text-[11px] ${
                preflight.status === 'blocker'
                  ? 'border-red-200 bg-red-50/75 text-red-950'
                  : preflight.status === 'warn'
                    ? 'border-amber-200 bg-amber-50/75 text-amber-950'
                    : preflight.issues.length === 0
                      ? 'border-emerald-200 bg-emerald-50/75 text-emerald-950'
                      : 'border-slate-200 bg-slate-50/80 text-slate-800'
              }`}
            >
              <button
                type="button"
                data-testid="preflight-toggle-btn"
                aria-expanded={showPreflightDetails}
                onClick={() => setPreflightExpanded((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left font-semibold"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {preflight.status === 'blocker' ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
                  ) : preflight.status === 'warn' ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                  ) : preflight.issues.length === 0 ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Info className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
                  )}
                  <span className="truncate">
                    {preflight.status === 'blocker'
                      ? t(
                          `Предполётная проверка: блокеры (${preflight.blockerCount})`,
                          `Pre-flight check: ${preflight.blockerCount} blocker(s)`,
                        )
                      : preflight.status === 'warn'
                        ? t(
                            `Предполётная проверка: замечания (${preflight.warnCount})`,
                            `Pre-flight check: ${preflight.warnCount} warning(s)`,
                          )
                        : preflight.issues.length === 0
                          ? t('Готово к отправке в приёмную', 'Ready for portal submission')
                          : t('Предполётная проверка: готово к сборке', 'Pre-flight check: ready to compile')}
                  </span>
                </span>
                {preflight.issues.length > 0 &&
                  (showPreflightDetails ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                  ))}
              </button>

              {preflight.issues.length > 0 && showPreflightDetails && (
                <ul className="mt-2 space-y-1.5 border-t border-current/10 pt-2">
                  {preflight.issues.map((issue) => (
                    <li key={issue.code} className="leading-snug">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold">{issue.title}</span>
                        {issue.sectionId !== undefined && (
                          <button
                            type="button"
                            data-testid={`preflight-jump-${issue.code}`}
                            onClick={() => onJumpToSection(issue.sectionId!)}
                            className="shrink-0 font-semibold underline hover:opacity-80"
                          >
                            {t('Перейти', 'Jump')}
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] opacity-85">{issue.detail}</p>
                      {issue.code === 'missing_files' &&
                        (onRelinkFromFolder || (hasRestorableHandles && onRestoreSavedHandles)) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {hasRestorableHandles && onRestoreSavedHandles && (
                              <button
                                type="button"
                                data-testid="preflight-restore-handles-btn"
                                onClick={onRestoreSavedHandles}
                                className="inline-flex items-center gap-1 rounded bg-[#0f2942] px-2 py-1 text-[10px] font-semibold text-white transition-colors hover:bg-[#193d60]"
                              >
                                <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {t('Восстановить (1 клик)', 'Restore (1 click)')}
                              </button>
                            )}
                            {onRelinkFromFolder && (
                              <button
                                type="button"
                                data-testid="preflight-relink-folder-btn"
                                onClick={onRelinkFromFolder}
                                title={t(
                                  'Выбрать папку проекта и автоматически привязать все совпадающие файлы по сохранённым путям',
                                  'Select the project folder to automatically reattach all matching files by saved relative paths',
                                )}
                                className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white transition-colors hover:bg-amber-700"
                              >
                                <FolderSync className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {t('Привязать папку', 'Relink folder')}
                              </button>
                            )}
                          </div>
                        )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* Interactive PII & AI Review Queue Showcase */}
          {reviewQueue && onOpenReviewItem && (
            <ReviewQueuePanel
              reviewQueue={reviewQueue}
              hasPdfSources={hasPdfSources}
              isScanningPii={isScanningPii}
              onScanAllPdfsForPii={onScanAllPdfsForPii}
              onOpenReviewItem={onOpenReviewItem}
              onResolveReviewItem={onResolveReviewItem}
              onClearReviewQueue={onClearReviewQueue}
            />
          )}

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
              {/* Pro Mode: Compilation Mode & Build Audience Switches (moved from sticky dock for calmer height) */}
              {uiFeatures.showDualAndVolumeActions && (
                <div className="space-y-1.5">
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

                  <div
                    role="group"
                    data-testid="build-audience-switch"
                    aria-label={t(
                      'Назначение сборки (официальная или публичная без ПДн)',
                      'Build audience (Official full or Public without PII)',
                    )}
                    className="grid grid-cols-2 gap-0.5 rounded-md border border-slate-300/90 bg-slate-200/70 p-0.5"
                  >
                    <button
                      type="button"
                      data-testid="audience-official-btn"
                      aria-pressed={!isPublicNoPii}
                      disabled={isCompiling}
                      onClick={() => onChangeSettings({ buildAudience: 'official' })}
                      title={t(
                        'Полный пакет для отправки в ведомство (включает подписные листы и все включённые разделы)',
                        'Full submission package for authorities (includes signature sheets and all enabled sections)',
                      )}
                      className={`flex min-w-0 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-all disabled:opacity-60 ${
                        !isPublicNoPii
                          ? 'bg-white text-[#0f2942] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t('Для ведомства', 'Official (Full)')}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="audience-public-btn"
                      aria-pressed={isPublicNoPii}
                      disabled={isCompiling}
                      onClick={() => onChangeSettings({ buildAudience: 'public_no_pii' })}
                      title={t(
                        'Публичная копия для группы поддержки и обсуждения: автоматически скрывает разделы с ПДн (подписные листы), не трогая ваши выключатели',
                        'Public review copy for supporters & sharing: automatically redacts PII sections (signature sheets) without changing your manual toggles',
                      )}
                      className={`flex min-w-0 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-all disabled:opacity-60 ${
                        isPublicNoPii
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t('Публичная (без ПДн)', 'Public (No PII)')}</span>
                      {activePii > 0 && (
                        <span
                          className={`shrink-0 rounded px-1 py-0 font-mono text-[9px] tabular-nums ${
                            isPublicNoPii
                              ? 'bg-white/20 text-white'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          −{activePii}
                        </span>
                      )}
                    </button>
                  </div>

                  {isPublicNoPii && (
                    <div
                      data-testid="public-mode-banner"
                      className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50/90 px-2.5 py-2 text-[11px] text-amber-950"
                    >
                      <p className="leading-snug">
                        {activePii > 0
                          ? t(
                              `Режим для группы поддержки: разделов с ПДн будет скрыто — ${activePii}. Имя файла получит суффикс _PUBLIC_NO_PII.pdf.`,
                              `Supporters review mode: ${activePii} PII section(s) will be redacted. Filename adds _PUBLIC_NO_PII.pdf.`,
                            )
                          : t(
                              'Режим без ПДн активен (_PUBLIC_NO_PII.pdf). Пометьте нужные разделы кнопкой «ПДн», чтобы скрыть их.',
                              'Public No-PII mode active (_PUBLIC_NO_PII.pdf). Click "Mark PII" on any sensitive section to redact it.',
                            )}
                      </p>
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-amber-950">
                        <input
                          type="checkbox"
                          data-testid="pii-placeholders-checkbox"
                          checked={insertPiiPlaceholders}
                          disabled={isCompiling}
                          onChange={(e) =>
                            onChangeSettings({ insertPiiPlaceholders: e.target.checked })
                          }
                          className="h-3.5 w-3.5 rounded border-amber-400 accent-amber-700"
                        />
                        <span>
                          {t(
                            'Вставлять лист-заглушку (ФЗ-152 / GDPR)',
                            'Insert redaction notice page (GDPR / 152-FZ)',
                          )}
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              )}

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
                    if (val !== 'custom' && found) {
                      setIsEditingLimit(false);
                      setLimitDraft(String(found.limitKB));
                    }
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
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label
                      htmlFor="target-limit-kb"
                      className="font-medium text-slate-700"
                    >
                      {t('Лимит (КБ)', 'Limit (KB)')}
                    </label>
                    <span
                      data-testid="limit-mb-hint"
                      className="font-mono text-[10px] text-slate-400 tabular-nums"
                    >
                      {formatLimitMBHint(
                        parsedDraft.status === 'valid' && parsedDraft.clampedKB !== null
                          ? parsedDraft.clampedKB
                          : limitKB,
                        locale,
                      )}
                    </span>
                  </div>
                  <input
                    id="target-limit-kb"
                    data-testid="target-limit-kb-input"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    spellCheck={false}
                    value={limitDraft}
                    onFocus={() => {
                      limitSessionRef.current = {
                        prevKB: settings.targetLimitKB || 1945,
                        prevPreset: settings.preset,
                        skipNextBlur: false,
                      };
                      setIsEditingLimit(true);
                    }}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setLimitDraft(raw);
                      const parsed = parseTargetLimitInput(raw);
                      if (parsed.status === 'valid' && parsed.clampedKB !== null) {
                        onChangeSettings({
                          preset: 'custom',
                          targetLimitKB: parsed.clampedKB,
                        });
                      }
                    }}
                    onBlur={() => {
                      if (limitSessionRef.current.skipNextBlur) {
                        limitSessionRef.current.skipNextBlur = false;
                        return;
                      }
                      commitLimitDraft();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        limitSessionRef.current.skipNextBlur = true;
                        commitLimitDraft();
                        (e.currentTarget as HTMLInputElement).blur();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        const { prevKB, prevPreset } = limitSessionRef.current;
                        limitSessionRef.current.skipNextBlur = true;
                        setIsEditingLimit(false);
                        setLimitDraft(String(prevKB));
                        if (
                          prevKB !== settings.targetLimitKB ||
                          prevPreset !== settings.preset
                        ) {
                          onChangeSettings({
                            preset: prevPreset,
                            targetLimitKB: prevKB,
                          });
                        }
                        (e.currentTarget as HTMLInputElement).blur();
                      }
                    }}
                    placeholder={t('напр. 4850 или 5 мб', 'e.g. 4850 or 5 MB')}
                    title={t(
                      'Введите лимит в килобайтах (например, 3500) или мегабайтах (например, 3.5 мб). Минимум 150 КБ применится при выходе из поля.',
                      'Enter size cap in KB (e.g. 3500) or MB (e.g. 3.5 MB). Minimum 150 KB applies when leaving the field.',
                    )}
                    className={`w-full rounded-md border px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 tabular-nums focus:outline-none ${
                      isEditingLimit &&
                      (parsedDraft.status === 'below_min' ||
                        parsedDraft.status === 'above_max' ||
                        parsedDraft.status === 'invalid')
                        ? 'border-amber-400 bg-amber-50/40 focus:border-amber-500'
                        : 'border-slate-300 bg-white focus:border-[#0f2942]'
                    }`}
                  />
                  {isEditingLimit && parsedDraft.status === 'below_min' && (
                    <p
                      data-testid="limit-min-hint"
                      className="mt-1 text-[10px] leading-tight text-amber-700"
                    >
                      {t(
                        `Минимум ${MIN_TARGET_LIMIT_KB} КБ (выровняется при выходе)`,
                        `Min ${MIN_TARGET_LIMIT_KB} KB (applied on blur)`,
                      )}
                    </p>
                  )}
                  {isEditingLimit && parsedDraft.status === 'above_max' && (
                    <p className="mt-1 text-[10px] leading-tight text-amber-700">
                      {t(
                        `Максимум ${MAX_TARGET_LIMIT_KB} КБ (выровняется при выходе)`,
                        `Max ${MAX_TARGET_LIMIT_KB} KB (applied on blur)`,
                      )}
                    </p>
                  )}
                  {isEditingLimit && parsedDraft.status === 'valid' && parsedDraft.unit === 'mb' && (
                    <p
                      data-testid="limit-mb-parsed-hint"
                      className="mt-1 font-mono text-[10px] leading-tight text-emerald-700"
                    >
                      {t(`= ${parsedDraft.clampedKB} КБ`, `= ${parsedDraft.clampedKB} KB`)}
                    </p>
                  )}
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
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  >
                    <option value="bottom_right">{t('Внизу справа', 'Bottom right')}</option>
                    <option value="top_right">{t('Вверху справа', 'Top right')}</option>
                    <option value="bottom_center">{t('Внизу по центру', 'Bottom center')}</option>
                    <option value="none">{t('Без номеров', 'No page numbers')}</option>
                  </select>
                </div>
              </div>

              {uiFeatures.showAdvancedCompileControls && (
                <>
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
                      data-testid="res-slider"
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
                      data-testid="qual-slider"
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

                  {/* Collapsible Disk Path & CORS Proxy Spoiler (configured once per project) */}
                  <div className="rounded-md border border-slate-200 bg-slate-50/70">
                    <button
                      type="button"
                      data-testid="paths-proxy-spoiler-btn"
                      aria-expanded={showPathsProxy}
                      onClick={() => setPathsProxyOpen((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-[11px] font-medium text-slate-700 hover:text-slate-900"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <HardDrive className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                        <span className="truncate">
                          {t(
                            'Пути на диске, CORS-прокси и ИИ-скан (опц.)',
                            'Disk paths, CORS proxy & AI scan (optional)',
                          )}
                        </span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5">
                        {isProxyUrlInvalid ? (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                            {t('Ошибка URL', 'Invalid URL')}
                          </span>
                        ) : hasCustomPathsOrProxy ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                            {t('Настроено', 'Configured')}
                          </span>
                        ) : null}
                        {showPathsProxy ? (
                          <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        )}
                      </span>
                    </button>

                    {showPathsProxy && (
                      <div className="space-y-3 border-t border-slate-200 px-2.5 py-2.5">
                        <div>
                          <label
                            htmlFor="project-base-dir"
                            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-800"
                          >
                            <HardDrive className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                            <span>
                              {t(
                                'Базовый путь папки на диске (опц.)',
                                'Base disk folder path (optional)',
                              )}
                            </span>
                          </label>
                          <input
                            id="project-base-dir"
                            data-testid="project-base-dir-input"
                            type="text"
                            value={settings.projectBaseDir ?? ''}
                            onChange={(e) =>
                              onChangeSettings({ projectBaseDir: e.target.value })
                            }
                            placeholder={t(
                              'Например: D:\\Обращения\\2026 или /Users/name/Appeals',
                              'e.g. C:\\Appeals\\2026 or /Users/name/Appeals',
                            )}
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0f2942] focus:outline-none"
                          />
                          <p className="mt-1 text-[10px] leading-snug text-slate-500">
                            {t(
                              'Браузеры скрывают букву диска. Укажите путь один раз — в разделах появятся полные пути файлов (в публичный PDF не попадает).',
                              'Browsers hide OS drive paths. Set once to show & copy full paths per section (never embedded into Public PDFs).',
                            )}
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor="web-doc-proxy-url"
                            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-800"
                          >
                            <Globe className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
                            <span>
                              {t(
                                'CORS-прокси URL для Web-документов (опц.)',
                                'Custom CORS proxy URL for Web Docs (optional)',
                              )}
                            </span>
                          </label>
                          <input
                            id="web-doc-proxy-url"
                            data-testid="web-doc-proxy-input"
                            type="url"
                            value={settings.webDocProxyUrl ?? ''}
                            onChange={(e) =>
                              onChangeSettings({ webDocProxyUrl: e.target.value })
                            }
                            placeholder="http://127.0.0.1:3000/api/fetch-web-doc"
                            className={`w-full rounded border bg-white px-2 py-1 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                              isProxyUrlInvalid
                                ? 'border-rose-400 focus:border-rose-600'
                                : 'border-slate-300 focus:border-[#0f2942]'
                            }`}
                          />
                          {isProxyUrlInvalid ? (
                            <p
                              role="alert"
                              data-testid="web-doc-proxy-error"
                              className="mt-1 text-[10px] leading-snug text-rose-700"
                            >
                              {t(
                                'Разрешены только https:// (личный Cloudflare Worker) или локальный http://127.0.0.1 / http://localhost.',
                                'Only https:// (personal Cloudflare Worker) or loopback http://127.0.0.1 / http://localhost URLs are allowed.',
                              )}
                            </p>
                          ) : (
                            <p className="mt-1 text-[10px] leading-snug text-slate-500">
                              {t(
                                'Нужен только для загрузки Google Docs по URL из локального HTML без CORS. Пусто = 100% локально; в публичный PDF не попадает.',
                                'Only needed to fetch Google Docs by URL from standalone offline HTML (bypasses CORS). Empty = 100% local; never embedded in Public PDFs.',
                              )}
                            </p>
                          )}
                          <details className="mt-1.5 text-[10px] text-slate-600">
                            <summary className="cursor-pointer font-medium text-sky-800 hover:underline">
                              {t(
                                'Как подключить без скачивания (локальный сервер / Worker)',
                                'How to configure (local server / Cloudflare Worker)',
                              )}
                            </summary>
                            <div className="mt-1 space-y-1 rounded border border-slate-200 bg-white p-2 leading-relaxed">
                              <p>
                                <strong>1. {t('Локально:', 'Local:')}</strong>{' '}
                                {t(
                                  'запустите `npm run dev` и укажите `http://127.0.0.1:3000/api/fetch-web-doc`.',
                                  'run `npm run dev` and enter `http://127.0.0.1:3000/api/fetch-web-doc`.',
                                )}
                              </p>
                              <p>
                                <strong>2. {t('Личный Cloudflare Worker:', 'Personal Cloudflare Worker:')}</strong>{' '}
                                {t(
                                  'укажите HTTPS-адрес вашего воркера (`https://...workers.dev`), который принимает `?url=` и добавляет заголовок `Access-Control-Allow-Origin: *`.',
                                  'enter your personal HTTPS Worker URL (`https://...workers.dev`) accepting `?url=` and returning `Access-Control-Allow-Origin: *`.',
                                )}
                              </p>
                            </div>
                          </details>
                        </div>

                        <div className="border-t border-slate-200 pt-2.5">
                          <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-slate-700">
                            <input
                              type="checkbox"
                              data-testid="allow-agent-inspection-checkbox"
                              checked={Boolean(settings.allowAgentPageInspection)}
                              onChange={(e) =>
                                onChangeSettings({
                                  allowAgentPageInspection: e.target.checked,
                                })
                              }
                              className="mt-0.5 rounded border-slate-300 text-[#0f2942]"
                            />
                            <span>
                              <strong className="text-slate-900">
                                {t(
                                  'Разрешить внешнему ИИ-агенту просмотр страниц (opt-in)',
                                  'Allow external AI agent to inspect page snapshots (opt-in)',
                                )}
                              </strong>{' '}
                              {t(
                                '— по умолчанию ВЫКЛ (ФЗ-152). Включайте только если нужно, чтобы ваш браузерный ИИ нашёл ПДн на бумажных сканах без текстового слоя. Не сохраняется в публичных PDF и не включается из JSON.',
                                '— OFF by default for privacy. Enable only when asking a browser AI agent to locate PII on pure raster scans without a text layer. Never saved in Public PDFs or enabled via imported JSON.',
                              )}
                            </span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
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
              {uiFeatures.showAdvancedCompileControls &&
                compilation &&
                sizeBreakdown.segments.length > 0 && (
                <div
                  data-testid="size-breakdown-panel"
                  className="mt-3 rounded-md border border-slate-200 bg-slate-50/80 p-2.5 text-[11px]"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700">
                      {t('Карта веса по разделам', 'Size breakdown by section')}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {sizeBreakdown.segments.length} {t('разд.', 'sec.')}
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
                          onClick={() => onJumpToSection(seg.sectionId)}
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

            {/* Local Personal Strings / Contacts Masking for Public (No PII) Builds */}
            {(() => {
              const isExpanded =
                piiMaskOpen || normalizedMaskPhrases.length > 0 || isPublicNoPii;
              const remainingSuggestions = (suggestedContacts ?? []).filter(
                (item) =>
                  !normalizedMaskPhrases.some(
                    (existing) => existing.toLowerCase() === item.toLowerCase(),
                  ),
              );
              return (
                <div
                  ref={piiMaskPanelRef}
                  data-testid="pii-mask-phrases-panel"
                  className="mt-3 rounded-md border border-slate-200/90 bg-white/90 text-slate-800"
                >
                  <button
                    type="button"
                    data-testid="pii-mask-toggle-btn"
                    aria-expanded={isExpanded}
                    onClick={() => setPiiMaskOpen((v) => !v)}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-[11px] font-semibold text-slate-800 hover:text-slate-950"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <EyeOff
                        className={`h-3.5 w-3.5 shrink-0 ${
                          normalizedMaskPhrases.length > 0 ? 'text-amber-700' : 'text-slate-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {t(
                          'Скрыть мои контакты / строки (Публичная)',
                          'Mask my contacts / strings (Public)',
                        )}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5">
                      {normalizedMaskPhrases.length > 0 && (
                        <span
                          data-testid="pii-mask-count-badge"
                          className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 tabular-nums"
                        >
                          {normalizedMaskPhrases.length}
                        </span>
                      )}
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="space-y-2 border-t border-slate-200/80 px-2.5 py-2">
                      <label htmlFor="pii-mask-phrases-textarea" className="sr-only">
                        {t(
                          'Список личных строк для сокрытия в публичной сборке (по одной на строку)',
                          'Personal strings to mask in Public builds (one per line)',
                        )}
                      </label>
                      <textarea
                        ref={piiMaskTextareaRef}
                        id="pii-mask-phrases-textarea"
                        data-testid="pii-mask-phrases-input"
                        rows={3}
                        value={phrasesDraft}
                        onFocus={() => setIsEditingPhrases(true)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setPhrasesDraft(raw);
                          const parsed = parsePiiMaskPhrasesInput(raw);
                          onChangeSettings({
                            piiMaskPhrases: parsed.length > 0 ? parsed : undefined,
                          });
                        }}
                        onBlur={() => {
                          setIsEditingPhrases(false);
                          const parsed = parsePiiMaskPhrasesInput(phrasesDraft);
                          setPhrasesDraft(parsed.join('\n'));
                          onChangeSettings({
                            piiMaskPhrases: parsed.length > 0 ? parsed : undefined,
                          });
                        }}
                        placeholder={t(
                          'По одной строке: ваш домашний адрес, личный email, телефон...\nНапример:\nг. Москва, ул. Примерная, д. 1, кв. 10\nmy.personal@mail.ru',
                          'One per line: home address, personal email, phone...\nExample:\n123 Maple Street, Apt 4B\nmy.personal@example.com',
                        )}
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] leading-snug text-slate-900 placeholder:text-slate-400 focus:border-[#0f2942] focus:outline-none"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        {onExtractSuggestedPiiPhrases && (
                          <button
                            type="button"
                            data-testid="pii-mask-autosuggest-btn"
                            disabled={isSuggestingContacts || !hasActiveSources}
                            onClick={() => void handleSuggestContacts()}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 transition-colors hover:border-[#0f2942]/40 hover:bg-slate-100 disabled:opacity-45"
                          >
                            {isSuggestingContacts ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Sparkles className="h-3 w-3 text-amber-700" aria-hidden="true" />
                            )}
                            <span>{t('Найти контакты', 'Find contacts')}</span>
                          </button>
                        )}
                        {normalizedMaskPhrases.length > 0 && (
                          <button
                            type="button"
                            data-testid="pii-mask-clear-btn"
                            onClick={() => {
                              setPhrasesDraft('');
                              onChangeSettings({ piiMaskPhrases: undefined });
                            }}
                            className="text-[10px] font-medium text-slate-500 underline-offset-2 hover:text-rose-700 hover:underline"
                          >
                            {t('Очистить список', 'Clear list')}
                          </button>
                        )}
                      </div>

                      {suggestedContacts !== null && (
                        <div
                          data-testid="pii-mask-suggestions"
                          className="rounded border border-slate-200 bg-slate-50/80 p-1.5 text-[10px]"
                        >
                          {remainingSuggestions.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {remainingSuggestions.map((item) => (
                                <button
                                  key={item}
                                  type="button"
                                  data-testid="pii-mask-suggestion-chip"
                                  onClick={() => handleAddSuggestedPhrase(item)}
                                  className="inline-flex max-w-full items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-left font-medium text-amber-950 transition-colors hover:bg-amber-100"
                                  title={t('Нажмите, чтобы добавить в список сокрытия', 'Click to add to mask list')}
                                >
                                  <span className="shrink-0 font-bold">+</span>
                                  <span className="truncate">{item}</span>
                                </button>
                              ))}
                            </div>
                          ) : (
                            <p className="text-slate-500">
                              {t(
                                'Новых личных контактов (email, телефонов, адресов) в загруженных текстах и PDF не найдено.',
                                'No new personal contacts (emails, phones, addresses) found in loaded texts or PDFs.',
                              )}
                            </p>
                          )}
                        </div>
                      )}

                      <p className="text-[10px] leading-snug text-slate-500">
                        {t(
                          'Работает только в «Публичной (без ПДн)» сборке: для DOCX/HTML/текста/анкеты — векторная замена [ПДн скрыты], для PDF и Google Docs — автопоиск и закраска на слое текста. Хранится только локально и не попадает в публичный PDF и JSON.',
                          'Applied in Public (No PII) builds only: pure vector [PII redacted] for DOCX/HTML/text/web-form, plus dynamic text-layer redaction for PDF & Google Docs. Stored locally only — never embedded in Public PDFs or JSON.',
                        )}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
        </div>
      </div>

      {/* STATIC ALWAYS-VISIBLE BOTTOM EXPORT FOOTER (configure above, compile & download below) */}
      <div
        data-testid="compile-action-dock"
        className="pane-scroll shrink-0 space-y-2 border-t border-slate-200 bg-slate-50/90 p-3 shadow-[0_-4px_12px_-6px_rgba(15,23,42,0.08)] lg:max-h-[54%] lg:overflow-y-auto"
      >
        {/* Compact active-mode status strip (Pro mode) */}
        {uiFeatures.showDualAndVolumeActions && (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="inline-flex shrink-0 items-center gap-1 rounded bg-white px-1.5 py-0.5 font-semibold text-[#0f2942] ring-1 ring-slate-200 tabular-nums">
                {isMasterModeSelected ? (
                  <>
                    <FileArchive className="h-3 w-3" aria-hidden="true" />
                    {t('Эталон 100%', 'Master 100%')}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {`≤ ${limitKB} ${t('КБ', 'KB')}`}
                  </>
                )}
              </span>
              <span
                className={`inline-flex min-w-0 items-center gap-1 truncate rounded px-1.5 py-0.5 font-semibold ring-1 ${
                  isPublicNoPii
                    ? 'bg-amber-50 text-amber-900 ring-amber-300'
                    : 'bg-white text-slate-700 ring-slate-200'
                }`}
              >
                {isPublicNoPii ? (
                  <>
                    <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('Публичная без ПДн', 'Public (No PII)')}</span>
                  </>
                ) : (
                  <>
                    <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('Для ведомства', 'Official (Full)')}</span>
                  </>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={handleFocusModeSettings}
              className="shrink-0 text-[10px] font-medium text-slate-500 underline-offset-2 hover:text-[#0f2942] hover:underline"
            >
              {t('Параметры ↑', 'Settings ↑')}
            </button>
          </div>
        )}

        {/* Live Compact Size Budget Strip (always visible right above Compile/Download) */}
        <div data-testid="dock-budget-strip">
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

        {/* Row 1: Single Dominant Primary Compile CTA + Cancel */}
        <div className="flex items-stretch gap-1.5">
          <button
            type="button"
            onClick={handleCompileWithCommittedLimit}
            disabled={isCompiling || !hasActiveSources}
            data-testid="compile-pdf-btn"
            aria-label={isCompiling && compileEta ? compileEta.ariaLabel : undefined}
            aria-busy={isCompiling || undefined}
            title={
              isCompiling && compileEta
                ? compileEta.ariaLabel
                : t(
                    'Обновить источники и скомпилировать PDF в выбранном режиме (Ctrl+Enter)',
                    'Refresh sources & compile PDF in the selected mode (Ctrl+Enter)',
                  )
            }
            className={`relative flex min-w-0 flex-1 items-center justify-center gap-2 overflow-hidden rounded-md px-3 py-2 text-xs font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isCompiling
                ? 'compile-btn-scarlet cursor-wait ring-1 ring-rose-400/80 focus-visible:outline-rose-600'
                : isPublicNoPii
                  ? 'bg-amber-700 hover:bg-amber-800 focus-visible:outline-amber-700 disabled:bg-slate-300'
                  : 'bg-[#0f2942] hover:bg-[#193d60] focus-visible:outline-[#0f2942] disabled:bg-slate-300'
            }`}
          >
            {isCompiling && compileEta && (
              <span
                data-testid="compile-progress-bar"
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-red-500/90 via-rose-500/80 to-rose-400/55 transition-[width] duration-300 ease-out"
                style={{ width: `${Math.max(8, Math.min(100, compileEta.percent))}%` }}
              />
            )}
            <span className="relative z-10 flex min-w-0 items-center justify-center gap-1.5">
              {isCompiling && (
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/85 opacity-80" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                </span>
              )}
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${isCompiling ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="truncate tabular-nums">
                {isCompiling
                  ? compileEta?.buttonText ?? t('Идёт компиляция...', 'Compiling...')
                  : isPublicNoPii
                    ? t('Собрать публичный PDF', 'Compile Public PDF')
                    : t('Скомпилировать PDF', 'Compile PDF')}
              </span>
              {!isCompiling && (
                <span className="hidden rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-normal text-white/85 sm:inline">
                  Ctrl+Enter
                </span>
              )}
            </span>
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

        {/* Row 2: Output Actions (Download PDF + Open PDF + 1-click Copy SHA-256) */}
        <div className="flex items-stretch gap-1.5">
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
            className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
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
              className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-700/45 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100/90"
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
              className="inline-flex min-w-0 flex-1 cursor-not-allowed items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-400"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('Открыть PDF', 'Open PDF')}</span>
            </span>
          )}

          {compilation && !isCompiling && (
            <button
              type="button"
              onClick={() => void handleCopyQuickSha()}
              data-testid="copy-sha256-quick-btn"
              title={t(
                `Скопировать SHA-256: ${compilation.sha256Hex}`,
                `Copy SHA-256: ${compilation.sha256Hex}`,
              )}
              aria-label={t('Скопировать SHA-256 собранного PDF', 'Copy compiled PDF SHA-256')}
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-[10px] font-semibold text-slate-700 transition-colors hover:border-[#0f2942]/40 hover:bg-slate-50"
            >
              {copiedQuickSha ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              )}
              <span>{copiedQuickSha ? t('OK', 'OK') : 'SHA'}</span>
            </button>
          )}
        </div>

        {/* Row 3: Auto-fit toggle (in compressed mode) or Master mode caption */}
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

        {/* Row 4: Collapsible Pro-only Additional Export Drawer (Dual 2 PDFs · Multi-Volume Split · Release ZIP) */}
        {uiFeatures.showDualAndVolumeActions && (
          <div className="rounded-md border border-slate-200 bg-white">
            <button
              type="button"
              data-testid="batch-export-menu-btn"
              aria-expanded={showBatchExport}
              onClick={() => setBatchExportOpen((v) => !v)}
              className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                isOverLimit
                  ? 'bg-amber-50/80 text-amber-950 hover:bg-amber-100/70'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Package
                  className={`h-3.5 w-3.5 shrink-0 ${isOverLimit ? 'text-amber-700' : 'text-sky-700'}`}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {t('Дополнительный экспорт', 'Additional Export')}
                </span>
              </span>
              {showBatchExport ? (
                <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              )}
            </button>

            {showBatchExport && (
              <div className="space-y-1.5 border-t border-slate-200 p-2">
                {uiFeatures.showDualBundleAction && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditingLimit) {
                        limitSessionRef.current.skipNextBlur = true;
                        commitLimitDraft();
                      }
                      onCompileDualBundle();
                    }}
                    disabled={isCompiling || !hasActiveSources}
                    data-testid="compile-dual-bundle-btn"
                    title={t(
                      'Собрать за один проход сразу два PDF: полный для ведомства и публичный (_PUBLIC_NO_PII.pdf) без подписных листов и ПДн (или с вашей визуальной замазкой)',
                      'Compile both PDFs in one pass: full Official PDF for the agency + sanitized Public (_PUBLIC_NO_PII.pdf) without personal data (or with your burned-in redactions)',
                    )}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-300/90 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 transition-colors hover:border-amber-400 hover:bg-amber-100/80 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                    <span className="truncate">
                      {t('Собрать 2 PDF: Ведомству + Без ПДн', 'Compile 2 PDFs: Official + No PII')}
                    </span>
                    {activePii > 0 && (
                      <span className="shrink-0 font-mono text-[10px] font-medium text-amber-800 tabular-nums">
                        · {t(`ПДн: ${activePii}`, `PII: ${activePii}`)}
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (isEditingLimit) {
                      limitSessionRef.current.skipNextBlur = true;
                      commitLimitDraft();
                    }
                    onCompileMultiVolume();
                  }}
                  disabled={isCompiling || !hasActiveSources}
                  data-testid="split-volumes-btn"
                  title={t(
                    `Автоматически разбить досье на последовательные тома (Том 1 из N, Том 2 из N) строго ≤ ${limitKB} КБ со сводной SHA-256 описью`,
                    `Automatically split dossier into sequential PDF volumes (Vol. 1 of N, Vol. 2 of N) strictly ≤ ${limitKB} KB with a combined SHA-256 inventory`,
                  )}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                    isOverLimit
                      ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                      : 'border-slate-300 bg-white text-slate-800 hover:border-[#0f2942]/40 hover:bg-slate-50'
                  }`}
                >
                  <BookCopy
                    className={`h-3.5 w-3.5 shrink-0 ${isOverLimit ? 'text-amber-700' : 'text-[#0f2942]'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate tabular-nums">
                    {t(`Разбить на тома ≤ ${limitKB} КБ`, `Split into Volumes ≤ ${limitKB} KB`)}
                  </span>
                </button>

                {uiFeatures.showReleaseZipExport && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditingLimit) {
                        limitSessionRef.current.skipNextBlur = true;
                        commitLimitDraft();
                      }
                      onExportReleaseZip();
                    }}
                    disabled={isCompiling || isExportingZip || !hasActiveSources}
                    data-testid="export-release-zip-btn"
                    title={t(
                      'Собрать полный пакет релиза (.zip) локально в браузере: официальный PDF, публичный PDF без ПДн, опись SHA-256, текст для веб-анкеты, шаблон project.json и MANIFEST.json',
                      'Build a complete Release Package (.zip) 100% locally in browser: Official PDF, Public No-PII PDF, SHA-256 inventory, portal web-form text, sanitized project.json, and MANIFEST.json',
                    )}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-sky-300 bg-sky-50/75 px-2.5 py-1.5 text-[11px] font-semibold text-[#0f2942] transition-colors hover:bg-sky-100/80 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isExportingZip ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-700" aria-hidden="true" />
                    ) : (
                      <Package className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
                    )}
                    <span className="truncate">
                      {isExportingZip
                        ? t('Упаковка ZIP-релиза...', 'Packing Release ZIP...')
                        : t('Собрать ZIP-релиз (PDF + опись + анкета)', 'Export Release ZIP (PDF + SHA-256 + form)')}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {!uiFeatures.showDualAndVolumeActions && onChangeUiMode && (
          <div
            data-testid="simple-mode-pro-hint"
            className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600"
          >
            <span className="truncate">
              {t('2 PDF без ПДн, тома, ZIP-релиз?', 'Dual No-PII PDFs, volumes, ZIP?')}
            </span>
            <button
              type="button"
              onClick={() => onChangeUiMode('advanced')}
              className="shrink-0 font-semibold text-[#0f2942] underline underline-offset-2 hover:text-sky-700"
            >
              {t('Профессиональный', 'Pro mode')}
            </button>
          </div>
        )}

        {/* Dual-Audience Bundle Download Card (when both Official & Public PDFs are built) */}
        {dualBundle && !isCompiling && (
          <div
            data-testid="dual-bundle-result"
            className="rounded-md border border-emerald-200 bg-emerald-50/60 p-2 text-[11px]"
          >
            <div className="mb-1.5 flex items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-950">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                {t('Комплект из 2 PDF готов', 'Dual PDF Bundle Ready')}
              </span>
              <button
                type="button"
                onClick={() => onDownloadDualBundle('both')}
                data-testid="download-both-pdfs-btn"
                className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-800"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                {t('Скачать оба', 'Download Both')}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onDownloadDualBundle('official')}
                data-testid="download-official-pdf-btn"
                title={dualBundle.officialFileName}
                className="flex flex-col items-start rounded border border-slate-200 bg-white px-2 py-1 text-left hover:border-[#0f2942]/40 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0f2942]">
                  <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {t('Ведомству', 'Official')}
                </span>
                <span className="font-mono text-[10px] text-slate-600 tabular-nums">
                  {formatSizeBadge(dualBundle.official.totalKB, locale)} · {dualBundle.official.totalPages} {t('стр.', 'pp.')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onDownloadDualBundle('public_no_pii')}
                data-testid="download-public-pdf-btn"
                title={dualBundle.publicFileName}
                className="flex flex-col items-start rounded border border-amber-200 bg-amber-50/70 px-2 py-1 text-left hover:border-amber-400 hover:bg-amber-50"
              >
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-900">
                  <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {t('Без ПДн', 'Public (No PII)')}
                </span>
                <span className="font-mono text-[10px] text-amber-800 tabular-nums">
                  {formatSizeBadge(dualBundle.publicNoPii.totalKB, locale)} · {dualBundle.publicNoPii.totalPages} {t('стр.', 'pp.')}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Multi-Volume Split Download Card (Volume 1 of N ... Volume N of N <= limitKB) */}
        {multiVolume && !isCompiling && (
          <div
            data-testid="multi-volume-result"
            className="rounded-md border border-sky-200 bg-sky-50/70 p-2 text-[11px]"
          >
            <div className="mb-1.5 flex items-center justify-between gap-1.5">
              <span className="inline-flex min-w-0 items-center gap-1 font-semibold text-[#0f2942]">
                <BookCopy className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
                <span className="truncate tabular-nums">
                  {t(
                    `Тома готовы (${multiVolume.volumes.length} PDF)`,
                    `Volumes Ready (${multiVolume.volumes.length} PDFs)`,
                  )}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onDownloadVolume('all')}
                data-testid="download-all-volumes-btn"
                className="inline-flex shrink-0 items-center gap-1 rounded bg-[#0f2942] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#193d60]"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                {t('Скачать все', 'Download All')}
              </button>
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
              {multiVolume.volumes.map((vol) => (
                <button
                  key={vol.volumeIndex}
                  type="button"
                  onClick={() => onDownloadVolume(vol.volumeIndex)}
                  data-testid={`download-volume-${vol.volumeIndex}-btn`}
                  title={`${vol.fileName}\nSHA-256: ${vol.sha256Hex}`}
                  className="flex w-full items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1 text-left transition-colors hover:border-[#0f2942]/40 hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[#0f2942] tabular-nums">
                        {t(
                          `Том ${vol.volumeIndex} из ${vol.totalVolumes}`,
                          `Vol. ${vol.volumeIndex} of ${vol.totalVolumes}`,
                        )}
                      </span>
                      <span
                        className={`rounded px-1 py-0.5 font-mono text-[9px] font-semibold tabular-nums ${
                          vol.exceedsLimit
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {formatSizeBadge(vol.totalKB, locale)} · {vol.totalPages} {t('стр.', 'pp.')}
                      </span>
                    </div>
                    {vol.sectionTitles.length > 0 && (
                      <p className="truncate text-[10px] text-slate-500">
                        {vol.sectionTitles.join('; ')}
                      </p>
                    )}
                  </div>
                  <Download className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-slate-600">
              {t(
                'Сводная опись SHA-256 всех томов загружена в раздел 3 и помощник веб-анкеты.',
                'Combined SHA-256 inventory for all volumes is loaded in Section 3 and the Web-Form Helper.',
              )}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
