/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Hand,
  HelpCircle,
  Loader2,
  Lock,
  Maximize2,
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { RedactionRect, RedactionScope, RedactionStyle, SourceItem } from '../types/compiler';
import { useLocale } from '../i18n/LocaleContext';
import {
  MAX_REDACTION_ZOOM,
  MIN_REDACTION_ZOOM,
  type RedactionHandleKind,
  type RedactionZoomMode,
  applyRedactionRectTransform,
  applyScopeToRedactionList,
  clampRedactionZoom,
  computeRedactionDisplayDimensions,
  countRedactionsByScope,
  getRedactionsForPage,
  getUniformRedactionScope,
  hitTestRedactionBoxes,
  mapNormalizedRectToCanvasPixels,
  normalizeRedactionRect,
  normalizeRedactionScope,
  normalizeRedactionStyle,
  stepRedactionZoom,
} from '../lib/pdfRedaction';
import {
  drawRedactionBoxOnCanvas,
  loadImageFromFile,
  rotateCanvasClockwise,
} from '../lib/pdf/pdfRasterUtils';
import { openPdfJsDocument } from '../lib/pdf/pdfFonts';
import { scanSourcePdfForPiiLocally } from '../lib/pdf/pdfPiiScan';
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
  redactionStyle?: RedactionStyle;
  onChangeRedactionStyle?: (style: RedactionStyle) => void;
  initialPage?: number;
  focusRectId?: string | null;
  reviewQueuePosition?: { index: number; total: number } | null;
  hasNextReviewItem?: boolean;
  onConfirmAndNext?: (updatedRects: RedactionRect[], confirmedRectId: string) => void;
  onClose: () => void;
  onSave: (redactions: RedactionRect[]) => void;
}

type EditorToolMode = 'draw' | 'pan';

/**
 * Safely releases PDF.js v6 worker resources without throwing across minor/major API changes.
 * In pdfjs-dist v6, `PDFDocumentProxy` exposes cleanup via `doc.loadingTask.destroy()`.
 */
function disposePdfJsDoc(doc: pdfjsLib.PDFDocumentProxy | null): void {
  if (!doc) return;
  try {
    const withTask = doc as unknown as {
      loadingTask?: { destroy?: () => Promise<void> };
      destroy?: () => Promise<void>;
    };
    if (withTask.loadingTask && typeof withTask.loadingTask.destroy === 'function') {
      void withTask.loadingTask.destroy().catch(() => {});
      return;
    }
    if (typeof withTask.destroy === 'function') {
      void withTask.destroy().catch(() => {});
      return;
    }
    if (typeof doc.cleanup === 'function') {
      void doc.cleanup().catch(() => {});
    }
  } catch {
    // Ignore cleanup errors during modal close/unmount
  }
}

