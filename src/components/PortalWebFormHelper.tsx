/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, FileText, RefreshCw } from 'lucide-react';
import type { PortalPreset, SectionItem } from '../types/compiler';
import { isChapterDivider } from '../lib/compilerLogic';
import {
  WEB_FORM_TEXT_LIMIT_PRESETS,
  buildPortalWebFormReport,
  resolveWebFormTextLimit,
  selectDefaultWebFormSectionId,
  type WebFormTextLimitPresetId,
} from '../lib/portalWebForm';
import { useLocale } from '../i18n/LocaleContext';

interface PortalWebFormHelperProps {
  sections: SectionItem[];
  selectedPreset?: PortalPreset;
  summaryText: string;
  extractPlainText: (section: SectionItem) => Promise<string>;
  piiMaskPhrases?: string[];
  isPublicNoPii?: boolean;
}

export const PortalWebFormHelper: React.FC<PortalWebFormHelperProps> = ({
  sections,
  selectedPreset,
  summaryText,
  extractPlainText,
  piiMaskPhrases,
  isPublicNoPii = false,
}) => {
  const { locale, t } = useLocale();
  const numLocale = locale === 'en' ? 'en-US' : 'ru-RU';

  const selectableSections = useMemo(
    () =>
      sections.filter(
        (s) => !s.excluded && !isChapterDivider(s) && s.sources.some((src) => !src.excluded),
      ),
    [sections],
  );

  const defaultSectionId = useMemo(
    () => selectDefaultWebFormSectionId(sections),
    [sections],
  );

  const [selectedSectionId, setSelectedSectionId] = useState<number | null>(defaultSectionId);
  const [textLimitOverride, setTextLimitOverride] = useState<WebFormTextLimitPresetId>('auto');
  const [appendSummary, setAppendSummary] = useState<boolean>(true);
  const [bodyDraft, setBodyDraft] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractNonce, setExtractNonce] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);

  // Keep selected section valid as user adds/removes/excludes sections
  useEffect(() => {
    if (
      selectedSectionId === null ||
      !selectableSections.some((s) => s.id === selectedSectionId)
    ) {
      setSelectedSectionId(defaultSectionId);
    }
  }, [selectedSectionId, selectableSections, defaultSectionId]);

  const activeSection = useMemo(
    () => selectableSections.find((s) => s.id === selectedSectionId) ?? null,
    [selectableSections, selectedSectionId],
  );

  // Build a lightweight fingerprint of the active section's sources so edits trigger re-extraction
  const sectionSourceFingerprint = useMemo(() => {
    if (!activeSection) return '';
    return activeSection.sources
      .filter((s) => !s.excluded)
      .map((s) =>
        [
          s.id,
          s.kind,
          s.fileName,
          s.file?.size ?? 0,
          s.file?.lastModified ?? 0,
          s.inlineHeading.length,
          s.inlineText.length,
          s.cache.rawBuffer?.byteLength ?? 0,
          s.cache.rawHtml?.length ?? 0,
          s.cache.extractedText?.length ?? 0,
        ].join(':'),
      )
      .join('|');
  }, [activeSection]);

  useEffect(() => {
    let cancelled = false;
    if (!activeSection) {
      setBodyDraft('');
      setIsExtracting(false);
      return;
    }

    setIsExtracting(true);
    extractPlainText(activeSection)
      .then((text) => {
        if (!cancelled) {
          setBodyDraft(text);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBodyDraft('');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsExtracting(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSection?.id, sectionSourceFingerprint, extractNonce, extractPlainText]);

  const resolvedLimit = useMemo(
    () =>
      resolveWebFormTextLimit({
        overrideId: textLimitOverride,
        portalPresetMaxChars: selectedPreset?.maxTextChars ?? null,
        portalPresetShortLabel: selectedPreset?.shortLabel,
        locale,
      }),
    [textLimitOverride, selectedPreset?.maxTextChars, selectedPreset?.shortLabel, locale],
  );

  const activePiiPhrases = isPublicNoPii ? piiMaskPhrases : undefined;
  const report = useMemo(
    () =>
      buildPortalWebFormReport({
        bodyText: bodyDraft,
        summaryText,
        includeSummary: appendSummary,
        maxTextChars: resolvedLimit.maxTextChars,
        locale,
        piiMaskPhrases: activePiiPhrases,
      }),
    [bodyDraft, summaryText, appendSummary, resolvedLimit.maxTextChars, locale, activePiiPhrases],
  );

  const handleCopy = async () => {
    if (!report.combinedText) return;
    try {
      await navigator.clipboard.writeText(report.combinedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const el = document.getElementById('portal-webform-textarea') as HTMLTextAreaElement | null;
      if (el) {
        el.select();
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    }
  };

  const formattedChars = report.charCount.toLocaleString(numLocale);
  const formattedLimit = report.limitChars ? report.limitChars.toLocaleString(numLocale) : null;
  const clampedPct = Math.min(100, Math.max(0, report.percentUsed));

  const badgeTone =
    report.status === 'over_limit'
      ? 'border-rose-300 bg-rose-50 text-rose-800'
      : report.status === 'near_limit'
        ? 'border-amber-300 bg-amber-50 text-amber-800'
        : report.status === 'empty'
          ? 'border-slate-200 bg-slate-50 text-slate-500'
          : 'border-emerald-300 bg-emerald-50 text-emerald-800';

  const barTone =
    report.status === 'over_limit'
      ? 'bg-rose-600'
      : report.status === 'near_limit'
        ? 'bg-amber-500'
        : 'bg-emerald-600';

  return (
    <div
      data-testid="portal-webform-panel"
      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-[#0f2942]" aria-hidden="true" />
          <h3 className="text-xs font-semibold text-slate-900">
            {t('Текст для веб-анкеты приёмной', 'Portal Web-Form Plain Text')}
          </h3>
          <span
            data-testid="webform-char-badge"
            className={`inline-flex shrink-0 items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${badgeTone}`}
          >
            {formattedLimit
              ? `${formattedChars} / ${formattedLimit} ${t('зн.', 'chars')}`
              : `${formattedChars} ${t('зн.', 'chars')}`}
          </span>
          {activePiiPhrases && activePiiPhrases.length > 0 && (
            <span
              data-testid="webform-pii-masked-badge"
              className="inline-flex shrink-0 items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900"
            >
              {t(
                `ПДн скрыты (${activePiiPhrases.length})`,
                `PII masked (${activePiiPhrases.length})`,
              )}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          disabled={!report.combinedText}
          data-testid="webform-copy-btn"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              {t('Скопировано', 'Copied')}
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Копировать для веб-анкеты', 'Copy for Portal Form')}
            </>
          )}
        </button>
      </div>

      {/* Controls row: source section selector + append SHA-256 summary + refresh */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <label className="flex min-w-[200px] flex-1 items-center gap-1.5 text-[11px] text-slate-600">
          <span className="shrink-0 font-medium">{t('Источник:', 'Source:')}</span>
          <select
            data-testid="webform-section-select"
            value={selectedSectionId !== null ? String(selectedSectionId) : ''}
            onChange={(e) => setSelectedSectionId(e.target.value ? Number(e.target.value) : null)}
            disabled={selectableSections.length === 0}
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
          >
            {selectableSections.length === 0 ? (
              <option value="">
                {t('Добавьте текстовый раздел обращения', 'Add a petition text section')}
              </option>
            ) : (
              selectableSections.map((sec) => (
                <option key={sec.id} value={String(sec.id)}>
                  {sec.title}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="flex min-w-[210px] items-center gap-1.5 text-[11px] text-slate-600">
          <span className="shrink-0 font-medium">{t('Лимит поля:', 'Field cap:')}</span>
          <select
            data-testid="webform-limit-preset-select"
            value={textLimitOverride}
            onChange={(e) => setTextLimitOverride(e.target.value as WebFormTextLimitPresetId)}
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
          >
            <option value="auto">
              {selectedPreset?.maxTextChars
                ? t(
                    `Авто (${selectedPreset.maxTextChars.toLocaleString(numLocale)} зн. — из приёмной)`,
                    `Auto (${selectedPreset.maxTextChars.toLocaleString(numLocale)} chars — portal preset)`,
                  )
                : t('Авто (из выбранной приёмной)', 'Auto (from selected portal)')}
            </option>
            {WEB_FORM_TEXT_LIMIT_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {locale === 'en' ? preset.labelEn : preset.labelRu}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-700">
          <input
            type="checkbox"
            data-testid="webform-append-summary-toggle"
            checked={appendSummary}
            onChange={(e) => setAppendSummary(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0f2942]"
          />
          <span>
            {t('Добавить в конец опись SHA-256', 'Append SHA-256 inventory')}
          </span>
        </label>

        <button
          type="button"
          onClick={() => setExtractNonce((n) => n + 1)}
          disabled={!activeSection || isExtracting}
          data-testid="webform-refresh-btn"
          title={t(
            'Переизвлечь чистый текст из выбранного раздела',
            'Re-extract plain text from the selected section',
          )}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <RefreshCw
            className={`h-3 w-3 ${isExtracting ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {t('Обновить', 'Refresh')}
        </button>
      </div>

      {/* Slim portal character budget bar when the selected portal enforces a cap */}
      {report.limitChars !== null && (
        <div className="mt-2">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
            <span>
              {resolvedLimit.label
                ? t(
                    `Лимит текстового поля (${resolvedLimit.label}): ${formattedLimit} зн.`,
                    `Portal text-box limit (${resolvedLimit.label}): ${formattedLimit} chars`,
                  )
                : t(`Лимит поля: ${formattedLimit} зн.`, `Field limit: ${formattedLimit} chars`)}
            </span>
            <span className="font-mono tabular-nums">
              {report.remainingChars !== null && report.remainingChars >= 0
                ? t(
                    `Осталось: ${report.remainingChars.toLocaleString(numLocale)} зн. (${report.percentUsed}%)`,
                    `Remaining: ${report.remainingChars.toLocaleString(numLocale)} chars (${report.percentUsed}%)`,
                  )
                : t(
                    `Превышение: +${Math.abs(report.remainingChars || 0).toLocaleString(numLocale)} зн.`,
                    `Over limit by +${Math.abs(report.remainingChars || 0).toLocaleString(numLocale)} chars`,
                  )}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full transition-all ${barTone}`}
              style={{ width: `${clampedPct}%` }}
            />
          </div>
        </div>
      )}

      {report.status === 'over_limit' && report.remainingChars !== null && (
        <div
          role="alert"
          data-testid="webform-overlimit-alert"
          className="mt-2 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-900"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
          <span>
            {t(
              `Текст превышает лимит поля выбранной приёмной на ${Math.abs(report.remainingChars).toLocaleString(numLocale)} зн. Сократите текст прямо в поле ниже или оставьте в веб-анкете краткое резюме со ссылкой на приложенный PDF-пакет.`,
              `Text exceeds this portal's web-form character limit by ${Math.abs(report.remainingChars).toLocaleString(numLocale)} chars. Trim the text directly below or paste a concise executive summary referencing the attached PDF dossier.`,
            )}
          </span>
        </div>
      )}

      <div className="mt-2.5">
        <textarea
          id="portal-webform-textarea"
          data-testid="webform-textarea"
          rows={5}
          value={report.combinedText}
          onChange={(e) => {
            // If user edits manually, keep full edit inside draft and disable auto-reappend
            // only if they deleted the appended summary, otherwise keep draft synced cleanly
            const nextVal = e.target.value;
            if (appendSummary && summaryText.trim() && nextVal.endsWith(summaryText.trim())) {
              const stripped = nextVal
                .slice(0, nextVal.length - summaryText.trim().length)
                .replace(/\n{1,2}$/, '');
              setBodyDraft(stripped);
            } else {
              if (appendSummary && summaryText.trim()) {
                setAppendSummary(false);
              }
              setBodyDraft(nextVal);
            }
          }}
          placeholder={t(
            'Выберите раздел обращения (текст, DOCX, HTML, PDF или Google Doc) — чистый текст без лишней разметки и с описью SHA-256 появится здесь для вставки в веб-анкету приёмной...',
            'Select your petition section (inline text, DOCX, HTML, PDF, or Google Doc) — clean plain text with optional SHA-256 inventory will appear here ready to paste into the portal form...',
          )}
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-[#0f2942] focus:outline-none"
        />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
          <span>
            {t(
              'Очищено от HTML-тегов и лишнего форматирования; текст можно подправить вручную перед копированием.',
              'Stripped of HTML tags and excess formatting; you can edit directly before copying.',
            )}
          </span>
          <span className="font-mono tabular-nums">
            {t(
              `Слов: ${report.wordCount.toLocaleString(numLocale)}`,
              `Words: ${report.wordCount.toLocaleString(numLocale)}`,
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
