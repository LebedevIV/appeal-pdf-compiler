/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  EyeOff,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { RedactionRect, SourceItem } from '../types/compiler';
import { useLocale } from '../i18n/LocaleContext';
import {
  getRedactionsForPage,
  mapNormalizedRectToCanvasPixels,
  normalizeRedactionRect,
} from '../lib/pdfRedaction';
import { loadImageFromFile, rotateCanvasClockwise } from '../lib/pdf/pdfRasterUtils';
import { normalizePageRotation } from '../lib/compilerLogic';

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
  const { t } = useLocale();
  const [draftRects, setDraftRects] = useState<RedactionRect[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [previewOpaque, setPreviewOpaque] = useState(true);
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
    setDraftRects((source.redactions || []).map((r) => ({ ...r })));
    setCurrentPage(1);
    setTotalPages(1);
    setLoadError('');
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
      const px = mapNormalizedRectToCanvasPixels(r, target.width, target.height, 0);
      ctx.fillStyle = previewOpaque ? '#000000' : 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(px.x, px.y, px.w, px.h);
      ctx.strokeStyle = previewOpaque ? '#f59e0b' : '#ef4444';
      ctx.lineWidth = Math.max(1.5, Math.round(target.width / 450));
      ctx.strokeRect(px.x + 0.5, px.y + 0.5, Math.max(1, px.w - 1), Math.max(1, px.h - 1));

      // Draw tiny box index badge
      const badgeSize = Math.max(14, Math.round(target.width / 52));
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px.x, Math.max(0, px.y - badgeSize), badgeSize * 1.4, badgeSize);
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold ${Math.round(badgeSize * 0.72)}px sans-serif`;
      ctx.fillText(String(idx + 1), px.x + 4, Math.max(badgeSize * 0.8, px.y - 3));
    }

    if (dragState) {
      const preview = normalizeRedactionRect({
        page: currentPage,
        x1: dragState.x1,
        y1: dragState.y1,
        x2: dragState.x2,
        y2: dragState.y2,
      });
      if (preview) {
        const px = mapNormalizedRectToCanvasPixels(preview, target.width, target.height, 0);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.fillRect(px.x, px.y, px.w, px.h);
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.strokeRect(px.x, px.y, px.w, px.h);
        ctx.setLineDash([]);
      }
    }
  }, [currentPage, draftRects, dragState, previewOpaque]);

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
    });
    if (rect) {
      setDraftRects((prev) => [...prev, rect]);
    }
    setDragState(null);
  };

  const pageRects = getRedactionsForPage(draftRects, currentPage);

  const handleUndoPage = () => {
    for (let i = draftRects.length - 1; i >= 0; i--) {
      if (draftRects[i].page === currentPage) {
        setDraftRects((prev) => prev.filter((_, idx) => idx !== i));
        return;
      }
    }
  };

  const handleClearPage = () => {
    setDraftRects((prev) => prev.filter((r) => r.page !== currentPage));
  };

  const handleClearAll = () => {
    setDraftRects([]);
  };

  const handleRemoveRect = (id: string) => {
    setDraftRects((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Редактор визуальной замазки ПДн', 'Visual PII Redaction Editor')}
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
                {t('Замазка ПДн для публичного PDF:', 'Visual PII Redaction (Public PDF):')}{' '}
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
            'Оригинал на диске не изменяется. Замазка применяется ТОЛЬКО при сборке «Публичная (без ПДн)» и необратимо впекается в пиксели (текст и фото под чёрными блоками полностью уничтожаются). Проведите мышью по области, чтобы скрыть ФИО, адрес, телефон или подпись.',
            'Your original disk file is never modified. Redactions apply ONLY to "Public (No PII)" builds and are permanently burned into raster pixels (underlying text and pixels are irreversibly destroyed). Click and drag across any area to redact names, addresses, phones, or signatures.',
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
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[1fr_220px]">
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
                  className="block max-h-[62vh] max-w-full cursor-crosshair touch-none border border-slate-300 bg-white"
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
                pageRects.map((rect, idx) => (
                  <div
                    key={rect.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
                  >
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
                ))
              )}
            </div>
          </aside>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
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
            {t(`Сохранить замазки (${draftRects.length})`, `Save Redactions (${draftRects.length})`)}
          </button>
        </div>
      </div>
    </div>
  );
};
