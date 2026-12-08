/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React from 'react';
import { Check, Copy, ScrollText, Sparkles } from 'lucide-react';
import type { BannerMode, SectionItem } from '../../types/compiler';
import { useLocale } from '../../i18n/LocaleContext';

interface SectionDossierPanelProps {
  section: SectionItem;
  index: number;
  hasBannerNote: boolean;
  copiedDossier: boolean;
  onUpdateSection: (secId: number, patch: Partial<SectionItem>) => void;
  onAutoFillDossierNote: () => void;
  onCopyDossierNote: () => void;
}

export const SectionDossierPanel: React.FC<SectionDossierPanelProps> = ({
  section,
  index,
  hasBannerNote,
  copiedDossier,
  onUpdateSection,
  onAutoFillDossierNote,
  onCopyDossierNote,
}) => {
  const { t } = useLocale();

  return (
    <div
      data-testid={`section-dossier-panel-${index}`}
      className="border-b border-slate-200 bg-sky-50/45 px-4 py-3 text-xs"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-[#0f2942]">
          <ScrollText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {t(
              'Рамка-титул 1-й страницы (Досье к обращению по ч. 2 ст. 7 ФЗ № 59-ФЗ)',
              'Page-1 Dossier Header Frame (printed above opening heading)',
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="sr-only" htmlFor={`dossier-mode-${section.id}`}>
            {t('Размещение рамки-титула', 'Dossier header placement')}
          </label>
          <select
            id={`dossier-mode-${section.id}`}
            data-testid={`dossier-mode-select-${index}`}
            value={section.headerMode}
            onChange={(e) =>
              onUpdateSection(section.id, {
                headerMode: e.target.value as BannerMode,
              })
            }
            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 focus:border-[#0f2942] focus:outline-none"
          >
            <option value="top_banner">
              {t('Сверху 1-й стр. (со сдвигом вниз)', 'Top of page 1 (shifts down)')}
            </option>
            <option value="bottom_banner">
              {t('Снизу 1-й стр. (со сдвигом вверх)', 'Bottom of page 1 (shifts up)')}
            </option>
            <option value="cover_page">
              {t('Отдельный титульный лист', 'Dedicated cover sheet')}
            </option>
            <option value="none">
              {t('Не печатать в PDF', 'Do not print in PDF')}
            </option>
          </select>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={`autofill-dossier-btn-${index}`}
          onClick={onAutoFillDossierNote}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0f2942] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#193d60]"
        >
          <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
          {t('Заполнить по структуре пакета', 'Auto-fill from package')}
        </button>

        {hasBannerNote && (
          <>
            <button
              type="button"
              data-testid={`copy-dossier-btn-${index}`}
              onClick={onCopyDossierNote}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedDossier ? (
                <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedDossier
                ? t('Скопировано', 'Copied')
                : t('Копировать', 'Copy')}
            </button>
            <button
              type="button"
              data-testid={`clear-dossier-btn-${index}`}
              onClick={() => onUpdateSection(section.id, { bannerNote: '' })}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              {t('Очистить', 'Clear')}
            </button>
          </>
        )}
      </div>

      <label htmlFor={`dossier-note-${section.id}`} className="sr-only">
        {t('Текст рамки-титула досье на 1-й странице', 'Page-1 dossier header frame text')}
      </label>
      <textarea
        id={`dossier-note-${section.id}`}
        data-testid={`dossier-note-textarea-${index}`}
        rows={4}
        value={section.bannerNote || ''}
        onChange={(e) => {
          const val = e.target.value;
          onUpdateSection(section.id, {
            bannerNote: val,
            ...(val.trim() && section.headerMode === 'none'
              ? { headerMode: 'top_banner' as BannerMode }
              : {}),
          });
        }}
        placeholder={t(
          '1-я строка (печатается жирным): ДОКУМЕНТАЛЬНО-АНАЛИТИЧЕСКОЕ ДОСЬЕ К ОБРАЩЕНИЮ (в порядке ч. 2 ст. 7 ФЗ № 59-ФЗ):\nСо 2-й строки: 1) Полная форматированная редакция обращения...; 2) Подписные листы...; 3) Приложения...',
          'Line 1 (printed bold): DOCUMENTARY & ANALYTICAL DOSSIER SUPPORTING THE PETITION:\nLine 2+: 1) Full formatted edition of the petition...; 2) Signature sheets...; 3) Appendices...',
        )}
        className="mt-2 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs leading-relaxed text-slate-800 focus:border-[#0f2942] focus:outline-none"
      />
      <p className="mt-1.5 text-[11px] text-slate-500">
        {t(
          'Печатается чистым вектором в аккуратной рамке прямо над текстом 1-й страницы (весь текст раздела автоматически масштабируется, не перекрывая шапку). Первая строка выделяется полужирным.',
          'Printed as crisp vector text in an official frame right above page 1 (the page content scales gently so nothing overlaps). The first line is rendered in bold.',
        )}
      </p>
    </div>
  );
};
