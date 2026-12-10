/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpDown,
  ArrowUpRight,
  ArrowUpToLine,
  Bookmark,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  FileWarning,
  Globe,
  GripVertical,
  Layers,
  PanelLeftClose,
  Plus,
  Search,
  Shield,
  X,
} from 'lucide-react';
import type {
  BuildAudience,
  PrivacyRisk,
  SectionItem,
  SectionVisualCategory,
  SourceItem,
} from '../types/compiler';
import {
  MAX_NAV_WIDTH,
  MIN_NAV_WIDTH,
  clampNavWidth,
  classifySectionVisualCategory,
  getChapterChildTitles,
  getSectionCategoryLabel,
  isChapterDivider,
  isSectionExcluded,
  isSectionHiddenByAudience,
  isSectionMarkedPii,
  isSourceExcluded,
  parseAppendixOrderKey,
} from '../lib/compilerLogic';
import { humanizeFileNameForOutline } from '../lib/pdfOutlines';
import { useLocale } from '../i18n/LocaleContext';
import type { AppLocale } from '../i18n/locale';

const CATEGORY_ORDER: SectionVisualCategory[] = [
  'main_appeal',
  'appendix',
  'signature_sheet',
  'chapter_divider',
  'document',
];

const CATEGORY_STYLES: Record<
  SectionVisualCategory,
  {
    borderLeft: string;
    swatchBg: string;
    idleBg: string;
    activeChip: string;
  }
