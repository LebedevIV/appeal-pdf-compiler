/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFString,
  rgb,
  type PDFFont,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { computeSha256HexFallback } from '../compilerLogic';
import { wrapTextWithMeasurer } from '../htmlPdfLayout';

export function decodeBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

let workerInitialized = false;

export function initPdfJsWorker(): void {
  if (workerInitialized) return;
  workerInitialized = true;
  if (typeof window !== 'undefined' && window.__APPEAL_EMBEDDED_ASSETS__?.pdfWorkerBase64) {
    try {
      const workerBytes = decodeBase64ToUint8Array(
        window.__APPEAL_EMBEDDED_ASSETS__.pdfWorkerBase64,
      );
      const blob = new Blob([workerBytes], { type: 'text/javascript' });
      pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
      return;
    } catch (err) {
      console.warn('Не удалось инициализировать встроенный PDF-воркер:', err);
    }
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

class EmbeddedPdfBinaryDataFactory {
  cMapUrl: string | null;
  standardFontDataUrl: string | null;
  wasmUrl: string | null;

  constructor(params: {
    cMapUrl?: string | null;
    standardFontDataUrl?: string | null;
    wasmUrl?: string | null;
  }) {
    this.cMapUrl = params?.cMapUrl ?? null;
    this.standardFontDataUrl = params?.standardFontDataUrl ?? null;
    this.wasmUrl = params?.wasmUrl ?? null;
  }

  async fetch(req: {
    kind: 'cMapUrl' | 'standardFontDataUrl' | 'wasmUrl';
    filename: string;
  }): Promise<Uint8Array> {
    if (req.kind === 'wasmUrl' && typeof window !== 'undefined') {
      const embeddedWasm = window.__APPEAL_EMBEDDED_ASSETS__?.pdfWasmBase64?.[req.filename];
      if (embeddedWasm) {
        return decodeBase64ToUint8Array(embeddedWasm);
      }
    }
    const baseUrl = this[req.kind];
    if (!baseUrl || baseUrl.startsWith('embedded://')) {
      throw new Error(`Embedded asset "${req.filename}" (${req.kind}) is unavailable offline.`);
    }
    const resp = await fetch(`${baseUrl}${req.filename}`);
    if (!resp.ok) {
      throw new Error(`Failed to fetch PDF.js asset ${baseUrl}${req.filename} (${resp.status})`);
    }
    return new Uint8Array(await resp.arrayBuffer());
  }
}

function getPdfJsOriginBaseUrl(): string {
  const rawBase = import.meta.env.BASE_URL || '/';
  const normBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  if (typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)) {
    return `${window.location.origin}${normBase}`;
  }
  return normBase;
}

/**
 * Opens a PDF byte buffer with PDF.js using an isolated copy of the bytes (preventing
 * detached ArrayBuffer mutations) and full v6 decoder support (JBIG2, JPEG2000/JPX,
 * ICC color profiles, standard fonts, and packed CMaps) in both online/PWA and
 * 100%-offline standalone HTML modes.
 */
export function openPdfJsDocument(
  data: ArrayBuffer | Uint8Array,
): ReturnType<typeof pdfjsLib.getDocument> {
  initPdfJsWorker();
  const safeCopy =
    data instanceof Uint8Array
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice()
      : new Uint8Array(data).slice();

  const isStandalone =
    typeof window !== 'undefined' &&
    Boolean(window.__APPEAL_EMBEDDED_ASSETS__?.isStandaloneHtml);

  if (isStandalone) {
    return pdfjsLib.getDocument({
      data: safeCopy,
      wasmUrl: 'embedded://wasm/',
      useWorkerFetch: false,
      BinaryDataFactory: EmbeddedPdfBinaryDataFactory as never,
    } as Parameters<typeof pdfjsLib.getDocument>[0]);
  }

  const base = getPdfJsOriginBaseUrl();
  return pdfjsLib.getDocument({
    data: safeCopy,
    wasmUrl: `${base}pdfjs/wasm/`,
    standardFontDataUrl: `${base}pdfjs/standard_fonts/`,
    cMapUrl: `${base}pdfjs/cmaps/`,
    cMapPacked: true,
    iccUrl: `${base}pdfjs/iccs/`,
  } as Parameters<typeof pdfjsLib.getDocument>[0]);
}

let cachedFontRegularBytes: ArrayBuffer | null = null;
let cachedFontBoldBytes: ArrayBuffer | null = null;

const embeddedFontsCache = new WeakMap<
  PDFDocument,
  { reg: PDFFont; bold: PDFFont }
>();

export async function ensureCyrillicFontsLoaded(): Promise<boolean> {
  if (cachedFontRegularBytes && cachedFontBoldBytes) return true;

  // Offline standalone HTML mode: decode embedded Base64 Cyrillic fonts directly in memory
  if (typeof window !== 'undefined') {
    const embedded = window.__APPEAL_EMBEDDED_ASSETS__;
    if (embedded?.fontRegularBase64 && embedded?.fontBoldBase64) {
      try {
        const regArr = decodeBase64ToUint8Array(embedded.fontRegularBase64);
        const boldArr = decodeBase64ToUint8Array(embedded.fontBoldBase64);
        cachedFontRegularBytes = regArr.buffer;
        cachedFontBoldBytes = boldArr.buffer;
        return true;
      } catch (err) {
        console.warn('Не удалось декодировать встроенные шрифты:', err);
      }
    }
  }

  try {
    const base = import.meta.env.BASE_URL || '/';
    const normBase = base.endsWith('/') ? base : `${base}/`;
    const [regResp, boldResp] = await Promise.all([
      fetch(`${normBase}fonts/DejaVuSans.ttf`),
      fetch(`${normBase}fonts/DejaVuSans-Bold.ttf`),
    ]);
    if (regResp.ok && boldResp.ok) {
      cachedFontRegularBytes = await regResp.arrayBuffer();
      cachedFontBoldBytes = await boldResp.arrayBuffer();
      return true;
    }
  } catch (err) {
    console.warn('Не удалось загрузить локальный кириллический шрифт:', err);
  }
  return false;
}

export async function getEmbeddedCyrillicFonts(
  pdfDoc: PDFDocument,
): Promise<{ reg: PDFFont; bold: PDFFont } | null> {
  const existing = embeddedFontsCache.get(pdfDoc);
  if (existing) return existing;

  const fontsReady = await ensureCyrillicFontsLoaded();
  if (!fontsReady || !cachedFontRegularBytes || !cachedFontBoldBytes) return null;

  pdfDoc.registerFontkit(fontkit);
  const reg = await pdfDoc.embedFont(cachedFontRegularBytes, { subset: true });
  const bold = await pdfDoc.embedFont(cachedFontBoldBytes, { subset: true });
  const pair = { reg, bold };
  embeddedFontsCache.set(pdfDoc, pair);
  return pair;
}

export function sanitizeForPdfFont(str: string): string {
  return String(str || '')
    .replace(/^\uFEFF/, '')
    .replace(/\t/g, '    ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

export function safeDrawText(
  page: ReturnType<PDFDocument['addPage']>,
  text: string,
  opts: { x: number; y: number; size: number; font: PDFFont; color: ReturnType<typeof rgb> },
): void {
  if (!text) return;
  try {
    page.drawText(text, opts);
  } catch {
    const fallback = text.replace(
      /[^\u0020-\u007E\u0400-\u04FF\u2010-\u2027\u2030-\u205E№₽→•]/g,
      ' ',
    );
    try {
      page.drawText(fallback, opts);
    } catch {
      // Skip unencodable characters
    }
  }
}

export function measureFontWidth(font: PDFFont, text: string, size: number): number {
  try {
    return font.widthOfTextAtSize(text, size);
  } catch {
    return text.length * size * 0.56;
  }
}

export function wrapTextToWidth(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const cleaned = sanitizeForPdfFont(text).trim();
  if (!cleaned) return [];
  return wrapTextWithMeasurer(cleaned, maxWidth, (s) => measureFontWidth(font, s, size));
}

export function attachUriAnnotationsToPage(
  pdfDoc: PDFDocument,
  pdfPage: ReturnType<PDFDocument['addPage']>,
  linkBoxes: Array<{ url: string; x1: number; y1: number; x2: number; y2: number }>,
): void {
  if (linkBoxes.length === 0) return;
  const newAnnots = linkBoxes.map((box) =>
    pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [box.x1, box.y1, box.x2, box.y2],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(box.url) },
      }),
    ),
  );
  const annotsKey = PDFName.of('Annots');
  const existingAnnots = pdfPage.node.lookupMaybe(annotsKey, PDFArray);
  if (existingAnnots) {
    for (const annotRef of newAnnots) {
      existingAnnots.push(annotRef);
    }
  } else {
    pdfPage.node.set(annotsKey, pdfDoc.context.obj(newAnnots));
  }
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Compilation cancelled', 'AbortError');
  }
}

export async function yieldToMain(signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
  throwIfAborted(signal);
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const cleanBuffer = new Uint8Array(bytes).buffer;
      const hashBuf = await crypto.subtle.digest('SHA-256', cleanBuffer);
      return Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fall through to pure-JS SHA-256 in insecure/opaque contexts
    }
  }
  return computeSha256HexFallback(bytes);
}

export function triggerBlobDownload(bytes: BlobPart, fileName: string, mime: string): void {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
