/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { RedactionRect, RedactionScope, SourceItem } from '../types/compiler';
import { useLocale } from '../i18n/LocaleContext';
import {
  countRedactionsByScope,
  getRedactionsForPage,
  mapNormalizedRectToCanvasPixels,
  normalizeRedactionRect,
  normalizeRedactionScope,
} from '../lib/pdfRedaction';
import { loadImageFromFile, rotateCanvasClockwise } from '../lib/pdf/pdfRasterUtils';
import { normalizePageRotation } from '../lib/compilerLogic';
import {
  compileStandaloneRedactedSourcePdf,
  triggerBlobDownload,
} from '../lib/pdfEngine';

interface RedactionModalProps {
  isOpen: boolean;
  sectionTitle: string;
  isSectionPii?: boolean;
  source: SourceItem | null;
  onClose: () => void;
  onSave: (redactions: RedactionRect[]) => void;
}

export const RedactionModal: React.FC<RedactionModalProps> = ({
  isOpen,
  sectionTitle,
  isSectionPii = false,
  source,
  onClose,
  onSave,
}) => {
  const { locale, t } = useLocale();
  const [draftRects, setDraftRects] = useState<RedactionRect[]>([]);
  const [activeScope, setActiveScope] = useState<RedactionScope>('public_only');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [previewOpaque, setPreviewOpaque] = useState(true);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [dragState, setDragState] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseImageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  // Sync draft redactions when modal opens for a source
  useEffect(() => {
    if (!isOpen || !source) return;
    const initial = (source.redactions || []).map((r) => ({ ...r }));
    setDraftRects(initial);
    const counts = countRedactionsByScope(initial);
    setActiveScope(
      counts.total > 0 && counts.allBuilds === counts.total ? 'all_builds' : 'public_only',
    );
    setCurrentPage(1);
    setTotalPages(1);
    setLoadError('');
    setExportFeedback(null);
    setIsExportingPdf(false);
    setDragState(null);
    pdfDocRef.current = null;
  }, [isOpen, source]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const redrawOverlay = useCallback(() => {
    const target = canvasRef.current;
    const base = baseImageCanvasRef.current;
    if (!target || !base) return;
    if (target.width !== base.width || target.height !== base.height) {
      target.width = base.width;
      target.height = base.height;
    }
    const ctx = target.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.drawImage(base, 0, 0);

    const pageRects = getRedactionsForPage(draftRects, currentPage);
    for (let idx = 0; idx < pageRects.length; idx++) {
      const r = pageRects[idx];
      const isAllBuilds = normalizeRedactionScope(r.scope) === 'all_builds';
      const px = mapNormalizedRectToCanvasPixels(r, target.width, target.height, 0);
      ctx.fillStyle = previewOpaque
        ? '#000000'
        : isAllBuilds
          ? 'rgba(153, 27, 27, 0.58)'
          : 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(px.x, px.y, px.w, px.h);
      ctx.strokeStyle = isAllBuilds ? '#dc2626' : previewOpaque ? '#f59e0b' : '#ef4444';
      ctx.lineWidth = Math.max(1.5, Math.round(target.width / 450));
      ctx.strokeRect(px.x + 0.5, px.y + 0.5, Math.max(1, px.w - 1), Math.max(1, px.h - 1));

      // Draw tiny box index badge (red for all_builds, amber for public_only)
      const badgeSize = Math.max(14, Math.round(target.width / 52));
      const badgeText = isAllBuilds ? `${idx + 1}!` : String(idx + 1);
      const badgeW = badgeSize * (isAllBuilds ? 1.75 : 1.4);
      ctx.fillStyle = isAllBuilds ? '#dc2626' : '#f59e0b';
      ctx.fillRect(px.x, Math.max(0, px.y - badgeSize), badgeW, badgeSize);
      ctx.fillStyle = isAllBuilds ? '#ffffff' : '#0f172a';
      ctx.font = `bold ${Math.round(badgeSize * 0.72)}px sans-serif`;
      ctx.fillText(badgeText, px.x + 4, Math.max(badgeSize * 0.8, px.y - 3));
    }

    if (dragState) {
      const preview = normalizeRedactionRect({
        page: currentPage,
        x1: dragState.x1,
        y1: dragState.y1,
        x2: dragState.x2,
        y2: dragState.y2,
        scope: activeScope,
      });
      if (preview) {
        const px = mapNormalizedRectToCanvasPixels(preview, target.width, target.height, 0);
        ctx.fillStyle =
          activeScope === 'all_builds' ? 'rgba(220, 38, 38, 0.35)' : 'rgba(245, 158, 11, 0.35)';
        ctx.fillRect(px.x, px.y, px.w, px.h);
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = activeScope === 'all_builds' ? '#dc2626' : '#d97706';
        ctx.lineWidth = 2;
        ctx.strokeRect(px.x, px.y, px.w, px.h);
        ctx.setLineDash([]);
      }
    }
  }, [activeScope, currentPage, draftRects, dragState, previewOpaque]);

  // Render image or PDF page onto offscreen base canvas
  useEffect(() => {
    if (!isOpen || !source) return;
    let cancelled = false;

    const renderPage = async () => {
      setIsLoadingPage(true);
      setLoadError('');
      try {
        const rot = normalizePageRotation(source.rotation);
        if (source.fileType === 'image') {
          if (!source.file) {
            throw new Error(
              t(
                'Файл изображения не подключён — сначала выберите файл с диска.',
                'Image file is not loaded — attach the file from disk first.',
              ),
            );
          }
          const img = await loadImageFromFile(source.file);
          if (cancelled) return;
          const maxW = 1100;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const raw = document.createElement('canvas');
          raw.width = Math.max(1, Math.round(img.width * scale));
          raw.height = Math.max(1, Math.round(img.height * scale));
          const ctx = raw.getContext('2d')!;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, raw.width, raw.height);
          ctx.drawImage(img, 0, 0, raw.width, raw.height);
          baseImageCanvasRef.current = rotateCanvasClockwise(raw, rot);
          setTotalPages(1);
        } else if (source.fileType === 'pdf') {
          let docProxy = pdfDocRef.current;
          if (!docProxy) {
            let rawBuf = source.cache.rawBuffer;
            if (!rawBuf && source.file) {
              rawBuf = await source.file.arrayBuffer();
            }
            if (!rawBuf) {
              throw new Error(
                t(
                  'PDF-файл не подключён — выберите оригинал с диска или обновите веб-документ.',
                  'PDF file bytes are unavailable — attach the file or refresh the web document first.',
                ),
              );
            }
            docProxy = await pdfjsLib.getDocument({ data: rawBuf.slice(0) }).promise;
            if (cancelled) return;
            pdfDocRef.current = docProxy;
          }
          const numPages = docProxy.numPages;
          setTotalPages(numPages);
          const safePage = Math.max(1, Math.min(numPages, currentPage));
          const page = await docProxy.getPage(safePage);
          const vp1 = page.getViewport({ scale: 1.0 });
          const scale = Math.min(2.0, 1100 / Math.max(1, vp1.width));
          const vp = page.getViewport({ scale });
          const raw = document.createElement('canvas');
          raw.width = Math.max(1, Math.floor(vp.width));
          raw.height = Math.max(1, Math.floor(vp.height));
          const ctx = raw.getContext('2d')!;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, raw.width, raw.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas: raw }).promise;
          if (cancelled) return;
          baseImageCanvasRef.current = rotateCanvasClockwise(raw, rot);
        } else {
          throw new Error(
            t(
              'Визуальная замазка поддерживается для изображений и PDF-страниц.',
              'Visual redaction is supported for images and PDF pages.',
            ),
          );
        }
        redrawOverlay();
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : t('Не удалось отобразить страницу для замазки.', 'Failed to render page preview.'),
          );
        }
      } finally {
        if (!cancelled) setIsLoadingPage(false);
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
    };
  }, [isOpen, source, currentPage, t, redrawOverlay]);

  useEffect(() => {
    redrawOverlay();
  }, [redrawOverlay]);

  if (!isOpen || !source) return null;

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const bounds = canvas.getBoundingClientRect();
    const x = (e.clientX - bounds.left) / Math.max(1, bounds.width);
    const y = (e.clientY - bounds.top) / Math.max(1, bounds.height);
    return {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isLoadingPage || loadError) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    setDragState({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragState) return;
    const pt = getNormalizedPoint(e);
    setDragState((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
  };

  const finishDrag = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragState) return;
    if (e && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const rect = normalizeRedactionRect({
      page: currentPage,
      x1: dragState.x1,
      y1: dragState.y1,
      x2: dragState.x2,
      y2: dragState.y2,
      scope: activeScope,
    });
    if (rect) {
      setDraftRects((prev) => [...prev, rect]);
      setExportFeedback(null);
    }
    setDragState(null);
  };

  const pageRects = getRedactionsForPage(draftRects, currentPage);
  const scopeCounts = countRedactionsByScope(draftRects);
  const hasDifferentScopedBoxes =
    draftRects.length > 0 &&
    ((activeScope === 'all_builds' && scopeCounts.publicOnly > 0) ||
      (activeScope === 'public_only' && scopeCounts.allBuilds > 0));

  const handleUndoPage = () => {
    for (let i = draftRects.length - 1; i >= 0; i--) {
      if (draftRects[i].page === currentPage) {
        setDraftRects((prev) => prev.filter((_, idx) => idx !== i));
        setExportFeedback(null);
        return;
      }
    }
  };

  const handleClearPage = () => {
    setDraftRects((prev) => prev.filter((r) => r.page !== currentPage));
    setExportFeedback(null);
  };

  const handleClearAll = () => {
    setDraftRects([]);
    setExportFeedback(null);
  };

  const handleRemoveRect = (id: string) => {
    setDraftRects((prev) => prev.filter((r) => r.id !== id));
    setExportFeedback(null);
  };

  const handleToggleRectScope = (id: string) => {
    setDraftRects((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const nextScope: RedactionScope =
          normalizeRedactionScope(r.scope) === 'all_builds' ? 'public_only' : 'all_builds';
        if (nextScope === 'all_builds') {
          return { ...r, scope: 'all_builds' };
        }
        const copy = { ...r };
        delete copy.scope;
        return copy;
      }),
    );
    setExportFeedback(null);
  };

  const handleApplyActiveScopeToAll = () => {
    setDraftRects((prev) =>
      prev.map((r) => {
        if (activeScope === 'all_builds') {
          return { ...r, scope: 'all_builds' };
        }
        const copy = { ...r };
        delete copy.scope;
        return copy;
      }),
    );
    setExportFeedback(null);
  };

  const handleExportStandaloneRedactedPdf = async () => {
    if (!source || draftRects.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    setExportFeedback(null);
    try {
      const result = await compileStandaloneRedactedSourcePdf({
        source,
        redactions: draftRects,
        locale,
      });
      triggerBlobDownload(result.pdfBytes, result.fileName, 'application/pdf');
      setExportFeedback({
        kind: 'ok',
        message: t(
          `Скачан отдельный файл: ${result.fileName} (${result.totalKB} КБ, замазано стр.: ${result.redactedPagesCount}/${result.totalPages}, SHA-256: ${result.sha256Hex.slice(0, 12)}…)`,
          `Downloaded standalone PDF: ${result.fileName} (${result.totalKB} KB, redacted pages: ${result.redactedPagesCount}/${result.totalPages}, SHA-256: ${result.sha256Hex.slice(0, 12)}…)`,
        ),
      });
    } catch (err) {
      setExportFeedback({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : t(
                'Не удалось сформировать замазанный PDF этого файла.',
                'Failed to build standalone redacted PDF.',
              ),
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Редактор визуальной замазки областей', 'Visual Redaction Editor')}
      data-testid="redaction-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0f2942]">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span className="truncate">
                {t('Визуальная замазка (адрес / ПДн):', 'Visual Redaction (Address / PII):')}{' '}
                {source.fileName}
              </span>
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-slate-600">{sectionTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть редактор замазки', 'Close redaction editor')}
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Legal & safety explanation bar */}
        <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-[11px] text-amber-950">
          {t(
            'Оригинал на диске не изменяется. Замазка необратимо впекается в пиксели (текст под чёрным блоком физически уничтожается). Выберите область действия: «Только публичная» (янтарная рамка) или «Все сборки, включая ведомство» (красная рамка — например, чтобы скрыть домашний адрес везде). Для облачного зеркала нажмите «Скачать замазанный PDF» ниже.',
            'Your original disk file is never modified. Boxes are permanently burned into raster pixels (underlying text is irreversibly destroyed). Choose scope: "Public only" (amber border) or "All builds incl. Official" (red border — e.g. to hide a home address everywhere). For safe cloud mirrors, use "Download Redacted PDF" below.',
          )}
          {isSectionPii && (
            <div className="mt-1 font-medium text-amber-900">
              {t(
                'Раздел с меткой ПДн: как только хотя бы 1 блок замазки нанесён на каждый активный файл этого раздела, в публичном PDF вместо листа-заглушки ФЗ-152 автоматически выведутся реальные страницы с вжжёнными чёрными блоками.',
                'PII-marked section: once every active file in this section has at least 1 redaction box, Public builds will automatically render these burned-in redacted pages instead of the 1-page legal placeholder.',
              )}
            </div>
          )}
        </div>

        {/* Scope selector bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-700">
              {t('Область действия новых блоков:', 'Scope for new boxes:')}
            </span>
            <div
              role="group"
              aria-label={t('Область действия замазки', 'Redaction build scope')}
              className="inline-flex rounded-md border border-slate-300 bg-white p-0.5"
            >
              <button
                type="button"
                data-testid="redaction-scope-public-btn"
                aria-pressed={activeScope === 'public_only'}
                onClick={() => setActiveScope('public_only')}
                className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  activeScope === 'public_only'
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t('Только публичная (без ПДн)', 'Public only (No PII)')}
              </button>
              <button
                type="button"
                data-testid="redaction-scope-all-btn"
                aria-pressed={activeScope === 'all_builds'}
                onClick={() => setActiveScope('all_builds')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  activeScope === 'all_builds'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{t('Все сборки (включая ведомство)', 'All builds (incl. Official)')}</span>
              </button>
            </div>
            {hasDifferentScopedBoxes && (
              <button
                type="button"
                data-testid="redaction-apply-scope-all-btn"
                onClick={handleApplyActiveScopeToAll}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                {activeScope === 'all_builds'
                  ? t(
                      `Сделать все (${draftRects.length}) для всех сборок`,
                      `Apply "All builds" to all (${draftRects.length})`,
                    )
                  : t(
                      `Сделать все (${draftRects.length}) только публичными`,
                      `Apply "Public only" to all (${draftRects.length})`,
                    )}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
              {t(`Публичн.: ${scopeCounts.publicOnly}`, `Public: ${scopeCounts.publicOnly}`)}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-rose-600" aria-hidden="true" />
              {t(`Все сборки: ${scopeCounts.allBuilds}`, `All builds: ${scopeCounts.allBuilds}`)}
            </span>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {totalPages > 1 && (
              <div className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label={t('Предыдущая страница', 'Previous page')}
                  className="rounded px-1.5 py-1 text-slate-700 hover:bg-white disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="px-1.5 font-mono text-[11px] font-semibold text-slate-800">
                  {t('Стр.', 'Pg.')} {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  aria-label={t('Следующая страница', 'Next page')}
                  className="rounded px-1.5 py-1 text-slate-700 hover:bg-white disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setPreviewOpaque((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              {previewOpaque ? (
                <EyeOff className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              )}
              <span>
                {previewOpaque
                  ? t('Чёрная заливка (как в PDF)', 'Solid black (PDF preview)')
                  : t('Полупрозрачный контур', 'Translucent overlay')}
              </span>
            </button>

            <button
              type="button"
              disabled={pageRects.length === 0}
              onClick={handleUndoPage}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Отменить блок', 'Undo box')}</span>
            </button>

            <button
              type="button"
              disabled={pageRects.length === 0}
              onClick={handleClearPage}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Очистить стр.', 'Clear page')}</span>
            </button>

            {draftRects.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('Снять все', 'Clear all')}</span>
              </button>
            )}
          </div>

          <span
            data-testid="redaction-count"
            className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-800"
          >
            {t(
              `Блоков: ${draftRects.length} (на стр.: ${pageRects.length})`,
              `Boxes: ${draftRects.length} (on page: ${pageRects.length})`,
            )}
          </span>
        </div>

        {/* Workspace body: canvas + list of boxes on current page */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[1fr_260px]">
          <div className="flex items-start justify-center overflow-auto bg-slate-100 p-4">
            {loadError ? (
              <div className="max-w-md rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                {loadError}
              </div>
            ) : (
              <div className="relative inline-block shadow-md">
                {isLoadingPage && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/80 text-xs font-medium text-slate-700">
                    {t('Отрисовка страницы...', 'Rendering page...')}
                  </div>
                )}
                <canvas
                  ref={canvasRef}
                  data-testid="redaction-canvas"
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                  className="block max-h-[56vh] max-w-full cursor-crosshair touch-none border border-slate-300 bg-white"
                />
              </div>
            )}
          </div>

          <aside className="flex flex-col border-t border-slate-200 bg-slate-50/70 p-3 md:border-t-0 md:border-l">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {t(`Замазки на стр. ${currentPage}`, `Redactions on pg. ${currentPage}`)}
            </h3>
            <div className="mt-2 flex-1 space-y-1.5 overflow-y-auto">
              {pageRects.length === 0 ? (
                <p className="text-[11px] leading-relaxed text-slate-500">
                  {t(
                    'Выделите прямоугольник мышью прямо на документе слева.',
                    'Click and drag on the document preview on the left to add a black redaction box.',
                  )}
                </p>
              ) : (
                pageRects.map((rect, idx) => {
                  const isAllBuilds = normalizeRedactionScope(rect.scope) === 'all_builds';
                  return (
                    <div
                      key={rect.id}
                      className={`rounded-md border bg-white px-2 py-1.5 text-[11px] ${
                        isAllBuilds ? 'border-rose-300' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800">
                            #{idx + 1} · {Math.round(rect.w * 100)}%×{Math.round(rect.h * 100)}%
                          </span>
                          <div className="font-mono text-[10px] text-slate-500">
                            x:{Math.round(rect.x * 100)}% y:{Math.round(rect.y * 100)}%
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveRect(rect.id)}
                          aria-label={t(`Удалить блок #${idx + 1}`, `Remove box #${idx + 1}`)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="mt-1.5">
                        <button
                          type="button"
                          data-testid={`redaction-box-scope-toggle-${idx}`}
                          onClick={() => handleToggleRectScope(rect.id)}
                          title={t(
                            'Нажмите, чтобы переключить область действия этого блока между «Только публичная» и «Все сборки (включая ведомство)»',
                            'Click to toggle this box between "Public only" and "All builds (incl. Official)"',
                          )}
                          className={`inline-flex w-full items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                            isAllBuilds
                              ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                              : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                          }`}
                        >
                          {isAllBuilds ? (
                            <>
                              <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                              <span>{t('Все сборки (и ведомство)', 'All builds (incl. Official)')}</span>
                            </>
                          ) : (
                            <span>{t('Только публичная', 'Public only')}</span>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>

        {/* Optional standalone export status banner */}
        {exportFeedback && (
          <div
            data-testid="redaction-export-feedback"
            className={`flex items-center gap-2 border-t px-4 py-2 text-[11px] font-medium ${
              exportFeedback.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {exportFeedback.kind === 'ok' && (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            )}
            <span className="break-all">{exportFeedback.message}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            type="button"
            data-testid="redaction-export-pdf-btn"
            disabled={draftRects.length === 0 || isLoadingPage || Boolean(loadError) || isExportingPdf}
            onClick={() => void handleExportStandaloneRedactedPdf()}
            title={t(
              'Локально впечь все нарисованные блоки в отдельный чистый PDF этого файла (без баннеров обращения) — безопасно для загрузки в облачное зеркало или отдельной отправки',
              'Locally burn all drawn boxes into a standalone clean PDF of this file (no appeal banners) — safe to upload to cloud mirrors or share separately',
            )}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isExportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0f2942]" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5 text-[#0f2942]" aria-hidden="true" />
            )}
            <span>
              {isExportingPdf
                ? t('Сборка замазанного PDF...', 'Building redacted PDF...')
                : t('Скачать замазанный PDF этого файла', 'Download Redacted PDF of this file')}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {t('Отмена', 'Cancel')}
            </button>
            <button
              type="button"
              data-testid="redaction-save-btn"
              onClick={() => {
                onSave(draftRects);
                onClose();
              }}
              className="rounded-md bg-[#0f2942] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#163a5f]"
            >
              {t(
                `Сохранить замазки (${draftRects.length})`,
                `Save Redactions (${draftRects.length})`,
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