> = {
  main_appeal: {
    borderLeft: 'border-l-blue-600',
    swatchBg: 'bg-blue-600',
    idleBg: 'bg-blue-50/20 hover:bg-blue-50/55',
    activeChip: 'border-blue-300 bg-blue-50 text-blue-900',
  },
  appendix: {
    borderLeft: 'border-l-teal-600',
    swatchBg: 'bg-teal-600',
    idleBg: 'bg-white hover:bg-teal-50/40',
    activeChip: 'border-teal-300 bg-teal-50 text-teal-900',
  },
  signature_sheet: {
    borderLeft: 'border-l-amber-500',
    swatchBg: 'bg-amber-500',
    idleBg: 'bg-amber-50/25 hover:bg-amber-50/60',
    activeChip: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  chapter_divider: {
    borderLeft: 'border-l-[#0f2942]',
    swatchBg: 'bg-[#0f2942]',
    idleBg: 'bg-slate-100/80 hover:bg-slate-100',
    activeChip: 'border-slate-400 bg-slate-100 text-[#0f2942]',
  },
  document: {
    borderLeft: 'border-l-slate-300',
    swatchBg: 'bg-slate-300',
    idleBg: 'bg-white hover:bg-slate-50',
    activeChip: 'border-slate-300 bg-slate-100 text-slate-900',
  },
};

type DropPosition = 'before' | 'into' | 'after';

interface SectionNavDrawerProps {
  isOpen: boolean;
  width: number;
  sections: SectionItem[];
  activeSectionId: number | null;
  privacyRisks: PrivacyRisk[];
  buildAudience?: BuildAudience;
  showChapterDividerButton?: boolean;
  onResizeWidth: (nextWidth: number) => void;
  onResetWidth: () => void;
  onClose: () => void;
  onJumpToSection: (sectionId: number) => void;
  onJumpToAnchor: (anchorId: string) => void;
  onQuickAddSection: () => void;
  onQuickAddChapterDivider: () => void;
  onReorderSection: (fromIndex: number, toIndex: number) => void;
  onMergeSectionInto: (sourceIndex: number, targetIndex: number) => void;
  onExtractSourceToSection: (secIndex: number, srcIndex: number) => void;
  onSortAppendices: () => void;
  onToggleSectionExcluded: (sectionId: number, excluded: boolean) => void;
  onToggleSourceExcluded: (sectionId: number, sourceId: number, excluded: boolean) => void;
  onEnableAllItems: () => void;
}

function getSourceDisplayLabel(src: SourceItem, locale: AppLocale): string {
  if (src.kind === 'inline_text') {
    return src.inlineHeading.trim() || (locale === 'en' ? 'Inline text' : 'Встроенный текст');
  }
  const custom = (src.outlineTitle || '').trim();
  if (custom) return custom;
  const humanized = humanizeFileNameForOutline(src.fileName);
  return humanized || src.fileName || src.sourceUrl || (locale === 'en' ? 'Source' : 'Источник');
}

export const SectionNavDrawer: React.FC<SectionNavDrawerProps> = ({
  isOpen,
  width,
  sections,
  activeSectionId,
  privacyRisks,
  buildAudience = 'official',
  showChapterDividerButton = true,
  onResizeWidth,
  onResetWidth,
  onClose,
  onJumpToSection,
  onJumpToAnchor,
  onQuickAddSection,
  onQuickAddChapterDivider,
  onReorderSection,
  onMergeSectionInto,
  onExtractSourceToSection,
  onSortAppendices,
  onToggleSectionExcluded,
  onToggleSourceExcluded,
  onEnableAllItems,
}) => {
  const { locale, t } = useLocale();
  const [filterQuery, setFilterQuery] = useState('');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<SectionVisualCategory | null>(
    null,
  );
  const [isResizing, setIsResizing] = useState(false);
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    idx: number;
    position: DropPosition;
  } | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!isResizing) return;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
    };
  }, [isResizing]);

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    setIsResizing(true);

    const onMove = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientX - startX;
      onResizeWidth(clampNavWidth(startWidth + delta, window.innerWidth));
    };

    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onResizeWidth(clampNavWidth(width - 16, window.innerWidth));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onResizeWidth(clampNavWidth(width + 16, window.innerWidth));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onResizeWidth(MIN_NAV_WIDTH);
    } else if (e.key === 'End') {
      e.preventDefault();
      onResizeWidth(clampNavWidth(MAX_NAV_WIDTH, window.innerWidth));
    }
  };

  const sectionsWithCategory = sections.map((sec, idx) => ({
    sec,
    idx,
    category: classifySectionVisualCategory(sec, sections, idx),
  }));

  const categoryCounts: Partial<Record<SectionVisualCategory, number>> = {};
  for (const item of sectionsWithCategory) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
  }
  const presentCategories = CATEGORY_ORDER.filter((cat) => (categoryCounts[cat] || 0) > 0);

  useEffect(() => {
    if (activeCategoryFilter && !(categoryCounts[activeCategoryFilter] || 0)) {
      setActiveCategoryFilter(null);
    }
  }, [activeCategoryFilter, sections]);

  const normalizedQuery = filterQuery.trim().toLowerCase();
  const isFiltered = Boolean(normalizedQuery || activeCategoryFilter);
  const canDragReorder = !isFiltered && sections.length > 1;
  const filtered = sectionsWithCategory.filter(({ sec, category }) => {
    if (activeCategoryFilter && category !== activeCategoryFilter) return false;
    if (normalizedQuery && !sec.title.toLowerCase().includes(normalizedQuery)) return false;
    return true;
  });

  const risksBySectionId = new Map<number, PrivacyRisk[]>();
  for (const risk of privacyRisks) {
    const list = risksBySectionId.get(risk.sectionId) || [];
    list.push(risk);
    risksBySectionId.set(risk.sectionId, list);
  }

  const sortableAppendixCount = sections.filter(
    (s) => !isChapterDivider(s) && parseAppendixOrderKey(s.title) !== null,
  ).length;

  const toggleExpanded = (secId: number) => {
    setExpandedIds((prev) => ({ ...prev, [secId]: !prev[secId] }));
  };

  const resetDragState = () => {
    setDragFromIdx(null);
    setDropIndicator(null);
  };

  const resolveDropZone = (
    clientY: number,
    rect: DOMRect,
    allowInto: boolean,
  ): DropPosition => {
    const ratio = (clientY - rect.top) / Math.max(1, rect.height);
    if (!allowInto) {
      return ratio < 0.5 ? 'before' : 'after';
    }
    if (ratio < 0.25) return 'before';
    if (ratio > 0.75) return 'after';
    return 'into';
  };

  const handleDragStart = (e: React.DragEvent<HTMLLIElement>, idx: number) => {
    if (!canDragReorder) return;
    setDragFromIdx(idx);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', String(idx));
    } catch {
      // Some browsers restrict setData in synthetic events
    }
  };

  const handleDragOverItem = (e: React.DragEvent<HTMLLIElement>, idx: number) => {
    if (!canDragReorder || dragFromIdx === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragFromIdx === idx) {
      if (dropIndicator !== null) setDropIndicator(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const allowInto =
      !isChapterDivider(sections[dragFromIdx]) && !isChapterDivider(sections[idx]);
    const position = resolveDropZone(e.clientY, rect, allowInto);
    if (!dropIndicator || dropIndicator.idx !== idx || dropIndicator.position !== position) {
      setDropIndicator({ idx, position });
    }
  };

  const handleDropOnItem = (e: React.DragEvent<HTMLLIElement>, idx: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canDragReorder) {
      resetDragState();
      return;
    }

    let fromIdx = dragFromIdx;
    if (fromIdx === null) {
      const parsed = parseInt(e.dataTransfer.getData('text/plain'), 10);
      if (!Number.isNaN(parsed)) fromIdx = parsed;
    }

    if (fromIdx === null || fromIdx < 0 || fromIdx >= sections.length || fromIdx === idx) {
      resetDragState();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const allowInto = !isChapterDivider(sections[fromIdx]) && !isChapterDivider(sections[idx]);
    const rawPosition: DropPosition =
      dropIndicator && dropIndicator.idx === idx
        ? dropIndicator.position
        : resolveDropZone(e.clientY, rect, allowInto);
    const position: DropPosition =
      rawPosition === 'into' && !allowInto ? 'after' : rawPosition;

    if (position === 'into') {
      const targetId = sections[idx]?.id;
      onMergeSectionInto(fromIdx, idx);
      if (targetId !== undefined) {
        setExpandedIds((prev) => ({ ...prev, [targetId]: true }));
      }
    } else {
      const rawInsertIdx = position === 'after' ? idx + 1 : idx;
      const targetIdx = fromIdx < rawInsertIdx ? rawInsertIdx - 1 : rawInsertIdx;
      const clampedTarget = Math.max(0, Math.min(sections.length - 1, targetIdx));
      if (clampedTarget !== fromIdx) {
        onReorderSection(fromIdx, clampedTarget);
      }
    }
    resetDragState();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white">
      {/* Drawer Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate text-xs font-bold uppercase tracking-wider text-slate-700">
            {sections.some((s) => isSectionExcluded(s))
              ? t(
                  `Разделы (${sections.filter((s) => !isSectionExcluded(s)).length}/${sections.length})`,
                  `Sections (${sections.filter((s) => !isSectionExcluded(s)).length}/${sections.length})`,
                )
              : t(`Разделы (${sections.length})`, `Sections (${sections.length})`)}
          </h2>
          {sections.length > 1 && (
            <p className="mt-0.5 text-[10px] leading-tight text-slate-400">
              {isFiltered
                ? t('Сбросьте фильтр для перетаскивания', 'Clear filter to drag-reorder')
                : t(
                    'Края — порядок · Центр — объединить в составной',
                    'Edges — reorder · Center — merge into composite',
                  )}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {sections.some(
            (s) => isSectionExcluded(s) || s.sources.some((src) => isSourceExcluded(src)),
          ) && (
            <button
              type="button"
              onClick={onEnableAllItems}
              data-testid="nav-enable-all-btn"
              title={t(
                'Включить обратно все исключённые разделы и элементы',
                'Re-enable all excluded sections and items',
              )}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#0f2942] hover:bg-slate-100"
            >
              {t('Вкл. все', 'All on')}
            </button>
          )}
          {sortableAppendixCount >= 2 && (
            <button
              type="button"
              onClick={onSortAppendices}
              data-testid="nav-sort-appendices-btn"
              aria-label={t(
                'Упорядочить приложения по алфавиту и номерам (А–Я, 1–9)',
                'Sort appendices by letter/number order (A–Z, 1–9)',
              )}
              title={t(
                'Упорядочить приложения по алфавиту/номерам (А–Я, 1–9), не трогая обращение, главы и подписные листы',
                'Sort appendices in order (A–Z, 1–9) while keeping main appeal, chapters, and signature sheets fixed',
              )}
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Скрыть меню навигации по разделам', 'Hide section navigation sidebar')}
            title={t('Скрыть панель разделов', 'Hide sections panel')}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <PanelLeftClose className="hidden h-4 w-4 lg:block" aria-hidden="true" />
            <X className="h-4 w-4 lg:hidden" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Quick Filter when there are 4+ sections */}
      {sections.length >= 4 && (
        <div className="shrink-0 border-b border-slate-100 px-3 py-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={t('Фильтр разделов...', 'Filter sections...')}
              aria-label={t('Фильтр разделов', 'Filter sections')}
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 focus:border-[#0f2942] focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Compact Color-Coding Legend & Quick Category Filter */}
      {presentCategories.length > 0 && (
        <div
          data-testid="nav-category-legend"
          role="group"
          aria-label={t('Цветовая индикация и фильтр типов разделов', 'Section type color legend and filter')}
          className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-100 bg-slate-50/50 px-2.5 py-1.5"
        >
          {presentCategories.map((cat) => {
            const count = categoryCounts[cat] || 0;
            const isActive = activeCategoryFilter === cat;
            const label = getSectionCategoryLabel(cat, locale);
            const style = CATEGORY_STYLES[cat];
            return (
              <button
                key={cat}
                type="button"
                data-testid={`nav-category-filter-${cat}`}
                aria-pressed={isActive}
                title={
                  isActive
                    ? t(`Сбросить фильтр «${label}»`, `Clear "${label}" filter`)
                    : t(`Показать только: ${label}`, `Filter by: ${label}`)
                }
                onClick={() => setActiveCategoryFilter((prev) => (prev === cat ? null : cat))}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  isActive
                    ? style.activeChip
                    : 'border-transparent bg-transparent text-slate-600 hover:border-slate-200 hover:bg-white hover:text-slate-900'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-1 shrink-0 rounded-full ${style.swatchBg}`}
                />
                <span>{label}</span>
                <span className="font-mono text-[9px] text-slate-400 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Independent Scrollable Section List */}
      <nav
        aria-label={t('Навигация по разделам пакета', 'Package section navigation')}
        data-testid="section-nav-list"
        className="pane-scroll relative min-h-0 flex-1 overflow-y-auto px-2 py-2"
      >
        {sections.length === 0 ? (
          <div className="px-2.5 py-6 text-center text-xs leading-relaxed text-slate-500">
            {t(
              'Разделы появятся здесь автоматически при добавлении файлов, Google Документов или текстовых блоков.',
              'Sections will appear here automatically when you add files, Google Docs, or inline text blocks.',
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="space-y-2 px-2.5 py-5 text-center text-xs text-slate-500">
            <p>
              {normalizedQuery
                ? t(
                    `По запросу «${filterQuery}» разделы не найдены.`,
                    `No sections match "${filterQuery}".`,
                  )
                : t('В выбранной категории нет разделов.', 'No sections in this category.')}
            </p>
            {activeCategoryFilter && (
              <button
                type="button"
                onClick={() => setActiveCategoryFilter(null)}
                className="text-[11px] font-medium text-[#0f2942] underline underline-offset-2 hover:text-sky-700"
              >
                {t('Показать все разделы', 'Show all sections')}
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-1">
            {filtered.map(({ sec, idx, category }) => {
              const isSelected = activeSectionId === sec.id;
              const isDivider = isChapterDivider(sec);
              const isExcluded = isSectionExcluded(sec);
              const isPii = isSectionMarkedPii(sec);
              const isHiddenByPublic = isSectionHiddenByAudience(sec, buildAudience);
              const includedSrcCount = sec.sources.filter((s) => !isSourceExcluded(s)).length;
              const hasExcludedSrc = !isDivider && includedSrcCount < sec.sources.length;
              const catStyle = CATEGORY_STYLES[category];
              const catLabel = getSectionCategoryLabel(category, locale);
              const chapterCount = isDivider ? getChapterChildTitles(sections, idx).length : 0;
              const isComposite = !isDivider && sec.sources.length > 1;
              const isExpanded = Boolean(expandedIds[sec.id]);
              const hasMissing = !isDivider && sec.sources.some((s) => s.kind === 'missing_file');
              const hasWeb = !isDivider && sec.sources.some((s) => s.kind === 'web_doc');
              const secRisks = risksBySectionId.get(sec.id) || [];
              const hasRisk = secRisks.length > 0;
              const riskTooltip = hasRisk
                ? [
                    t(
                      'Предупреждение ФЗ-152 (только для открытой публикации в GitHub/GitVerse; для отправки в госорганы это нормально):',
                      'Privacy notice (for public Open Source / GitHub sharing only; normal for official government submission):',
                    ),
                    ...secRisks.map((r) => `• ${r.message}`),
                  ].join('\n')
                : '';
              const isBeingDragged = dragFromIdx === idx;
              const showDropBefore =
                dropIndicator?.idx === idx &&
                dropIndicator.position === 'before' &&
                dragFromIdx !== idx;
              const showDropInto =
                dropIndicator?.idx === idx &&
                dropIndicator.position === 'into' &&
                dragFromIdx !== idx;
              const showDropAfter =
                dropIndicator?.idx === idx &&
                dropIndicator.position === 'after' &&
                dragFromIdx !== idx;

              return (
                <li
                  key={sec.id}
                  draggable={canDragReorder}
                  data-testid={`nav-section-row-${idx}`}
                  data-section-category={category}
                  data-excluded={isExcluded ? 'true' : 'false'}
                  data-pii-redacted={isHiddenByPublic ? 'true' : 'false'}
                  onDragStart={(e) => handleDragStart(e, idx)}
                  onDragOver={(e) => handleDragOverItem(e, idx)}
                  onDrop={(e) => handleDropOnItem(e, idx)}
                  onDragEnd={resetDragState}
                  className={`relative rounded-md transition-opacity ${
                    isBeingDragged ? 'opacity-45' : ''
                  }`}
                >
                  {showDropBefore && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-0.5 right-1 left-1 z-10 h-0.5 rounded-full bg-[#0f2942]"
                    />
                  )}

                  <div
                    className={`group flex w-full items-start gap-1 rounded-md border-y border-r border-l-[3px] px-1.5 py-1.5 transition-colors ${
                      showDropInto
                        ? 'border-y-sky-500 border-r-sky-500 border-l-sky-600 bg-sky-50 ring-2 ring-sky-400/50'
                        : isExcluded
                          ? isSelected
                            ? 'excluded-surface border-dashed border-y-slate-500 border-r-slate-500 border-l-slate-500 text-slate-600'
                            : 'excluded-surface border-dashed border-y-slate-300 border-r-slate-300 border-l-slate-400 text-slate-500 hover:border-y-slate-400 hover:border-r-slate-400'
                          : isHiddenByPublic
                            ? isSelected
                              ? 'border-dashed border-y-amber-400 border-r-amber-400 border-l-amber-500 bg-amber-50/80 text-amber-950'
                              : 'border-dashed border-y-amber-300 border-r-amber-300 border-l-amber-500 bg-amber-50/40 text-amber-900/80 hover:bg-amber-50/70'
                            : isDivider
                              ? isSelected
                                ? `border-y-sky-400 border-r-sky-400 ${catStyle.borderLeft} bg-sky-50 text-[#0f2942]`
                                : `border-y-slate-200 border-r-slate-200 ${catStyle.borderLeft} ${catStyle.idleBg} text-[#0f2942]`
                              : isSelected
                                ? `border-y-sky-300 border-r-sky-300 ${catStyle.borderLeft} bg-sky-50/85 text-slate-950`
                                : isBeingDragged
                                  ? `border-dashed border-y-slate-400 border-r-slate-400 ${catStyle.borderLeft} bg-slate-50 text-slate-500`
                                  : `border-y-transparent border-r-transparent ${catStyle.borderLeft} ${catStyle.idleBg} text-slate-700 hover:border-y-slate-200 hover:border-r-slate-200`
                    }`}
                  >
                    {canDragReorder && (
                      <GripVertical
                        className="mt-1 h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300 transition-colors group-hover:text-slate-500 active:cursor-grabbing"
                        aria-hidden="true"
                      />
                    )}

                    <button
                      type="button"
                      data-testid={`nav-section-item-${idx}`}
                      title={
                        isDivider
                          ? `[${catLabel}] ` +
                            t(
                              'Титульный разделитель-глава · Перетаскивайте для смены позиции',
                              'Chapter title divider · Drag to reposition',
                            )
                          : canDragReorder
                            ? `[${catLabel}] ` +
                              t(
                                'Клик — перейти · Перетащить на край — порядок · В центр — объединить в составной раздел',
                                'Click — jump · Drag to edge — reorder · Drop on center — merge into composite section',
                              )
                            : `[${catLabel}] ` +
                              t('Нажмите для перехода к разделу', 'Click to jump to section')
                      }
                      onClick={() => {
                        onJumpToSection(sec.id);
                        if (window.innerWidth < 1024) onClose();
                      }}
                      className="flex min-w-0 flex-1 items-start gap-1.5 text-left"
                    >
                      <span className="sr-only">{catLabel}: </span>
                      {isDivider ? (
                        <Bookmark
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0f2942]"
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold text-slate-400 tabular-nums group-hover:text-slate-600">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div
                          className={`line-clamp-2 text-xs leading-snug ${
                            isExcluded
                              ? 'font-medium text-slate-400 line-through'
                              : isDivider
                                ? 'font-bold text-[#0f2942]'
                                : 'font-medium text-slate-900'
                          }`}
                        >
                          {sec.title.trim() ||
                            (isDivider
                              ? t('Глава', 'Chapter')
                              : t(`Раздел ${idx + 1}`, `Section ${idx + 1}`))}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                          {isExcluded && (
                            <span className="rounded border border-slate-300 bg-slate-100 px-1 py-0 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                              {t('Выкл', 'Off')}
                            </span>
                          )}
                          {!isExcluded && isPii && (
                            <span
                              title={
                                isHiddenByPublic
                                  ? t(
                                      'Скрыт в публичной сборке (ПДн)',
                                      'Redacted in Public build (PII)',
                                    )
                                  : t(
                                      'Помечен как ПДн (скрывается в публичной сборке)',
                                      'Marked as PII (hidden in Public build)',
                                    )
                              }
                              className={`inline-flex items-center gap-0.5 rounded border px-1 py-0 text-[9px] font-semibold uppercase tracking-wide ${
                                isHiddenByPublic
                                  ? 'border-amber-400 bg-amber-100 text-amber-950'
                                  : 'border-amber-300 bg-amber-50 text-amber-800'
                              }`}
                            >
                              <Shield className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                              {isHiddenByPublic ? t('Скрыт ПДн', 'No PII') : t('ПДн', 'PII')}
                            </span>
                          )}
                          {isDivider ? (
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              {t(`Глава · ${chapterCount} разд.`, `Chapter · ${chapterCount} sec.`)}
                            </span>
                          ) : (
                            <>
                              {isComposite && (
                                <span
                                  title={t(
                                    `Составной раздел: объединяет ${sec.sources.length} материалов`,
                                    `Composite section combining ${sec.sources.length} items`,
                                  )}
                                  className="inline-flex items-center"
                                >
                                  <Layers
                                    className="h-3 w-3 text-[#0f2942]"
                                    aria-label={t('Составной раздел', 'Composite section')}
                                  />
                                </span>
                              )}
                              <span>
                                {hasExcludedSrc
                                  ? `${includedSrcCount}/${sec.sources.length} ${t('эл.', 'items')}`
                                  : `${sec.sources.length} ${t('эл.', 'items')}`}
                              </span>
                              {!isExcluded && sec.lastSectionKB !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-emerald-700">
                                    {sec.lastSectionKB} {t('КБ', 'KB')}
                                  </span>
                                </>
                              )}
                              {hasWeb && (
                                <span
                                  title={t(
                                    'Раздел содержит веб-документ (Google Docs / URL)',
                                    'Section contains a web document (Google Docs / URL)',
                                  )}
                                  className="inline-flex items-center"
                                >
                                  <Globe
                                    className="h-3 w-3 text-sky-600"
                                    aria-label={t('Содержит веб-документ', 'Contains web document')}
                                  />
                                </span>
                              )}
                              {hasMissing && (
                                <span
                                  title={t(
                                    'В разделе есть неприкреплённый локальный файл — подключите папку проекта или прикрепите файл',
                                    'Section has an unattached local file — relink from folder or attach file',
                                  )}
                                  className="inline-flex items-center"
                                >
                                  <FileWarning
                                    className="h-3 w-3 text-amber-600"
                                    aria-label={t(
                                      'Есть неприкреплённый файл',
                                      'Has unattached local file',
                                    )}
                                  />
                                </span>
                              )}
                              {hasRisk && (
                                <span
                                  data-testid={`nav-privacy-warning-${idx}`}
                                  title={riskTooltip}
                                  className="inline-flex items-center"
                                >
                                  <AlertTriangle
                                    className="h-3 w-3 text-amber-700"
                                    aria-label={riskTooltip}
                                  />
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        {showDropInto && (
                          <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-sky-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            <CornerDownRight className="h-3 w-3" aria-hidden="true" />
                            {t('Вложить в составной раздел', 'Merge into composite section')}
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="mt-0.5 flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!isExcluded}
                        aria-label={
                          isExcluded
                            ? t(
                                `Включить раздел ${idx + 1} в PDF`,
                                `Include section ${idx + 1} in PDF`,
                              )
                            : t(
                                `Исключить раздел ${idx + 1} из PDF`,
                                `Exclude section ${idx + 1} from PDF`,
                              )
                        }
                        title={
                          isExcluded
                            ? t('Исключён из PDF — включить', 'Excluded from PDF — include')
                            : t('Включён в PDF — исключить', 'Included in PDF — exclude')
                        }
                        data-testid={`nav-section-toggle-${idx}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSectionExcluded(sec.id, !isExcluded);
                        }}
                        className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/40 ${
                          !isExcluded ? 'bg-[#0f2942]' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-2.5 w-2.5 rounded-full bg-[#ffffff] shadow-xs transition-transform ${
                            !isExcluded ? 'translate-x-[12px]' : 'translate-x-[2px]'
                          }`}
                        />
                      </button>

                      {isComposite && (
                        <button
                          type="button"
                          onClick={() => toggleExpanded(sec.id)}
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded
                              ? t(
                                  `Свернуть вложенные элементы раздела ${idx + 1}`,
                                  `Collapse items in section ${idx + 1}`,
                                )
                              : t(
                                  `Показать вложенные элементы раздела ${idx + 1}`,
                                  `Expand items in section ${idx + 1}`,
                                )
                          }
                          data-testid={`nav-section-expand-${idx}`}
                          className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Nested sources preview for composite sections */}
                  {isComposite && isExpanded && (
                    <ul
                      data-testid={`nav-section-children-${idx}`}
                      className="mt-1 ml-5 space-y-0.5 border-l border-slate-200 pl-2"
                    >
                      {sec.sources.map((src, srcIdx) => {
                        const childExcluded = isSourceExcluded(src);
                        return (
                          <li
                            key={src.id}
                            data-excluded={childExcluded ? 'true' : 'false'}
                            className={`group/child flex items-center justify-between gap-1 rounded px-1.5 py-1 text-[11px] ${
                              childExcluded
                                ? 'excluded-row-surface text-slate-500'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <button
                              type="button"
                              role="switch"
                              aria-checked={!childExcluded}
                              aria-label={
                                childExcluded
                                  ? t(
                                      `Включить элемент ${srcIdx + 1} в PDF`,
                                      `Include item ${srcIdx + 1} in PDF`,
                                    )
                                  : t(
                                      `Исключить элемент ${srcIdx + 1} из PDF`,
                                      `Exclude item ${srcIdx + 1} from PDF`,
                                    )
                              }
                              data-testid={`nav-source-toggle-${idx}-${srcIdx}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleSourceExcluded(sec.id, src.id, !childExcluded);
                              }}
                              className={`relative inline-flex h-3 w-5 shrink-0 items-center rounded-full transition-colors focus:outline-none ${
                                !childExcluded ? 'bg-[#0f2942]' : 'bg-slate-300 dark:bg-slate-600'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none inline-block h-2 w-2 rounded-full bg-[#ffffff] transition-transform ${
                                  !childExcluded ? 'translate-x-[10px]' : 'translate-x-[2px]'
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToSection(sec.id);
                                if (window.innerWidth < 1024) onClose();
                              }}
                              className={`min-w-0 flex-1 truncate text-left hover:text-slate-900 ${
                                childExcluded ? 'text-slate-400 line-through' : ''
                              }`}
                              title={
                                src.kind === 'inline_text' || !src.fileName
                                  ? getSourceDisplayLabel(src, locale)
                                  : `${getSourceDisplayLabel(src, locale)} (${src.fileName})`
                              }
                            >
                              <span className="mr-1 font-mono text-[10px] text-slate-400">
                                {srcIdx + 1}.
                              </span>
                              {getSourceDisplayLabel(src, locale)}
                            </button>
                            <button
                              type="button"
                              onClick={() => onExtractSourceToSection(idx, srcIdx)}
                              title={t(
                                'Вынести этот элемент в отдельный раздел',
                                'Extract this item into its own section',
                              )}
                              aria-label={t(
                                `Вынести элемент ${srcIdx + 1} в отдельный раздел`,
                                `Extract item ${srcIdx + 1} into its own section`,
                              )}
                              data-testid={`nav-extract-source-${idx}-${srcIdx}`}
                              className="shrink-0 rounded p-0.5 text-slate-400 opacity-75 hover:bg-slate-200/80 hover:text-[#0f2942] hover:opacity-100"
                            >
                              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {showDropAfter && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute right-1 -bottom-0.5 left-1 z-10 h-0.5 rounded-full bg-[#0f2942]"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      {/* Quick Utility Footer */}
      <div className="shrink-0 space-y-1.5 border-t border-slate-200 bg-slate-50/70 p-2.5 text-xs">
        <div className={`grid gap-1.5 ${showChapterDividerButton ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button
            type="button"
            onClick={() => {
              onQuickAddSection();
              if (window.innerWidth < 1024) onClose();
            }}
            className="flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
            {t('Раздел', 'Section')}
          </button>
          {showChapterDividerButton && (
            <button
              type="button"
              onClick={() => {
                onQuickAddChapterDivider();
                if (window.innerWidth < 1024) onClose();
              }}
              data-testid="nav-add-chapter-btn"
              title={t(
                'Добавить титульный лист-разделитель главы',
                'Add a chapter title divider sheet',
              )}
              className="flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 font-medium text-[#0f2942] hover:bg-slate-50"
            >
              <Bookmark className="h-3.5 w-3.5 text-[#0f2942]" aria-hidden="true" />
              {t('Глава', 'Chapter')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onJumpToAnchor('compiler-dropzone');
              if (window.innerWidth < 1024) onClose();
            }}
            className="inline-flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
          >
            <ArrowUpToLine className="h-3 w-3" aria-hidden="true" />
            {t('В начало', 'Top')}
          </button>
          <button
            type="button"
            onClick={() => {
              onJumpToAnchor('compiler-summary');
              if (window.innerWidth < 1024) onClose();
            }}
            className="inline-flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
          >
            <ArrowDownToLine className="h-3 w-3" aria-hidden="true" />
            SHA-256
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible & resizable sidebar */}
      <aside
        aria-label={t('Меню разделов обращения', 'Appeal sections navigation')}
        data-testid="section-nav-sidebar"
        style={isOpen ? { width: `${width}px` } : { width: '0px' }}
        className={`relative hidden shrink-0 border-r border-slate-200 bg-white lg:block lg:h-full lg:min-h-0 ${
          isResizing ? 'transition-none' : 'transition-[width] duration-200 ease-out'
        } ${isOpen ? '' : 'overflow-hidden border-r-0'}`}
      >
        {isOpen && navContent}
        {isOpen && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={t(
              'Изменить ширину панели разделов (двойной клик — сброс)',
              'Resize sections sidebar (double-click to reset)',
            )}
            aria-valuemin={MIN_NAV_WIDTH}
            aria-valuemax={MAX_NAV_WIDTH}
            aria-valuenow={width}
            data-testid="nav-resize-handle"
            title={t(
              'Потяните, чтобы изменить ширину панели разделов (двойной клик — сбросить)',
              'Drag to resize sections panel (double-click to reset)',
            )}
            onPointerDown={handleStartResize}
            onDoubleClick={onResetWidth}
            onKeyDown={handleResizeKeyDown}
            className="group/resize absolute top-0 -right-1.5 bottom-0 z-30 flex w-3 cursor-col-resize items-center justify-center focus:outline-none"
          >
            <div
              className={`h-full w-0.5 transition-colors ${
                isResizing
                  ? 'bg-[#0f2942]'
                  : 'bg-transparent group-hover/resize:bg-sky-500/80 group-focus/resize:bg-[#0f2942]'
              }`}
            />
          </div>
        )}
      </aside>

      {/* Mobile / Tablet slide-over drawer */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('Навигация по разделам', 'Section navigation')}
        >
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
};