export const RedactionModal: React.FC<RedactionModalProps> = ({
  isOpen,
  sectionTitle,
  isSectionPii = false,
  source,
  redactionStyle,
  onChangeRedactionStyle,
  initialPage,
  focusRectId = null,
  reviewQueuePosition = null,
  hasNextReviewItem = false,
  onConfirmAndNext,
  onClose,
  onSave,
}) => {
  const { locale, t } = useLocale();
  const [draftRects, setDraftRects] = useState<RedactionRect[]>([]);
  const [selectedRectId, setSelectedRectId] = useState<string | null>(null);
  const [hoverHandle, setHoverHandle] = useState<RedactionHandleKind | null>(null);
  const [isAutoDetecting, setIsAutoDetecting] = useState(false);
  const [activeScope, setActiveScope] = useState<RedactionScope>('public_only');
  const [localStyle, setLocalStyle] = useState<RedactionStyle>(
    normalizeRedactionStyle(redactionStyle),
  );
  const [showScopeHelp, setShowScopeHelp] = useState(false);

  const effectiveStyle: RedactionStyle = normalizeRedactionStyle(redactionStyle ?? localStyle);
  const handleSelectStyle = (nextStyle: RedactionStyle) => {
    setLocalStyle(nextStyle);
    onChangeRedactionStyle?.(nextStyle);
    setExportFeedback(null);
  };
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

  // Zoom & Pan state
  const [zoomMode, setZoomMode] = useState<RedactionZoomMode>('fit');
  const [zoomScale, setZoomScale] = useState(1);
  const [toolMode, setToolMode] = useState<EditorToolMode>('draw');
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 820,
    height: 600,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const baseImageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const pdfDocSourceIdRef = useRef<number | null>(null);
  const activeRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const renderedTargetWidthRef = useRef<number>(0);
  const boxEditRef = useRef<{
    rectId: string;
    handle: RedactionHandleKind;
    startPt: { x: number; y: number };
    origRect: RedactionRect;
  } | null>(null);
  const pendingFocusRectIdRef = useRef<string | null>(null);
  const pendingScrollToRectRef = useRef<RedactionRect | null>(null);
  const panOriginRef = useRef<{
    clientX: number;
    clientY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const pendingScrollAnchorRef = useRef<{
    normX: number;
    normY: number;
    clientOffsetX: number;
    clientOffsetY: number;
  } | null>(null);

  // Sync draft redactions & reset zoom when modal opens for a source (or jumps to a focusRectId)
  useEffect(() => {
    if (!isOpen || !source) return;
    const initial = (source.redactions || []).map((r) => ({ ...r }));
    setDraftRects(initial);
    const counts = countRedactionsByScope(initial);
    setActiveScope(
      counts.total > 0 && counts.allBuilds === counts.total ? 'all_builds' : 'public_only',
    );
    const focusedRect = focusRectId
      ? initial.find((r) => r.id === focusRectId) ?? null
      : initial.find((r) => r.origin === 'ai_suggested' && r.reviewStatus === 'pending') ?? null;
    const targetPage = Math.max(1, initialPage ?? focusedRect?.page ?? 1);
    setSelectedRectId(focusedRect?.id ?? null);
    pendingFocusRectIdRef.current = focusRectId ?? null;
    setHoverHandle(null);
    setIsAutoDetecting(false);
    setShowScopeHelp(false);
    setCurrentPage(targetPage);
    setTotalPages(1);
    setLoadError('');
    setExportFeedback(null);
    setIsExportingPdf(false);
    setDragState(null);
    boxEditRef.current = null;
    if (focusRectId && focusedRect) {
      const targetZoom = focusedRect.w > 0.55 ? 1.5 : 2;
      setZoomMode('custom');
      setZoomScale(targetZoom);
    } else {
      setZoomMode('fit');
      setZoomScale(1);
    }
    setToolMode('draw');
    setSpacePressed(false);
    setIsPanning(false);
    setNaturalSize(null);
    baseImageCanvasRef.current = null;
    renderedTargetWidthRef.current = 0;

    if (pdfDocSourceIdRef.current !== source.id) {
      const prevDoc = pdfDocRef.current;
      pdfDocRef.current = null;
      pdfDocSourceIdRef.current = source.id;
      disposePdfJsDoc(prevDoc);
    }
  }, [isOpen, source, initialPage, focusRectId]);

  // Clean up PDF.js document proxy when modal closes or unmounts
  useEffect(() => {
    if (isOpen) return;
    if (activeRenderTaskRef.current) {
      try {
        activeRenderTaskRef.current.cancel();
      } catch {
        // Ignore cancellation error
      }
      activeRenderTaskRef.current = null;
    }
    const prevDoc = pdfDocRef.current;
    pdfDocRef.current = null;
    pdfDocSourceIdRef.current = null;
    baseImageCanvasRef.current = null;
    disposePdfJsDoc(prevDoc);
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (activeRenderTaskRef.current) {
        try {
          activeRenderTaskRef.current.cancel();
        } catch {
          // Ignore cancellation error
        }
        activeRenderTaskRef.current = null;
      }
      disposePdfJsDoc(pdfDocRef.current);
      pdfDocRef.current = null;
    };
  }, []);

  // Measure the scrollable canvas viewport for responsive Fit-to-View & zoom calculations
  useEffect(() => {
    if (!isOpen) return;
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(measure);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isOpen]);

  const applyZoom = useCallback(
    (
      nextMode: RedactionZoomMode,
      nextScale: number,
      anchor?: { clientX: number; clientY: number },
    ) => {
      const clamped = nextMode === 'fit' ? 1 : clampRedactionZoom(nextScale);
      const viewportEl = viewportRef.current;
      const canvasEl = canvasRef.current;
      if (anchor && viewportEl && canvasEl) {
        const cRect = canvasEl.getBoundingClientRect();
        const vRect = viewportEl.getBoundingClientRect();
        if (cRect.width > 1 && cRect.height > 1) {
          pendingScrollAnchorRef.current = {
            normX: Math.max(0, Math.min(1, (anchor.clientX - cRect.left) / cRect.width)),
            normY: Math.max(0, Math.min(1, (anchor.clientY - cRect.top) / cRect.height)),
            clientOffsetX: anchor.clientX - vRect.left,
            clientOffsetY: anchor.clientY - vRect.top,
          };
        }
      } else if (nextMode === 'fit' && viewportEl) {
        pendingScrollAnchorRef.current = null;
        viewportEl.scrollTo({ left: 0, top: 0 });
      }
      setZoomMode(nextMode);
      setZoomScale(clamped);
    },
    [],
  );

  const handleZoomIn = useCallback(() => {
    const next = stepRedactionZoom(zoomMode === 'fit' ? 1 : zoomScale, 'in');
    applyZoom('custom', next);
  }, [applyZoom, zoomMode, zoomScale]);

  const handleZoomOut = useCallback(() => {
    const next = stepRedactionZoom(zoomMode === 'fit' ? 1 : zoomScale, 'out');
    applyZoom(Math.abs(next - 1) < 0.01 ? 'fit' : 'custom', next);
  }, [applyZoom, zoomMode, zoomScale]);

  const handleZoomReset = useCallback(() => {
    applyZoom('fit', 1);
  }, [applyZoom]);

  const handleUndoPage = useCallback(() => {
    setDraftRects((prev) => {
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].page === currentPage) {
          return prev.filter((_, idx) => idx !== i);
        }
      }
      return prev;
    });
    setExportFeedback(null);
  }, [currentPage]);

  // Keyboard shortcuts: Escape close, +/- zoom, 0 fit, Space hold to pan, Ctrl+Z undo
  useEffect(() => {
    if (!isOpen) return;
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (isEditableTarget(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoPage();
        return;
      }
      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0' || e.code === 'Numpad0') {
        e.preventDefault();
        handleZoomReset();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRectId) {
        e.preventDefault();
        setDraftRects((prev) => prev.filter((r) => r.id !== selectedRectId));
        setSelectedRectId(null);
        setExportFeedback(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isOpen, onClose, handleZoomIn, handleZoomOut, handleZoomReset, handleUndoPage, selectedRectId]);

  // Ctrl/Cmd + Wheel zoom (anchored to cursor position inside the scrollable viewport)
  useEffect(() => {
    if (!isOpen) return;
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const baseZoom = zoomMode === 'fit' ? 1 : zoomScale;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const next = clampRedactionZoom(baseZoom * factor);
      applyZoom('custom', next, { clientX: e.clientX, clientY: e.clientY });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isOpen, zoomMode, zoomScale, applyZoom]);

  const effectiveDisplayScale = zoomMode === 'fit' ? 1 : zoomScale;

  const redrawOverlay = useCallback(() => {
    const target = canvasRef.current;
    const base = baseImageCanvasRef.current;
    if (!target || !base || base.width <= 0 || base.height <= 0) return;
    if (target.width !== base.width || target.height !== base.height) {
      target.width = base.width;
      target.height = base.height;
    }
    const ctx = target.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.drawImage(base, 0, 0);

    // Keep borders & badges crisp and non-obstructive even at 300%-400% zoom
    const invZoom = 1 / Math.max(1, effectiveDisplayScale);
    const strokePx = Math.max(1.25, Math.round((target.width / 520) * invZoom * 10) / 10);
    const badgeSize = Math.max(12, Math.round((target.width / 58) * Math.max(0.45, invZoom)));

    const pageRects = getRedactionsForPage(draftRects, currentPage);
    const isBwSource = Boolean(source?.bwScan);
    const handleSize = Math.max(7, Math.round((target.width / 150) * Math.max(0.45, invZoom)));

    for (let idx = 0; idx < pageRects.length; idx++) {
      const r = pageRects[idx];
      const normalizedScope = normalizeRedactionScope(r.scope);
      const isAllBuilds = normalizedScope === 'all_builds';
      const isPendingAi = r.origin === 'ai_suggested' && r.reviewStatus === 'pending';
      const isSelected = r.id === selectedRectId;
      const px = mapNormalizedRectToCanvasPixels(r, target.width, target.height, 0);
      if (previewOpaque) {
        drawRedactionBoxOnCanvas(ctx, px, {
          style: effectiveStyle,
          scope: normalizedScope,
          locale,
          bw1BitMode: isBwSource,
        });
      } else {
        ctx.fillStyle = isPendingAi
          ? 'rgba(14, 165, 233, 0.36)'
          : isAllBuilds
            ? 'rgba(153, 27, 27, 0.52)'
            : 'rgba(51, 65, 85, 0.48)';
        ctx.fillRect(px.x, px.y, px.w, px.h);
      }

      if (isPendingAi) {
        ctx.setLineDash([Math.max(4, Math.round(6 * invZoom)), Math.max(3, Math.round(4 * invZoom))]);
        ctx.strokeStyle = isSelected ? '#0284c7' : '#0ea5e9';
        ctx.lineWidth = Math.max(1.8, strokePx * 1.3);
        ctx.strokeRect(px.x + 0.5, px.y + 0.5, Math.max(1, px.w - 1), Math.max(1, px.h - 1));
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = isSelected
          ? '#0284c7'
          : isAllBuilds
            ? '#dc2626'
            : previewOpaque
              ? '#f59e0b'
              : '#ef4444';
        ctx.lineWidth = isSelected ? Math.max(1.8, strokePx * 1.35) : strokePx;
        ctx.strokeRect(px.x + 0.5, px.y + 0.5, Math.max(1, px.w - 1), Math.max(1, px.h - 1));
      }

      // Draw tiny box index badge (cyan for pending AI, red for all_builds, amber for public_only)
      const aiSuffix = isPendingAi ? (locale === 'ru' ? ' ИИ?' : ' AI?') : '';
      const badgeText = `${idx + 1}${isAllBuilds ? '!' : ''}${aiSuffix}`;
      ctx.font = `bold ${Math.round(badgeSize * 0.72)}px sans-serif`;
      const measuredW = ctx.measureText(badgeText).width;
      const badgeW = Math.max(badgeSize * 1.4, Math.ceil(measuredW + 10));
      ctx.fillStyle = isPendingAi ? '#0284c7' : isAllBuilds ? '#dc2626' : '#f59e0b';
      ctx.fillRect(px.x, Math.max(0, px.y - badgeSize), badgeW, badgeSize);
      ctx.fillStyle = isPendingAi || isAllBuilds ? '#ffffff' : '#0f172a';
      ctx.fillText(badgeText, px.x + 4, Math.max(badgeSize * 0.78, px.y - 3));

      // Draw 8 crisp resize handles on the selected box
      if (isSelected) {
        const x1 = px.x;
        const y1 = px.y;
        const x2 = px.x + px.w;
        const y2 = px.y + px.h;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const pts = [
          [x1, y1],
          [mx, y1],
          [x2, y1],
          [x2, my],
          [x2, y2],
          [mx, y2],
          [x1, y2],
          [x1, my],
        ];
        const half = handleSize / 2;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = Math.max(1.25, strokePx * 0.9);
        for (const [hx, hy] of pts) {
          ctx.fillRect(hx - half, hy - half, handleSize, handleSize);
          ctx.strokeRect(hx - half, hy - half, handleSize, handleSize);
        }
      }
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
          activeScope === 'all_builds' ? 'rgba(220, 38, 38, 0.32)' : 'rgba(245, 158, 11, 0.32)';
        ctx.fillRect(px.x, px.y, px.w, px.h);
        ctx.setLineDash([Math.max(4, Math.round(6 * invZoom)), Math.max(3, Math.round(4 * invZoom))]);
        ctx.strokeStyle = activeScope === 'all_builds' ? '#dc2626' : '#d97706';
        ctx.lineWidth = Math.max(1.5, strokePx * 1.15);
        ctx.strokeRect(px.x, px.y, px.w, px.h);
        ctx.setLineDash([]);
      }
    }
  }, [
    activeScope,
    currentPage,
    draftRects,
    dragState,
    effectiveDisplayScale,
    effectiveStyle,
    locale,
    previewOpaque,
    selectedRectId,
    source?.bwScan,
  ]);

  // Keep latest redrawOverlay & locale in refs so the expensive PDF/image page-rendering
  // effect NEVER re-runs when dragging boxes, toggling scope, or toggling preview opacity!
  const redrawOverlayRef = useRef(redrawOverlay);
  redrawOverlayRef.current = redrawOverlay;
  const localeRef = useRef(locale);
  localeRef.current = locale;

  // Higher backing resolution when zoomed >= 200% so small address lines stay razor-sharp
  const desiredPdfRenderWidth = effectiveDisplayScale >= 2 ? 2400 : 1650;

  // Render image or PDF page onto offscreen base canvas ONLY when source, page, or quality tier changes
  useEffect(() => {
    if (!isOpen || !source) return;
    let cancelled = false;
    const isUpgradeOnly =
      baseImageCanvasRef.current !== null &&
      renderedTargetWidthRef.current > 0 &&
      renderedTargetWidthRef.current < desiredPdfRenderWidth;

    const renderPage = async () => {
      if (!isUpgradeOnly) {
        setIsLoadingPage(true);
      }
      setLoadError('');
      const isEn = localeRef.current === 'en';

      try {
        // Cancel any previously running PDF.js page render before starting a new one
        if (activeRenderTaskRef.current) {
          try {
            activeRenderTaskRef.current.cancel();
          } catch {
            // Ignore cancel error
          }
          activeRenderTaskRef.current = null;
        }

        const rot = normalizePageRotation(source.rotation);
        if (source.fileType === 'image') {
          if (isUpgradeOnly && baseImageCanvasRef.current) {
            return;
          }
          if (!source.file) {
            throw new Error(
              isEn
                ? 'Image file is not loaded — attach the file from disk first.'
                : 'Файл изображения не подключён — сначала выберите файл с диска.',
            );
          }
          const img = await loadImageFromFile(source.file);
          if (cancelled) return;
          const natW = img.naturalWidth || img.width;
          const natH = img.naturalHeight || img.height;
          const maxSide = 2400;
          const scale = Math.max(natW, natH) > maxSide ? maxSide / Math.max(natW, natH) : 1;
          const raw = document.createElement('canvas');
          raw.width = Math.max(1, Math.round(natW * scale));
          raw.height = Math.max(1, Math.round(natH * scale));
          const ctx = raw.getContext('2d');
          if (!ctx) {
            throw new Error(isEn ? 'Canvas 2D context is unavailable.' : 'Контекст Canvas 2D недоступен.');
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, raw.width, raw.height);
          ctx.drawImage(img, 0, 0, raw.width, raw.height);
          const rotated = rotateCanvasClockwise(raw, rot);
          baseImageCanvasRef.current = rotated;
          renderedTargetWidthRef.current = Math.max(rotated.width, rotated.height);
          setNaturalSize({ width: rotated.width, height: rotated.height });
          setTotalPages(1);
        } else if (source.fileType === 'pdf') {
          let docProxy = pdfDocRef.current;
          if (!docProxy || pdfDocSourceIdRef.current !== source.id) {
            let rawBuf =
              source.cache.rawBuffer && source.cache.rawBuffer.byteLength > 0
                ? source.cache.rawBuffer
                : null;
            if (!rawBuf && source.file) {
              rawBuf = await source.file.arrayBuffer();
            }
            if (!rawBuf || rawBuf.byteLength === 0) {
              throw new Error(
                isEn
                  ? 'PDF file bytes are unavailable — attach the file or refresh the web document first.'
                  : 'PDF-файл не подключён — выберите оригинал с диска или обновите веб-документ.',
              );
            }
            const loadingTask = openPdfJsDocument(rawBuf);
            docProxy = await loadingTask.promise;
            if (cancelled) {
              disposePdfJsDoc(docProxy);
              return;
            }
            pdfDocRef.current = docProxy;
            pdfDocSourceIdRef.current = source.id;
          }

          const numPages = docProxy.numPages;
          setTotalPages(numPages);
          const safePage = Math.max(1, Math.min(numPages, currentPage));
          const page = await docProxy.getPage(safePage);
          if (cancelled) return;
          const vp1 = page.getViewport({ scale: 1.0 });
          const scale = Math.min(3.5, Math.max(1.25, desiredPdfRenderWidth / Math.max(1, vp1.width)));
          const vp = page.getViewport({ scale });
          const raw = document.createElement('canvas');
          raw.width = Math.max(1, Math.floor(vp.width));
          raw.height = Math.max(1, Math.floor(vp.height));
          const ctx = raw.getContext('2d');
          if (!ctx) {
            throw new Error(isEn ? 'Canvas 2D context is unavailable.' : 'Контекст Canvas 2D недоступен.');
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, raw.width, raw.height);
          const renderTask = page.render({ canvasContext: ctx, viewport: vp, canvas: raw });
          activeRenderTaskRef.current = renderTask;
          try {
            await renderTask.promise;
          } catch (renderErr) {
            if (
              cancelled ||
              (renderErr instanceof Error && renderErr.name === 'RenderingCancelledException')
            ) {
              return;
            }
            throw renderErr;
          } finally {
            if (activeRenderTaskRef.current === renderTask) {
              activeRenderTaskRef.current = null;
            }
          }
          if (cancelled) return;
          const rotated = rotateCanvasClockwise(raw, rot);
          baseImageCanvasRef.current = rotated;
          renderedTargetWidthRef.current = desiredPdfRenderWidth;
          setNaturalSize({ width: rotated.width, height: rotated.height });
        } else {
          throw new Error(
            isEn
              ? 'Visual redaction is supported for images and PDF pages.'
              : 'Визуальная замазка поддерживается для изображений и PDF-страниц.',
          );
        }

        redrawOverlayRef.current();
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : isEn
                ? 'Failed to render page preview.'
                : 'Не удалось отобразить страницу для замазки.',
          );
        }
      } finally {
        if (!cancelled) setIsLoadingPage(false);
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      if (activeRenderTaskRef.current) {
        try {
          activeRenderTaskRef.current.cancel();
        } catch {
          // Ignore cancel error
        }
        activeRenderTaskRef.current = null;
      }
    };
  }, [isOpen, source, currentPage, desiredPdfRenderWidth]);

  // Reset renderedTargetWidth when switching page so page switches always show loader & re-render
  useEffect(() => {
    renderedTargetWidthRef.current = 0;
  }, [source, currentPage]);

  // Fast 60fps overlay redraw whenever boxes, drag preview, opacity, or zoom changes
  useEffect(() => {
    redrawOverlay();
  }, [redrawOverlay, naturalSize]);

  // Compute responsive CSS dimensions for the canvas at current zoom level
  const displayDims = naturalSize
    ? computeRedactionDisplayDimensions({
        naturalWidth: naturalSize.width,
        naturalHeight: naturalSize.height,
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
        zoomMode,
        zoomScale,
        paddingPx: 32,
      })
    : null;

  // Center viewport onto a focused box once page dimensions are available
  useEffect(() => {
    const focusId = pendingFocusRectIdRef.current;
    if (!focusId || !naturalSize) return;
    const rect = draftRects.find((r) => r.id === focusId);
    if (!rect || rect.page !== currentPage) return;
    pendingFocusRectIdRef.current = null;
    if (zoomMode === 'fit') {
      pendingScrollToRectRef.current = rect;
      const targetZoom = rect.w > 0.55 ? 1.5 : 2;
      setZoomMode('custom');
      setZoomScale(targetZoom);
    } else if (displayDims) {
      const dims = displayDims;
      requestAnimationFrame(() => {
        const viewportEl = viewportRef.current;
        const canvasEl = canvasRef.current;
        if (!viewportEl || !canvasEl) return;
        const centerX = canvasEl.offsetLeft + (rect.x + rect.w / 2) * dims.displayWidth;
        const centerY = canvasEl.offsetTop + (rect.y + rect.h / 2) * dims.displayHeight;
        viewportEl.scrollTo({
          left: Math.max(0, centerX - viewportEl.clientWidth / 2),
          top: Math.max(0, centerY - viewportEl.clientHeight / 2),
        });
      });
    }
  }, [naturalSize, draftRects, currentPage, zoomMode, displayDims]);

  // Keep cursor-anchored scroll position stable after wheel zoom resizes the canvas,
  // or center onto a focused review box after auto-zoom.
  useLayoutEffect(() => {
    const viewportEl = viewportRef.current;
    const canvasEl = canvasRef.current;
    if (!viewportEl || !canvasEl || !displayDims) return;

    const focusRect = pendingScrollToRectRef.current;
    if (focusRect) {
      pendingScrollToRectRef.current = null;
      const centerX = canvasEl.offsetLeft + (focusRect.x + focusRect.w / 2) * displayDims.displayWidth;
      const centerY = canvasEl.offsetTop + (focusRect.y + focusRect.h / 2) * displayDims.displayHeight;
      viewportEl.scrollTo({
        left: Math.max(0, centerX - viewportEl.clientWidth / 2),
        top: Math.max(0, centerY - viewportEl.clientHeight / 2),
      });
      return;
    }

    const anchor = pendingScrollAnchorRef.current;
    if (!anchor) return;
    pendingScrollAnchorRef.current = null;

    const canvasOffsetLeft = canvasEl.offsetLeft;
    const canvasOffsetTop = canvasEl.offsetTop;
    const targetScrollLeft =
      canvasOffsetLeft + anchor.normX * displayDims.displayWidth - anchor.clientOffsetX;
    const targetScrollTop =
      canvasOffsetTop + anchor.normY * displayDims.displayHeight - anchor.clientOffsetY;
    viewportEl.scrollTo({
      left: Math.max(0, targetScrollLeft),
      top: Math.max(0, targetScrollTop),
    });
  }, [displayDims]);

  if (!isOpen || !source) return null;

  const isPanActive = toolMode === 'pan' || spacePressed;
  const pageRects = getRedactionsForPage(draftRects, currentPage);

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

  const getHandleHitRadii = () => {
    const bounds = canvasRef.current?.getBoundingClientRect();
    const w = Math.max(120, bounds?.width ?? displayDims?.displayWidth ?? 640);
    const h = Math.max(120, bounds?.height ?? displayDims?.displayHeight ?? 840);
    return {
      rx: Math.max(0.008, 10 / w),
      ry: Math.max(0.006, 10 / h),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isLoadingPage || loadError) return;
    // Middle-mouse button OR Hand tool OR Space-held -> pan the zoomed viewport
    if (e.button === 1 || (e.button === 0 && isPanActive)) {
      const vp = viewportRef.current;
      if (!vp) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      panOriginRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        scrollLeft: vp.scrollLeft,
        scrollTop: vp.scrollTop,
      };
      setIsPanning(true);
      return;
    }
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    const { rx, ry } = getHandleHitRadii();
    const hit = hitTestRedactionBoxes(pt, pageRects, selectedRectId, rx, ry);
    if (hit) {
      const targetRect = pageRects.find((r) => r.id === hit.rectId);
      if (targetRect) {
        setSelectedRectId(hit.rectId);
        boxEditRef.current = {
          rectId: hit.rectId,
          handle: hit.handle,
          startPt: pt,
          origRect: { ...targetRect },
        };
        return;
      }
    }
    setSelectedRectId(null);
    setDragState({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panOriginRef.current) {
      const vp = viewportRef.current;
      if (vp) {
        const dx = e.clientX - panOriginRef.current.clientX;
        const dy = e.clientY - panOriginRef.current.clientY;
        vp.scrollLeft = panOriginRef.current.scrollLeft - dx;
        vp.scrollTop = panOriginRef.current.scrollTop - dy;
      }
      return;
    }
    if (boxEditRef.current) {
      const edit = boxEditRef.current;
      const pt = getNormalizedPoint(e);
      const dx = pt.x - edit.startPt.x;
      const dy = pt.y - edit.startPt.y;
      const updated = applyRedactionRectTransform(edit.origRect, edit.handle, dx, dy);
      setDraftRects((prev) => prev.map((r) => (r.id === edit.rectId ? updated : r)));
      setExportFeedback(null);
      return;
    }
    if (dragState) {
      const pt = getNormalizedPoint(e);
      setDragState((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
      return;
    }
    if (!isPanActive && !isLoadingPage && !loadError) {
      const pt = getNormalizedPoint(e);
      const { rx, ry } = getHandleHitRadii();
      const hit = hitTestRedactionBoxes(pt, pageRects, selectedRectId, rx, ry);
      setHoverHandle(hit?.handle ?? null);
    }
  };

  const finishDrag = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (panOriginRef.current) {
      if (e && e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      panOriginRef.current = null;
      setIsPanning(false);
      return;
    }
    if (boxEditRef.current) {
      if (e && e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      boxEditRef.current = null;
      return;
    }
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
      setSelectedRectId(rect.id);
      setExportFeedback(null);
    }
    setDragState(null);
  };

  const scopeCounts = countRedactionsByScope(draftRects);
  const uniformScope = getUniformRedactionScope(draftRects, activeScope);
  const pendingAiRects = draftRects.filter(
    (r) => r.origin === 'ai_suggested' && r.reviewStatus === 'pending',
  );
  const selectedRect = draftRects.find((r) => r.id === selectedRectId) ?? null;
  const activeReviewRect =
    (selectedRect &&
    selectedRect.page === currentPage &&
    selectedRect.origin === 'ai_suggested' &&
    selectedRect.reviewStatus === 'pending'
      ? selectedRect
      : pageRects.find((r) => r.origin === 'ai_suggested' && r.reviewStatus === 'pending')) ?? null;

  const focusBoxOnCanvas = (rect: RedactionRect) => {
    setSelectedRectId(rect.id);
    if (rect.page !== currentPage) {
      pendingFocusRectIdRef.current = rect.id;
      setCurrentPage(rect.page);
      return;
    }
    pendingScrollToRectRef.current = rect;
    if (zoomMode === 'fit' || zoomScale < 1.5) {
      setZoomMode('custom');
      setZoomScale(rect.w > 0.55 ? 1.5 : 2);
    } else if (viewportRef.current && canvasRef.current && displayDims) {
      const vp = viewportRef.current;
      const cv = canvasRef.current;
      const cx = cv.offsetLeft + (rect.x + rect.w / 2) * displayDims.displayWidth;
      const cy = cv.offsetTop + (rect.y + rect.h / 2) * displayDims.displayHeight;
      vp.scrollTo({
        left: Math.max(0, cx - vp.clientWidth / 2),
        top: Math.max(0, cy - vp.clientHeight / 2),
        behavior: 'smooth',
      });
    }
  };

  const handleConfirmRect = (id: string, advanceNext = false) => {
    const nextList: RedactionRect[] = draftRects.map((r) =>
      r.id === id ? { ...r, reviewStatus: 'approved' } : r,
    );
    setDraftRects(nextList);
    setExportFeedback(null);

    if (advanceNext) {
      const nextLocalPending = nextList.find(
        (r) => r.origin === 'ai_suggested' && r.reviewStatus === 'pending',
      );
      if (nextLocalPending) {
        focusBoxOnCanvas(nextLocalPending);
        return;
      }
      if (onConfirmAndNext) {
        onConfirmAndNext(nextList, id);
        return;
      }
    }
  };

  const handleAutoDetectPii = async () => {
    if (!source || source.fileType !== 'pdf' || isAutoDetecting) return;
    setIsAutoDetecting(true);
    setExportFeedback(null);
    try {
      const result = await scanSourcePdfForPiiLocally(source, {
        existingRedactions: draftRects,
        scope: activeScope,
        locale,
        existingPdfDoc: pdfDocRef.current,
      });
      if (result.candidates.length === 0) {
        setExportFeedback({
          kind: 'ok',
          message:
            result.pagesWithText === 0 && result.pagesWithoutText > 0
              ? t(
                  `В этом PDF нет текстового слоя (чистый скан, стр.: ${result.pagesWithoutText}) — обведите области с ПДн вручную мышью или разрешите агенту визуальный осмотр сканов в настройках.`,
                  `This PDF has no selectable text layer (pure scan, ${result.pagesWithoutText} page(s)) — draw boxes manually or opt in to AI visual scan inspection in settings.`,
                )
              : t(
                  `Автопоиск ПДн завершён (проверено стр.: ${result.totalPages}): новых нескрытых адресов, email, телефонов или номеров документов не найдено.`,
                  `Local PII scan complete (${result.totalPages} page(s) checked): no new unredacted addresses, emails, phones, or IDs found.`,
                ),
        });
        return;
      }
      const newRects = result.candidates.map((c) => c.rect);
      setDraftRects((prev) => [...prev, ...newRects]);
      focusBoxOnCanvas(newRects[0]);
      setExportFeedback({
        kind: 'ok',
        message: t(
          `Найдено потенциальных ПДн: ${newRects.length}. Проверьте голубые рамки, при необходимости потяните их края и нажмите «Подтвердить».`,
          `Found ${newRects.length} potential PII zone(s). Inspect the blue dashed boxes, drag corners to fine-tune if needed, and click Confirm.`,
        ),
      });
    } catch (err) {
      setExportFeedback({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : t('Не удалось выполнить автопоиск ПДн.', 'Local PII auto-detection failed.'),
      });
    } finally {
      setIsAutoDetecting(false);
    }
  };

  const handleClearPage = () => {
    setDraftRects((prev) => prev.filter((r) => r.page !== currentPage));
    setSelectedRectId(null);
    setExportFeedback(null);
  };

  const handleClearAll = () => {
    setDraftRects([]);
    setSelectedRectId(null);
    setExportFeedback(null);
  };

  const handleRemoveRect = (id: string) => {
    setDraftRects((prev) => prev.filter((r) => r.id !== id));
    if (selectedRectId === id) setSelectedRectId(null);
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

  const handleSelectFileScope = (nextScope: RedactionScope) => {
    setActiveScope(nextScope);
    setDraftRects((prev) =>
      prev.length > 0 ? applyScopeToRedactionList(prev, nextScope) : prev,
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
        redactionStyle: effectiveStyle,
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

  const zoomPercent = displayDims?.percent ?? Math.round(effectiveDisplayScale * 100);
  const handleCursorClass =
    hoverHandle === 'move'
      ? 'cursor-move'
      : hoverHandle === 'nw' || hoverHandle === 'se'
        ? 'cursor-nwse-resize'
        : hoverHandle === 'ne' || hoverHandle === 'sw'
          ? 'cursor-nesw-resize'
          : hoverHandle === 'n' || hoverHandle === 's'
            ? 'cursor-ns-resize'
            : hoverHandle === 'e' || hoverHandle === 'w'
              ? 'cursor-ew-resize'
              : 'cursor-crosshair';
  const canvasCursorClass = isPanning
    ? 'cursor-grabbing'
    : isPanActive
      ? 'cursor-grab'
      : handleCursorClass;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Редактор визуальной замазки областей', 'Visual Redaction Editor')}
      data-testid="redaction-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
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
        <div className="shrink-0 border-b border-amber-200 bg-amber-50/90 px-4 py-1.5 text-[11px] text-amber-950">
          {t(
            'Оригинал на диске не изменяется. Замазка необратимо впекается в пиксели (текст под блоком физически уничтожается; по умолчанию наносится графитовая плашка с пометкой «ПДн скрыты» / «СКРЫТО»). Масштаб: +/-, 200%/300% или Ctrl+колесо; перемещение: инструмент «Рука» или Пробел+перетаскивание.',
            'Your original disk file is never modified. Boxes are permanently burned into raster pixels (underlying text is irreversibly destroyed; default style renders a calm slate-gray block stamped "PII REDACTED" / "REDACTED"). Zoom: +/-, 200%/300% or Ctrl+wheel; pan: Hand tool or hold Space+drag.',
          )}
          {isSectionPii && (
            <div className="mt-0.5 font-medium text-amber-900">
              {t(
                'Раздел с меткой ПДн: как только хотя бы 1 блок замазки нанесён на каждый активный файл этого раздела, в публичном PDF вместо листа-заглушки ФЗ-152 автоматически выведутся реальные страницы с необратимо впечёнными блоками.',
                'PII-marked section: once every active file in this section has at least 1 redaction box, Public builds will automatically render these permanently burned-in redacted pages instead of the 1-page legal placeholder.',
              )}
            </div>
          )}
        </div>

        {/* Scope selector bar */}
        <div className="shrink-0 border-b border-slate-200 bg-slate-50/80 px-4 py-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-700">
                {t('Где выжечь замазку:', 'Burn redactions into:')}
              </span>
              <div
                role="group"
                aria-label={t('Область действия замазки', 'Redaction build scope')}
                className="inline-flex rounded-md border border-slate-300 bg-white p-0.5"
              >
                <button
                  type="button"
                  data-testid="redaction-scope-public-btn"
                  aria-pressed={uniformScope === 'public_only'}
                  onClick={() => handleSelectFileScope('public_only')}
                  title={t(
                    'Замазка выжигается только в сборке «Публичная (без ПДн)». В официальном PDF «Для ведомства» документ останется без чёрных блоков. При нажатии применяется ко всем блокам этого файла.',
                    'Burns black boxes into Public (No PII) builds only — Official PDFs keep the unredacted original. Clicking applies this mode to all boxes on this file.',
                  )}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    uniformScope === 'public_only'
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {t('Только в публичном PDF', 'Public PDF only')}
                </button>
                <button
                  type="button"
                  data-testid="redaction-scope-all-btn"
                  aria-pressed={uniformScope === 'all_builds'}
                  onClick={() => handleSelectFileScope('all_builds')}
                  title={t(
                    'Замазка необратимо выжигается ВО ВСЕХ сборках — и в официальной «Для ведомства», и в «Публичной» (например, чтобы скрыть личный адрес везде). При нажатии применяется ко всем блокам этого файла.',
                    'Permanently burns black boxes into ALL builds — both Official and Public (e.g., to hide a home address everywhere). Clicking applies this mode to all boxes on this file.',
                  )}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    uniformScope === 'all_builds'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{t('Во всех PDF (и ведомство)', 'All PDFs (incl. Official)')}</span>
                </button>
              </div>
              {uniformScope === 'mixed' && (
                <span
                  data-testid="redaction-scope-mixed-badge"
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                  title={t(
                    'У разных блоков заданы разные режимы. Нажмите кнопку слева, чтобы выровнять все блоки, или меняйте по одному в списке справа.',
                    'Boxes currently use mixed scopes. Click either mode button to unify all boxes, or toggle individual boxes in the right sidebar.',
                  )}
                >
                  {t('Смешанный режим', 'Mixed per-box')}
                </span>
              )}
              <button
                type="button"
                data-testid="redaction-scope-help-btn"
                aria-expanded={showScopeHelp}
                aria-controls="redaction-scope-help-panel"
                aria-label={t(
                  'Пояснение: чем отличаются режимы и стили замазки',
                  'Help: how redaction scopes and styles work',
                )}
                title={t(
                  'Нажмите, чтобы открыть пояснение по режимам и стилям замазки',
                  'Click to view explanation of redaction scopes and styles',
                )}
                onClick={() => setShowScopeHelp((v) => !v)}
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                  showScopeHelp
                    ? 'border-[#0f2942] bg-[#0f2942] text-white'
                    : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <span className="hidden h-4 w-px bg-slate-300 sm:inline-block" aria-hidden="true" />

              {/* Visual burn-in style selector */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-700">
                  {t('Вид блока:', 'Block style:')}
                </span>
                <div
                  role="group"
                  aria-label={t('Визуальный стиль блока замазки', 'Visual redaction block style')}
                  className="inline-flex rounded-md border border-slate-300 bg-white p-0.5"
                >
                  <button
                    type="button"
                    data-testid="redaction-style-graphite-btn"
                    aria-pressed={effectiveStyle === 'graphite_pii'}
                    onClick={() => handleSelectStyle('graphite_pii')}
                    title={t(
                      'Спокойный графитово-серый блок с белой подписью «ПДн скрыты» / «СКРЫТО» (рекомендуется: не режет глаз и показывает намеренное удаление ПДн). В Ч/Б 1-бит режиме автоматически адаптируется под чёткий контраст.',
                      'Calm graphite-slate block with white "PII REDACTED" / "REDACTED" stamp (recommended: visually clean and unmistakably intentional). Automatically adapts for crisp contrast in 1-bit B&W mode.',
                    )}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      effectiveStyle === 'graphite_pii'
                        ? 'bg-[#0f2942] text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-400/60 bg-[#475569]"
                      aria-hidden="true"
                    />
                    <span>{t('Графит + ПДн', 'Graphite + PII')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="redaction-style-light-btn"
                    aria-pressed={effectiveStyle === 'light_framed_pii'}
                    onClick={() => handleSelectStyle('light_framed_pii')}
                    title={t(
                      'Светло-серый непрозрачный блок в аккуратной рамке с тёмной подписью «ПДн скрыты» / «СКРЫТО» — идеально для печати на бумаге (экономит тонер) и лёгкого чтения.',
                      'Soft light-gray opaque block with crisp frame and dark "PII REDACTED" / "REDACTED" stamp — ideal for paper printing (saves toner) and gentle visual contrast.',
                    )}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      effectiveStyle === 'light_framed_pii'
                        ? 'bg-[#0f2942] text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-500 bg-[#e2e8f0]"
                      aria-hidden="true"
                    />
                    <span>{t('Светлый + ПДн', 'Light + PII')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="redaction-style-black-btn"
                    aria-pressed={effectiveStyle === 'solid_black'}
                    onClick={() => handleSelectStyle('solid_black')}
                    title={t(
                      'Классический сплошной чёрный блок без надписи (максимальный контраст).',
                      'Classic solid black bar with no text label.',
                    )}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      effectiveStyle === 'solid_black'
                        ? 'bg-[#0f2942] text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-500 bg-black"
                      aria-hidden="true"
                    />
                    <span>{t('Чёрный', 'Black')}</span>
                  </button>
                </div>
              </div>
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

          {showScopeHelp && (
            <div
              id="redaction-scope-help-panel"
              data-testid="redaction-scope-help-panel"
              className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[11px] leading-relaxed text-slate-700 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1.5">
                  <div className="flex items-start gap-2">
                    <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-xs bg-amber-500" aria-hidden="true" />
                    <p>
                      <strong className="text-slate-900">
                        {t('«Только в публичном PDF»:', '"Public PDF only":')}
                      </strong>{' '}
                      {t(
                        'блоки замазки выжигаются только при сборке «Публичная (без ПДн)» (для GitHub, сайта, сторонников) с пометкой «ПДн скрыты». В официальном PDF «Для ведомства» страница остаётся без замазки — чтобы орган видел полные реквизиты.',
                        'redaction blocks are burned ONLY into Public (No PII) builds (for GitHub, websites, or supporters) stamped "PII REDACTED". Official PDFs keep the unredacted page so the authority sees full details.',
                      )}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-xs bg-rose-600" aria-hidden="true" />
                    <p>
                      <strong className="text-slate-900">
                        {t('«Во всех PDF (и ведомство)»:', '"All PDFs (incl. Official)":')}
                      </strong>{' '}
                      {t(
                        'блоки замазки необратимо выжигаются в пиксели в обеих сборках — и в официальной «Для ведомства», и в «Публичной» с нейтральной пометкой «СКРЫТО» (например, чтобы скрыть личный домашний адрес, телефон или чужие данные везде).',
                        'redaction blocks are permanently burned into pixels in BOTH Official and Public builds stamped "REDACTED" (for example, to hide a home address, phone number, or third-party data everywhere).',
                      )}
                    </p>
                  </div>
                  <p className="border-t border-slate-100 pt-1.5 text-slate-600">
                    {t(
                      'Все три стиля («Графит + ПДн», «Светлый + ПДн», «Чёрный») на 100% непрозрачны и физически уничтожают исходные пиксели. Надпись автоматически масштабируется (или скрывается на совсем узких полосках), чтобы не обрезаться. Переключатель области сразу применяется ко всем блокам этого файла; для точечного выбора нажмите на цветной бейдж блока справа.',
                      'All three styles ("Graphite + PII", "Light + PII", "Black") are 100% opaque and physically destroy underlying pixels. The stamp label automatically scales (or omits on tiny strips) so it never clips. The scope switch updates all boxes on this file immediately; click any box badge in the right sidebar to override individually.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowScopeHelp(false)}
                  aria-label={t('Скрыть пояснение', 'Hide explanation')}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Toolbar: pages, zoom/pan, preview opacity, undo/clear */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {totalPages > 1 && (
              <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  data-testid="redaction-prev-page-btn"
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
                  data-testid="redaction-next-page-btn"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  aria-label={t('Следующая страница', 'Next page')}
                  className="rounded px-1.5 py-1 text-slate-700 hover:bg-white disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Zoom controls */}
            <div
              role="group"
              aria-label={t('Масштаб страницы', 'Page zoom controls')}
              className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5"
            >
              <button
                type="button"
                data-testid="redaction-zoom-out-btn"
                disabled={effectiveDisplayScale <= MIN_REDACTION_ZOOM}
                onClick={handleZoomOut}
                title={t('Уменьшить масштаб (-)', 'Zoom out (-)')}
                aria-label={t('Уменьшить масштаб', 'Zoom out')}
                className="rounded p-1 text-slate-700 hover:bg-white disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="redaction-zoom-reset-btn"
                onClick={handleZoomReset}
                title={t('Вместить страницу по экрану (0)', 'Fit page to view (0)')}
                aria-label={t(`Масштаб ${zoomPercent}%, сбросить по экрану`, `Zoom ${zoomPercent}%, reset to fit`)}
                className="min-w-[50px] rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-slate-800 hover:bg-white"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                data-testid="redaction-zoom-in-btn"
                disabled={effectiveDisplayScale >= MAX_REDACTION_ZOOM}
                onClick={handleZoomIn}
                title={t('Увеличить масштаб (+)', 'Zoom in (+)')}
                aria-label={t('Увеличить масштаб', 'Zoom in')}
                className="rounded p-1 text-slate-700 hover:bg-white disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <div className="mx-0.5 h-3.5 w-px bg-slate-300" aria-hidden="true" />
              <button
                type="button"
                data-testid="redaction-zoom-fit-btn"
                aria-pressed={zoomMode === 'fit'}
                onClick={handleZoomReset}
                title={t('Вместить всю страницу целиком (0)', 'Fit full page (0)')}
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                  zoomMode === 'fit'
                    ? 'bg-[#0f2942] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
                <span>{t('Вместить', 'Fit')}</span>
              </button>
              <button
                type="button"
                data-testid="redaction-zoom-200-btn"
                aria-pressed={zoomMode === 'custom' && Math.abs(zoomScale - 2) < 0.05}
                onClick={() => applyZoom('custom', 2)}
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                  zoomMode === 'custom' && Math.abs(zoomScale - 2) < 0.05
                    ? 'bg-[#0f2942] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                200%
              </button>
              <button
                type="button"
                data-testid="redaction-zoom-300-btn"
                aria-pressed={zoomMode === 'custom' && Math.abs(zoomScale - 3) < 0.05}
                onClick={() => applyZoom('custom', 3)}
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                  zoomMode === 'custom' && Math.abs(zoomScale - 3) < 0.05
                    ? 'bg-[#0f2942] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                300%
              </button>
            </div>

            {/* Draw vs Pan tool switch */}
            <div
              role="group"
              aria-label={t('Инструмент редактора', 'Editor pointer tool')}
              className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5"
            >
              <button
                type="button"
                data-testid="redaction-tool-draw-btn"
                aria-pressed={toolMode === 'draw'}
                onClick={() => setToolMode('draw')}
                title={t('Режим выделения области замазки', 'Draw redaction box tool')}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  toolMode === 'draw'
                    ? 'bg-[#0f2942] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Crosshair className="h-3 w-3" aria-hidden="true" />
                <span>{t('Замазка', 'Draw')}</span>
              </button>
              <button
                type="button"
                data-testid="redaction-tool-pan-btn"
                aria-pressed={toolMode === 'pan'}
                onClick={() => setToolMode('pan')}
                title={t('Перемещать увеличенную страницу (или удерживайте Пробел)', 'Pan zoomed page (or hold Space)')}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  toolMode === 'pan'
                    ? 'bg-[#0f2942] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Hand className="h-3 w-3" aria-hidden="true" />
                <span>{t('Рука', 'Pan')}</span>
              </button>
            </div>

            {source.fileType === 'pdf' && (
              <button
                type="button"
                data-testid="redaction-autodetect-btn"
                disabled={isAutoDetecting || isLoadingPage || Boolean(loadError)}
                onClick={() => void handleAutoDetectPii()}
                title={t(
                  'Локально найти потенциальные ПДн (домашние адреса, личные email, телефоны, СНИЛС, паспорт) по текстовому слою PDF без отправки в облако',
                  'Locally detect potential PII (home addresses, personal emails, phones, SSN/IDs) from PDF text geometry with zero cloud upload',
                )}
                className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-900 transition-colors hover:bg-sky-100 disabled:opacity-45"
              >
                {isAutoDetecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" aria-hidden="true" />
                ) : (
                  <ScanSearch className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                )}
                <span>
                  {isAutoDetecting
                    ? t('Поиск ПДн...', 'Scanning...')
                    : t('Найти ПДн авто', 'Auto-detect PII')}
                </span>
              </button>
            )}

            <button
              type="button"
              data-testid="redaction-preview-mode-btn"
              onClick={() => setPreviewOpaque((v) => !v)}
              title={t(
                'Переключить предпросмотр: как блок будет выглядеть в итоговом PDF или полупрозрачно для точного наведения на текст',
                'Toggle preview: final PDF burn-in appearance or translucent overlay for precise text alignment',
              )}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              {previewOpaque ? (
                <EyeOff className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              )}
              <span>
                {previewOpaque
                  ? t('Вид в PDF', 'PDF burn-in')
                  : t('Полупрозрачно', 'Translucent')}
              </span>
            </button>

            <button
              type="button"
              disabled={pageRects.length === 0}
              onClick={handleUndoPage}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Отменить', 'Undo')}</span>
            </button>

            <button
              type="button"
              disabled={pageRects.length === 0}
              onClick={handleClearPage}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Очистить стр.', 'Clear page')}</span>
            </button>

            {draftRects.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100"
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

        {/* Interactive Human-in-the-Loop Review Bar for AI-suggested PII boxes */}
        {activeReviewRect && (
          <div
            data-testid="redaction-review-bar"
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-sky-200 bg-sky-50/95 px-4 py-2 text-xs text-sky-950"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                {reviewQueuePosition
                  ? t(
                      `Проверка ИИ · ${reviewQueuePosition.index}/${reviewQueuePosition.total}`,
                      `AI Review · ${reviewQueuePosition.index}/${reviewQueuePosition.total}`,
                    )
                  : t(
                      `Найдено ИИ · проверить (${pendingAiRects.length})`,
                      `AI detected · verify (${pendingAiRects.length})`,
                    )}
              </span>
              <span className="font-semibold text-sky-950">
                {activeReviewRect.reason ||
                  t('Потенциальные персональные данные', 'Potential personal data')}
              </span>
              <span className="text-[11px] text-sky-800">
                {t(
                  'Потяните углы рамки для подгонки или выберите действие:',
                  'Drag box corners to adjust, then confirm or remove:',
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="redaction-confirm-box-btn"
                onClick={() => handleConfirmRect(activeReviewRect.id, false)}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-700"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('Подтвердить', 'Confirm')}</span>
              </button>
              {(pendingAiRects.length > 1 || hasNextReviewItem) && (
                <button
                  type="button"
                  data-testid="redaction-confirm-next-btn"
                  onClick={() => handleConfirmRect(activeReviewRect.id, true)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#0f2942] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#193d60]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Подтвердить и далее →', 'Confirm & Next →')}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="redaction-reject-box-btn"
                onClick={() => handleRemoveRect(activeReviewRect.id)}
                className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('Удалить', 'Remove')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Workspace body: scrollable zoomable canvas + list of boxes on current page */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[1fr_260px]">
          <div
            ref={viewportRef}
            data-testid="redaction-viewport"
            className="relative min-h-0 overflow-auto bg-slate-200/75 p-4"
          >
            {loadError ? (
              <div className="mx-auto max-w-md rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                {loadError}
              </div>
            ) : (
              <div className="flex min-h-full min-w-full items-start justify-center">
                <div className="relative inline-block shrink-0 shadow-lg">
                  {isLoadingPage && (
                    <div className="absolute inset-0 z-10 flex min-h-[240px] min-w-[200px] items-center justify-center bg-white/85 text-xs font-medium text-slate-700">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0f2942]" aria-hidden="true" />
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
                    style={
                      displayDims
                        ? {
                            width: `${displayDims.displayWidth}px`,
                            height: `${displayDims.displayHeight}px`,
                          }
                        : undefined
                    }
                    className={`block touch-none border border-slate-300 bg-white ${canvasCursorClass}`}
                  />
                </div>
              </div>
            )}
          </div>

          <aside className="flex min-h-0 flex-col border-t border-slate-200 bg-slate-50/70 p-3 md:border-t-0 md:border-l">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {t(`Замазки на стр. ${currentPage}`, `Redactions on pg. ${currentPage}`)}
            </h3>
            <div className="mt-2 flex-1 space-y-1.5 overflow-y-auto">
              {pageRects.length === 0 ? (
                <p className="text-[11px] leading-relaxed text-slate-500">
                  {t(
                    'Приблизьте нужный участок (кнопки 200% / 300% или Ctrl+колесо), затем выделите прямоугольник мышью прямо на документе слева.',
                    'Zoom into the target area (200% / 300% or Ctrl+wheel), then click and drag on the document preview on the left to add a black redaction box.',
                  )}
                </p>
              ) : (
                pageRects.map((rect, idx) => {
                  const isAllBuilds = normalizeRedactionScope(rect.scope) === 'all_builds';
                  const isPendingAi =
                    rect.origin === 'ai_suggested' && rect.reviewStatus === 'pending';
                  const isSelected = rect.id === selectedRectId;
                  return (
                    <div
                      key={rect.id}
                      data-testid={`redaction-box-card-${idx}`}
                      className={`rounded-md border bg-white px-2 py-1.5 text-[11px] transition-colors ${
                        isSelected
                          ? 'border-sky-500 ring-1 ring-sky-400/60'
                          : isPendingAi
                            ? 'border-sky-300 bg-sky-50/40'
                            : isAllBuilds
                              ? 'border-rose-300'
                              : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => focusBoxOnCanvas(rect)}
                          className="min-w-0 flex-1 text-left"
                          title={t(
                            'Выбрать и приблизить этот блок на странице (затем можно двигать и тянуть за края)',
                            'Select and zoom to this box on the page (drag box or corners to adjust)',
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="font-semibold text-slate-800">
                              #{idx + 1} · {Math.round(rect.w * 100)}%×{Math.round(rect.h * 100)}%
                            </span>
                            {isPendingAi && (
                              <span className="rounded bg-sky-600 px-1 py-0 text-[9px] font-bold text-white">
                                {t('ИИ · проверить', 'AI · verify')}
                              </span>
                            )}
                            {rect.origin === 'ai_suggested' && rect.reviewStatus === 'approved' && (
                              <span className="rounded bg-emerald-100 px-1 py-0 text-[9px] font-semibold text-emerald-800">
                                {t('Проверено', 'Verified')}
                              </span>
                            )}
                          </div>
                          {rect.reason && (
                            <div className="mt-0.5 truncate text-[10px] font-medium text-sky-900">
                              {rect.reason}
                            </div>
                          )}
                          <div className="font-mono text-[10px] text-slate-500">
                            x:{Math.round(rect.x * 100)}% y:{Math.round(rect.y * 100)}%
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {isPendingAi && (
                            <button
                              type="button"
                              onClick={() => handleConfirmRect(rect.id, false)}
                              aria-label={t(`Подтвердить блок #${idx + 1}`, `Confirm box #${idx + 1}`)}
                              title={t('Подтвердить найденную ИИ область', 'Confirm AI-suggested box')}
                              className="rounded p-1 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveRect(rect.id)}
                            aria-label={t(`Удалить блок #${idx + 1}`, `Remove box #${idx + 1}`)}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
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
            className={`flex shrink-0 items-center gap-2 border-t px-4 py-2 text-[11px] font-medium ${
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
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5">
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
