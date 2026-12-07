/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { PDFDocument, PDFEmbeddedPage, PDFPage } from 'pdf-lib';

export interface PdfPageTransferPlan {
  /** 0-based page index in srcDoc */
  srcPageIndex: number;
  /**
   * 'copy' preserves the native page without Form XObject wrapping;
   * 'embed' embeds the page as a Form XObject so it can be scaled/reoriented/bannered.
   */
  kind: 'copy' | 'embed';
}

export type PdfPageTransferResult =
  | { kind: 'copy'; page: PDFPage }
  | { kind: 'embed'; embeddedPage: PDFEmbeddedPage };

/**
 * Transfers multiple pages from `srcDoc` into `targetDoc` using at most ONE batched
 * `copyPages()` call and at most ONE batched `embedPages()` call.
 *
 * Why this matters: inside `pdf-lib`, every separate call to `copyPages()` or `embedPages()`
 * instantiates a fresh `PDFObjectCopier` with an empty visited-object map. Calling
 * `copyPages(srcDoc, [i])` inside a per-page loop duplicates all shared embedded fonts and
 * resources N times (often bloating Google Docs PDFs by 4–6x). Batching preserves 1:1
 * object deduplication across all transferred pages while maintaining exact output order.
 */
export async function transferPdfPagesBatched(
  targetDoc: PDFDocument,
  srcDoc: PDFDocument,
  plans: PdfPageTransferPlan[],
): Promise<PdfPageTransferResult[]> {
  if (plans.length === 0) return [];

  const copyIndices: number[] = [];
  const copySlots: number[] = [];
  const embedPagesInput: PDFPage[] = [];
  const embedSlots: number[] = [];

  for (let i = 0; i < plans.length; i++) {
    const plan = plans[i];
    if (plan.kind === 'copy') {
      copyIndices.push(plan.srcPageIndex);
      copySlots.push(i);
    } else {
      embedPagesInput.push(srcDoc.getPage(plan.srcPageIndex));
      embedSlots.push(i);
    }
  }

  const results = new Array<PdfPageTransferResult>(plans.length);

  if (copyIndices.length > 0) {
    const copiedPages = await targetDoc.copyPages(srcDoc, copyIndices);
    for (let j = 0; j < copySlots.length; j++) {
      results[copySlots[j]] = { kind: 'copy', page: copiedPages[j] };
    }
  }

  if (embedPagesInput.length > 0) {
    const embeddedPages = await targetDoc.embedPages(embedPagesInput);
    for (let j = 0; j < embedSlots.length; j++) {
      results[embedSlots[j]] = { kind: 'embed', embeddedPage: embeddedPages[j] };
    }
  }

  return results;
}

/**
 * Computes exact decoded byte length of a base64 `data:...;base64,...` URI without allocating a buffer.
 */
export function estimateDataUrlByteLength(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const b64Len = dataUrl.length - commaIdx - 1;
  if (b64Len <= 0) return 0;
  let padding = 0;
  if (dataUrl.endsWith('==')) padding = 2;
  else if (dataUrl.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((b64Len * 3) / 4) - padding);
}

export interface RawSectionByteEstimate {
  sectionId: number;
  rasterBytes: number;
  vectorBytes: number;
}

export interface ReconciledPackageSizes {
  totalKB: number;
  vectorKB: number;
  rasterKB: number;
  sectionSizes: Record<number, number>;
}

/**
 * Reconciles per-section raster & vector byte estimates against the final serialized PDF size
 * when all sections share a single PDFDocument and unified embedded fonts.
 */
export function reconcileSectionSizes(
  totalBytes: number,
  sections: RawSectionByteEstimate[],
): ReconciledPackageSizes {
  const safeTotalBytes = Math.max(0, totalBytes);
  const totalKB = Math.round(safeTotalBytes / 1024);

  let sumRasterBytes = 0;
  let sumVectorBytes = 0;
  for (const s of sections) {
    sumRasterBytes += Math.max(0, s.rasterBytes);
    sumVectorBytes += Math.max(0, s.vectorBytes);
  }

  const effectiveRasterBytes = Math.min(safeTotalBytes, sumRasterBytes);
  const effectiveVectorBytes = Math.max(0, safeTotalBytes - effectiveRasterBytes);
  const rasterKB = Math.min(totalKB, Math.round(effectiveRasterBytes / 1024));
  const vectorKB = Math.max(0, totalKB - rasterKB);

  const sectionSizes: Record<number, number> = {};
  const vectorScale = sumVectorBytes > 0 ? effectiveVectorBytes / sumVectorBytes : 0;

  for (const s of sections) {
    const rBytes = Math.max(0, s.rasterBytes);
    const vBytes = Math.max(0, s.vectorBytes);
    const reconciledBytes =
      sumVectorBytes > 0
        ? rBytes + vBytes * vectorScale
        : rBytes + (sections.length > 0 ? effectiveVectorBytes / sections.length : 0);
    sectionSizes[s.sectionId] = Math.max(1, Math.round(reconciledBytes / 1024));
  }

  return { totalKB, vectorKB, rasterKB, sectionSizes };
}
