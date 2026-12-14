/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  ClipboardPaste,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  FilePlus2,
  FileText,
  FileWarning,
  Globe,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScrollText,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { SectionDossierPanel } from './section/SectionDossierPanel';
import { SectionMirrorsPanel } from './section/SectionMirrorsPanel';
import type {
  BuildAudience,
  PageOrientationSetting,
  PageRotationDegrees,
  PrivacyRisk,
  ProcessingMode,
  ReorderAction,
  SectionItem,
  SourceOrientationSetting,
  WebExportFormat,
} from '../types/compiler';
import {
  buildDossierHeaderFromSections,
  getCloudMirrorUrlPlaceholder,
  getSectionDetectedOrientation,
  getSectionPublicRedactionState,
  isChapterDivider,
  isSectionAutoDetectedPii,
  isSectionExcluded,
  isSectionHiddenByAudience,
  isSectionMarkedPii,
  isSourceExcluded,
  nextRotationClockwise,
  normalizePageRotation,
  resolveSourceDisplayPath,
} from '../lib/compilerLogic';
import { extractDroppedEntriesFromDataTransfer } from '../lib/handleVault';
import { humanizeFileNameForOutline } from '../lib/pdfOutlines';
import { normalizeWebDocUrl } from '../lib/webDocUtils';
import { countRedactionsByScope } from '../lib/pdfRedaction';
import { getUiModeFeatures, type UiMode } from '../lib/uiMode';
import { useLocale } from '../i18n/LocaleContext';

interface SectionCardProps {
  section: SectionItem;
  allSections?: SectionItem[];
  portalPreset?: string;
  buildAudience?: BuildAudience;
  uiMode?: UiMode;
  projectFolderName?: string;
  projectBaseDir?: string;
  index: number;
  totalSections: number;
  chapterChildCount?: number;
  sectionRisks?: PrivacyRisk[];
  isSelected: boolean;
  isHighlighted: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: (sectionId: number) => void;
  onSelectSection: (sectionId: number) => void;
  onOpenPrivacyView?: () => void;
  onUpdateSection: (sectionId: number, patch: Partial<SectionItem>) => void;
  onMoveSection: (index: number, action: ReorderAction) => void;
  onRemoveSection: (index: number) => void;
  onAddFiles: (sectionId: number) => void;
  onPasteClipboard?: (sectionId: number) => void;
  onDropFiles: (
    sectionId: number,
    entries: Array<{ file: File; handle: FileSystemFileHandle | null; relativePath?: string }>,
    skippedUnsupportedCount?: number,
  ) => void;
  onAddWebDoc: (sectionId: number) => void;
  onAddInlineText: (sectionId: number) => void;
  onDownloadSection: (index: number) => void;
  onAttachMissingFile: (sectionId: number, sourceId: number) => void;
  onFetchWebDocNow: (sectionId: number, sourceId: number) => void;
  onUpdateSource: (
    sectionId: number,
    sourceId: number,
    patch: Partial<SectionItem['sources'][number]>,
  ) => void;
  onMoveSource: (secIndex: number, srcIndex: number, action: ReorderAction) => void;
  onRemoveSource: (secIndex: number, srcIndex: number) => void;
  onExtractSource: (secIndex: number, srcIndex: number) => void;
  onOpenRedaction?: (sectionId: number, sourceId: number) => void;
  piiMaskPhrasesCount?: number;
  onFocusPiiMaskInput?: () => void;
}

