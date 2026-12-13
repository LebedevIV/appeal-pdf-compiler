/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type * as pdfjsLib from 'pdfjs-dist';
import type { AppLocale } from '../../i18n/locale';
import type { RedactionRect, RedactionScope, SourceItem } from '../../types/compiler';
import { normalizePageRotation } from '../compilerLogic';
import { extractNormalizedPdfTextItems, type RawPdfJsTextItemLike } from '../pdfRedactionTextLayer';
import {
  detectPiiCandidatesAcrossPages,
  type DetectedPiiCandidate,
} from '../piiAutoDetector';
import { openPdfJsDocument } from './pdfFonts';
import { loadImageFromFile, rotateCanvasClockwise } from './pdfRasterUtils';

function safelyDisposePdfJsDoc(doc: pdfjsLib.PDFDocumentProxy | null): void {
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
    // Ignore cleanup errors
  }
}

export interface LocalPdfPiiScanResult {
  candidates: DetectedPiiCandidate[];
  totalPages: number;
  pagesWithText: number;
  pagesWithoutText: number;
}

/**
 * Scans a PDF source 100% locally inside the browser using PDF.js text-layer geometry
 * and `detectPiiCandidatesAcrossPages` (zero network or cloud calls).
 */
export async function scanSourcePdfForPiiLocally(
  source: SourceItem,
  options?: {
    existingRedactions?: readonly RedactionRect[];
    scope?: RedactionScope;
    locale?: AppLocale;
    existingPdfDoc?: pdfjsLib.PDFDocumentProxy | null;
  },
): Promise<LocalPdfPiiScanResult> {
  if (source.fileType !== 'pdf') {
    return { candidates: [], totalPages: 0, pagesWithText: 0, pagesWithoutText: 0 };
  }

  let ownedDoc: pdfjsLib.PDFDocumentProxy | null = null;
  let docProxy = options?.existingPdfDoc ?? null;

  try {
    if (!docProxy) {
      let rawBuf =
        source.cache.rawBuffer && source.cache.rawBuffer.byteLength > 0
          ? source.cache.rawBuffer
          : null;
      if (!rawBuf && source.file) {
        rawBuf = await source.file.arrayBuffer();
      }
      if (!rawBuf || rawBuf.byteLength === 0) {
        return { candidates: [], totalPages: 0, pagesWithText: 0, pagesWithoutText: 0 };
      }
      const loadingTask = openPdfJsDocument(rawBuf);
      docProxy = await loadingTask.promise;
      ownedDoc = docProxy;
    }

    const totalPages = docProxy.numPages;
    const rot = normalizePageRotation(source.rotation);
    const pages: Array<{ page: number; items: ReturnType<typeof extractNormalizedPdfTextItems> }> =
      [];

    for (let p = 1; p <= totalPages; p++) {
      const page = await docProxy.getPage(p);
      const vp1 = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();
      const normalizedItems = extractNormalizedPdfTextItems({
        items: (textContent.items || []) as RawPdfJsTextItemLike[],
        viewportTransform: vp1.transform,
        viewportWidth: vp1.width,
        viewportHeight: vp1.height,
        userRotationCw: rot,
      });
      pages.push({ page: p, items: normalizedItems });
    }

    const detected = detectPiiCandidatesAcrossPages({
      pages,
      existingRedactions: options?.existingRedactions ?? source.redactions ?? [],
      scope: options?.scope ?? 'public_only',
      locale: options?.locale ?? 'en',
      idPrefix: `pii-s${source.id}`,
    });

    return {
      candidates: detected.candidates,
      totalPages,
      pagesWithText: detected.pagesWithText,
      pagesWithoutText: detected.pagesWithoutText,
    };
  } finally {
    if (ownedDoc) {
      safelyDisposePdfJsDoc(ownedDoc);
    }
  }
}

export interface RenderedPageSnapshot {
  page: number;
  totalPages: number;
  width: number;
  height: number;
  hasTextLayer: boolean;
  imageDataUrl: string;
}

/**
 * Renders a single PDF or image page locally to a downscaled JPEG data URL.
 * Strictly gated behind explicit user opt-in (`settings.allowAgentPageInspection === true`).
 */
export async function renderSourcePageSnapshotLocally(
  source: SourceItem,
  options?: { page?: number; maxWidth?: number },
): Promise<RenderedPageSnapshot> {
  const maxWidth = Math.max(480, Math.min(1400, Math.round(options?.maxWidth ?? 1024)));
  const rot = normalizePageRotation(source.rotation);

  if (source.fileType === 'image') {
    if (!source.file) {
      throw new Error('Image file is not attached.');
    }
    const img = await loadImageFromFile(source.file);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.max(natW, natH) > maxWidth ? maxWidth / Math.max(natW, natH) : 1;
    const raw = document.createElement('canvas');
    raw.width = Math.max(1, Math.round(natW * scale));
    raw.height = Math.max(1, Math.round(natH * scale));
    const ctx = raw.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, raw.width, raw.height);
    ctx.drawImage(img, 0, 0, raw.width, raw.height);
    const rotated = rotateCanvasClockwise(raw, rot);
    return {
      page: 1,
      totalPages: 1,
      width: rotated.width,
      height: rotated.height,
      hasTextLayer: false,
      imageDataUrl: rotated.toDataURL('image/jpeg', 0.8),
    };
  }

  if (source.fileType !== 'pdf') {
    throw new Error('Page inspection is supported only for PDF and image sources.');
  }

  let rawBuf =
    source.cache.rawBuffer && source.cache.rawBuffer.byteLength > 0
      ? source.cache.rawBuffer
      : null;
  if (!rawBuf && source.file) {
    rawBuf = await source.file.arrayBuffer();
  }
  if (!rawBuf || rawBuf.byteLength === 0) {
    throw new Error('PDF bytes are unavailable — attach the file first.');
  }

  let docProxy: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    const loadingTask = openPdfJsDocument(rawBuf);
    docProxy = await loadingTask.promise;
    const totalPages = docProxy.numPages;
    const safePage = Math.max(1, Math.min(totalPages, Math.floor(options?.page ?? 1)));
    const pdfPage = await docProxy.getPage(safePage);
    const vp1 = pdfPage.getViewport({ scale: 1.0 });
    const scale = Math.min(2.5, Math.max(0.75, maxWidth / Math.max(1, vp1.width)));
    const vp = pdfPage.getViewport({ scale });
    const raw = document.createElement('canvas');
    raw.width = Math.max(1, Math.floor(vp.width));
    raw.height = Math.max(1, Math.floor(vp.height));
    const ctx = raw.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, raw.width, raw.height);
    await pdfPage.render({ canvasContext: ctx, viewport: vp, canvas: raw }).promise;

    let hasTextLayer = false;
    try {
      const tc = await pdfPage.getTextContent();
      hasTextLayer = Array.isArray(tc.items) && tc.items.some(
        (it) => typeof (it as RawPdfJsTextItemLike).str === 'string' && ((it as RawPdfJsTextItemLike).str ?? '').trim().length > 0,
      );
    } catch {
      hasTextLayer = false;
    }

    const rotated = rotateCanvasClockwise(raw, rot);
    return {
      page: safePage,
      totalPages,
      width: rotated.width,
      height: rotated.height,
      hasTextLayer,
      imageDataUrl: rotated.toDataURL('image/jpeg', 0.8),
    };
  } finally {
    safelyDisposePdfJsDoc(docProxy);
  }
}
