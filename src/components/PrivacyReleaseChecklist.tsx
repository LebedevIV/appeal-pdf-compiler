/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useMemo, useState } from 'react';
import { Check, Copy, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { CompilationResult, PrivacyRisk } from '../types/compiler';
import { useLocale } from '../i18n/LocaleContext';
import { PdfInspectorPanel } from './PdfInspectorPanel';

interface PrivacyReleaseChecklistProps {
  privacyRisks: PrivacyRisk[];
  compilation: CompilationResult | null;
  projectTitle?: string;
}

export const PrivacyReleaseChecklist: React.FC<PrivacyReleaseChecklistProps> = ({
  privacyRisks,
  compilation,
  projectTitle,
}) => {
  const { locale, t } = useLocale();
  const isEn = locale === 'en';
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [releaseTag, setReleaseTag] = useState('v2.0-rev2-2026-11-21');
  const [caseSlug, setCaseSlug] = useState('civic-appeal-case-2026');
  const [copiedNotes, setCopiedNotes] = useState(false);

  const manualChecks = useMemo(
    () => [
      {
        id: 'no-signatures',
        label: t(
          'Сканы подписных листов с ФИО, телефонами и подписями граждан исключены из публичного PDF и Git-коммитов — используйте режим «Публичная (без ПДн)» или выключатели разделов (ст. 10.1 ФЗ № 152-ФЗ; безопасно для группы поддержки).',
          'Scanned signature sheets containing full names, phone numbers, and signatures are excluded from the public PDF and Git commits — use "Public (No PII)" build mode or per-section exclude switches (GDPR / FZ-152; safe for supporter review).',
        ),
      },
      {
        id: 'no-home-address',
        label: t(
          'Из публичного текста обращения удалён точный домашний адрес (оставлен только город и публичный e-mail для связи).',
          'Exact home/apartment street addresses have been removed from the public petition text (only city and public coordinator email remain).',
        ),
      },
      {
        id: 'no-private-cloud',
        label: t(
          'Удалены ссылки на облачные папки с оригиналами подписных листов (оставлены только папки с официальными ответами ведомств и фотофиксацией).',
          'Cloud folder links containing raw signature sheets have been removed (only public official replies, statutes, and photo evidence remain).',
        ),
      },
      {
        id: 'heavy-in-releases',
        label: t(
          'Тяжёлые PDF (несжатый оригинал и сжатый пакет) прикреплены в Releases с хэшем SHA-256, а не в обычные коммиты Git.',
          'Large compiled PDFs (uncompressed reference & compressed portal edition) are attached to Releases with SHA-256 digests rather than committed directly to Git.',
        ),
      },
      {
        id: 'mirrors-check',
        label: t(
          'Проверена доступность публичной ссылки на GitVerse и зеркала на Яндекс.Диске для служебных ПК госорганов РФ.',
          'Public repository and redundant cloud mirror links have been verified as accessible without login from target agency networks.',
        ),
      },
    ],
    [t],
  );

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const completedCount = manualChecks.filter((c) => checkedIds[c.id]).length;
  const allReady = completedCount === manualChecks.length && privacyRisks.length === 0;

  const releaseNotesText = useMemo(() => {
    const sha =
      compilation?.sha256Hex ||
      (isEn
        ? '<compile PDF to auto-fill SHA-256>'
        : '<выполните компиляцию для автоподстановки SHA-256>');
    const kb = compilation
      ? `${compilation.totalKB} ${isEn ? 'KB' : 'КБ'}`
      : isEn
        ? '<size KB>'
        : '<размер КБ>';
    const pages = compilation
      ? `${compilation.totalPages} ${isEn ? 'pp.' : 'л.'}`
      : isEn
        ? '<page count>'
        : '<число листов>';

    if (isEn) {
      return [
        `## Release ${releaseTag} (${caseSlug}) — Public Anonymized Edition`,
        '',
        '### Release Artifacts',
        `- \`Appeal_Portal_Compressed_2MB.pdf\` — single portal-ready PDF package (${pages}, ${kb})`,
        '- `Appeal_Full_Uncompressed_Original.pdf` — uncompressed archival reference PDF (anonymized edition)',
        '',
        '### SHA-256 Checksum (Compressed Package)',
        '```text',
        sha,
        '```',
        '',
        '### Privacy & PII Hygiene Verification',
        '- Personal data of signatories (wet-ink signature sheets, personal phone numbers, residential street/apartment addresses) has been excluded from this public archive and submitted solely to the authorized public addressees.',
      ].join('\n');
    }

    return [
      `## Релиз ${releaseTag} (${caseSlug}) — Публичная обезличенная редакция`,
      '',
      '### Состав артефактов релиза',
      `- \`Paket_Gosduma_compressed_2MB.pdf\` — единый сжатый пакет (${pages}, ${kb})`,
      '- `Paket_Full_Uncompressed_Original.pdf` — эталонный пакет без сжатия (обезличенная редакция)',
      '',
      '### Контрольная сумма SHA-256 (сжатый пакет)',
      '```text',
      sha,
      '```',
      '',
      '### Проверка ФЗ № 152-ФЗ',
      '- Персональные данные подписантов (подписные листы, телефоны, домашние адреса) исключены из публичного архива и направлены исключительно адресатам обращения.',
    ].join('\n');
  }, [compilation, releaseTag, caseSlug, isEn]);

  const handleCopyReleaseNotes = async () => {
    try {
      await navigator.clipboard.writeText(releaseNotesText);
      setCopiedNotes(true);
      setTimeout(() => setCopiedNotes(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-6 sm:px-6">
      <div className="mb-6 border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {t(
            'Публикация в Open Source: контроль ФЗ-152, Releases и GitHub → GitVerse',
            'Open Source Publishing: Privacy Gate (GDPR / PII / FZ-152) & Releases',
          )}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>
            {t(
              'Модульная схема: Ядро + Репозитории кейсов',
              'Modular model: Compiler Core + Case Repositories',
            )}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t(
              'Защита от утечки персданных в Git-историю',
              'Prevents accidental PII leaks into permanent Git history',
            )}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t('Генератор описания релиза с SHA-256', 'SHA-256 Release Notes Generator')}
          </span>
        </div>
      </div>

      <div className="mb-6">
        <PdfInspectorPanel compilation={compilation} projectTitle={projectTitle} />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Privacy Gate & Manual Checklist */}
        <section className="space-y-5 lg:col-span-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                {allReady ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
                )}
                <h2 className="text-sm font-semibold text-slate-900">
                  {t(
                    'Предпубликационный чек-лист ФЗ № 152-ФЗ',
                    'Pre-Publication Privacy & PII Checklist',
                  )}
                </h2>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                {completedCount} / {manualChecks.length}
              </span>
            </div>

            {privacyRisks.length > 0 && (
              <div className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                <p className="font-semibold">
                  {t(
                    `Автосканер обнаружил потенциальные персональные данные в текущем пакете (${privacyRisks.length}):`,
                    `Automated scanner detected potential personal data in the current package (${privacyRisks.length}):`,
                  )}
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  {privacyRisks.map((r, idx) => (
                    <li key={idx}>
                      <strong>{r.sectionTitle}:</strong> {r.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-4 divide-y divide-slate-100">
              {manualChecks.map((item) => (
                <label
                  key={item.id}
                  className="flex cursor-pointer items-start gap-3 py-3 text-xs leading-relaxed text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedIds[item.id])}
                    onChange={() => toggleCheck(item.id)}
                    className="mt-0.5 rounded border-slate-300 text-[#0f2942]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <div
              className={`mt-4 rounded-md border px-3.5 py-2.5 text-xs font-medium ${
                allReady
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              {allReady
                ? t(
                    'Готово к публикации: автосканер чист и все контрольные пункты ФЗ-152 подтверждены.',
                    'Ready to publish: automated scanner is clean and all privacy checks are confirmed.',
                  )
                : t(
                    'Отметьте все пункты проверки и устраните предупреждения автосканера перед коммитом в публичный репозиторий.',
                    'Confirm every checklist item and resolve all scanner warnings before committing to a public repository.',
                  )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-700">
            <h2 className="border-b border-slate-200 pb-2.5 text-sm font-semibold text-slate-900">
              {t(
                'Модульная связка GitHub + GitVerse',
                'Modular Repository Workflow (GitHub / Mirrors)',
              )}
            </h2>
            {isEn ? (
              <ol className="mt-3 list-decimal space-y-2 pl-5">
                <li>
                  Maintain the open-source <strong>Core Compiler</strong> (
                  <code>appeal-pdf-compiler</code>) under <strong>MIT</strong> and host
                  the static bundle on GitHub Pages (or any static mirror).
                </li>
                <li>
                  Create a dedicated <strong>Case Repository</strong> for each collective petition
                  (e.g., <code>transit-safety-appeal-2026</code>) containing <code>README.md</code>,
                  the anonymized <code>appeal-project.json</code>, <code>appeal/</code>,{' '}
                  <code>appendices-html/</code>, and <code>official-responses/</code>.
                </li>
                <li>
                  Publish heavy compiled PDFs exclusively inside <strong>Releases</strong> along
                  with their SHA-256 digest so Git history stays fast and lightweight.
                </li>
                <li>
                  Mirror public evidence across at least two cloud providers so officials can open
                  originals reliably regardless of regional network policies.
                </li>
              </ol>
            ) : (
              <ol className="mt-3 list-decimal space-y-2 pl-5">
                <li>
                  Создайте бесплатную <strong>Организацию</strong> на GitHub и на GitVerse с единым
                  именем (например, <code>pravovoy-kontrol</code> или <code>civic-taran</code>).
                </li>
                <li>
                  Разместите данный репозиторий <strong>Ядра</strong> (
                  <code>appeal-pdf-compiler</code>) на GitHub, затем импортируйте его в GitVerse и
                  включите <strong>Pages</strong> на обеих площадках.
                </li>
                <li>
                  Под каждое конкретное обращение создавайте отдельный{' '}
                  <strong>репозиторий Кейса</strong> (например,{' '}
                  <code>kicksharing-law-appeal-2026</code>) с <code>README.md</code>,{' '}
                  <code>appeal-project.json</code>, папками <code>appeal/</code>,{' '}
                  <code>appendices-html/</code>, <code>official-responses/</code> и шаблонами{' '}
                  <code>Issues</code>.
                </li>
                <li>
                  В официальных обращениях и на листовках для госорганов РФ указывайте ссылку на{' '}
                  <strong>GitVerse</strong> и <strong>Яндекс.Диск</strong> (гарантированное открытие
                  без ограничений на ведомственных ПК).
                </li>
              </ol>
            )}
          </div>
        </section>

        {/* Right: Release Notes & SHA-256 Builder */}
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {t(
                'Генератор описания Release (GitHub / GitVerse)',
                'Release Notes Generator (GitHub / GitVerse)',
              )}
            </h2>
            <button
              type="button"
              onClick={handleCopyReleaseNotes}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#193d60]"
            >
              {copiedNotes ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Скопировано', 'Copied')}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Копировать текст релиза', 'Copy Release Notes')}
                </>
              )}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div>
              <label htmlFor="rel-tag" className="mb-1 block font-medium text-slate-700">
                {t('Тег релиза', 'Release tag')}
              </label>
              <input
                id="rel-tag"
                type="text"
                value={releaseTag}
                onChange={(e) => setReleaseTag(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="rel-slug" className="mb-1 block font-medium text-slate-700">
                {t('Имя репозитория кейса', 'Case repository slug')}
              </label>
              <input
                id="rel-slug"
                type="text"
                value={caseSlug}
                onChange={(e) => setCaseSlug(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="mt-4">
            <label
              htmlFor="release-notes-box"
              className="mb-1.5 block text-xs font-medium text-slate-600"
            >
              {t(
                'Готовый Markdown для раздела Releases (подставляет SHA-256 последнего собранного PDF):',
                'Ready-to-paste Markdown for Releases (auto-fills SHA-256 from your latest compiled PDF):',
              )}
            </label>
            <textarea
              id="release-notes-box"
              rows={14}
              readOnly
              value={releaseNotesText}
              className="w-full rounded-md border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800"
            />
          </div>
        </section>
      </div>
    </div>
  );
};