export const SectionCard: React.FC<SectionCardProps> = ({
  section,
  allSections,
  portalPreset = '1945',
  buildAudience = 'official',
  uiMode = 'advanced',
  projectFolderName,
  projectBaseDir,
  index,
  totalSections,
  chapterChildCount = 0,
  sectionRisks = [],
  isSelected,
  isHighlighted,
  isCollapsed = false,
  onToggleCollapse,
  onSelectSection,
  onOpenPrivacyView,
  onUpdateSection,
  onMoveSection,
  onRemoveSection,
  onAddFiles,
  onPasteClipboard,
  onDropFiles,
  onAddWebDoc,
  onAddInlineText,
  onDownloadSection,
  onAttachMissingFile,
  onFetchWebDocNow,
  onUpdateSource,
  onMoveSource,
  onRemoveSource,
  onExtractSource,
  onOpenRedaction,
  piiMaskPhrasesCount = 0,
  onFocusPiiMaskInput,
}) => {
  const { locale, t } = useLocale();
  const uiFeatures = getUiModeFeatures(uiMode);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [copiedPathSrcId, setCopiedPathSrcId] = useState<number | null>(null);
  const [showDossierPanel, setShowDossierPanel] = useState(() =>
    Boolean(section.bannerNote && section.bannerNote.trim()),
  );
  const [mirrorsExpanded, setMirrorsExpanded] = useState(false);
  const [copiedDossier, setCopiedDossier] = useState(false);
  const dragDepthRef = useRef(0);
  const hasBannerNote = Boolean(section.bannerNote && section.bannerNote.trim());

  const handleAutoFillDossierNote = () => {
    const generated = buildDossierHeaderFromSections(
      allSections && allSections.length > 0 ? allSections : [section],
      section.id,
      portalPreset,
      locale,
    );
    onUpdateSection(section.id, {
      bannerNote: generated,
      headerMode: section.headerMode === 'none' ? 'top_banner' : section.headerMode,
    });
    setShowDossierPanel(true);
  };

  const handleCopyDossierNote = async () => {
    const txt = (section.bannerNote || '').trim();
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedDossier(true);
      window.setTimeout(() => setCopiedDossier(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const isExternalFileDrag = (dt: DataTransfer | null): boolean => {
    if (!dt) return false;
    return Array.from(dt.types || []).includes('Files');
  };

  const handleFileDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!isExternalFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsFileDragOver(true);
  };

  const handleFileDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!isExternalFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isFileDragOver) setIsFileDragOver(true);
  };

  const handleFileDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!isExternalFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsFileDragOver(false);
    }
  };

  const handleFileDrop = async (e: React.DragEvent<HTMLElement>) => {
    if (!isExternalFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsFileDragOver(false);
    const { files, skippedUnsupportedCount } = await extractDroppedEntriesFromDataTransfer(
      e.dataTransfer,
    );
    onDropFiles(section.id, files, skippedUnsupportedCount);
  };

  const activeLinksCount = section.cloudLinks.filter((l) => l.url.trim().length > 0).length;
  const missingCount = section.sources.filter((s) => s.kind === 'missing_file').length;
  const webDocsCount = section.sources.filter((s) => s.kind === 'web_doc').length;
  const isExcluded = isSectionExcluded(section);
  const includedSourcesCount = section.sources.filter((s) => !isSourceExcluded(s)).length;
  const excludedSourcesCount = section.sources.length - includedSourcesCount;
  const detectedOrientation = getSectionDetectedOrientation(section);
  const orientationSetting: PageOrientationSetting = section.pageOrientation || 'auto';
  const detectedOrientationLabel =
    detectedOrientation === 'landscape'
      ? t('альбомная', 'landscape')
      : detectedOrientation === 'mixed'
        ? t('смешанная', 'mixed')
        : t('книжная', 'portrait');

  const renderExcludeSwitch = ({
    excluded,
    onToggle,
    ariaLabel,
    title,
    testId,
    size = 'md',
  }: {
    excluded: boolean;
    onToggle: (nextExcluded: boolean) => void;
    ariaLabel: string;
    title: string;
    testId: string;
    size?: 'md' | 'sm';
  }) => {
    const isIncluded = !excluded;
    const isSmall = size === 'sm';
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isIncluded}
        aria-label={ariaLabel}
        title={title}
        data-testid={testId}
        onClick={(e) => {
          e.stopPropagation();
          onToggle(!excluded);
        }}
        className={`relative inline-flex shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/40 focus-visible:ring-offset-1 ${
          isSmall ? 'h-4 w-7' : 'h-[18px] w-8'
        } ${isIncluded ? 'bg-[#0f2942]' : 'bg-slate-300 dark:bg-slate-600'}`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block rounded-full bg-[#ffffff] shadow-xs transition-transform ${
            isSmall
              ? `h-3 w-3 ${isIncluded ? 'translate-x-[13px]' : 'translate-x-[2px]'}`
              : `h-3.5 w-3.5 ${isIncluded ? 'translate-x-[15px]' : 'translate-x-[2px]'}`
          }`}
        />
      </button>
    );
  };

  const renderSourceOrientationAndRotation = (src: SectionItem['sources'][number]) => {
    const srcOrient: SourceOrientationSetting = src.pageOrientation || 'inherit';
    const srcRot: PageRotationDegrees = normalizePageRotation(src.rotation);
    const nextRot = nextRotationClockwise(srcRot);
    const srcLabel = src.fileName || t('элемент', 'item');
    return (
      <div
        className="inline-flex shrink-0 items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        <select
          data-testid={`source-orientation-select-${src.id}`}
          aria-label={t(
            `Ориентация страниц для ${srcLabel}`,
            `Page orientation for ${srcLabel}`,
          )}
          title={t(
            'Ориентация страниц этого элемента: «↕ Раздел» наследует общую настройку раздела, либо задайте Авто / Книжную / Альбомную отдельно для этого элемента',
            'Page orientation for this item: "↕ Section" inherits the section setting, or override with Auto / Portrait / Landscape just for this item',
          )}
          value={srcOrient}
          onChange={(e) =>
            onUpdateSource(section.id, src.id, {
              pageOrientation: e.target.value as SourceOrientationSetting,
            })
          }
          className={`rounded border px-1.5 py-1 text-[11px] font-medium focus:border-[#0f2942] focus:outline-none ${
            srcOrient !== 'inherit'
              ? 'border-sky-300 bg-sky-50 text-sky-900'
              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          <option value="inherit">{t('↕ Раздел', '↕ Section')}</option>
          <option value="auto">{t('Авто', 'Auto')}</option>
          <option value="portrait">{t('Книжн.', 'Portrait')}</option>
          <option value="landscape">{t('Альбом.', 'Landscape')}</option>
        </select>

        <button
          type="button"
          data-testid={`source-rotate-btn-${src.id}`}
          onClick={() =>
            onUpdateSource(section.id, src.id, {
              rotation: nextRot,
            })
          }
          aria-label={t(
            `Повернуть ${srcLabel} на 90° по часовой (сейчас ${srcRot}°)`,
            `Rotate ${srcLabel} 90° clockwise (currently ${srcRot}°)`,
          )}
          title={t(
            `Поворот по часовой стрелке: сейчас ${srcRot}° (нажмите → ${nextRot}°; 360° = 0°)`,
            `Clockwise rotation: currently ${srcRot}° (click → ${nextRot}°; 360° = 0°)`,
          )}
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1.5 py-1 text-[11px] font-medium transition-colors ${
            srcRot !== 0
              ? 'border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100'
              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <RotateCw className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="font-mono tabular-nums">{srcRot}°</span>
        </button>
      </div>
    );
  };

  const handleCloudLinkChange = (lnkIdx: number, field: 'label' | 'url', value: string) => {
    const nextLinks = section.cloudLinks.map((lnk, idx) =>
      idx === lnkIdx ? { ...lnk, [field]: value } : lnk,
    );
    onUpdateSection(section.id, { cloudLinks: nextLinks });
  };

  const handleAddCloudLink = () => {
    onUpdateSection(section.id, {
      cloudLinks: [
        ...section.cloudLinks,
        {
          label: t(
            `Зеркало № ${section.cloudLinks.length + 1}`,
            `Mirror #${section.cloudLinks.length + 1}`,
          ),
          url: '',
        },
      ],
    });
  };

  const handleRemoveCloudLink = (lnkIdx: number) => {
    onUpdateSection(section.id, {
      cloudLinks: section.cloudLinks.filter((_, idx) => idx !== lnkIdx),
    });
  };

  if (isChapterDivider(section)) {
    const showToc = section.includeChapterToc !== false;
    return (
      <article
        id={`sec-card-${section.id}`}
        data-testid={`section-card-${index}`}
        data-section-kind="chapter_divider"
        data-selected={isSelected ? 'true' : 'false'}
        data-excluded={isExcluded ? 'true' : 'false'}
        onClick={() => onSelectSection(section.id)}
        className={`relative rounded-lg border border-l-4 transition-all ${
          isExcluded
            ? 'excluded-surface border-dashed border-slate-400/80 border-l-slate-400'
            : isSelected
              ? 'border-[#0f2942] border-l-[#0f2942] bg-slate-50/90 ring-2 ring-[#0f2942]/25 shadow-sm'
              : 'border-slate-300 border-l-[#0f2942] bg-slate-50/90'
        } ${isHighlighted ? 'moved-highlight' : ''}`}
      >
        <div className="space-y-2.5 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0f2942]">
              {renderExcludeSwitch({
                excluded: isExcluded,
                onToggle: (nextExcluded) =>
                  onUpdateSection(section.id, { excluded: nextExcluded || undefined }),
                ariaLabel: isExcluded
                  ? t(
                      `Включить главу ${index + 1} в компиляцию PDF`,
                      `Include chapter ${index + 1} in PDF compilation`,
                    )
                  : t(
                      `Исключить главу ${index + 1} из компиляции PDF`,
                      `Exclude chapter ${index + 1} from PDF compilation`,
                    ),
                title: isExcluded
                  ? t(
                      'Глава исключена из сборки PDF. Нажмите, чтобы снова включить её.',
                      'Chapter excluded from PDF build. Click to include it again.',
                    )
                  : t(
                      'Включена в PDF. Нажмите, чтобы временно исключить главу без удаления.',
                      'Included in PDF. Click to temporarily exclude this chapter without deleting it.',
                    ),
                testId: `section-toggle-${index}`,
              })}
              <Bookmark
                className={`h-3.5 w-3.5 shrink-0 ${isExcluded ? 'text-slate-400' : ''}`}
                aria-hidden="true"
              />
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {String(index + 1).padStart(2, '0')}.
              </span>
              <span className={isExcluded ? 'text-slate-500 line-through' : ''}>
                {t(
                  'Титульный разделитель-глава (1 векторный лист А4)',
                  'Chapter title divider (1 vector A4 sheet)',
                )}
              </span>
              {isExcluded && (
                <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                  {t('Исключена из PDF', 'Excluded from PDF')}
                </span>
              )}
              {!isExcluded && section.lastSectionKB !== null && (
                <span className="font-mono text-[11px] font-medium text-emerald-700 tabular-nums">
                  · {section.lastSectionKB} {t('КБ', 'KB')}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <label className="sr-only" htmlFor={`sec-orient-${section.id}`}>
                {t(`Ориентация листа главы ${index + 1}`, `Chapter ${index + 1} sheet orientation`)}
              </label>
              <select
                id={`sec-orient-${section.id}`}
                data-testid={`section-orientation-select-${index}`}
                aria-label={t(
                  `Ориентация страниц раздела ${index + 1}`,
                  `Page orientation for section ${index + 1}`,
                )}
                title={t(
                  'Ориентация титульного листа А4 в итоговом PDF',
                  'Orientation of the A4 chapter cover sheet in the compiled PDF',
                )}
                value={orientationSetting}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) =>
                  onUpdateSection(section.id, {
                    pageOrientation: e.target.value as PageOrientationSetting,
                  })
                }
                className={`rounded-md border px-2 py-1 text-xs font-medium focus:border-[#0f2942] focus:outline-none ${
                  orientationSetting !== 'auto'
                    ? 'border-sky-300 bg-sky-50 text-sky-900'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                <option value="auto">{t('Авто (книжная)', 'Auto (portrait)')}</option>
                <option value="portrait">{t('Книжная (A4)', 'Portrait (A4)')}</option>
                <option value="landscape">{t('Альбомная (A4)', 'Landscape (A4)')}</option>
              </select>

              <button
                type="button"
                onClick={() => onDownloadSection(index)}
                title={t(
                  'Скачать титульный лист главы отдельным PDF',
                  'Download this chapter cover as a separate PDF',
                )}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">
                  {t('Скачать титульный лист PDF', 'Download chapter cover PDF')}
                </span>
              </button>

              <div className="inline-flex items-center rounded-md border border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() => onMoveSection(index, 'top')}
                  disabled={index === 0}
                  title={t('В начало списка', 'Move to top')}
                  aria-label={t('Переместить главу в начало', 'Move chapter to top')}
                  className="p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronsUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveSection(index, 'up')}
                  disabled={index === 0}
                  title={t('Выше', 'Move up')}
                  aria-label={t('Переместить главу выше', 'Move chapter up')}
                  className="p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveSection(index, 'down')}
                  disabled={index === totalSections - 1}
                  title={t('Ниже', 'Move down')}
                  aria-label={t('Переместить главу ниже', 'Move chapter down')}
                  className="p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveSection(index, 'bottom')}
                  disabled={index === totalSections - 1}
                  title={t('В конец списка', 'Move to bottom')}
                  aria-label={t('Переместить главу в конец', 'Move chapter to bottom')}
                  className="p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronsDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveSection(index);
                }}
                title={t('Удалить разделитель-главу', 'Remove chapter divider')}
                aria-label={t('Удалить разделитель-главу', 'Remove chapter divider')}
                className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className={`space-y-2 transition-opacity ${isExcluded ? 'opacity-60' : ''}`}>
            <div className="relative">
              <label htmlFor={`sec-title-${section.id}`} className="sr-only">
                {t(`Заголовок главы ${index + 1}`, `Chapter ${index + 1} title`)}
              </label>
              <input
                id={`sec-title-${section.id}`}
                data-testid={`section-title-input-${index}`}
                type="text"
                value={section.title}
                onChange={(e) => onUpdateSection(section.id, { title: e.target.value })}
                placeholder={t(
                  'Например: Раздел II. Доказательная база и официальные ответы...',
                  'E.g., Part II. Evidentiary Exhibits & Official Responses...',
                )}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-[#0f2942] focus:border-[#0f2942] focus:outline-none"
              />
            </div>

            <div className="relative">
              <label htmlFor={`chapter-sub-${section.id}`} className="sr-only">
                {t('Подзаголовок или пояснение к главе', 'Chapter subtitle or note')}
              </label>
              <input
                id={`chapter-sub-${section.id}`}
                data-testid={`chapter-subtitle-input-${index}`}
                type="text"
                value={section.chapterSubtitle || ''}
                onChange={(e) => onUpdateSection(section.id, { chapterSubtitle: e.target.value })}
                placeholder={t(
                  'Подзаголовок или краткое пояснение на титульном листе (необязательно)...',
                  'Subtitle or brief note printed on the cover sheet (optional)...',
                )}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-[#0f2942] focus:outline-none"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={showToc}
                onChange={(e) =>
                  onUpdateSection(section.id, { includeChapterToc: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0f2942]"
              />
              <span>
                {t(
                  'Автоматически перечислить на титульном листе следующие за главой материалы (',
                  'Automatically list the sections following this chapter on the cover sheet (',
                )}
                <span className="font-mono font-semibold tabular-nums">{chapterChildCount}</span>)
              </span>
            </label>
          </div>
        </div>
      </article>
    );
  }

  const isPii = isSectionMarkedPii(section);
  const isAutoPii = isSectionAutoDetectedPii(section);
  const piiRedaction = getSectionPublicRedactionState(section);
  const isHiddenByPublic = isSectionHiddenByAudience(section, buildAudience);

  const handleCopyPath = async (srcId: number, textToCopy: string) => {
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedPathSrcId(srcId);
      setTimeout(() => {
        setCopiedPathSrcId((prev) => (prev === srcId ? null : prev));
      }, 1600);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  return (
    <article
      id={`sec-card-${section.id}`}
      data-testid={`section-card-${index}`}
      data-selected={isSelected ? 'true' : 'false'}
      data-excluded={isExcluded ? 'true' : 'false'}
      data-pii={isPii ? 'true' : 'false'}
      data-pii-redacted={isHiddenByPublic ? 'true' : 'false'}
      data-collapsed={isCollapsed ? 'true' : 'false'}
      data-file-drag-over={isFileDragOver ? 'true' : 'false'}
      onClick={() => onSelectSection(section.id)}
      onDragEnter={handleFileDragEnter}
      onDragOver={handleFileDragOver}
      onDragLeave={handleFileDragLeave}
      onDrop={(e) => void handleFileDrop(e)}
      className={`relative rounded-lg border transition-all ${
        isFileDragOver
          ? 'border-sky-500 bg-sky-50/25 ring-2 ring-sky-400/50 shadow-sm'
          : isExcluded
            ? isSelected
              ? 'excluded-surface border-dashed border-[#0f2942]/70 ring-2 ring-[#0f2942]/15'
              : 'excluded-surface border-dashed border-slate-400/80'
            : isHiddenByPublic
              ? isSelected
                ? 'border-dashed border-amber-500 bg-amber-50/45 ring-2 ring-amber-400/35'
                : 'border-dashed border-amber-400/90 bg-amber-50/30'
              : isSelected
                ? 'border-[#0f2942] bg-white ring-2 ring-[#0f2942]/20 shadow-sm'
                : 'border-slate-200 bg-white'
      } ${isHighlighted ? 'moved-highlight' : ''}`}
    >
      {/* Section Header — Row 1: Full-width Title, Row 2: Quiet Metadata + Actions */}
      <div className={`space-y-2.5 px-4 py-3 ${isCollapsed ? '' : 'border-b border-slate-200'}`}>
        {/* Row 1: Collapse + Toggle + Full-width section title */}
        <div className="flex w-full items-center gap-2">
          {onToggleCollapse && (
            <button
              type="button"
              data-testid={`section-collapse-toggle-${index}`}
              aria-expanded={!isCollapsed}
              aria-label={
                isCollapsed
                  ? t(
                      `Развернуть содержимое раздела ${index + 1}`,
                      `Expand section ${index + 1} details`,
                    )
                  : t(
                      `Свернуть содержимое раздела ${index + 1}`,
                      `Collapse section ${index + 1} details`,
                    )
              }
              title={
                isCollapsed
                  ? t('Развернуть файлы и настройки раздела', 'Expand section files and settings')
                  : t('Свернуть карточку раздела (оставить только заголовок)', 'Collapse section card to compact header')
              }
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse(section.id);
              }}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-transparent text-slate-500 transition-colors hover:border-slate-200 hover:bg-slate-100 hover:text-slate-900"
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
          {renderExcludeSwitch({
            excluded: isExcluded,
            onToggle: (nextExcluded) =>
              onUpdateSection(section.id, { excluded: nextExcluded || undefined }),
            ariaLabel: isExcluded
              ? t(
                  `Включить раздел ${index + 1} в компиляцию PDF`,
                  `Include section ${index + 1} in PDF compilation`,
                )
              : t(
                  `Исключить раздел ${index + 1} из компиляции PDF`,
                  `Exclude section ${index + 1} from PDF compilation`,
                ),
            title: isExcluded
              ? t(
                  'Раздел исключён из компиляции PDF. Нажмите, чтобы снова включить его.',
                  'Section excluded from PDF build. Click to include it again.',
                )
              : t(
                  'Включён в PDF. Нажмите, чтобы временно исключить весь раздел без удаления.',
                  'Included in PDF. Click to temporarily exclude this entire section without deleting it.',
                ),
            testId: `section-toggle-${index}`,
          })}
          <span className="shrink-0 font-mono text-xs font-semibold text-slate-500 tabular-nums">
            {String(index + 1).padStart(2, '0')}.
          </span>
          <label htmlFor={`sec-title-${section.id}`} className="sr-only">
            {t(`Название раздела ${index + 1}`, `Section ${index + 1} title`)}
          </label>
          <input
            id={`sec-title-${section.id}`}
            data-testid={`section-title-input-${index}`}
            type="text"
            value={section.title}
            onChange={(e) => onUpdateSection(section.id, { title: e.target.value })}
            placeholder={t(
              'Название раздела или приложения...',
              'Section or appendix title...',
            )}
            className={`w-full min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold focus:border-[#0f2942] focus:outline-none ${
              isExcluded
                ? 'bg-slate-100/80 text-slate-500 line-through'
                : isHiddenByPublic
                  ? 'bg-amber-50/70 text-amber-950/80'
                  : 'bg-white text-slate-900'
            }`}
          />
        </div>

        {/* Row 2: Quiet metadata on the left + section toolbar on the right */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:pl-11">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            {isExcluded && (
              <>
                <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                  {t('Исключён из PDF', 'Excluded from PDF')}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            {!isExcluded && piiRedaction.state === 'visually_redacted' && (
              <>
                <span
                  data-testid={`section-public-visual-redacted-badge-${index}`}
                  title={t(
                    'На все активные файлы нанесена визуальная замазка — в публичном PDF вместо листа-заглушки ФЗ-152 выведутся реальные страницы с необратимо вжжёнными чёрными блоками.',
                    'Every active file carries visual redaction boxes — Public builds will render these burned-in redacted pages instead of the 1-page legal notice.',
                  )}
                  className="inline-flex items-center gap-1 rounded border border-emerald-400 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900"
                >
                  <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-700" aria-hidden="true" />
                  {t(
                    `Публичный PDF: скан с замазкой (${piiRedaction.totalBoxes})`,
                    `Public PDF: redacted scan (${piiRedaction.totalBoxes})`,
                  )}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            {!isExcluded && piiRedaction.state === 'partial_redactions' && (
              <>
                <span
                  data-testid={`section-public-partial-redacted-badge-${index}`}
                  title={t(
                    'Замазка нанесена не на все активные файлы раздела. Для защиты по ФЗ-152 в публичном PDF пока будет вставлена заглушка — нанесите хотя бы 1 блок на каждый активный файл, чтобы вывести замазанные сканы.',
                    'Only some active files in this section have redaction boxes. To prevent PII leaks, Public builds still use a notice page until every active file is redacted.',
                  )}
                  className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-100/90 px-1.5 py-0.5 text-[11px] font-semibold text-amber-950"
                >
                  <ShieldCheck className="h-3 w-3 shrink-0 text-amber-700" aria-hidden="true" />
                  {t(
                    `Замазано ${piiRedaction.redactedSourceCount}/${piiRedaction.activeCount} — пока заглушка ФЗ-152`,
                    `Redacted ${piiRedaction.redactedSourceCount}/${piiRedaction.activeCount} — notice page active`,
                  )}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            {!isExcluded && isHiddenByPublic && piiRedaction.state === 'placeholder' && (
              <>
                <span
                  data-testid={`section-public-hidden-badge-${index}`}
                  title={t(
                    'Безопасный режим по умолчанию: в публичном PDF раздел заменяется на лист-заглушку ФЗ-152. Хотите показать сам скан с зачернёнными ФИО? Нажмите «Замазка ПДн» на файлах ниже.',
                    'Safe default: replaced by a 1-page legal notice in Public PDF. Want to show the scan itself with blacked-out names? Click "Redact PII" on the files below.',
                  )}
                  className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-100/90 px-1.5 py-0.5 text-[11px] font-semibold text-amber-950"
                >
                  <ShieldCheck className="h-3 w-3 shrink-0 text-amber-700" aria-hidden="true" />
                  {t('Публичный PDF: лист-заглушка ФЗ-152', 'Public PDF: PII notice page')}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <button
              type="button"
              data-testid={`section-pii-toggle-${index}`}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateSection(section.id, { containsPii: !isPii });
              }}
              title={
                isPii
                  ? isAutoPii
                    ? t(
                        'Автоматически помечен как содержащий ПДн (подписной лист). По умолчанию в «Публичной (без ПДн)» заменяется на лист-заглушку ФЗ-152, либо выводится с вжжённой «Замазкой ПДн», если замазаны все файлы. Нажмите, чтобы снять метку ПДн.',
                        'Auto-detected as PII (signature sheet). Replaced by a 1-page legal notice in Public builds by default, or rendered with burned-in "Redact PII" boxes once all active files are redacted. Click to clear PII flag.',
                      )
                    : t(
                        'Помечен как содержащий ПДн (только для ведомства). По умолчанию заменяется на лист-заглушку ФЗ-152, либо выводится с вжжённой «Замазкой ПДн», если замазаны все файлы. Нажмите, чтобы снять метку.',
                        'Marked as containing PII (official-only). Replaced by a 1-page legal notice in Public builds by default, or rendered with burned-in "Redact PII" boxes once all active files are redacted. Click to clear flag.',
                      )
                  : t(
                      'Пометить раздел как содержащий персональные данные (ПДн), чтобы автоматически скрывать его при публичной сборке для группы поддержки.',
                      'Mark section as containing Personal Data (PII) so it is automatically redacted in Public / Supporters builds.',
                    )
              }
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                isPii
                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  : 'border-slate-200 bg-white text-slate-500 hover:border-amber-300 hover:bg-amber-50/50 hover:text-amber-900'
              }`}
            >
              <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
              {isPii
                ? isAutoPii
                  ? t('ПДн (авто)', 'PII (auto)')
                  : t('ПДн · ведомству', 'PII · official only')
                : t('Пометить ПДн', 'Mark PII')}
            </button>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {excludedSourcesCount > 0
                ? t(
                    `Элементов: ${includedSourcesCount}/${section.sources.length}`,
                    `Items: ${includedSourcesCount}/${section.sources.length}`,
                  )
                : t(`Элементов: ${section.sources.length}`, `Items: ${section.sources.length}`)}
            </span>
            {!isExcluded && section.lastSectionKB !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-medium text-emerald-700 tabular-nums">
                  {section.lastSectionKB} {t('КБ в PDF', 'KB in PDF')}
                </span>
              </>
            )}
            {webDocsCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-700 tabular-nums">
                  {t(`Веб-документов: ${webDocsCount}`, `Web docs: ${webDocsCount}`)}
                </span>
              </>
            )}
            {missingCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-amber-700 tabular-nums">
                  {t(`Не прикреплено: ${missingCount}`, `Unattached: ${missingCount}`)}
                </span>
              </>
            )}
            {sectionRisks.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  data-testid={`section-privacy-badge-${index}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenPrivacyView?.();
                  }}
                  title={[
                    t(
                      'Предупреждение ФЗ-152 (только для публичной публикации в GitHub/GitVerse; для отправки в госорганы подписные листы нужны):',
                      'Privacy notice (for public Open Source / GitHub sharing only; normal for official submission):',
                    ),
                    ...sectionRisks.map((r) => `• ${r.message}`),
                  ].join('\n')}
                  className="inline-flex items-center gap-1 rounded border border-amber-300/80 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 transition-colors hover:bg-amber-100"
                >
                  <AlertTriangle className="h-3 w-3 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>
                    {t(
                      'ПДн / ФЗ-152 (не для GitHub)',
                      'PII notice (do not publish raw)',
                    )}
                  </span>
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {uiFeatures.showAdvancedSectionControls && (
              <label
                className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-600"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="sr-only">
                  {t(`Ориентация страниц раздела ${index + 1}`, `Page orientation for section ${index + 1}`)}
                </span>
                <select
                  id={`sec-orient-${section.id}`}
                  data-testid={`section-orientation-select-${index}`}
                  aria-label={t(
                    `Ориентация страниц раздела ${index + 1}`,
                    `Page orientation for section ${index + 1}`,
                  )}
                  title={t(
                    'Ориентация листов А4 в PDF: «Авто» сохраняет ориентацию исходника (например, альбомную для широких HTML-таблиц и сканов)',
                    'A4 page orientation in PDF: "Auto" preserves the source orientation (e.g. landscape for wide HTML tables and scans)',
                  )}
                  value={orientationSetting}
                  onChange={(e) =>
                    onUpdateSection(section.id, {
                      pageOrientation: e.target.value as PageOrientationSetting,
                    })
                  }
                  className={`rounded-md border px-2 py-1 text-xs font-medium focus:border-[#0f2942] focus:outline-none ${
                    orientationSetting !== 'auto'
                      ? 'border-sky-300 bg-sky-50 text-sky-900'
                      : detectedOrientation === 'landscape'
                        ? 'border-indigo-200 bg-indigo-50/70 text-indigo-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <option value="auto">
                    {t(`Авто (${detectedOrientationLabel})`, `Auto (${detectedOrientationLabel})`)}
                  </option>
                  <option value="portrait">{t('Книжная (A4)', 'Portrait (A4)')}</option>
                  <option value="landscape">{t('Альбомная (A4)', 'Landscape (A4)')}</option>
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={() => onAddFiles(section.id)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              {t('Файлы', 'Files')}
            </button>
            {onPasteClipboard && (
              <button
                type="button"
                data-testid={`section-paste-btn-${index}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onPasteClipboard(section.id);
                }}
                title={t(
                  'Вставить документ из буфера обмена (Google Документы / Word) в этот раздел без скачивания',
                  'Paste formatted document from clipboard (Google Docs / Word) into this section without downloads',
                )}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-300 bg-emerald-50/70 px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100/70"
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {t('Из буфера', 'Paste')}
              </button>
            )}
            {uiFeatures.showAdvancedSectionControls && (
              <button
                type="button"
                onClick={() => onAddWebDoc(section.id)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Globe className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                {t('Google Док / Веб', 'Google Doc / Web')}
              </button>
            )}
            <button
              type="button"
              onClick={() => onAddInlineText(section.id)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              {t('Текст', 'Text')}
            </button>
            {uiFeatures.showAdvancedSectionControls && (
              <>
                <button
                  type="button"
                  data-testid={`section-dossier-toggle-${index}`}
                  onClick={() => setShowDossierPanel((prev) => !prev)}
                  aria-expanded={showDossierPanel}
                  title={t(
                    'Добавить компактную рамку-титул сверху 1-й страницы (например, «Документально-аналитическое досье к обращению» по ч. 2 ст. 7 ФЗ № 59-ФЗ)',
                    'Add a compact legal dossier header frame at the top of page 1 (above the opening heading)',
                  )}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    hasBannerNote || showDossierPanel
                      ? 'border-[#0f2942]/45 bg-sky-50 text-[#0f2942]'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Досье', 'Dossier')}</span>
                  {hasBannerNote && (
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full bg-[#0f2942]"
                      aria-hidden="true"
                    />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!section.showCloudPanel) {
                      onUpdateSection(section.id, { showCloudPanel: true });
                      setMirrorsExpanded(true);
                    } else {
                      setMirrorsExpanded((v) => !v);
                    }
                  }}
                  aria-expanded={section.showCloudPanel && mirrorsExpanded}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    section.showCloudPanel && mirrorsExpanded
                      ? 'border-sky-300 bg-sky-50 text-sky-900'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(`Зеркала (${activeLinksCount})`, `Mirrors (${activeLinksCount})`)}
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadSection(index)}
                  aria-label={t(`Скачать PDF раздела ${index + 1}`, `Download PDF of section ${index + 1}`)}
                  title={t(
                    'Скомпилировать и скачать отдельно только этот раздел',
                    'Compile and download this section as a standalone PDF',
                  )}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            )}

            <div
              className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5"
              role="group"
              aria-label={t(`Порядок раздела ${index + 1}`, `Order of section ${index + 1}`)}
            >
              <button
                type="button"
                onClick={() => onMoveSection(index, 'top')}
                disabled={index === 0}
                aria-label={t(
                  `Переместить раздел ${index + 1} в начало`,
                  `Move section ${index + 1} to top`,
                )}
                className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-35"
              >
                <ChevronsUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onMoveSection(index, 'up')}
                disabled={index === 0}
                aria-label={t(`Переместить раздел ${index + 1} выше`, `Move section ${index + 1} up`)}
                className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-35"
              >
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onMoveSection(index, 'down')}
                disabled={index === totalSections - 1}
                aria-label={t(
                  `Переместить раздел ${index + 1} ниже`,
                  `Move section ${index + 1} down`,
                )}
                className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-35"
              >
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onMoveSection(index, 'bottom')}
                disabled={index === totalSections - 1}
                aria-label={t(
                  `Переместить раздел ${index + 1} в конец`,
                  `Move section ${index + 1} to bottom`,
                )}
                className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-35"
              >
                <ChevronsDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveSection(index);
              }}
              aria-label={t(
                `Удалить раздел ${section.title || index + 1}`,
                `Remove section ${section.title || index + 1}`,
              )}
              className="rounded-md p-1 text-slate-500 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Section Body */}
      {!isCollapsed && (
        <>
      {/* Page-1 Dossier / Legal Header Frame Panel */}
      {uiFeatures.showAdvancedSectionControls && showDossierPanel && (
        <SectionDossierPanel
          section={section}
          index={index}
          hasBannerNote={hasBannerNote}
          copiedDossier={copiedDossier}
          onUpdateSection={onUpdateSection}
          onAutoFillDossierNote={handleAutoFillDossierNote}
          onCopyDossierNote={() => void handleCopyDossierNote()}
        />
      )}

      {/* Inline guidance when whole section is marked PII without visual redactions */}
      {!isExcluded && isPii && piiRedaction.state === 'placeholder' && (
        <div
          data-testid={`section-pii-placeholder-hint-${index}`}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/75 px-4 py-2 text-[11px] text-amber-950"
        >
          <span className="min-w-0 flex-1 leading-snug">
            {t(
              'Раздел целиком помечен как ПДн: в «Публичной (без ПДн)» сборке он заменится на 1 лист-заглушку ФЗ-152. Чтобы оставить текст и скрыть только отдельные строки (домашний адрес, email), снимите метку «ПДн» и используйте «Замазка ПДн» или «Скрыть строки ПДн».',
              'The whole section is marked PII: Public (No PII) builds will replace it with a 1-page notice. To keep the text and hide only 1–2 lines (home address, email), unmark PII on this section and use "Redact PII" or "Mask PII strings".',
            )}
          </span>
          {onFocusPiiMaskInput && (
            <button
              type="button"
              data-testid={`section-unmark-and-mask-btn-${index}`}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateSection(section.id, { containsPii: false });
                onFocusPiiMaskInput();
              }}
              className="shrink-0 rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-950 transition-colors hover:bg-amber-100"
            >
              {t('Снять метку и скрыть строки', 'Unmark & mask strings')}
            </button>
          )}
        </div>
      )}

      {/* Sources List (Hairline dividers, no nested cards) */}
      <div className={`divide-y divide-slate-100 px-4 transition-opacity ${isExcluded ? 'opacity-65' : ''}`}>
        {section.sources.length === 0 ? (
          <div className="py-3.5">
            <button
              type="button"
              data-testid={`section-dropzone-${index}`}
              onClick={(e) => {
                e.stopPropagation();
                onAddFiles(section.id);
              }}
              className={`flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed px-3 py-4 text-center text-xs transition-colors ${
                isFileDragOver
                  ? 'border-sky-500 bg-sky-50 font-medium text-sky-900'
                  : 'border-slate-300 bg-slate-50/50 text-slate-600 hover:border-[#0f2942]/50 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Upload
                className={`h-4 w-4 ${isFileDragOver ? 'text-sky-700' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span>
                {isFileDragOver
                  ? t(
                      'Отпустите, чтобы добавить файлы в этот раздел',
                      'Drop to add files to this section',
                    )
                  : t(
                      'Перетащите файлы или папки сюда — или нажмите, чтобы выбрать с диска',
                      'Drop files or folders here — or click to browse local files',
                    )}
              </span>
              <span className="text-[11px] text-slate-400">
                {t(
                  'Также можно добавить Google Документ / веб-ссылку или текстовый блок кнопками выше',
                  'You can also add a Google Doc / web URL or inline text block using the buttons above',
                )}
              </span>
            </button>
          </div>
        ) : (
          section.sources.map((src, srcIdx) => {
            const srcExcluded = isSourceExcluded(src);
            const srcLabel =
              src.kind === 'inline_text'
                ? src.inlineHeading.trim() || t('Встроенный текст', 'Inline text')
                : src.fileName || src.sourceUrl || t(`элемент ${srcIdx + 1}`, `item ${srcIdx + 1}`);
            const srcToggleEl = renderExcludeSwitch({
              excluded: srcExcluded,
              onToggle: (nextExcluded) =>
                onUpdateSource(section.id, src.id, { excluded: nextExcluded || undefined }),
              ariaLabel: srcExcluded
                ? t(
                    `Включить элемент «${srcLabel}» в компиляцию PDF`,
                    `Include item "${srcLabel}" in PDF compilation`,
                  )
                : t(
                    `Исключить элемент «${srcLabel}» из компиляции PDF`,
                    `Exclude item "${srcLabel}" from PDF compilation`,
                  ),
              title: srcExcluded
                ? t(
                    'Элемент исключён из компиляции PDF. Нажмите, чтобы снова включить.',
                    'Item excluded from PDF compilation. Click to include again.',
                  )
                : t(
                    'Включён в PDF. Нажмите, чтобы временно исключить этот элемент без удаления.',
                    'Included in PDF. Click to temporarily exclude this item without deleting it.',
                  ),
              testId: `source-toggle-${src.id}`,
              size: 'sm',
            });
            const renderMaskPhrasesShortcutBtn = (targetSrcId: number) => {
              if (!onFocusPiiMaskInput) return null;
              return (
                <button
                  type="button"
                  data-testid={`source-text-mask-btn-${targetSrcId}`}
                  onClick={() => onFocusPiiMaskInput()}
                  title={t(
                    'Настроить список личных строк (домашний адрес, email, телефон) для автоматического сокрытия в публичной сборке (_PUBLIC_NO_PII.pdf) без потери векторного текста',
                    'Configure personal strings (home address, email, phone) to mask automatically in Public (_PUBLIC_NO_PII.pdf) builds while preserving selectable vector text',
                  )}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                    piiMaskPhrasesCount > 0
                      ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {piiMaskPhrasesCount > 0
                      ? t(
                          `Строки ПДн (${piiMaskPhrasesCount})`,
                          `PII strings (${piiMaskPhrasesCount})`,
                        )
                      : t('Скрыть строки ПДн', 'Mask PII strings')}
                  </span>
                </button>
              );
            };
            const outlineTitleEditorEl =
              section.sources.length >= 2 && src.kind !== 'inline_text'
                ? (() => {
                    const autoDefault =
                      humanizeFileNameForOutline(src.fileName) || src.fileName;
                    const hasCustom = Boolean(src.outlineTitle && src.outlineTitle.trim());
                    return (
                      <div className="mt-1 flex items-center gap-1.5 pl-4">
                        <Bookmark
                          className={`h-3 w-3 shrink-0 ${
                            hasCustom ? 'text-[#0f2942]' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <label
                          htmlFor={`src-outline-${src.id}`}
                          className="shrink-0 text-[11px] font-medium text-slate-500"
                        >
                          {t('Подзаголовок в PDF:', 'PDF bookmark:')}
                        </label>
                        <input
                          id={`src-outline-${src.id}`}
                          data-testid={`src-outline-title-${src.id}`}
                          type="text"
                          value={src.outlineTitle ?? ''}
                          onChange={(e) =>
                            onUpdateSource(section.id, src.id, {
                              outlineTitle: e.target.value,
                            })
                          }
                          placeholder={autoDefault}
                          title={t(
                            'Подзаголовок этого файла в меню закладок PDF и панели «Разделы». Имя файла на диске не меняется (автопривязка сохраняется).',
                            'Subtitle shown for this file in PDF bookmarks and the Sections sidebar. Disk filename stays unchanged (folder auto-relink stays intact).',
                          )}
                          className={`min-w-0 flex-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors focus:border-[#0f2942] focus:bg-white focus:text-slate-900 focus:outline-none ${
                            hasCustom
                              ? 'border-slate-300 bg-white font-medium text-[#0f2942]'
                              : 'border-slate-200/80 bg-slate-50/70 text-slate-700 placeholder:text-slate-500 hover:border-slate-300 hover:bg-white'
                          }`}
                        />
                        {hasCustom ? (
                          <button
                            type="button"
                            data-testid={`reset-src-outline-title-${src.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateSource(section.id, src.id, { outlineTitle: undefined });
                            }}
                            title={t(
                              `Сбросить к автозаголовку («${autoDefault}»)`,
                              `Reset to auto-cleaned title ("${autoDefault}")`,
                            )}
                            aria-label={t(
                              'Сбросить подзаголовок в PDF к автозаголовку',
                              'Reset PDF bookmark title to auto-cleaned default',
                            )}
                            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-800"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          </button>
                        ) : (
                          autoDefault && (
                            <button
                              type="button"
                              data-testid={`prefill-src-outline-title-${src.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateSource(section.id, src.id, { outlineTitle: autoDefault });
                                const el = document.getElementById(
                                  `src-outline-${src.id}`,
                                ) as HTMLInputElement | null;
                                if (el) {
                                  requestAnimationFrame(() => {
                                    el.focus();
                                    el.setSelectionRange(el.value.length, el.value.length);
                                  });
                                }
                              }}
                              title={t(
                                'Подставить автозаголовок в поле для быстрой правки',
                                'Prefill auto-cleaned title for quick editing',
                              )}
                              aria-label={t(
                                'Подставить автозаголовок для правки',
                                'Prefill auto-cleaned bookmark title for editing',
                              )}
                              className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-800"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )
                        )}
                      </div>
                    );
                  })()
                : null;

            if (src.kind === 'missing_file') {
              return (
                <div
                  key={src.id}
                  id={`src-row-${src.id}`}
                  data-excluded={srcExcluded ? 'true' : 'false'}
                  className={`flex flex-wrap items-center justify-between gap-3 py-3 text-xs ${
                    srcExcluded ? 'excluded-row-surface -mx-2 rounded px-2' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="mt-0.5">{srcToggleEl}</div>
                    <FileWarning
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        srcExcluded ? 'text-slate-400' : 'text-amber-600'
                      }`}
                      aria-hidden="true"
                    />
                    <div className={`min-w-0 ${srcExcluded ? 'opacity-65' : ''}`}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-slate-400">{srcIdx + 1}.</span>
                        <span
                          className={`font-semibold ${
                            srcExcluded ? 'text-slate-500 line-through' : 'text-slate-900'
                          }`}
                        >
                          {src.fileName}
                        </span>
                        {srcExcluded && (
                          <span className="rounded border border-slate-300 bg-slate-100 px-1 py-0 text-[10px] font-medium text-slate-600">
                            {t('Исключён', 'Excluded')}
                          </span>
                        )}
                        {src.fileSizeKB > 0 && (
                          <span className="font-mono text-slate-500 tabular-nums">
                            · {src.fileSizeKB} {t('КБ', 'KB')}
                          </span>
                        )}
                      </div>
                      {(() => {
                        const pathInfo = resolveSourceDisplayPath(
                          src,
                          projectFolderName,
                          projectBaseDir,
                        );
                        return (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                            {pathInfo.displayPath && (
                              <span
                                data-testid={`src-display-path-${src.id}`}
                                className="inline-flex max-w-full items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                              >
                                <span
                                  className={`shrink-0 rounded px-1 py-0 text-[9px] font-sans font-semibold uppercase ${
                                    pathInfo.isAbsolute
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-200 text-slate-600'
                                  }`}
                                >
                                  {pathInfo.isAbsolute ? t('Абс.', 'Abs.') : t('Отн.', 'Rel.')}
                                </span>
                                <span className="break-all">{pathInfo.displayPath}</span>
                                <button
                                  type="button"
                                  data-testid={`copy-src-path-${src.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleCopyPath(src.id, pathInfo.displayPath);
                                  }}
                                  title={t('Скопировать путь к файлу', 'Copy file path')}
                                  aria-label={t('Скопировать путь к файлу', 'Copy file path')}
                                  className="ml-0.5 shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-800"
                                >
                                  {copiedPathSrcId === src.id ? (
                                    <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                              </span>
                            )}
                          </div>
                        );
                      })()}
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-amber-800">
                        <span>
                          {t('Ожидается исходник', 'Awaiting source file')} (
                          {src.mode === 'smart_images'
                            ? t('Умное сжатие', 'Smart compress')
                            : src.mode === 'vector'
                              ? t('Вектор', 'Vector')
                              : src.mode === 'hybrid_p1_vector'
                                ? t('Гибрид', 'Hybrid')
                                : src.mode === 'vector_text'
                                  ? t('Векторный текст', 'Vector text')
                                  : t('Сжать все', 'Compress all')}
                          {src.bwScan ? ` · ${t('1-бит Ч/Б', '1-bit B&W')}` : ''}
                          {src.pageRange ? `, ${t('стр.', 'pp.')} ${src.pageRange}` : ''})
                        </span>
                        {src.detectedOrientation === 'landscape' && (
                          <span className="font-medium text-indigo-700">
                            · {t('альбомная', 'landscape')}
                          </span>
                        )}
                        {src.detectedOrientation === 'mixed' && (
                          <span className="font-medium text-slate-500">
                            · {t('смешанная', 'mixed')}
                          </span>
                        )}
                        {src.pageOrientation && src.pageOrientation !== 'inherit' && (
                          <span className="font-medium text-sky-700">
                            ·{' '}
                            {src.pageOrientation === 'landscape'
                              ? t('ориентация: альбом.', 'orient: landscape')
                              : src.pageOrientation === 'portrait'
                                ? t('ориентация: книжн.', 'orient: portrait')
                                : t('ориентация: авто', 'orient: auto')}
                          </span>
                        )}
                        {normalizePageRotation(src.rotation) !== 0 && (
                          <span className="font-mono font-medium text-indigo-700 tabular-nums">
                            · ↻ {normalizePageRotation(src.rotation)}°
                          </span>
                        )}
                        {src.pdfDiagnostics && (
                          <span className="font-medium text-teal-700">
                            ·{' '}
                            {src.pdfDiagnostics.kind === 'vector_with_photos'
                              ? t(
                                  `вектор + ${src.pdfDiagnostics.recompressibleImageCount} фото (${src.pdfDiagnostics.imageBytesKB} КБ)`,
                                  `vector + ${src.pdfDiagnostics.recompressibleImageCount} photos (${src.pdfDiagnostics.imageBytesKB} KB)`,
                                )
                              : src.pdfDiagnostics.kind === 'scanned_image'
                                ? t(
                                    `скан без текста (${src.pdfDiagnostics.imageCount} изобр.)`,
                                    `scan, no text (${src.pdfDiagnostics.imageCount} imgs)`,
                                  )
                                : t('чистый вектор', 'pure vector')}
                          </span>
                        )}
                      </div>
                      {outlineTitleEditorEl}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onAttachMissingFile(section.id, src.id)}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Прикрепить файл', 'Attach file')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSource(index, srcIdx)}
                      aria-label={t(`Удалить слот ${src.fileName}`, `Remove slot ${src.fileName}`)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            }

            if (src.kind === 'web_doc') {
              const rawUrl = (src.sourceUrl || '').trim();
              let parsedInfo: ReturnType<typeof normalizeWebDocUrl> | null = null;
              let urlParseError = '';
              if (rawUrl) {
                try {
                  parsedInfo = normalizeWebDocUrl(rawUrl, src.webExportFormat || 'pdf', locale);
                } catch (err) {
                  urlParseError =
                    err instanceof Error ? err.message : t('Некорректная ссылка', 'Invalid URL');
                }
              }

              const isResolvedPdf =
                src.webResolvedKind === 'pdf' ||
                (src.webFetchStatus !== 'loaded' &&
                  parsedInfo?.supportsFormatSwitch &&
                  (src.webExportFormat || 'pdf') === 'pdf');

              return (
                <div
                  key={src.id}
                  id={`src-row-${src.id}`}
                  data-excluded={srcExcluded ? 'true' : 'false'}
                  className={`py-3 text-xs ${
                    srcExcluded ? 'excluded-row-surface -mx-2 rounded px-2' : ''
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-medium text-slate-800">
                      {srcToggleEl}
                      <span className="font-mono text-slate-400 tabular-nums">{srcIdx + 1}.</span>
                      <Globe
                        className={`h-3.5 w-3.5 ${srcExcluded ? 'text-slate-400' : 'text-sky-700'}`}
                        aria-hidden="true"
                      />
                      <span className={srcExcluded ? 'text-slate-500 line-through' : ''}>
                        {parsedInfo
                          ? parsedInfo.providerLabel
                          : t('Google Документ / Веб-источник', 'Google Doc / Web Source')}
                      </span>
                      {srcExcluded ? (
                        <span className="rounded border border-slate-300 bg-slate-100 px-1 py-0 text-[10px] font-medium text-slate-600">
                          {t('Исключён', 'Excluded')}
                        </span>
                      ) : (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500">
                            {t('текст сохраняется в PDF как текст', 'text stays selectable in PDF')}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex items-center rounded border border-slate-200 bg-slate-50 p-0.5">
                        <button
                          type="button"
                          onClick={() => onMoveSource(index, srcIdx, 'up')}
                          disabled={srcIdx === 0}
                          aria-label={t('Поднять веб-документ', 'Move web document up')}
                          className="rounded p-0.5 text-slate-600 hover:bg-white disabled:opacity-35"
                        >
                          <ArrowUp className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveSource(index, srcIdx, 'down')}
                          disabled={srcIdx === section.sources.length - 1}
                          aria-label={t('Опустить веб-документ', 'Move web document down')}
                          className="rounded p-0.5 text-slate-600 hover:bg-white disabled:opacity-35"
                        >
                          <ArrowDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                      {section.sources.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onExtractSource(index, srcIdx)}
                          title={t('Вынести в отдельный раздел', 'Extract into separate section')}
                          aria-label={t(
                            'Вынести веб-документ в отдельный раздел',
                            'Extract web document into separate section',
                          )}
                          className="rounded p-1 text-slate-400 hover:bg-sky-50 hover:text-sky-800"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveSource(index, srcIdx)}
                        aria-label={t('Удалить веб-документ', 'Remove web document')}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* URL + Fetch button row */}
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor={`web-url-${src.id}`} className="sr-only">
                      {t(
                        'Ссылка на Google Документ или веб-документ',
                        'Google Doc or public web document URL',
                      )}
                    </label>
                    <input
                      id={`web-url-${src.id}`}
                      data-testid={`web-doc-url-input-${src.id}`}
                      type="url"
                      value={src.sourceUrl || ''}
                      onChange={(e) =>
                        onUpdateSource(section.id, src.id, {
                          sourceUrl: e.target.value,
                          webFetchStatus: 'idle',
                          webError: '',
                        })
                      }
                      placeholder={t(
                        'https://docs.google.com/document/d/... или любая публичная ссылка на PDF / HTML / TXT / MD',
                        'https://docs.google.com/document/d/... or any public PDF / HTML / TXT / MD URL',
                      )}
                      className="min-w-[240px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-[#0f2942] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onFetchWebDocNow(section.id, src.id)}
                      disabled={!rawUrl || Boolean(urlParseError) || src.webFetchStatus === 'loading'}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45"
                    >
                      {src.webFetchStatus === 'loading' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                      )}
                      {t('Проверить и загрузить', 'Verify & fetch')}
                    </button>
                  </div>

                  {/* Options row for format / pageRange / mode */}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-slate-600">
                    <div className="flex flex-wrap items-center gap-2">
                      {parsedInfo?.supportsFormatSwitch && (
                        <label className="inline-flex items-center gap-1.5">
                          <span>{t('Экспорт:', 'Export:')}</span>
                          <select
                            data-testid={`web-doc-format-${src.id}`}
                            value={src.webExportFormat || 'pdf'}
                            onChange={(e) => {
                              const nextFmt = e.target.value as WebExportFormat;
                              const isTextLike = nextFmt === 'txt' || nextFmt === 'html';
                              onUpdateSource(section.id, src.id, {
                                webExportFormat: nextFmt,
                                mode: isTextLike ? 'vector_text' : 'vector',
                                fileType: isTextLike ? 'text' : 'pdf',
                                webFetchStatus: 'idle',
                                webError: '',
                              });
                            }}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                          >
                            <option value="pdf">
                              {t('Векторный PDF (точная вёрстка)', 'Vector PDF (exact layout)')}
                            </option>
                            {parsedInfo.supportedExportFormats.includes('html') && (
                              <option value="html">
                                {t(
                                  'Компактный вектор HTML (таблицы, мин. вес)',
                                  'Compact vector HTML (tables, min size)',
                                )}
                              </option>
                            )}
                            <option value="txt">
                              {t('Чистый векторный текст (.txt)', 'Plain vector text (.txt)')}
                            </option>
                          </select>
                        </label>
                      )}

                      {isResolvedPdf && (
                        <>
                          <label className="inline-flex items-center gap-1.5">
                            <span>{t('Стр.:', 'Pages:')}</span>
                            <input
                              type="text"
                              value={src.pageRange}
                              onChange={(e) =>
                                onUpdateSource(section.id, src.id, { pageRange: e.target.value })
                              }
                              placeholder={t('Все (1-4)', 'All (1-4)')}
                              className="w-20 rounded border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                            />
                          </label>
                          <label className="sr-only" htmlFor={`web-mode-${src.id}`}>
                            {t('Режим обработки веб-PDF', 'Web PDF processing mode')}
                          </label>
                          <select
                            id={`web-mode-${src.id}`}
                            data-testid={`web-mode-select-${src.id}`}
                            value={src.mode}
                            onChange={(e) =>
                              onUpdateSource(section.id, src.id, {
                                mode: e.target.value as ProcessingMode,
                                modeUserModified: true,
                              })
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                          >
                            <option value="vector">
                              {t('Вектор (текст как текст)', 'Vector (preserve text)')}
                            </option>
                            <option value="smart_images">
                              {t(
                                'Умное сжатие (текст вектор + фото JPEG)',
                                'Smart compress (vector text + JPEG photos)',
                              )}
                            </option>
                            <option value="hybrid_p1_vector">
                              {t(
                                'Гибрид: Стр. 1 вектор + 2..N сжать',
                                'Hybrid: Page 1 vector + compress 2..N',
                              )}
                            </option>
                            <option value="compress_all">
                              {t('Сжать страницы в JPEG', 'Compress pages to JPEG')}
                            </option>
                          </select>
                          <label
                            className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700"
                            title={t(
                              '1-битное ч/б сжатие без JPEG-артефактов (адаптивный порог с сохранением синих печатей и подписей; в 2–5 раз компактнее для сканов)',
                              '1-bit B&W Flate compression without JPEG halos (adaptive threshold preserving blue stamps & signatures; 2-5x smaller for scans)',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={src.bwScan}
                              onChange={(e) =>
                                onUpdateSource(section.id, src.id, {
                                  bwScan: e.target.checked,
                                  bwScanUserModified: true,
                                })
                              }
                              className="rounded border-slate-300 text-[#0f2942]"
                            />
                            <span>{t('Ч/Б скан (1-бит)', 'B&W scan (1-bit)')}</span>
                          </label>
                        </>
                      )}

                      {isResolvedPdf && onOpenRedaction && (() => {
                        const redCounts = countRedactionsByScope(src.redactions);
                        const hasAllBuilds = redCounts.allBuilds > 0;
                        const canOpenWebRedact = Boolean(rawUrl) && src.webFetchStatus !== 'loading';
                        return (
                          <button
                            type="button"
                            data-testid={`source-redact-btn-${src.id}`}
                            disabled={!canOpenWebRedact}
                            onClick={() => onOpenRedaction(section.id, src.id)}
                            title={
                              !rawUrl
                                ? t(
                                    'Сначала вставьте ссылку на Google Документ / веб-PDF',
                                    'Paste a Google Doc / web PDF URL first',
                                  )
                                : hasAllBuilds
                                  ? t(
                                      `Визуальная замазка: ${redCounts.total} блок(ов), из них ${redCounts.allBuilds} впекаются ВО ВСЕ сборки и ${redCounts.publicOnly} — только в публичную`,
                                      `Visual redaction: ${redCounts.total} box(es) — ${redCounts.allBuilds} in ALL builds and ${redCounts.publicOnly} Public-only`,
                                    )
                                  : t(
                                      'Визуальная замазка ПДн (адрес, email, ФИО) прямо на страницах веб-PDF. Если документ ещё не загружен, загрузится автоматически.',
                                      'Visual PII redaction (address, email, names) directly on web PDF pages. Automatically fetches the document if not loaded yet.',
                                    )
                            }
                            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                              hasAllBuilds
                                ? 'border-rose-400 bg-rose-50 text-rose-950 hover:bg-rose-100'
                                : redCounts.total > 0
                                  ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {hasAllBuilds
                                ? t(
                                    `Замазка (${redCounts.total} · все)`,
                                    `Redact (${redCounts.total} · all)`,
                                  )
                                : redCounts.total > 0
                                  ? t(`Замазка (${redCounts.total})`, `Redact (${redCounts.total})`)
                                  : t('Замазка ПДн', 'Redact PII')}
                            </span>
                          </button>
                        );
                      })()}

                      {renderMaskPhrasesShortcutBtn(src.id)}

                      {renderSourceOrientationAndRotation(src)}
                    </div>

                    {parsedInfo && (
                      <a
                        href={parsedInfo.fetchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-700 hover:underline"
                      >
                        {t('Прямая ссылка экспорта', 'Direct export link')}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  {/* Status / Error Feedback */}
                  {urlParseError && <p className="mt-1.5 text-red-700">{urlParseError}</p>}

                  {src.webFetchStatus === 'loaded' && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="font-medium">
                        {t('Загружен:', 'Loaded:')} {src.fileName} · {src.fileSizeKB}{' '}
                        {t('КБ', 'KB')} ·{' '}
                        {src.webResolvedKind === 'pdf'
                          ? t(
                              'векторный PDF (текст и ссылки сохраняются)',
                              'vector PDF (text and links preserved)',
                            )
                          : t(
                              'векторный кириллический текст (DejaVu Sans)',
                              'vector Unicode text (DejaVu Sans)',
                            )}
                      </span>
                      {src.pdfDiagnostics && (
                        <span
                          data-testid={`pdf-diag-${src.id}`}
                          className={`shrink-0 text-[11px] font-medium ${
                            src.pdfDiagnostics.kind === 'vector_with_photos'
                              ? 'text-teal-700'
                              : src.pdfDiagnostics.kind === 'scanned_image'
                                ? 'text-amber-700'
                                : 'text-sky-700'
                          }`}
                          title={
                            src.pdfDiagnostics.kind === 'vector_with_photos'
                              ? t(
                                  'Обнаружен выделяемый векторный текст и встроенные растровые фото — оптимально «Умное сжатие (текст вектор + фото JPEG)»',
                                  'Selectable vector text + embedded raster photos detected — "Smart compress (vector text + JPEG photos)" is optimal',
                                )
                              : src.pdfDiagnostics.kind === 'scanned_image'
                                ? t(
                                    'Текстовый слой не найден (страницы-сканы) — используйте сжатие страниц в JPEG или «Ч/Б скан (1-бит)»',
                                    'No selectable text layer found (scanned pages) — use page compression or "B&W scan (1-bit)" to reduce size',
                                  )
                                : t(
                                    'Чистый векторный PDF без тяжёлых фото — рекомендуется режим «Вектор»',
                                    'Pure vector PDF without heavy photos — "Vector" mode recommended',
                                  )
                          }
                        >
                          ·{' '}
                          {src.pdfDiagnostics.kind === 'vector_with_photos'
                            ? t(
                                `вектор + ${src.pdfDiagnostics.recompressibleImageCount} фото (${src.pdfDiagnostics.imageBytesKB} КБ)`,
                                `vector + ${src.pdfDiagnostics.recompressibleImageCount} photos (${src.pdfDiagnostics.imageBytesKB} KB)`,
                              )
                            : src.pdfDiagnostics.kind === 'scanned_image'
                              ? t(
                                  `скан без текста (${src.pdfDiagnostics.imageCount} изобр.)`,
                                  `scan, no text (${src.pdfDiagnostics.imageCount} imgs)`,
                                )
                              : t('чистый вектор', 'pure vector')}
                        </span>
                      )}
                    </div>
                  )}

                  {src.webFetchStatus === 'error' && src.webError && (
                    <div className="mt-1.5 space-y-2 rounded border border-red-200 bg-red-50 px-2.5 py-2 leading-relaxed text-red-800">
                      <p>{src.webError}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        {parsedInfo && (
                          <a
                            href={parsedInfo.fetchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`web-doc-direct-download-link-${src.id}`}
                            className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800 transition-colors"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('Скачать напрямую (PDF / HTML)', 'Download directly (PDF / HTML)')}
                          </a>
                        )}
                        {onPasteClipboard && (
                          <button
                            type="button"
                            onClick={() => onPasteClipboard(section.id)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-50 transition-colors"
                          >
                            <ClipboardPaste className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                            {t('Вставить из буфера (Ctrl+C)', 'Paste from clipboard (Ctrl+C)')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {outlineTitleEditorEl}
                </div>
              );
            }

            if (src.kind === 'file') {
              const isTextOrDocx = src.fileType === 'text' || src.fileType === 'docx';
              return (
                <div
                  key={src.id}
                  id={`src-row-${src.id}`}
                  data-excluded={srcExcluded ? 'true' : 'false'}
                  className={`flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs ${
                    srcExcluded ? 'excluded-row-surface -mx-2 rounded px-2' : ''
                  }`}
                >
                  <div className="min-w-[200px] flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      {srcToggleEl}
                      <span className="font-mono text-slate-400 tabular-nums">{srcIdx + 1}.</span>
                      <span
                        className={`truncate font-medium ${
                          srcExcluded ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                        title={src.fileName}
                      >
                        {src.fileName}
                      </span>
                      {srcExcluded && (
                        <span className="shrink-0 rounded border border-slate-300 bg-slate-100 px-1 py-0 text-[10px] font-medium text-slate-600">
                          {t('Исключён', 'Excluded')}
                        </span>
                      )}
                      <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                        · {src.fileSizeKB} {t('КБ', 'KB')}
                      </span>
                      {src.detectedOrientation === 'landscape' && (
                        <span className="shrink-0 text-[11px] font-medium text-indigo-700">
                          · {t('альбомная', 'landscape')}
                        </span>
                      )}
                      {src.detectedOrientation === 'mixed' && (
                        <span className="shrink-0 text-[11px] font-medium text-slate-500">
                          · {t('смешанная', 'mixed')}
                        </span>
                      )}
                      {src.fileType === 'pdf' && src.pdfDiagnostics && (
                        <span
                          data-testid={`pdf-diag-${src.id}`}
                          className={`shrink-0 text-[11px] font-medium ${
                            src.pdfDiagnostics.kind === 'vector_with_photos'
                              ? 'text-teal-700'
                              : src.pdfDiagnostics.kind === 'scanned_image'
                                ? 'text-amber-700'
                                : 'text-sky-700'
                          }`}
                          title={
                            src.pdfDiagnostics.kind === 'vector_with_photos'
                              ? t(
                                  'Обнаружен выделяемый векторный текст и встроенные растровые фото — оптимально «Умное сжатие (текст вектор + фото JPEG)»',
                                  'Selectable vector text + embedded raster photos detected — "Smart compress (vector text + JPEG photos)" is optimal',
                                )
                              : src.pdfDiagnostics.kind === 'scanned_image'
                                ? t(
                                    'Текстовый слой не найден (страницы-сканы) — используйте сжатие страниц в JPEG или «Ч/Б скан (1-бит)»',
                                    'No selectable text layer found (scanned pages) — use page compression or "B&W scan (1-bit)" to reduce size',
                                  )
                                : t(
                                    'Чистый векторный PDF без тяжёлых фото — рекомендуется режим «Вектор»',
                                    'Pure vector PDF without heavy photos — "Vector" mode recommended',
                                  )
                          }
                        >
                          ·{' '}
                          {src.pdfDiagnostics.kind === 'vector_with_photos'
                            ? t(
                                `вектор + ${src.pdfDiagnostics.recompressibleImageCount} фото (${src.pdfDiagnostics.imageBytesKB} КБ)`,
                                `vector + ${src.pdfDiagnostics.recompressibleImageCount} photos (${src.pdfDiagnostics.imageBytesKB} KB)`,
                              )
                            : src.pdfDiagnostics.kind === 'scanned_image'
                              ? t(
                                  `скан без текста (${src.pdfDiagnostics.imageCount} изобр.)`,
                                  `scan, no text (${src.pdfDiagnostics.imageCount} imgs)`,
                                )
                              : t('чистый вектор', 'pure vector')}
                        </span>
                      )}
                    </div>
                    {outlineTitleEditorEl}
                    {uiFeatures.showAdvancedSourceControls && (() => {
                      const pathInfo = resolveSourceDisplayPath(
                        src,
                        projectFolderName,
                        projectBaseDir,
                      );
                      const hasExpandedPrefix =
                        pathInfo.displayPath &&
                        pathInfo.displayPath !== (src.relativePath ?? src.fileName);
                      return (
                        <div className="mt-1 space-y-1 pl-4">
                          {hasExpandedPrefix && (
                            <div
                              data-testid={`src-display-path-${src.id}`}
                              className="flex items-center gap-1.5 rounded border border-slate-200/90 bg-slate-50/90 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                              title={
                                pathInfo.isAbsolute
                                  ? t(
                                      'Полный путь на диске (сформирован из базовой папки проекта; никогда не попадает в публичный PDF)',
                                      'Full disk path (resolved from project base folder; never embedded in Public PDFs)',
                                    )
                                  : t(
                                      'Путь относительно открытой папки проекта (браузеры скрывают букву диска из соображений безопасности — укажите базовый путь в настройках, чтобы видеть полный путь)',
                                      'Path relative to project folder (browsers hide OS drive paths for security — set Base Disk Path in settings to display full OS paths)',
                                    )
                              }
                            >
                              <span
                                className={`shrink-0 rounded px-1 py-0 text-[9px] font-sans font-semibold uppercase ${
                                  pathInfo.isAbsolute
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {pathInfo.isAbsolute ? t('Абс.', 'Abs.') : t('Папка', 'Folder')}
                              </span>
                              <span className="min-w-0 flex-1 break-all">
                                {pathInfo.displayPath}
                              </span>
                              <button
                                type="button"
                                data-testid={`copy-src-path-${src.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleCopyPath(src.id, pathInfo.displayPath);
                                }}
                                title={t('Скопировать полный путь', 'Copy full path')}
                                aria-label={t('Скопировать полный путь', 'Copy full path')}
                                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-800"
                              >
                                {copiedPathSrcId === src.id ? (
                                  <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          )}
                          <div className="flex items-center gap-1.5">
                            <label
                              htmlFor={`src-path-${src.id}`}
                              className="shrink-0 text-[11px] text-slate-400"
                            >
                              {hasExpandedPrefix
                                ? t('Отн.:', 'Rel.:')
                                : t('Путь:', 'Path:')}
                            </label>
                            <input
                              id={`src-path-${src.id}`}
                              type="text"
                              value={src.relativePath ?? src.fileName}
                              onChange={(e) =>
                                onUpdateSource(section.id, src.id, { relativePath: e.target.value })
                              }
                              placeholder={t(
                                'Путь к файлу (относительный или абсолютный)...',
                                'File path (relative or absolute)...',
                              )}
                              title={t(
                                'Путь к файлу (сохраняется в JSON для автопривязки из папки; браузеры отдают относительный путь — для полного пути укажите «Базовый путь папки» в настройках)',
                                'File path (saved in JSON for folder auto-relink; browsers provide relative paths — set "Base disk path" in settings to see full OS paths)',
                              )}
                              className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 font-mono text-[11px] text-slate-600 transition-colors hover:border-slate-200 hover:bg-slate-50 focus:border-slate-300 focus:bg-white focus:text-slate-900 focus:outline-none"
                            />
                            {!hasExpandedPrefix && pathInfo.displayPath && (
                              <button
                                type="button"
                                data-testid={`copy-src-path-${src.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleCopyPath(src.id, pathInfo.displayPath);
                                }}
                                title={t('Скопировать путь', 'Copy path')}
                                aria-label={t('Скопировать путь', 'Copy path')}
                                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                              >
                                {copiedPathSrcId === src.id ? (
                                  <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                    {src.scanSuggestion?.isLikelyDocumentScan &&
                      !src.bwScan &&
                      !src.bwScanUserModified &&
                      !srcExcluded && (
                        <div className="mt-1.5 pl-4">
                          <button
                            type="button"
                            data-testid={`scan-hint-bw-${src.id}`}
                            onClick={() =>
                              onUpdateSource(section.id, src.id, {
                                mode:
                                  src.fileType === 'pdf' && src.mode === 'vector'
                                    ? 'compress_all'
                                    : src.mode,
                                modeUserModified: true,
                                bwScan: true,
                                bwScanUserModified: true,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-900 transition-colors hover:bg-sky-100"
                            title={t(
                              'Адаптивный 1-бит Flate убирает серый фон бумаги и сохраняет синие печати и подписи при экономии 2–5×',
                              'Adaptive 1-bit Flate removes paper shadows while preserving blue stamps and signatures (2–5× smaller)',
                            )}
                          >
                            <span>
                              {src.scanSuggestion.hasBlueStamp
                                ? t(
                                    'Похоже на скан с синей печатью — включить 1-бит Ч/Б (~3–5× компактнее)?',
                                    'Looks like a scan with blue stamp — enable 1-bit B&W (~3–5× smaller)?',
                                  )
                                : t(
                                    'Похоже на скан документа — включить 1-бит Ч/Б (~2–5× компактнее)?',
                                    'Looks like a document scan — enable 1-bit B&W (~2–5× smaller)?',
                                  )}
                            </span>
                          </button>
                        </div>
                      )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenRedaction &&
                      (src.fileType === 'image' || src.fileType === 'pdf') && (() => {
                        const redCounts = countRedactionsByScope(src.redactions);
                        const hasAllBuilds = redCounts.allBuilds > 0;
                        return (
                          <button
                            type="button"
                            data-testid={`source-redact-btn-${src.id}`}
                            onClick={() => onOpenRedaction(section.id, src.id)}
                            title={
                              hasAllBuilds
                                ? t(
                                    `Визуальная замазка: ${redCounts.total} блок(ов), из них ${redCounts.allBuilds} впекаются ВО ВСЕ сборки (включая ведомство) и ${redCounts.publicOnly} — только в публичную`,
                                    `Visual redaction: ${redCounts.total} box(es) — ${redCounts.allBuilds} burned into ALL builds (incl. Official) and ${redCounts.publicOnly} Public-only`,
                                  )
                                : t(
                                    'Визуальная замазка (адрес, ФИО, подписи) — выберите «Только публичная» или «Все сборки (включая ведомство)» + экспорт отдельного замазанного PDF',
                                    'Visual redaction (address, names, signatures) — choose "Public only" or "All builds (incl. Official)" + standalone redacted PDF export',
                                  )
                            }
                            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                              hasAllBuilds
                                ? 'border-rose-400 bg-rose-50 text-rose-950 hover:bg-rose-100'
                                : redCounts.total > 0
                                  ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {hasAllBuilds
                                ? t(
                                    `Замазка (${redCounts.total} · все)`,
                                    `Redact (${redCounts.total} · all)`,
                                  )
                                : redCounts.total > 0
                                  ? t(`Замазка (${redCounts.total})`, `Redact (${redCounts.total})`)
                                  : t('Замазка ПДн', 'Redact PII')}
                            </span>
                          </button>
                        );
                      })()}

                    {isTextOrDocx && renderMaskPhrasesShortcutBtn(src.id)}

                    {uiFeatures.showAdvancedSourceControls && src.fileType === 'pdf' && (
                      <label className="flex items-center gap-1.5 text-slate-600">
                        <span>{t('Стр.:', 'Pages:')}</span>
                        <input
                          type="text"
                          value={src.pageRange}
                          onChange={(e) =>
                            onUpdateSource(section.id, src.id, { pageRange: e.target.value })
                          }
                          placeholder={t('Все (1-4)', 'All (1-4)')}
                          className="w-20 rounded border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                        />
                      </label>
                    )}

                    {uiFeatures.showAdvancedSourceControls && (
                      <>
                        <label className="sr-only" htmlFor={`mode-${src.id}`}>
                          {t(`Режим обработки ${src.fileName}`, `Processing mode for ${src.fileName}`)}
                        </label>
                        <select
                          id={`mode-${src.id}`}
                          data-testid={`source-mode-select-${src.id}`}
                          value={src.mode}
                          onChange={(e) =>
                            onUpdateSource(section.id, src.id, {
                              mode: e.target.value as ProcessingMode,
                              modeUserModified: true,
                            })
                          }
                          className="max-w-[285px] rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                        >
                          {isTextOrDocx && (
                            <>
                              <option value="vector_text">
                                {t(
                                  'Векторный текст (выделяемый текст)',
                                  'Vector text (selectable & searchable)',
                                )}
                              </option>
                              <option value="compress_all">
                                {t('Растрировать в JPEG', 'Rasterize to JPEG')}
                              </option>
                            </>
                          )}
                          {src.fileType === 'pdf' && (
                            <>
                              <option value="smart_images">
                                {t(
                                  'Умное сжатие (текст вектор + фото JPEG)',
                                  'Smart compress (vector text + JPEG photos)',
                                )}
                              </option>
                              <option value="vector">
                                {t(
                                  'Вектор без сжатия (текст остаётся текстом)',
                                  'Vector lossless (preserve text)',
                                )}
                              </option>
                              <option value="hybrid_p1_vector">
                                {t(
                                  'Гибрид: Стр. 1 чёткая + 2..N сжать',
                                  'Hybrid: Page 1 sharp + compress 2..N',
                                )}
                              </option>
                              <option value="compress_all">
                                {t('Сжать все страницы (сканы/фото)', 'Compress all pages (scans/photos)')}
                              </option>
                            </>
                          )}
                          {src.fileType === 'image' && (
                            <option value="compress_all">
                              {t('Сжать фото под лимит', 'Compress photo to fit budget')}
                            </option>
                          )}
                        </select>
                      </>
                    )}

                    {!isTextOrDocx && (
                      <label
                        className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700"
                        title={t(
                          '1-битное ч/б сжатие без JPEG-артефактов (адаптивный порог с сохранением синих печатей и подписей; в 2–5 раз компактнее для сканов)',
                          '1-bit B&W Flate compression without JPEG halos (adaptive threshold preserving blue stamps & signatures; 2-5x smaller for scans)',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={src.bwScan}
                          onChange={(e) =>
                            onUpdateSource(section.id, src.id, {
                              bwScan: e.target.checked,
                              bwScanUserModified: true,
                            })
                          }
                          className="rounded border-slate-300 text-[#0f2942]"
                        />
                        <span>{t('Ч/Б скан (1-бит)', 'B&W scan (1-bit)')}</span>
                      </label>
                    )}

                    {uiFeatures.showAdvancedSourceControls && renderSourceOrientationAndRotation(src)}

                    <div className="inline-flex items-center rounded border border-slate-200 bg-slate-50 p-0.5">
                      <button
                        type="button"
                        onClick={() => onMoveSource(index, srcIdx, 'up')}
                        disabled={srcIdx === 0}
                        aria-label={t(`Поднять источник ${src.fileName}`, `Move ${src.fileName} up`)}
                        className="rounded p-0.5 text-slate-600 hover:bg-white disabled:opacity-35"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveSource(index, srcIdx, 'down')}
                        disabled={srcIdx === section.sources.length - 1}
                        aria-label={t(
                          `Опустить источник ${src.fileName}`,
                          `Move ${src.fileName} down`,
                        )}
                        className="rounded p-0.5 text-slate-600 hover:bg-white disabled:opacity-35"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>

                    {uiFeatures.showAdvancedSourceControls && section.sources.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onExtractSource(index, srcIdx)}
                        title={t('Вынести в отдельный раздел', 'Extract into separate section')}
                        aria-label={t(
                          `Вынести файл ${src.fileName} в отдельный раздел`,
                          `Extract ${src.fileName} into its own section`,
                        )}
                        className="rounded p-1 text-slate-400 hover:bg-sky-50 hover:text-sky-800"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveSource(index, srcIdx)}
                      aria-label={t(`Удалить файл ${src.fileName}`, `Remove ${src.fileName}`)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            }

            // Inline text source
            return (
              <div
                key={src.id}
                id={`src-row-${src.id}`}
                data-excluded={srcExcluded ? 'true' : 'false'}
                className={`py-3 ${srcExcluded ? 'excluded-row-surface -mx-2 rounded px-2' : ''}`}
              >
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-700">
                    {srcToggleEl}
                    <span className="font-mono text-slate-400">{srcIdx + 1}.</span>
                    <span className={srcExcluded ? 'text-slate-500 line-through' : ''}>
                      {t(
                        'Встроенный текстовый блок · векторный кириллический шрифт',
                        'Inline text block · vector Unicode font (DejaVu Sans)',
                      )}
                    </span>
                    {srcExcluded && (
                      <span className="rounded border border-slate-300 bg-slate-100 px-1 py-0 text-[10px] font-medium text-slate-600">
                        {t('Исключён', 'Excluded')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {renderMaskPhrasesShortcutBtn(src.id)}
                    {uiFeatures.showAdvancedSourceControls && renderSourceOrientationAndRotation(src)}
                    <div className="inline-flex items-center rounded border border-slate-200 bg-slate-50 p-0.5">
                      <button
                        type="button"
                        onClick={() => onMoveSource(index, srcIdx, 'up')}
                        disabled={srcIdx === 0}
                        aria-label={t('Поднять текстовый блок', 'Move text block up')}
                        className="rounded p-0.5 text-slate-600 hover:bg-white disabled:opacity-35"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveSource(index, srcIdx, 'down')}
                        disabled={srcIdx === section.sources.length - 1}
                        aria-label={t('Опустить текстовый блок', 'Move text block down')}
                        className="rounded p-0.5 text-slate-600 hover:bg-white disabled:opacity-35"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                    {section.sources.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onExtractSource(index, srcIdx)}
                        title={t('Вынести в отдельный раздел', 'Extract into separate section')}
                        aria-label={t(
                          'Вынести текстовый блок в отдельный раздел',
                          'Extract text block into separate section',
                        )}
                        className="rounded p-1 text-slate-400 hover:bg-sky-50 hover:text-sky-800"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveSource(index, srcIdx)}
                      aria-label={t('Удалить текстовый блок', 'Remove text block')}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={src.inlineHeading}
                  onChange={(e) =>
                    onUpdateSource(section.id, src.id, { inlineHeading: e.target.value })
                  }
                  placeholder={t(
                    'Заголовок текстового блока (необязательно)...',
                    'Text block heading (optional)...',
                  )}
                  aria-label={t('Заголовок текстового блока', 'Text block heading')}
                  className="mb-2 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-[#0f2942] focus:outline-none"
                />
                <textarea
                  rows={4}
                  value={src.inlineText}
                  onChange={(e) =>
                    onUpdateSource(section.id, src.id, { inlineText: e.target.value })
                  }
                  placeholder={t(
                    'Вставьте или введите текст обращения / пояснения...',
                    'Paste or type appeal text or explanatory notes...',
                  )}
                  aria-label={t('Текст блока', 'Text block body')}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs leading-relaxed text-slate-800 focus:border-[#0f2942] focus:outline-none"
                />
              </div>
            );
          })
        )}
      </div>

      {/* Compact Per-Section Drop Strip (alternative to "Files" button) */}
      {section.sources.length > 0 && (
        <div className="border-t border-slate-100 px-4 py-2">
          <button
            type="button"
            data-testid={`section-dropzone-${index}`}
            onClick={(e) => {
              e.stopPropagation();
              onAddFiles(section.id);
            }}
            className={`flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed px-3 py-1.5 text-[11px] transition-colors ${
              isFileDragOver
                ? 'border-sky-500 bg-sky-50 font-semibold text-sky-900'
                : 'border-slate-200 bg-slate-50/40 text-slate-500 hover:border-[#0f2942]/45 hover:bg-slate-50 hover:text-slate-800'
            }`}
          >
            <Upload
              className={`h-3.5 w-3.5 shrink-0 ${isFileDragOver ? 'text-sky-700' : 'text-slate-400'}`}
              aria-hidden="true"
            />
            <span>
              {isFileDragOver
                ? t(
                    'Отпустите, чтобы добавить файлы в этот раздел',
                    'Drop to add files to this section',
                  )
                : t(
                    'Перетащите файлы или папки сюда, чтобы добавить в этот раздел (или нажмите для выбора)',
                    'Drop files or folders here to add to this section (or click to browse)',
                  )}
            </span>
          </button>
        </div>
      )}

      {/* Cloud Mirrors Panel (collapsed to a 1-line summary bar by default) */}
      {uiFeatures.showAdvancedSectionControls && section.showCloudPanel && (
        <SectionMirrorsPanel
          section={section}
          index={index}
          isExpanded={mirrorsExpanded}
          onToggleExpanded={() => setMirrorsExpanded((v) => !v)}
          onUpdateSection={onUpdateSection}
          onCloudLinkChange={handleCloudLinkChange}
          onRemoveCloudLink={handleRemoveCloudLink}
          onAddCloudLink={handleAddCloudLink}
        />
      )}
        </>
      )}
    </article>
  );
};
