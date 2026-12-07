/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  buildCustomizedAppendixHtml,
  buildCustomizedRebuttalHtml,
  buildCustomizedSignatureSheetHtml,
  getDefaultRebuttalParams,
  getRawTemplateHtml,
  type AppendixTemplateParams,
  type RebuttalTemplateParams,
  type SignaturePrintTarget,
  type SignatureTemplateParams,
} from '../data/templatesData';
import { triggerBlobDownload } from '../lib/pdfEngine';
import { useLocale } from '../i18n/LocaleContext';
import type { AppLocale } from '../i18n/locale';

type TemplateTab = 'signature' | 'appendix' | 'rebuttal';

function getDefaultSigParams(locale: AppLocale): SignatureTemplateParams {
  if (locale === 'en') {
    return {
      addressees: 'Parliamentary Committee, Ministry of Transport, Public Safety Authority',
      initiator: 'Jane Doe, City, appeal-contact@example.org',
      initiatorShort: 'Jane Doe',
      subject:
        'Enactment of national safety legislation (mandatory identification, verifiable telemetry, operator liability, and municipal enforcement authority)',
      sheetNumber: '',
      rowCount: 14,
      registryRowCount: 10,
      blankMode: false,
      showZRuleFromRow: 0,
      year: '2026',
      signingMonth: '',
      signingDay: '',
    };
  }
  return {
    addressees: 'Государственную Думу ФС РФ, Правительство РФ, профильное министерство',
    initiator: 'Иванов Иван Иванович, г. Екатеринбург, appeal-contact@example.ru',
    initiatorShort: 'Иванов И.И.',
    subject:
      'О принятии федерального закона о государственном регулировании (обязательная верификация, объективный контроль, ответственность операторов и полномочия муниципалитетов)',
    sheetNumber: '',
    rowCount: 14,
    registryRowCount: 10,
    blankMode: false,
    showZRuleFromRow: 0,
    year: '2026',
    signingMonth: '',
    signingDay: '',
  };
}

function getDefaultAppParams(locale: AppLocale): AppendixTemplateParams {
  if (locale === 'en') {
    return {
      title: 'Appendix A. Master Registry of Statutes, Agency Replies & Primary Sources',
      dateLabel: '2026-11-21',
      leadText:
        'Verified registry of primary sources structured across the 4 levels of evidence (Norm -> Enforcement -> Outcome -> Causal Effect).',
      conclusionText:
        'The attached official agency replies and audit records confirm the necessity of direct national legislation prior to the next operating season.',
    };
  }
  return {
    title: 'Приложение Ж. Сводный реестр нормативных актов, ответов и источников',
    dateLabel: '21.11.2026',
    leadText:
      'Сводный реестр верифицированных первоисточников с разграничением 4 уровней доказательств (Норма → Применение → Результат → Причинный эффект).',
    conclusionText:
      'Приведённые официальные ответы ведомств и судебные акты подтверждают необходимость прямого федерального регулирования до начала следующего сезона.',
  };
}

