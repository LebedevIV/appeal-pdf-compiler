/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React from 'react';
import { ChevronDown, ChevronUp, Cloud, Plus, Trash2 } from 'lucide-react';
import type { BannerMode, SectionItem } from '../../types/compiler';
import { useLocale } from '../../i18n/LocaleContext';
import { getCloudMirrorUrlPlaceholder } from '../../lib/compilerLogic';

interface SectionMirrorsPanelProps {
  section: SectionItem;
  index: number;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  onUpdateSection: (secId: number, patch: Partial<SectionItem>) => void;
  onCloudLinkChange: (linkIdx: number, field: 'label' | 'url', value: string) => void;
  onRemoveCloudLink: (linkIdx: number) => void;
  onAddCloudLink: () => void;
}

export const SectionMirrorsPanel: React.FC<SectionMirrorsPanelProps> = ({
  section,
  index,
  isExpanded,
  onToggleExpanded,
  onUpdateSection,
  onCloudLinkChange,
  onRemoveCloudLink,
  onAddCloudLink,
}) => {
  const { locale, t } = useLocale();
  const activeLinksCount = section.cloudLinks.filter((l) => l.url.trim().length > 0).length;

  const headerModeShortLabel =
    section.headerMode === 'top_banner'
      ? t('Плашка вверху', 'Top banner')
      : section.headerMode === 'bottom_banner'
        ? t('Плашка внизу', 'Bottom banner')
        : section.headerMode === 'cover_page'
          ? t('Титульный лист', 'Cover page')
          : t('Только в описи', 'Summary only');

  return (
    <div className="border-t border-slate-200 bg-slate-50/75 text-xs">
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={isExpanded}
        data-testid={`section-mirrors-toggle-${index}`}
        className="flex w-full items-center justify-between gap-2 px-4 py-2 text-left transition-colors hover:bg-slate-100/70"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Cloud className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
          <span className="font-semibold text-slate-800">
            {t('Шапка и облачные зеркала', 'Banner & cloud mirrors')}
          </span>
          <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
            {headerModeShortLabel}
          </span>
          <span
            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
              activeLinksCount > 0
                ? 'border-sky-200 bg-sky-50 text-sky-800'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            {activeLinksCount > 0
              ? t(`Зеркал: ${activeLinksCount}`, `${activeLinksCount} mirror(s)`)
              : t('Нет ссылок', 'No links')}
          </span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-slate-500">
          <span>{isExpanded ? t('Свернуть', 'Hide') : t('Настроить', 'Edit')}</span>
          {isExpanded ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </span>
      </button>

      {isExpanded && (
        <div className="border-t border-slate-200/80 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
              <input
                type="checkbox"
                checked={section.printTitleInBanner}
                onChange={(e) =>
                  onUpdateSection(section.id, { printTitleInBanner: e.target.checked })
                }
              />
              <span>{t('Печатать название раздела', 'Print section title')}</span>
            </label>

            <label className="sr-only" htmlFor={`header-mode-${section.id}`}>
              {t('Размещение плашки зеркал', 'Banner placement')}
            </label>
            <select
              id={`header-mode-${section.id}`}
              value={section.headerMode}
              onChange={(e) =>
                onUpdateSection(section.id, {
                  headerMode: e.target.value as BannerMode,
                })
              }
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
            >
              <option value="top_banner">
                {t(
                  'Плашка вверху 1-й стр. (со сдвигом вниз)',
                  'Top banner on page 1 (shifts content down)',
                )}
              </option>
              <option value="bottom_banner">
                {t(
                  'Плашка внизу 1-й стр. (со сдвигом вверх)',
                  'Bottom banner on page 1 (shifts content up)',
                )}
              </option>
              <option value="cover_page">
                {t(
                  'Отдельный титульный лист перед разделом',
                  'Dedicated cover page before section',
                )}
              </option>
              <option value="none">
                {t(
                  'Только в текстовой описи (не печатать в PDF)',
                  'Summary text only (do not print in PDF)',
                )}
              </option>
            </select>
          </div>

          <input
            type="text"
            value={section.cloudIntro}
            onChange={(e) => onUpdateSection(section.id, { cloudIntro: e.target.value })}
            placeholder={t(
              'Пояснительный текст перед ссылками...',
              'Explanatory text above the mirror links...',
            )}
            aria-label={t('Пояснение перед ссылками на облако', 'Cloud mirror caption')}
            className="mt-2.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          />

          <div className="mt-2 space-y-2">
            {section.cloudLinks.map((lnk, lnkIdx) => (
              <div key={lnkIdx} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={lnk.label}
                  onChange={(e) => onCloudLinkChange(lnkIdx, 'label', e.target.value)}
                  placeholder={t('Яндекс.Диск (основной)', 'Google Drive (primary)')}
                  aria-label={t(`Название зеркала ${lnkIdx + 1}`, `Mirror ${lnkIdx + 1} label`)}
                  className="w-56 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                />
                <input
                  type="text"
                  value={lnk.url}
                  onChange={(e) => onCloudLinkChange(lnkIdx, 'url', e.target.value)}
                  data-testid={`cloud-link-url-${index}-${lnkIdx}`}
                  placeholder={getCloudMirrorUrlPlaceholder(lnk.label, locale)}
                  aria-label={t(`URL зеркала ${lnkIdx + 1}`, `Mirror ${lnkIdx + 1} URL`)}
                  className="min-w-[220px] flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => onRemoveCloudLink(lnkIdx)}
                  aria-label={t(`Удалить зеркало ${lnkIdx + 1}`, `Remove mirror ${lnkIdx + 1}`)}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onAddCloudLink}
            className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-sky-800 hover:text-sky-950"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Добавить облачное зеркало', 'Add cloud mirror')}
          </button>
        </div>
      )}
    </div>
  );
};
