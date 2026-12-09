/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  FileUp,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { CompilationResult } from '../types/compiler';
import { useLocale } from '../i18n/LocaleContext';
import {
  compareSha256Hash,
  inspectCompiledPdfBytes,
  type PdfInspectionReport,
} from '../lib/pdfInspector';

interface PdfInspectorPanelProps {
  compilation: CompilationResult | null;
  projectTitle?: string;
}

export const PdfInspectorPanel: React.FC<PdfInspectorPanelProps> = ({
  compilation,
  projectTitle,
}) => {
  const { locale, t } = useLocale();
  const [report, setReport] = useState<PdfInspectionReport | null>(null);
  const [expectedHash, setExpectedHash] = useState('');
  const [isInspecting, setIsInspecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedSha, setCopiedSha] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runInspection = async (bytes: Uint8Array | ArrayBuffer, fileName: string) => {
    setIsInspecting(true);
    setErrorMsg('');
    try {
      const next = await inspectCompiledPdfBytes(bytes, fileName, {
        expectedSha256: expectedHash,
        locale,
      });
      setReport(next);
    } catch (err) {
      setReport(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(
              'Не удалось разобрать PDF (файл повреждён или зашифрован).',
              'Failed to inspect PDF (file may be corrupted or encrypted).',
            ),
      );
    } finally {
      setIsInspecting(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const buf = await file.arrayBuffer();
    await runInspection(buf, file.name);
  };

  const handleInspectCurrentBuild = async () => {
    if (!compilation) return;
    const label = projectTitle?.trim() ? `${projectTitle.trim()}.pdf` : 'Compiled_Appeal.pdf';
    await runInspection(compilation.pdfBytes, label);
  };

  const liveMatch = report
    ? compareSha256Hash(report.sha256Hex, expectedHash)
    : { status: 'not_provided' as const, normalizedExpected: '' };

  const handleCopySha = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.sha256Hex);
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <section
      id="pdf-inspector-panel"
      data-testid="pdf-inspector-panel"
      aria-label={t('Локальный верификатор и инспектор PDF', 'Local PDF SHA-256 Verifier & Auditor')}
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[#0f2942]">
            <FileSearch className="h-4.5 w-4.5 text-sky-700" aria-hidden="true" />
            <span>
              {t(
                'Локальный верификатор SHA-256 и аудит метаданных PDF',
                'Local PDF SHA-256 Verifier & Metadata Privacy Auditor',
              )}
            </span>
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {t(
              '100% в браузере: сверьте контрольную сумму SHA-256 готового PDF с описью или релизом, проверьте закладки, вшитый шаблон APC1 и отсутствие утечек ПДн / локальных путей в метаданных.',
              '100% browser-local: verify any PDF file SHA-256 digest against an inventory or GitHub release, inspect bookmarks and embedded APC1 templates, and audit PDF metadata for PII or local disk path leaks.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={handleFilePick}
          />
          <button
            type="button"
            data-testid="pdf-inspector-upload-btn"
            disabled={isInspecting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('Выбрать PDF с диска', 'Choose PDF from disk')}</span>
          </button>

          {compilation && (
            <button
              type="button"
              data-testid="pdf-inspector-current-btn"
              disabled={isInspecting}
              onClick={handleInspectCurrentBuild}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#163a5f] disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Проверить текущий собранный PDF', 'Inspect last compiled PDF')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Reference SHA-256 verification input */}
      <div className="mt-4">
        <label
          htmlFor="pdf-inspector-expected-sha"
          className="block text-xs font-semibold text-slate-700"
        >
          {t(
            'Эталонный SHA-256 из описи или релиза (опционально — для сверки подлинности):',
            'Expected SHA-256 digest from inventory or release notes (optional verification):',
          )}
        </label>
        <input
          id="pdf-inspector-expected-sha"
          data-testid="pdf-inspector-sha-input"
          type="text"
          value={expectedHash}
          onChange={(e) => setExpectedHash(e.target.value)}
          placeholder={t(
            'Вставьте 64-символьный SHA-256 хеш для мгновенной сверки...',
            'Paste a 64-character hex SHA-256 digest for instant comparison...',
          )}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0f2942] focus:bg-white focus:outline-none"
        />
      </div>

      {errorMsg && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {report && (
        <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
          {/* Top summary metrics & SHA-256 verdict */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-slate-900">{report.fileName}</span>
                <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-700">
                  {report.sizeKB} {t('КБ', 'KB')} · {report.pageCount} {t('стр.', 'pp.')}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-1.5">
                <code
                  data-testid="pdf-inspector-computed-sha"
                  className="block flex-1 break-all rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800"
                >
                  {report.sha256Hex}
                </code>
                <button
                  type="button"
                  onClick={handleCopySha}
                  aria-label={t('Копировать SHA-256', 'Copy SHA-256')}
                  className="shrink-0 rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                >
                  {copiedSha ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              {liveMatch.status !== 'not_provided' && (
                <div
                  data-testid="pdf-inspector-match-badge"
                  className={`mt-2.5 flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                    liveMatch.status === 'match'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                      : liveMatch.status === 'mismatch'
                        ? 'border border-red-200 bg-red-50 text-red-800'
                        : 'border border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {liveMatch.status === 'match' && (
                    <>
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {t(
                          'SHA-256 СОВПАДАЕТ — файл подлинный и не изменялся.',
                          'SHA-256 MATCHES — file integrity verified.',
                        )}
                      </span>
                    </>
                  )}
                  {liveMatch.status === 'mismatch' && (
                    <>
                      <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {t(
                          'НЕСОВПАДЕНИЕ SHA-256 — файл отличается от эталона!',
                          'SHA-256 MISMATCH — file bytes differ from the reference hash!',
                        )}
                      </span>
                    </>
                  )}
                  {liveMatch.status === 'invalid_expected' && (
                    <>
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {t(
                          `Введено ${liveMatch.normalizedExpected.length} из 64 hex-символов SHA-256.`,
                          `Entered ${liveMatch.normalizedExpected.length} of 64 SHA-256 hex characters.`,
                        )}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Structure, Template & Portal Fit */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[11px] text-slate-500">
                    {t('Вшитый шаблон APC1', 'Embedded APC1 Template')}
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {report.hasEmbeddedTemplate
                      ? t(
                          `Есть (v${report.embeddedTemplateVersion ?? '?'}, разд.: ${report.embeddedTemplateSectionsCount ?? '?'})`,
                          `Present (v${report.embeddedTemplateVersion ?? '?'}, ${report.embeddedTemplateSectionsCount ?? '?'} sections)`,
                        )
                      : t('Нет', 'Not present')}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">
                    {t('Закладки PDF (/Outlines)', 'PDF Bookmarks (/Outlines)')}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 font-semibold text-slate-900">
                    <Bookmark className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                    <span>{report.outlineCount}</span>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-medium">
                <span
                  className={`rounded px-2 py-0.5 ${
                    report.portalFit.fits2MB
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {report.portalFit.fits2MB ? '✓' : '✕'} ≤ 2 MB
                </span>
                <span
                  className={`rounded px-2 py-0.5 ${
                    report.portalFit.fits5MB
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {report.portalFit.fits5MB ? '✓' : '✕'} ≤ 5 MB
                </span>
                <span
                  className={`rounded px-2 py-0.5 ${
                    report.portalFit.fits10MB
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {report.portalFit.fits10MB ? '✓' : '✕'} ≤ 10 MB
                </span>
              </div>
            </div>
          </div>

          {/* Audit findings */}
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-slate-800">
              {t('Аудит приватности (ФЗ-152) и метаданных', 'Privacy & Metadata Audit')}
            </h3>
            {report.findings.map((finding, idx) => (
              <div
                key={`${finding.code}-${idx}`}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                  finding.severity === 'ok'
                    ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                    : finding.severity === 'risk'
                      ? 'border-red-200 bg-red-50/90 text-red-900'
                      : 'border-amber-200 bg-amber-50/90 text-amber-950'
                }`}
              >
                {finding.severity === 'ok' ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : (
                  <ShieldAlert
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      finding.severity === 'risk' ? 'text-red-600' : 'text-amber-600'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <span>{finding.message}</span>
              </div>
            ))}
          </div>

          {/* Raw PDF Info dictionary table */}
          <details className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs">
            <summary className="cursor-pointer font-semibold text-slate-800">
              {t('Подробные метаданные PDF и дерево закладок', 'Detailed PDF Metadata & Outline Tree')}
            </summary>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Title: </span>
                <span className="font-mono text-slate-900">{report.metadata.title || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Author: </span>
                <span className="font-mono text-slate-900">{report.metadata.author || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Creator: </span>
                <span className="font-mono text-slate-900">{report.metadata.creator || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Producer: </span>
                <span className="font-mono text-slate-900">{report.metadata.producer || '—'}</span>
              </div>
            </div>
            {report.topOutlines.length > 0 && (
              <div className="mt-3 border-t border-slate-200 pt-2">
                <div className="font-semibold text-slate-700">
                  {t('Верхний уровень закладок:', 'Top-level bookmarks:')}
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                  {report.topOutlines.map((title, i) => (
                    <li key={`${title}-${i}`}>{title}</li>
                  ))}
                </ul>
              </div>
            )}
          </details>
        </div>
      )}
    </section>
  );
};
