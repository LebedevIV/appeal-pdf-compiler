/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { PreviewItem } from '../types/compiler';
import { useLocale } from '../i18n/LocaleContext';

interface PagePreviewLightboxProps {
  previews: PreviewItem[];
  currentIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

export const PagePreviewLightbox: React.FC<PagePreviewLightboxProps> = ({
  previews,
  currentIndex,
  onChangeIndex,
  onClose,
}) => {
  const { t } = useLocale();
  const [zoomScale, setZoomScale] = useState<'fit' | '100' | '150'>('fit');

  const safeIndex = Math.max(0, Math.min(currentIndex, previews.length - 1));
  const current = previews[safeIndex];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && safeIndex > 0) {
        e.preventDefault();
        onChangeIndex(safeIndex - 1);
      } else if (e.key === 'ArrowRight' && safeIndex < previews.length - 1) {
        e.preventDefault();
        onChangeIndex(safeIndex + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [safeIndex, previews.length, onChangeIndex, onClose]);

  if (!current) return null;

  const cycleZoom = () => {
    setZoomScale((cur) => (cur === 'fit' ? '100' : cur === '100' ? '150' : 'fit'));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Увеличенный просмотр страницы', 'Full-screen page preview')}
      data-testid="preview-lightbox"
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-xs"
      onClick={onClose}
    >
      {/* Lightbox Header Controls */}
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/95 px-4 py-2.5 text-xs text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] tabular-nums">
            {safeIndex + 1} / {previews.length}
          </span>
          <span className="truncate font-medium text-white" title={current.label}>
            {current.label}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-testid="lightbox-zoom-btn"
            onClick={cycleZoom}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20"
          >
            {zoomScale === '150' ? (
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {zoomScale === 'fit'
              ? t('По экрану', 'Fit')
              : zoomScale === '100'
                ? '100%'
                : '150%'}
          </button>

          {previews.length > 1 && (
            <div className="inline-flex items-center rounded-md border border-white/15 bg-white/10 p-0.5">
              <button
                type="button"
                data-testid="lightbox-prev-btn"
                disabled={safeIndex === 0}
                onClick={() => onChangeIndex(safeIndex - 1)}
                aria-label={t('Предыдущая страница', 'Previous page')}
                className="rounded p-1 text-white hover:bg-white/15 disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="lightbox-next-btn"
                disabled={safeIndex === previews.length - 1}
                onClick={() => onChangeIndex(safeIndex + 1)}
                aria-label={t('Следующая страница', 'Next page')}
                className="rounded p-1 text-white hover:bg-white/15 disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="lightbox-close-btn"
            onClick={onClose}
            aria-label={t('Закрыть просмотр (Esc)', 'Close preview (Esc)')}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Esc</span>
          </button>
        </div>
      </div>

      {/* Scrollable Image Viewport */}
      <div
        className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-4 sm:p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={current.dataUrl}
          alt={current.label}
          onClick={(e) => {
            e.stopPropagation();
            cycleZoom();
          }}
          className={`bg-white shadow-2xl transition-all ${
            zoomScale === 'fit'
              ? 'max-h-[calc(100vh-110px)] max-w-full cursor-zoom-in object-contain'
              : zoomScale === '100'
                ? 'max-w-none cursor-zoom-in'
                : 'w-[150%] max-w-none cursor-zoom-out'
          }`}
        />
      </div>
    </div>
  );
};