export const TemplatesStudio: React.FC = () => {
  const { locale, t } = useLocale();
  const [tab, setTab] = useState<TemplateTab>('signature');
  const [sigParams, setSigParams] = useState<SignatureTemplateParams>(() =>
    getDefaultSigParams(locale),
  );
  const [appParams, setAppParams] = useState<AppendixTemplateParams>(() =>
    getDefaultAppParams(locale),
  );
  const [rebuttalParams, setRebuttalParams] = useState<RebuttalTemplateParams>(() =>
    getDefaultRebuttalParams(locale),
  );
  const touchedRef = useRef(false);

  useEffect(() => {
    if (!touchedRef.current) {
      setSigParams(getDefaultSigParams(locale));
      setAppParams(getDefaultAppParams(locale));
      setRebuttalParams(getDefaultRebuttalParams(locale));
    }
  }, [locale]);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const previewHtml = useMemo(() => {
    if (tab === 'signature') {
      return buildCustomizedSignatureSheetHtml(sigParams, locale, { hideEmbeddedToolbar: true });
    }
    if (tab === 'rebuttal') {
      return buildCustomizedRebuttalHtml(rebuttalParams, locale, { hideEmbeddedToolbar: true });
    }
    return buildCustomizedAppendixHtml(appParams, locale);
  }, [tab, sigParams, appParams, rebuttalParams, locale]);

  const handlePrintPreview = (target: SignaturePrintTarget = 'both') => {
    const win = iframeRef.current?.contentWindow as
      | (Window & { printMode?: (mode: SignaturePrintTarget) => void })
      | null
      | undefined;
    if (!win) return;
    win.focus();
    if (tab === 'signature' && typeof win.printMode === 'function') {
      win.printMode(target);
    } else {
      win.print();
    }
  };

  const handleDownloadCustomized = () => {
    const html =
      tab === 'signature'
        ? buildCustomizedSignatureSheetHtml(sigParams, locale, { hideEmbeddedToolbar: false })
        : tab === 'rebuttal'
          ? buildCustomizedRebuttalHtml(rebuttalParams, locale, { hideEmbeddedToolbar: false })
          : previewHtml;
    const fileName =
      tab === 'signature'
        ? 'universal_signature_sheets_custom.html'
        : tab === 'rebuttal'
          ? 'rebuttal_brushoff_matrix_custom.html'
          : 'appendix-table-landscape.html';
    triggerBlobDownload(html, fileName, 'text/html;charset=utf-8');
  };

  const handleDownloadRawRepoTemplate = () => {
    const raw = getRawTemplateHtml(tab, locale);
    const fileName =
      tab === 'signature'
        ? 'universal_signature_sheets.html'
        : tab === 'rebuttal'
          ? 'rebuttal_brushoff_matrix.html'
          : 'appendix-table-landscape.html';
    triggerBlobDownload(raw, fileName, 'text/html;charset=utf-8');
  };

  return (
    <div data-testid="templates-studio-view" className="mx-auto max-w-[1380px] px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t(
              'Шаблоны документов для печати и векторного PDF',
              'Print-Ready Document Templates for Vector PDF',
            )}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              {t('Папка репозитория: templates/', 'Repository folder: templates/en/')}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t('А4 книжная (2-уровневые бланки) и альбомная вёрстка', 'A4 Portrait (two-tier forms) & Landscape layouts')}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t(
                'Автономный интерактивный HTML (Arial, без интернета)',
                'Standalone interactive HTML (Arial, zero external dependencies)',
              )}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            data-testid="template-tab-signature"
            onClick={() => setTab('signature')}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'signature'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('Подписной лист + Сводный реестр', 'Signature Sheet + Summary Registry')}
          </button>
          <button
            type="button"
            data-testid="template-tab-appendix"
            onClick={() => setTab('appendix')}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'appendix'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('Альбомное приложение А4', 'A4 Landscape Appendix')}
          </button>
          <button
            type="button"
            data-testid="template-tab-rebuttal"
            onClick={() => setTab('rebuttal')}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'rebuttal'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('Разбор отписки (2-я волна)', 'Rebuttal Matrix (2nd Wave)')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Controls */}
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 text-xs lg:col-span-4">
          {tab === 'signature' ? (
            <>
              <h2 className="border-b border-slate-200 pb-2.5 text-sm font-semibold text-slate-900">
                {t(
                  'Универсальный подписной лист + Сводный реестр',
                  'Universal Signature Sheet & Summary Registry',
                )}
              </h2>

              <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  data-testid="sig-mode-filled-btn"
                  onClick={() => {
                    touchedRef.current = true;
                    setSigParams((prev) => ({ ...prev, blankMode: false }));
                  }}
                  className={`rounded px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    !sigParams.blankMode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('Заполненный бланк', 'Filled Template')}
                </button>
                <button
                  type="button"
                  data-testid="sig-mode-blank-btn"
                  onClick={() => {
                    touchedRef.current = true;
                    setSigParams((prev) => ({ ...prev, blankMode: true }));
                  }}
                  className={`rounded px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    sigParams.blankMode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('Пустой бланк (от руки)', 'Blank Form (Handwritten)')}
                </button>
              </div>

              <div>
                <label
                  htmlFor="sig-addressees"
                  className="mb-1 block font-medium text-slate-700"
                >
                  {t('Адресат(ы) обращения', 'Petition addressee(s)')}
                </label>
                <input
                  id="sig-addressees"
                  type="text"
                  disabled={sigParams.blankMode}
                  value={sigParams.addressees}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setSigParams((p) => ({ ...p, addressees: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>

              <div>
                <label htmlFor="sig-initiator" className="mb-1 block font-medium text-slate-700">
                  {t(
                    'Инициатор (ФИО полностью, город, адрес / e-mail)',
                    'Coordinator (Full name, city, postal / email)',
                  )}
                </label>
                <input
                  id="sig-initiator"
                  type="text"
                  disabled={sigParams.blankMode}
                  value={sigParams.initiator}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setSigParams((p) => ({ ...p, initiator: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>

              <div>
                <label
                  htmlFor="sig-initiator-short"
                  className="mb-1 block font-medium text-slate-700"
                >
                  {t('Удостоверяющий (Фамилия И.О.)', 'Certifier (Short Name)')}
                </label>
                <input
                  id="sig-initiator-short"
                  type="text"
                  disabled={sigParams.blankMode}
                  value={sigParams.initiatorShort}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setSigParams((p) => ({ ...p, initiatorShort: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>

              <div>
                <label htmlFor="sig-subject" className="mb-1 block font-medium text-slate-700">
                  {t(
                    'Суть требований в шапке листа (3–6 строк)',
                    'Summary of demands in sheet header (3–6 lines)',
                  )}
                </label>
                <textarea
                  id="sig-subject"
                  rows={4}
                  disabled={sigParams.blankMode}
                  value={sigParams.subject}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setSigParams((p) => ({ ...p, subject: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="sig-rows" className="mb-1 block font-medium text-slate-700">
                    {t('Строк в листе', 'Sheet rows')}
                  </label>
                  <select
                    id="sig-rows"
                    data-testid="sig-rows-select"
                    value={sigParams.rowCount}
                    onChange={(e) => {
                      touchedRef.current = true;
                      const nextRows = parseInt(e.target.value, 10) || 14;
                      setSigParams((p) => ({
                        ...p,
                        rowCount: nextRows,
                        showZRuleFromRow: Math.min(p.showZRuleFromRow, nextRows),
                      }));
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums"
                  >
                    <option value={10}>10</option>
                    <option value={12}>12</option>
                    <option value={14}>14 (A4)</option>
                    <option value={15}>15</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sig-reg-rows" className="mb-1 block font-medium text-slate-700">
                    {t('Строк реестра', 'Registry rows')}
                  </label>
                  <select
                    id="sig-reg-rows"
                    data-testid="sig-reg-rows-select"
                    value={sigParams.registryRowCount}
                    onChange={(e) => {
                      touchedRef.current = true;
                      setSigParams((p) => ({
                        ...p,
                        registryRowCount: parseInt(e.target.value, 10) || 10,
                      }));
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums"
                  >
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                    <option value={20}>20</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sig-sheet-num" className="mb-1 block font-medium text-slate-700">
                    {t('Лист № (опц.)', 'Sheet # (opt)')}
                  </label>
                  <input
                    id="sig-sheet-num"
                    type="text"
                    placeholder="___"
                    value={sigParams.sheetNumber}
                    onChange={(e) => {
                      touchedRef.current = true;
                      setSigParams((p) => ({ ...p, sheetNumber: e.target.value }));
                    }}
                    className="w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-700">
                    {t('Дата подписания в таблице и подвале', 'Signing date in rows & footer')}
                  </span>
                </div>
                <div className="grid grid-cols-3 items-end gap-2">
                  <div>
                    <label htmlFor="sig-day" className="mb-1 block text-[11px] text-slate-600">
                      {t('День (опц.)', 'Day (opt.)')}
                    </label>
                    <input
                      id="sig-day"
                      data-testid="sig-day-input"
                      type="text"
                      maxLength={2}
                      placeholder="__"
                      value={sigParams.signingDay || ''}
                      onChange={(e) => {
                        touchedRef.current = true;
                        setSigParams((p) => ({
                          ...p,
                          signingDay: e.target.value.replace(/\D+/g, '').slice(0, 2),
                        }));
                      }}
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="sig-month" className="mb-1 block text-[11px] text-slate-600">
                      {t('Месяц', 'Month')}
                    </label>
                    <select
                      id="sig-month"
                      data-testid="sig-month-select"
                      value={sigParams.signingMonth || ''}
                      onChange={(e) => {
                        touchedRef.current = true;
                        setSigParams((p) => ({ ...p, signingMonth: e.target.value }));
                      }}
                      className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-xs text-slate-900"
                    >
                      <option value="">{t('— (от руки)', '— (blank)')}</option>
                      <option value="01">{t('01 · янв', '01 · Jan')}</option>
                      <option value="02">{t('02 · фев', '02 · Feb')}</option>
                      <option value="03">{t('03 · мар', '03 · Mar')}</option>
                      <option value="04">{t('04 · апр', '04 · Apr')}</option>
                      <option value="05">{t('05 · май', '05 · May')}</option>
                      <option value="06">{t('06 · июн', '06 · Jun')}</option>
                      <option value="07">{t('07 · июл', '07 · Jul')}</option>
                      <option value="08">{t('08 · авг', '08 · Aug')}</option>
                      <option value="09">{t('09 · сен', '09 · Sep')}</option>
                      <option value="10">{t('10 · окт', '10 · Oct')}</option>
                      <option value="11">{t('11 · ноя', '11 · Nov')}</option>
                      <option value="12">{t('12 · дек', '12 · Dec')}</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sig-year" className="mb-1 block text-[11px] text-slate-600">
                      {t('Год', 'Year')}
                    </label>
                    <input
                      id="sig-year"
                      data-testid="sig-year-input"
                      type="text"
                      maxLength={4}
                      placeholder="2026"
                      value={sigParams.year}
                      onChange={(e) => {
                        touchedRef.current = true;
                        setSigParams((p) => ({
                          ...p,
                          year: e.target.value.replace(/[^\d_]/g, '').slice(0, 4),
                        }));
                      }}
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {t(
                    'Оптимально задать месяц и год (например, __.12.2026), чтобы подписанты вписывали от руки только число.',
                    'Best practice: set Month + Year (e.g. 2026-12-__) and leave Day empty so each signatory handwrites only the day.',
                  )}
                </p>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="sig-z-rule" className="font-medium text-slate-700">
                    {t('Пример погашения «Z» со строки', 'Preview "Z-rule" from row')}
                  </label>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {sigParams.showZRuleFromRow === 0
                      ? t('Чистый бланк', 'Clean form')
                      : `${t('Строка', 'Row')} ${sigParams.showZRuleFromRow}`}
                  </span>
                </div>
                <input
                  id="sig-z-rule"
                  type="range"
                  min={0}
                  max={sigParams.rowCount}
                  step={1}
                  value={sigParams.showZRuleFromRow}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setSigParams((p) => ({
                      ...p,
                      showZRuleFromRow: parseInt(e.target.value, 10),
                    }));
                  }}
                  className="w-full accent-[#0f2942]"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {t(
                    'Синие поля в предпросмотре справа можно редактировать напрямую кликом (contenteditable). Оставьте «Лист №» пустым для универсальной раздачи волонтёрам.',
                    'Blue-highlighted fields in the live preview on the right can also be edited directly by clicking. Leave Sheet # blank for parallel distribution to volunteers.',
                  )}
                </p>
              </div>
            </>
          ) : tab === 'appendix' ? (
            <>
              <h2 className="border-b border-slate-200 pb-2.5 text-sm font-semibold text-slate-900">
                {t('Настройка альбомного приложения А4', 'A4 Landscape Appendix Settings')}
              </h2>

              <div>
                <label htmlFor="app-title" className="mb-1 block font-medium text-slate-700">
                  {t('Заголовок приложения', 'Appendix title')}
                </label>
                <input
                  id="app-title"
                  type="text"
                  value={appParams.title}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setAppParams((p) => ({ ...p, title: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="app-date" className="mb-1 block font-medium text-slate-700">
                  {t('Дата актуализации', 'As-of date')}
                </label>
                <input
                  id="app-date"
                  type="text"
                  value={appParams.dateLabel}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setAppParams((p) => ({ ...p, dateLabel: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="app-lead" className="mb-1 block font-medium text-slate-700">
                  {t('Методика и оговорки (вводный абзац)', 'Methodology & notes (lead paragraph)')}
                </label>
                <textarea
                  id="app-lead"
                  rows={3}
                  value={appParams.leadText}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setAppParams((p) => ({ ...p, leadText: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="app-conclusion" className="mb-1 block font-medium text-slate-700">
                  {t('Вывод для основного текста', 'Key conclusion for main petition')}
                </label>
                <textarea
                  id="app-conclusion"
                  rows={3}
                  value={appParams.conclusionText}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setAppParams((p) => ({ ...p, conclusionText: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            </>
          ) : null}
          {tab === 'rebuttal' && (
            <>
              <h2 className="border-b border-slate-200 pb-2.5 text-sm font-semibold text-slate-900">
                {t(
                  'Таблица разбора формальной отписки («Вторая волна»)',
                  'Anti-Brushoff Rebuttal & Question Matrix (2nd Wave)',
                )}
              </h2>
              <div>
                <label htmlFor="reb-title" className="mb-1 block font-medium text-slate-700">
                  {t('Заголовок документа', 'Document title')}
                </label>
                <input
                  id="reb-title"
                  type="text"
                  value={rebuttalParams.title}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setRebuttalParams((p) => ({ ...p, title: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="reb-oversight" className="mb-1 block font-medium text-slate-700">
                  {t('Надзорный / вышестоящий орган', 'Oversight / appellate body')}
                </label>
                <input
                  id="reb-oversight"
                  type="text"
                  value={rebuttalParams.oversightBody}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setRebuttalParams((p) => ({ ...p, oversightBody: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="reb-orig" className="mb-1 block font-medium text-slate-700">
                  {t('Реквизиты первичного обращения', 'Original filing reference')}
                </label>
                <input
                  id="reb-orig"
                  type="text"
                  value={rebuttalParams.originalFilingRef}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setRebuttalParams((p) => ({ ...p, originalFilingRef: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="reb-reply" className="mb-1 block font-medium text-slate-700">
                  {t('Реквизиты обжалуемой отписки', 'Contested agency reply reference')}
                </label>
                <input
                  id="reb-reply"
                  type="text"
                  value={rebuttalParams.agencyReplyRef}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setRebuttalParams((p) => ({ ...p, agencyReplyRef: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="reb-date" className="mb-1 block font-medium text-slate-700">
                  {t('Дата составления', 'Date compiled')}
                </label>
                <input
                  id="reb-date"
                  type="text"
                  value={rebuttalParams.dateLabel}
                  onChange={(e) => {
                    touchedRef.current = true;
                    setRebuttalParams((p) => ({ ...p, dateLabel: e.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                />
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                {t(
                  'Все ячейки таблицы и вопросы Q1–Q3 в предпросмотре справа редактируются кликом. Добавьте этот HTML и скан отписки (в 1-бит Ч/Б) поверх базового досье.',
                  'All table cells and questions Q1–Q3 in the live preview on the right are editable on click. Place this HTML + scanned reply (1-bit B&W) on top of your base dossier.',
                )}
              </p>
            </>
          )}

          <div className="space-y-2 border-t border-slate-200 pt-3.5">
            {tab === 'signature' ? (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="print-only-sheet-btn"
                    onClick={() => handlePrintPreview('only-sheet')}
                    className="flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-emerald-800"
                  >
                    <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('Только лист (Стр. 1)', 'Sheet Only (P. 1)')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="print-only-registry-btn"
                    onClick={() => handlePrintPreview('only-registry')}
                    className="flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-emerald-800"
                  >
                    <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('Только реестр (Стр. 2)', 'Registry Only (P. 2)')}</span>
                  </button>
                </div>
                <button
                  type="button"
                  data-testid="print-both-btn"
                  onClick={() => handlePrintPreview('both')}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0f2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#193d60]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Печать: Оба бланка / Сохранить PDF', 'Print: Both Forms / Save as PDF')}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handlePrintPreview('both')}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0f2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#193d60]"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Печать / Сохранить как векторный PDF', 'Print / Save as Vector PDF')}
              </button>
            )}
            <button
              type="button"
              data-testid="download-custom-template-btn"
              onClick={handleDownloadCustomized}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Скачать настроенный интерактивный HTML', 'Download Customized Interactive HTML')}
            </button>
            <button
              type="button"
              data-testid="download-raw-template-btn"
              onClick={handleDownloadRawRepoTemplate}
              className="flex w-full items-center justify-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              {tab === 'signature'
                ? t(
                    'Скачать автономный universal_signature_sheets.html',
                    'Download Standalone universal_signature_sheets.html',
                  )
                : tab === 'rebuttal'
                  ? t(
                      'Скачать автономный rebuttal_brushoff_matrix.html',
                      'Download Standalone rebuttal_brushoff_matrix.html',
                    )
                  : t(
                      'Скачать чистый исходник из templates/',
                      'Download Raw Template from templates/',
                    )}
            </button>
          </div>
        </section>

        {/* Right Live Preview */}
        <section className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {t('Предпросмотр', 'Live Preview')} (
              {tab === 'signature'
                ? t(
                    'A4 книжная · Лист (Стр. 1) + Сводный реестр (Стр. 2)',
                    'A4 Portrait · Sheet (P. 1) + Summary Registry (P. 2)',
                  )
                : tab === 'rebuttal'
                  ? t('A4 альбомная · Разбор отписки + Вопросы Q1..QN', 'A4 Landscape · Rebuttal + Question Matrix')
                  : t('A4 альбомная', 'A4 Landscape')}
              )
            </span>
            <span className="font-mono">
              {locale === 'en' ? 'templates/en/' : 'templates/'}
              {tab === 'signature'
                ? 'universal_signature_sheets.html'
                : tab === 'rebuttal'
                  ? 'rebuttal_brushoff_matrix.html'
                  : 'appendix-table-landscape.html'}
            </span>
          </div>
          <div className="paper-preview overflow-hidden rounded-md border border-slate-200 bg-slate-100">
            <iframe
              ref={iframeRef}
              data-testid="template-preview-iframe"
              title={t('Предпросмотр печатного шаблона', 'Print template preview')}
              srcDoc={previewHtml}
              className="paper-preview h-[720px] w-full bg-white"
            />
          </div>
        </section>
      </div>
    </div>
  );
};
