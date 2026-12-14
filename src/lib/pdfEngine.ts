/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';
import type { AppLocale } from '../i18n/locale';
import { analyzeImageForDocumentScan } from './scanHeuristic';
import {
  buildMultiVolumeSummaryText,
  buildVolumeFileName,
  formatVolumeFooterBadge,
  planVolumeSectionGroups,
} from './pdfVolumeSplitter';
import {
  estimateSectionWorkUnits,
  estimateSourceWorkUnits,
  type CompileProgressUpdate,
} from './compileProgress';
import type {
  BuildAudience,
  CompilationResult,
  DetectedOrientation,
  FileKind,
  MultiVolumeResult,
  PageNumberPosition,
  PageOrientationSetting,
  PageRotationDegrees,
  PdfLayerDiagnostics,
  PreviewItem,
  ProjectConfigExport,
  RedactionRect,
  RedactionStyle,
  SectionItem,
  SmartImageCacheEntry,
  SourceItem,
  VolumeBuildItem,
} from '../types/compiler';
import {
  A4_LANDSCAPE,
  A4_PORTRAIT,
  applyRotationToDims,
  classifySectionVisualCategory,
  computeRotatedEmbedPlacement,
  getChapterChildTitles,
  getSectionDetectedOrientation,
  htmlToStructuredText,
  isChapterDivider,
  isSectionCompilable,
  isSectionHiddenByAudience,
  isSourceCompilable,
  normalizePageRotation,
  parsePageRange,
  resolveEffectiveOrientationSetting,
  resolveOrientationForTextSource,
  resolvePageDimensions,
  sanitizeProjectTemplateForPublicPdf,
} from './compilerLogic';
import {
  adjustColWidthsForMinWords,
  detectHtmlOrientation,
  isHtmlFileName,
  parseHtmlToPdfBlocks,
  wrapInlineRunsWithMeasurer,
  type HtmlInlineRun,
  type HtmlPdfBlock,
  type HtmlTableBlock,
  type HtmlTableCell,
  type WrappedInlineLine,
} from './htmlPdfLayout';
import { buildCustomProxyRequest, extractHtmlTitle, normalizeWebDocUrl } from './webDocUtils';
import { embedProjectTemplateInPdf } from './pdfTemplateCodec';
import {
  computePiiMaskPhrasesSignature,
  detectCustomPhraseRectsOnPdfPage,
  maskPiiInHtml,
  maskPiiInPlainText,
  normalizePiiMaskPhrases,
} from './piiTextMasking';
import {
  estimateDataUrlByteLength,
  reconcileSectionSizes,
  transferPdfPagesBatched,
  type PdfPageTransferPlan,
  type RawSectionByteEstimate,
} from './pdfBatchCopy';
import {
  classifyPdfLayerDiagnostics,
  findRecompressibleImageCandidates,
  recompressPdfEmbeddedImages,
  recommendModeFromPdfDiagnostics,
  type ReencodedImageResult,
  type SmartImageCandidate,
} from './pdfSmartImageRecompress';
import {
  addInternalPageLinkAnnotation,
  applyPdfDocumentMetadata,
  applyPdfOutlines,
  buildNestedOutlineNodesFromHeadings,
  buildPackageOutlineTree,
  extractPdfSourceOutlines,
  formatSourceOutlineTitle,
  type ExtractedHeadingItem,
  type PdfOutlineNode,
  type PdfPagePlacement,
  type SectionOutlineSpan,
  type SourceOutlineSpan,
} from './pdfOutlines';
import {
  computeEffective1BitWidth,
  drawImageXObjectOnPage,
  register1BitFlateImageXObject,
} from './bw1BitEncoder';
import {
  attachUriAnnotationsToPage,
  computeSha256Hex,
  decodeBase64ToUint8Array,
  ensureCyrillicFontsLoaded,
  getEmbeddedCyrillicFonts,
  initPdfJsWorker,
  measureFontWidth,
  openPdfJsDocument,
  safeDrawText,
  sanitizeForPdfFont,
  throwIfAborted,
  triggerBlobDownload,
  wrapTextToWidth,
  yieldToMain,
} from './pdf/pdfFonts';
import {
  appendChapterDividerToPdfDoc,
  appendPiiPlaceholderPageToPdfDoc,
  applyPageNumbering,
  measureBannerHeight,
  stampBannerOnPage,
  type ChapterTocLinkRect,
} from './pdf/pdfBanners';
import {
  cloneCanvasWithRedactions,
  encodeCanvasForPdf,
  encodeCanvasToJpeg,
  loadImageFromFile,
  renderDataUrlImageToCanvas,
  renderSmartImageCandidateToCanvas,
  rotateCanvasClockwise,
} from './pdf/pdfRasterUtils';
import {
  DEFAULT_REDACTION_STYLE,
  computeRedactedPageQualityFloor,
  computeRedactedPagesSignature,
  formatRedactedStandaloneFileName,
  getRedactedPagesForAudience,
  getRedactionsForPage,
  normalizeRedactionStyle,
} from './pdfRedaction';
import {
  drawInvisibleTextLayerOnPage,
  extractNormalizedPdfTextItems,
  filterTextItemsOutsideRedactions,
  type NormalizedPdfTextItem,
  type RawPdfJsTextItemLike,
} from './pdfRedactionTextLayer';
import { extractSectionPlainText } from './pdf/pdfPlainText';

export { ensureCyrillicFontsLoaded, triggerBlobDownload, extractSectionPlainText };

initPdfJsWorker();

function detectClientDocKind(
  bytes: Uint8Array,
  contentType: string,
  url: string,
): 'pdf' | 'docx' | 'html' | 'text' {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'pdf';
  }
  const ct = contentType.toLowerCase();
  if (ct.includes('application/pdf') || /\.pdf(\?|$)/i.test(url)) return 'pdf';
  if (ct.includes('wordprocessingml') || /\.docx(\?|$)/i.test(url)) return 'docx';
  if (ct.includes('text/html') || /\.html?(\?|$)/i.test(url)) return 'html';
  return 'text';
}

async function extractPageTextItemsSafe(
  page: pdfjsLib.PDFPageProxy,
  origVp: pdfjsLib.PageViewport,
  srcRot: PageRotationDegrees,
): Promise<NormalizedPdfTextItem[]> {
  try {
    const content = await page.getTextContent();
    if (!content || !Array.isArray(content.items) || content.items.length === 0) {
      return [];
    }
    return extractNormalizedPdfTextItems({
      items: content.items as RawPdfJsTextItemLike[],
      viewportTransform: origVp.transform,
      viewportWidth: origVp.width,
      viewportHeight: origVp.height,
      userRotationCw: srcRot,
    });
  } catch {
    return [];
  }
}

export async function fetchWebDocSource(
  src: SourceItem,
  locale: AppLocale = 'ru',
  customProxyUrl?: string,
): Promise<{
  fileName: string;
  fileSizeKB: number;
  fileType: SourceItem['fileType'];
  mode: SourceItem['mode'];
  resolvedKind: 'pdf' | 'docx' | 'html' | 'text';
  detectedOrientation: DetectedOrientation;
  pdfDiagnostics?: PdfLayerDiagnostics;
}> {
  const isEn = locale === 'en';
  const rawUrl = (src.sourceUrl || '').trim();
  const preferredFormat = src.webExportFormat || 'pdf';
  const norm = normalizeWebDocUrl(rawUrl, preferredFormat, locale);

  let arrayBuffer: ArrayBuffer;
  let docKind: 'pdf' | 'docx' | 'html' | 'text' = 'text';
  let resolvedTitle = norm.defaultFileName;

  // 1. If user explicitly configured a custom CORS proxy URL (local server or personal HTTPS Worker),
  //    use it first (works in both standalone file:// HTML and hosted static pages).
  let usedProxy = false;
  const customReq = customProxyUrl
    ? buildCustomProxyRequest(customProxyUrl, norm, preferredFormat, locale)
    : null;

  if (customReq) {
    usedProxy = true;
    let proxyResp: Response;
    try {
      proxyResp = await fetch(customReq.url, customReq.init);
    } catch {
      throw new Error(
        isEn
          ? `Could not connect to custom CORS proxy (${customReq.url}). Check that it is running and allows this origin, or download the document directly below.`
          : `Не удалось подключиться к указанному CORS-прокси (${customReq.url}). Проверьте, что он запущен и разрешает запросы, или скачайте документ напрямую кнопкой ниже.`,
      );
    }
    if (!proxyResp.ok) {
      let errText = isEn
        ? `Custom proxy returned HTTP ${proxyResp.status}.`
        : `Пользовательский прокси вернул ошибку HTTP ${proxyResp.status}.`;
      if (customReq.mode === 'appeal_api') {
        try {
          const errJson = (await proxyResp.json()) as { error?: string };
          if (errJson?.error) errText = errJson.error;
        } catch {
          // Keep default error message
        }
      }
      throw new Error(errText);
    }
    arrayBuffer = await proxyResp.arrayBuffer();
    const hdrKind = proxyResp.headers.get('X-Doc-Kind');
    if (hdrKind === 'pdf' || hdrKind === 'docx' || hdrKind === 'html' || hdrKind === 'text') {
      docKind = hdrKind;
    } else {
      docKind = detectClientDocKind(
        new Uint8Array(arrayBuffer),
        proxyResp.headers.get('content-type') || '',
        norm.fetchUrl,
      );
    }
    const hdrTitle = proxyResp.headers.get('X-Doc-Title');
    if (hdrTitle) {
      try {
        resolvedTitle = decodeURIComponent(hdrTitle);
      } catch {
        resolvedTitle = hdrTitle;
      }
    }
  }

  // 2. Otherwise prefer built-in server-side hardened proxy (/api/fetch-web-doc) to bypass Google Docs CORS.
  //    Skip relative proxy when opened directly from local disk (file://) or standalone HTML mode.
  const isLocalFileMode =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'file:' ||
      Boolean(window.__APPEAL_EMBEDDED_ASSETS__?.isStandaloneHtml));

  if (!usedProxy && !isLocalFileMode) {
    try {
      const proxyResp = await fetch('/api/fetch-web-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: norm.originalUrl,
          preferredFormat,
          locale,
        }),
      });

      if (proxyResp.status !== 404 && proxyResp.status !== 405) {
        usedProxy = true;
        if (!proxyResp.ok) {
          let errText = isEn
            ? `Failed to fetch document (HTTP ${proxyResp.status}).`
            : `Ошибка загрузки документа (HTTP ${proxyResp.status}).`;
          try {
            const errJson = (await proxyResp.json()) as { error?: string };
            if (errJson?.error) errText = errJson.error;
          } catch {
            // Keep default error message
          }
          throw new Error(errText);
        }

        arrayBuffer = await proxyResp.arrayBuffer();
        const hdrKind = proxyResp.headers.get('X-Doc-Kind');
        if (hdrKind === 'pdf' || hdrKind === 'docx' || hdrKind === 'html' || hdrKind === 'text') {
          docKind = hdrKind;
        } else {
          docKind = detectClientDocKind(
            new Uint8Array(arrayBuffer),
            proxyResp.headers.get('content-type') || '',
            norm.fetchUrl,
          );
        }
        const hdrTitle = proxyResp.headers.get('X-Doc-Title');
        if (hdrTitle) {
          try {
            resolvedTitle = decodeURIComponent(hdrTitle);
          } catch {
            resolvedTitle = hdrTitle;
          }
        }
      }
    } catch (err) {
      if (usedProxy) {
        throw err;
      }
      // Proxy not available (static GitHub Pages / GitVerse Pages); fall through to direct fetch
    }
  }

  // 3. Fallback to direct browser fetch when deployed as pure static HTML
  if (!usedProxy) {
    let directResp: Response;
    try {
      directResp = await fetch(norm.fetchUrl);
    } catch {
      throw new Error(
        isEn
          ? 'Browser blocked direct fetch due to CORS (offline static mode without proxy). Use the direct download button below, paste from clipboard (Ctrl+C -> Paste), or set a custom CORS proxy in Advanced settings.'
          : 'Браузер заблокировал прямую загрузку из-за CORS (локальный HTML без прокси). Нажмите «Скачать напрямую» ниже, вставьте документ из буфера обмена (Ctrl+C → Вставить) или укажите свой CORS-прокси в продвинутых настройках.',
      );
    }
    if (!directResp.ok) {
      throw new Error(
        isEn
          ? `Could not read document at URL (HTTP ${directResp.status}). Verify public read permissions.`
          : `Не удалось прочитать документ по ссылке (HTTP ${directResp.status}). Проверьте права доступа на чтение.`,
      );
    }
    arrayBuffer = await directResp.arrayBuffer();
    docKind = detectClientDocKind(
      new Uint8Array(arrayBuffer),
      directResp.headers.get('content-type') || '',
      norm.fetchUrl,
    );
  }

  // Clear previous cached render data
  src.cache.rawBuffer = arrayBuffer!;
  src.cache.pdfJsDoc = null;
  src.cache.extractedText = null;
  src.cache.rawHtml = null;
  src.cache.renderedWidth = 0;
  src.cache.renderedOrientation = null;
  src.cache.renderedRotation = 0;
  src.cache.canvases = {};
  src.cache.viewports = {};
  src.cache.smartImageCache = {};

  const sizeKB = Math.max(1, Math.round(arrayBuffer!.byteLength / 1024));
  let nextFileType: SourceItem['fileType'] = 'text';
  let nextMode: SourceItem['mode'] = 'vector_text';
  let detectedOrientation: DetectedOrientation = 'portrait';
  let pdfDiagnostics: PdfLayerDiagnostics | undefined;

  if (docKind === 'pdf') {
    nextFileType = 'pdf';
    const pdfMeta = await probePdfBufferMetadata(arrayBuffer!);
    detectedOrientation = pdfMeta.detectedOrientation;
    pdfDiagnostics = pdfMeta.pdfDiagnostics;
    if (
      src.modeUserModified &&
      (src.mode === 'smart_images' ||
        src.mode === 'hybrid_p1_vector' ||
        src.mode === 'compress_all' ||
        src.mode === 'vector')
    ) {
      nextMode = src.mode;
    } else if (pdfDiagnostics) {
      nextMode = recommendModeFromPdfDiagnostics(
        pdfDiagnostics,
        resolvedTitle || norm.defaultFileName,
        arrayBuffer!.byteLength,
      ).mode;
    } else {
      nextMode =
        src.mode === 'smart_images' ||
        src.mode === 'hybrid_p1_vector' ||
        src.mode === 'compress_all'
          ? src.mode
          : 'vector';
    }
  } else if (docKind === 'docx') {
    nextFileType = 'docx';
    nextMode = 'vector_text';
    const extracted = await extractDocxContent(arrayBuffer!);
    src.cache.rawHtml = extracted.html;
    src.cache.extractedText = extracted.text;
  } else if (docKind === 'html') {
    nextFileType = 'text';
    nextMode = 'vector_text';
    const htmlStr = new TextDecoder('utf-8').decode(arrayBuffer!);
    const pageTitle = extractHtmlTitle(htmlStr);
    if (pageTitle && (!resolvedTitle || resolvedTitle === norm.defaultFileName)) {
      resolvedTitle = pageTitle;
    }
    src.cache.rawHtml = htmlStr;
    src.cache.extractedText = htmlToStructuredText(htmlStr);
    detectedOrientation = detectHtmlOrientation(htmlStr);
  } else {
    nextFileType = 'text';
    nextMode = 'vector_text';
    src.cache.extractedText = new TextDecoder('utf-8').decode(arrayBuffer!);
  }

  src.fileName = resolvedTitle || norm.defaultFileName;
  src.fileSizeKB = sizeKB;
  src.fileType = nextFileType;
  src.mode = nextMode;
  src.webResolvedKind = docKind;
  src.webFetchStatus = 'loaded';
  src.webError = '';
  src.detectedOrientation = detectedOrientation;
  src.pdfDiagnostics = pdfDiagnostics;

  return {
    fileName: src.fileName,
    fileSizeKB: sizeKB,
    fileType: nextFileType,
    mode: nextMode,
    resolvedKind: docKind,
    detectedOrientation,
    pdfDiagnostics,
  };
}

async function probePdfBufferMetadata(buffer: ArrayBuffer): Promise<{
  detectedOrientation: DetectedOrientation;
  pdfDiagnostics?: PdfLayerDiagnostics;
  scanSuggestion?: SourceItem['scanSuggestion'];
}> {
  let detectedOrientation: DetectedOrientation = 'portrait';
  let pageCount = 1;
  let textCharsSampled = 0;
  let scanSuggestion: SourceItem['scanSuggestion'];

  try {
    const doc = await openPdfJsDocument(buffer).promise;
    pageCount = Math.max(1, doc.numPages);
    const inspectCount = Math.min(doc.numPages, 5);
    const seen = new Set<'portrait' | 'landscape'>();
    for (let p = 1; p <= inspectCount; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1.0 });
      seen.add(vp.width > vp.height * 1.02 ? 'landscape' : 'portrait');
      try {
        const tc = await page.getTextContent();
        for (const item of tc.items) {
          if ('str' in item && typeof item.str === 'string') {
            textCharsSampled += item.str.replace(/\s+/g, '').length;
          }
        }
      } catch {
        // Ignore text extraction failure on individual page
      }
    }

    // For scanned PDFs (little/no selectable text), sample a tiny thumbnail of page 1 to check for document scan / blue stamps
    if (textCharsSampled < 40 && typeof document !== 'undefined') {
      try {
        const p1 = await doc.getPage(1);
        const vp1 = p1.getViewport({ scale: 1.0 });
        const thumbScale = Math.min(0.45, 140 / Math.max(1, vp1.width));
        const tvp = p1.getViewport({ scale: Math.max(0.1, thumbScale) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(16, Math.round(tvp.width));
        canvas.height = Math.max(16, Math.round(tvp.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await p1.render({ canvasContext: ctx, viewport: tvp, canvas }).promise;
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const analysis = analyzeImageForDocumentScan(imgData.data, canvas.width, canvas.height);
          if (analysis.isLikelyDocumentScan) {
            scanSuggestion = {
              isLikelyDocumentScan: true,
              hasBlueStamp: analysis.hasBlueStamp,
              confidence: analysis.confidence,
            };
          }
        }
      } catch {
        // Best-effort thumbnail scan classification only
      }
    }

    const destroyable = doc as unknown as { destroy?: () => Promise<void> };
    if (typeof destroyable.destroy === 'function') {
      void destroyable.destroy();
    }
    detectedOrientation =
      seen.size > 1 ? 'mixed' : seen.has('landscape') ? 'landscape' : 'portrait';
  } catch {
    detectedOrientation = 'portrait';
  }

  let pdfDiagnostics: PdfLayerDiagnostics | undefined;
  try {
    const pdfDoc = await PDFDocument.load(buffer.slice(0), { ignoreEncryption: true });
    pageCount = Math.max(pageCount, pdfDoc.getPageCount());
    const { candidates, totalImageCount, totalImageBytesAll } =
      findRecompressibleImageCandidates(pdfDoc);
    pdfDiagnostics = classifyPdfLayerDiagnostics({
      pageCount,
      textCharsSampled,
      imageCount: totalImageCount,
      recompressibleImageCount: candidates.length,
      totalImageBytes: totalImageBytesAll,
    });
  } catch {
    // Non-fatal: keep orientation only if pdf-lib cannot parse encrypted/exotic PDF
  }

  return { detectedOrientation, pdfDiagnostics, ...(scanSuggestion ? { scanSuggestion } : {}) };
}

function sampleImageForDocumentScan(img: HTMLImageElement): SourceItem['scanSuggestion'] {
  if (typeof document === 'undefined' || !img.width || !img.height) return undefined;
  try {
    const maxDim = 150;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(16, Math.round(img.width * scale));
    const h = Math.max(16, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const analysis = analyzeImageForDocumentScan(imgData.data, w, h);
    if (!analysis.isLikelyDocumentScan) return undefined;
    return {
      isLikelyDocumentScan: true,
      hasBlueStamp: analysis.hasBlueStamp,
      confidence: analysis.confidence,
    };
  } catch {
    return undefined;
  }
}

/**
 * Lightweight async probe run when a user attaches a local file so the section card
 * immediately displays its detected orientation, scan/blue-stamp hints, and (for PDFs)
 * layer diagnostics (vector text vs photos vs scans).
 */
export async function probeSourceMetadata(
  file: File,
  fileType: FileKind,
): Promise<{
  detectedOrientation: DetectedOrientation;
  pdfDiagnostics?: PdfLayerDiagnostics;
  scanSuggestion?: SourceItem['scanSuggestion'];
}> {
  try {
    if (fileType === 'text') {
      if (isHtmlFileName(file.name)) {
        const text = await file.text();
        return { detectedOrientation: detectHtmlOrientation(text) };
      }
      return { detectedOrientation: 'portrait' };
    }
    if (fileType === 'image') {
      const img = await loadImageFromFile(file);
      const scanSuggestion = sampleImageForDocumentScan(img);
      return {
        detectedOrientation: img.width > img.height * 1.02 ? 'landscape' : 'portrait',
        ...(scanSuggestion ? { scanSuggestion } : {}),
      };
    }
    if (fileType === 'pdf') {
      const buf = await file.arrayBuffer();
      return await probePdfBufferMetadata(buf);
    }
    return { detectedOrientation: 'portrait' };
  } catch {
    return { detectedOrientation: 'portrait' };
  }
}

export async function probeSourceOrientation(
  file: File,
  fileType: FileKind,
): Promise<DetectedOrientation> {
  const meta = await probeSourceMetadata(file, fileType);
  return meta.detectedOrientation;
}

export async function refreshAllFilesFromDisk(
  sections: SectionItem[],
  onStatus?: (msg: string) => void,
  locale: AppLocale = 'ru',
  customProxyUrl?: string,
): Promise<void> {
  const isEn = locale === 'en';
  for (const sec of sections) {
    if (sec.excluded) continue;
    for (const src of sec.sources) {
      if (!isSourceCompilable(src)) continue;

      if (src.kind === 'web_doc') {
        if (!src.sourceUrl || !src.sourceUrl.trim()) {
          throw new Error(
            isEn
              ? `Section "${sec.title}" has a web document without a URL. Enter a link or remove the empty row.`
              : `В разделе «${sec.title}» добавлен веб-документ без ссылки. Укажите URL или удалите пустую строку.`,
          );
        }
        onStatus?.(
          isEn
            ? `Fetching web document: ${src.fileName || src.sourceUrl}...`
            : `Загрузка веб-документа: ${src.fileName || src.sourceUrl}...`,
        );
        try {
          await fetchWebDocSource(src, locale, customProxyUrl);
        } catch (err) {
          src.webFetchStatus = 'error';
          src.webError =
            err instanceof Error
              ? err.message
              : isEn
                ? 'Failed to fetch web document.'
                : 'Ошибка загрузки веб-документа.';
          throw new Error(
            isEn
              ? `Web document in section "${sec.title}": ${src.webError}`
              : `Веб-документ в разделе «${sec.title}»: ${src.webError}`,
          );
        }
        continue;
      }

      if (src.kind === 'file') {
        src.cache.rawBuffer = null;
        src.cache.pdfJsDoc = null;
        src.cache.extractedText = null;
        src.cache.rawHtml = null;
        src.cache.renderedWidth = 0;
        src.cache.renderedOrientation = null;
        src.cache.renderedRotation = 0;
        src.cache.canvases = {};
        src.cache.viewports = {};
        src.cache.smartImageCache = {};

        if (src.fileHandle && typeof src.fileHandle.getFile === 'function') {
          try {
            const freshFile = await src.fileHandle.getFile();
            src.file = freshFile;
            src.fileName = freshFile.name;
            src.fileSizeKB = Math.round(freshFile.size / 1024);
          } catch (err) {
            console.warn('Could not refresh FileHandle for', src.fileName, err);
          }
        }
        if (src.file) {
          try {
            src.cache.rawBuffer = await src.file.arrayBuffer();
            src.fileSizeKB = Math.round(src.cache.rawBuffer.byteLength / 1024);
          } catch {
            throw new Error(
              isEn
                ? `File "${src.fileName}" changed on disk and the browser invalidated the old handle. Remove it from the section and re-add it.`
                : `Файл «${src.fileName}» был изменён на диске, и браузер заблокировал старую ссылку. Удалите его из раздела и добавьте заново.`,
            );
          }
        }
      } else {
        src.cache.extractedText = src.inlineText || '';
        src.cache.renderedWidth = 0;
        src.cache.renderedRotation = 0;
        src.cache.canvases = {};
      }
    }
  }
}

const DOCX_MAMMOTH_STYLE_MAP = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Название'] => h1:fresh",
  "p[style-name='Заголовок'] => h1:fresh",
  "p[style-name='Заголовок 1'] => h1:fresh",
  "p[style-name='Заголовок 2'] => h2:fresh",
  "p[style-name='Заголовок 3'] => h3:fresh",
  "p[style-name='Заголовок 4'] => h3:fresh",
  "p[style-name='Heading 4'] => h3:fresh",
];

async function extractDocxContent(
  arrayBuffer: ArrayBuffer,
): Promise<{ html: string | null; text: string }> {
  let html: string | null = null;
  try {
    const htmlRes = await mammoth.convertToHtml(
      { arrayBuffer },
      { styleMap: DOCX_MAMMOTH_STYLE_MAP },
    );
    if (htmlRes.value && htmlRes.value.trim()) {
      html = htmlRes.value;
    }
  } catch {
    html = null;
  }

  let text = html ? htmlToStructuredText(html) : '';
  if (!text.trim()) {
    try {
      const rawRes = await mammoth.extractRawText({ arrayBuffer });
      text = rawRes.value || '';
    } catch {
      text = '';
    }
  }
  return { html, text };
}

async function appendVectorTextPagesToPdfDoc(
  pdfDoc: PDFDocument,
  rawText: string,
  headingTitle: string,
  orientation: 'portrait' | 'landscape' = 'portrait',
  firstPageInset?: { top?: number; bottom?: number },
  headingsOut?: ExtractedHeadingItem[],
): Promise<boolean> {
  const fonts = await getEmbeddedCyrillicFonts(pdfDoc);
  if (!fonts) return false;
  const { reg: fontReg, bold: fontBold } = fonts;

  const dims = orientation === 'landscape' ? A4_LANDSCAPE : A4_PORTRAIT;
  const pageW = dims.width;
  const pageH = dims.height;
  const marginX = orientation === 'landscape' ? 36 : 42;
  const marginTop = orientation === 'landscape' ? 36 : 44;
  const marginBottom = orientation === 'landscape' ? 34 : 40;
  const maxW = pageW - marginX * 2;
  const fontSize = 9.8;
  const lineHeight = 13.8;

  const cleanText = sanitizeForPdfFont(rawText);
  const paragraphs = cleanText.split(/\r?\n/);
  const wrappedLines: Array<{
    text: string;
    isBold: boolean;
    headingMeta?: { level: number; title: string };
  }> = [];

  for (const p of paragraphs) {
    const trimmed = p.trim();
    if (!trimmed) {
      wrappedLines.push({ text: '', isBold: false });
      continue;
    }
    const mdHeadingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    const isHeadingLine =
      Boolean(mdHeadingMatch) ||
      /^(\d+\.|#{1,4}\s|Приложение|Раздел|Тема:|Источник:|Участники|Комментарий:|Приоритет|ОБРАЗЕЦ)/i.test(
        trimmed,
      );
    const activeFont = isHeadingLine ? fontBold : fontReg;
    const cleanLineText = mdHeadingMatch
      ? mdHeadingMatch[2].trim()
      : trimmed.replace(/^#{1,4}\s+/, '');
    const lines = wrapTextToWidth(cleanLineText, activeFont, fontSize, maxW);
    for (let li = 0; li < lines.length; li++) {
      wrappedLines.push({
        text: lines[li],
        isBold: isHeadingLine,
        headingMeta:
          li === 0 && mdHeadingMatch
            ? { level: Math.min(3, mdHeadingMatch[1].length), title: cleanLineText }
            : undefined,
      });
    }
  }

  let idx = 0;
  let pageNo = 1;
  while (idx < wrappedLines.length || pageNo === 1) {
    const page = pdfDoc.addPage([pageW, pageH]);
    const currentPageIndex = pdfDoc.getPageCount() - 1;
    const pageTop = pageNo === 1 ? marginTop + (firstPageInset?.top || 0) : marginTop;
    const pageBottom = pageNo === 1 ? marginBottom + (firstPageInset?.bottom || 0) : marginBottom;
    let y = pageH - pageTop;

    if (pageNo === 1 && headingTitle && headingTitle.trim()) {
      const headingLines = wrapTextToWidth(headingTitle.trim(), fontBold, 11.5, maxW);
      for (const hl of headingLines) {
        safeDrawText(page, hl, {
          x: marginX,
          y,
          size: 11.5,
          font: fontBold,
          color: rgb(0.06, 0.16, 0.26),
        });
        y -= 16;
      }
      y -= 6;
    }

    while (idx < wrappedLines.length && y >= pageBottom) {
      const item = wrappedLines[idx];
      if (item.headingMeta && headingsOut) {
        headingsOut.push({
          level: item.headingMeta.level,
          title: item.headingMeta.title,
          pageIndex: currentPageIndex,
          topY: Math.min(pageH, y + fontSize + 6),
        });
      }
      if (item.text) {
        safeDrawText(page, item.text, {
          x: marginX,
          y,
          size: fontSize,
          font: item.isBold ? fontBold : fontReg,
          color: rgb(0.05, 0.09, 0.15),
        });
      }
      y -= lineHeight;
      idx++;
    }
    pageNo++;
  }
  return true;
}

interface HtmlMediaRenderOptions {
  targetWidth: number;
  jpegQuality: number;
  uncompressedMode: boolean;
  bwScan: boolean;
  locale?: AppLocale;
  imageCache?: Record<string, SmartImageCacheEntry>;
  previewsOut?: PreviewItem[];
  previewPrefix?: string;
  onImageBytes?: (bytes: number) => void;
  headingsOut?: ExtractedHeadingItem[];
  signal?: AbortSignal;
}

/**
 * Renders structured HTML blocks (headings, paragraphs, callout boxes, lists, embedded images,
 * explicit print page breaks, single vector <table>s, and side-by-side table pairs with cell colors
 * and clickable links) onto A4 Landscape or Portrait pages.
 */
async function appendHtmlBlocksToPdfDoc(
  pdfDoc: PDFDocument,
  blocks: HtmlPdfBlock[],
  orientation: 'portrait' | 'landscape',
  firstPageInset?: { top?: number; bottom?: number },
  mediaOpts?: HtmlMediaRenderOptions,
): Promise<boolean> {
  const fonts = await getEmbeddedCyrillicFonts(pdfDoc);
  if (!fonts) return false;
  const { reg: fontReg, bold: fontBold } = fonts;

  const dims = orientation === 'landscape' ? A4_LANDSCAPE : A4_PORTRAIT;
  const pageW = dims.width;
  const pageH = dims.height;
  const marginX = orientation === 'landscape' ? 30 : 38;
  const marginTop = orientation === 'landscape' ? 28 : 38;
  const marginBottom = orientation === 'landscape' ? 26 : 34;
  const maxW = pageW - marginX * 2;
  const maxPageUsableH = pageH - marginTop - marginBottom;

  let page = pdfDoc.addPage([pageW, pageH]);
  let activeMarginBottom = marginBottom + (firstPageInset?.bottom || 0);
  let cursorY = pageH - marginTop - (firstPageInset?.top || 0);
  let pageHasContent = false;
  let pageLinks: Array<{ url: string; x1: number; y1: number; x2: number; y2: number }> = [];
  let htmlImageIndex = 0;
  let htmlPreviewsAdded = 0;

  const flushLinksAndNewPage = () => {
    attachUriAnnotationsToPage(pdfDoc, page, pageLinks);
    pageLinks = [];
    page = pdfDoc.addPage([pageW, pageH]);
    activeMarginBottom = marginBottom;
    cursorY = pageH - marginTop;
    pageHasContent = false;
  };

  const ensureSpace = (neededH: number) => {
    if (cursorY - neededH < activeMarginBottom) {
      flushLinksAndNewPage();
    }
  };

  const sanitizeRunsForPdf = (
    runs: HtmlInlineRun[] | undefined,
    fallbackText: string,
    fallbackLinks?: string[],
    prefix = '',
  ): HtmlInlineRun[] => {
    const base: HtmlInlineRun[] =
      runs && runs.length > 0
        ? runs.map((r) => ({
            text: sanitizeForPdfFont(r.text),
            ...(r.href ? { href: r.href } : {}),
            ...(r.isBold ? { isBold: true } : {}),
            ...(r.color ? { color: r.color } : {}),
          }))
        : [
            {
              text: sanitizeForPdfFont(fallbackText),
              ...(fallbackLinks && fallbackLinks.length === 1 ? { href: fallbackLinks[0] } : {}),
            },
          ];
    if (prefix) {
      return [{ text: prefix }, ...base];
    }
    return base;
  };

  const wrapRunsToWidth = (
    runs: HtmlInlineRun[],
    baseBold: boolean,
    size: number,
    width: number,
  ): WrappedInlineLine[] => {
    const safeWidth = Math.max(16, width);
    return wrapInlineRunsWithMeasurer(runs, safeWidth, (s, segIsBold) =>
      measureFontWidth(baseBold || segIsBold ? fontBold : fontReg, s, size),
    );
  };

  const linkBlueColor = rgb(0.012, 0.412, 0.631);

  const drawWrappedInlineLine = (
    segments: WrappedInlineLine,
    startX: number,
    baselineY: number,
    baseBold: boolean,
    fontSize: number,
    baseColor: ReturnType<typeof rgb>,
    allowLinks: boolean,
  ) => {
    for (const seg of segments) {
      if (!seg.text) continue;
      const isSegLink = allowLinks && Boolean(seg.href);
      const segX = startX + seg.xOffset;
      const segFont = baseBold || seg.isBold ? fontBold : fontReg;
      const segColor = isSegLink
        ? linkBlueColor
        : seg.color
          ? rgb(seg.color[0], seg.color[1], seg.color[2])
          : baseColor;
      safeDrawText(page, seg.text, {
        x: segX,
        y: baselineY,
        size: fontSize,
        font: segFont,
        color: segColor,
      });
      if (isSegLink && seg.href && seg.width > 1) {
        pageLinks.push({
          url: seg.href,
          x1: segX,
          y1: baselineY - fontSize * 0.25,
          x2: segX + seg.width,
          y2: baselineY + fontSize * 0.92,
        });
      }
    }
  };

  const computeCellSpanWidth = (
    cells: HtmlTableCell[],
    colWidths: number[],
    cIdx: number,
  ): { skip: boolean; span: number; spanWidth: number } => {
    const cell = cells[cIdx];
    if (cell?.isMergedContinuation) {
      return { skip: true, span: 0, spanWidth: 0 };
    }
    const maxSpan = colWidths.length - cIdx;
    const span = Math.max(1, Math.min(maxSpan, cell?.colSpan || 1));
    let spanWidth = 0;
    for (let k = 0; k < span; k++) {
      spanWidth += colWidths[cIdx + k] || 0;
    }
    return { skip: false, span, spanWidth: Math.max(16, spanWidth) };
  };

  const drawSingleTable = (
    tbl: HtmlTableBlock,
    startX: number,
    tableW: number,
    compact = false,
  ) => {
    const colCount = tbl.colWeights.length;
    if (colCount === 0) return;

    const cellPadX = compact ? 3.5 : orientation === 'landscape' ? 5.5 : 4.2;
    const cellPadY = compact ? 2.5 : 4.2;
    const cellFontSize = compact
      ? 6.9
      : orientation === 'landscape'
        ? 8.2
        : colCount >= 5
          ? 7.3
          : 8.0;
    const cellLineH = cellFontSize * 1.28;
    const baseColWidths = tbl.colWeights.map((w) => w * tableW);
    const colWidths = adjustColWidthsForMinWords(
      baseColWidths,
      tbl.headers,
      tbl.rows,
      cellPadX,
      (word, isBold) => measureFontWidth(isBold ? fontBold : fontReg, word, cellFontSize),
    );

    const measureRowLayout = (cells: HtmlTableCell[], isHeader: boolean) => {
      const wrappedCells = cells.map((cell, cIdx) => {
        const { skip, span, spanWidth } = computeCellSpanWidth(cells, colWidths, cIdx);
        const baseBold = Boolean(isHeader || cell.isBold);
        if (skip) {
          return {
            cell,
            baseBold,
            lines: [] as WrappedInlineLine[],
            skip: true,
            span: 0,
            spanWidth: 0,
          };
        }
        const innerW = Math.max(14, spanWidth - cellPadX * 2);
        const runs = sanitizeRunsForPdf(cell.runs, cell.text, isHeader ? undefined : cell.links);
        const lines = wrapRunsToWidth(runs, baseBold, cellFontSize, innerW);
        return { cell, baseBold, lines, skip: false, span, spanWidth };
      });
      const maxLines = Math.max(1, ...wrappedCells.map((wc) => (wc.skip ? 0 : wc.lines.length)));
      const rowH = maxLines * cellLineH + cellPadY * 2;
      return { wrappedCells, rowH };
    };

    const headerLayouts = tbl.headers.map((hr) => measureRowLayout(hr, true));
    const totalHeaderH = headerLayouts.reduce((sum, hl) => sum + hl.rowH, 0);

    const drawRow = (
      layout: ReturnType<typeof measureRowLayout>,
      isHeader: boolean,
      rowIdx: number,
    ) => {
      const rowTop = cursorY;
      const rowBottom = rowTop - layout.rowH;
      const defaultFill = isHeader
        ? rgb(0.059, 0.161, 0.259)
        : rowIdx % 2 === 1
          ? rgb(0.973, 0.98, 0.988)
          : rgb(1, 1, 1);
      const borderColor = isHeader ? rgb(0.059, 0.161, 0.259) : rgb(0.796, 0.835, 0.882);

      let x = startX;
      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const cw = colWidths[cIdx];
        const wc = layout.wrappedCells[cIdx];
        if (wc?.skip) {
          x += cw;
          continue;
        }
        const drawW = wc ? wc.spanWidth : cw;
        const cellBg = !isHeader && wc?.cell.bgColor
          ? rgb(wc.cell.bgColor[0], wc.cell.bgColor[1], wc.cell.bgColor[2])
          : defaultFill;

        page.drawRectangle({
          x,
          y: rowBottom,
          width: drawW,
          height: layout.rowH,
          color: cellBg,
          borderColor,
          borderWidth: compact ? 0.5 : 0.65,
        });

        if (wc && wc.lines.length > 0) {
          const baseTextColor = isHeader
            ? rgb(1, 1, 1)
            : wc.cell.textColor
              ? rgb(wc.cell.textColor[0], wc.cell.textColor[1], wc.cell.textColor[2])
              : wc.cell.isBold
                ? rgb(0.059, 0.161, 0.259)
                : rgb(0.059, 0.09, 0.165);

          let ty = rowTop - cellPadY;
          for (const lineSegs of wc.lines) {
            ty -= cellFontSize;
            if (lineSegs.length > 0) {
              drawWrappedInlineLine(
                lineSegs,
                x + cellPadX,
                ty,
                wc.baseBold,
                cellFontSize,
                baseTextColor,
                !isHeader,
              );
            }
            ty -= cellLineH - cellFontSize;
          }
        }

        x += cw;
      }
      cursorY = rowBottom;
      pageHasContent = true;
    };

    const drawHeaderGroup = () => {
      for (const hl of headerLayouts) {
        drawRow(hl, true, 0);
      }
    };

    const firstBodyH = tbl.rows.length > 0 ? measureRowLayout(tbl.rows[0], false).rowH : 0;

    if (
      totalHeaderH + firstBodyH <= maxPageUsableH &&
      cursorY - (totalHeaderH + firstBodyH) < activeMarginBottom
    ) {
      flushLinksAndNewPage();
    } else if (cursorY - totalHeaderH < activeMarginBottom) {
      flushLinksAndNewPage();
    }

    drawHeaderGroup();

    for (let rIdx = 0; rIdx < tbl.rows.length; rIdx++) {
      const bodyRow = tbl.rows[rIdx];
      const layout = measureRowLayout(bodyRow, false);
      const remaining = cursorY - activeMarginBottom;

      if (layout.rowH > remaining) {
        if (layout.rowH + totalHeaderH <= maxPageUsableH) {
          flushLinksAndNewPage();
          drawHeaderGroup();
          drawRow(layout, false, rIdx);
        } else {
          const maxLinesAll = Math.max(
            1,
            ...layout.wrappedCells.map((wc) => (wc.skip ? 0 : wc.lines.length)),
          );
          let lineOffset = 0;
          while (lineOffset < maxLinesAll) {
            const availH = cursorY - activeMarginBottom;
            const linesPerChunk = Math.max(
              1,
              Math.floor((availH - cellPadY * 2) / cellLineH),
            );
            if (availH < cellLineH + cellPadY * 2 + 2) {
              flushLinksAndNewPage();
              drawHeaderGroup();
              continue;
            }
            const slicedCells = layout.wrappedCells.map((wc) => ({
              ...wc,
              lines: wc.skip ? [] : wc.lines.slice(lineOffset, lineOffset + linesPerChunk),
            }));
            const chunkMaxLines = Math.max(
              1,
              ...slicedCells.map((sc) => (sc.skip ? 0 : sc.lines.length)),
            );
            drawRow(
              {
                wrappedCells: slicedCells,
                rowH: chunkMaxLines * cellLineH + cellPadY * 2,
              },
              false,
              rIdx,
            );
            lineOffset += linesPerChunk;
            if (lineOffset < maxLinesAll) {
              flushLinksAndNewPage();
              drawHeaderGroup();
            }
          }
        }
      } else {
        drawRow(layout, false, rIdx);
      }
    }
  };

  const measureTableTotalHeight = (tbl: HtmlTableBlock, tableW: number, compact: boolean): number => {
    const colCount = tbl.colWeights.length;
    if (colCount === 0) return 0;
    const cellPadX = compact ? 3.5 : 4.5;
    const cellPadY = compact ? 2.5 : 4.2;
    const cellFontSize = compact ? 6.9 : 8.0;
    const cellLineH = cellFontSize * 1.28;
    const baseColWidths = tbl.colWeights.map((w) => w * tableW);
    const colWidths = adjustColWidthsForMinWords(
      baseColWidths,
      tbl.headers,
      tbl.rows,
      cellPadX,
      (word, isBold) => measureFontWidth(isBold ? fontBold : fontReg, word, cellFontSize),
    );
    let total = 0;
    const addRowSet = (rowSet: HtmlTableCell[][], isHeader: boolean) => {
      for (const r of rowSet) {
        let maxLines = 1;
        for (let c = 0; c < colCount; c++) {
          const cell = r[c];
          if (!cell) continue;
          const { skip, spanWidth } = computeCellSpanWidth(r, colWidths, c);
          if (skip) continue;
          const baseBold = Boolean(isHeader || cell.isBold);
          const innerW = Math.max(14, spanWidth - cellPadX * 2);
          const runs = sanitizeRunsForPdf(cell.runs, cell.text, isHeader ? undefined : cell.links);
          const lines = wrapRunsToWidth(runs, baseBold, cellFontSize, innerW);
          if (lines.length > maxLines) maxLines = lines.length;
        }
        total += maxLines * cellLineH + cellPadY * 2;
      }
    };
    addRowSet(tbl.headers, true);
    addRowSet(tbl.rows, false);
    return total;
  };

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx];

    if (block.kind === 'page_break') {
      if (pageHasContent) {
        flushLinksAndNewPage();
      }
      continue;
    }

    if (block.kind === 'heading') {
      const size = block.level === 1 ? 12.5 : block.level === 2 ? 10.2 : 9.4;
      const lineH = size * 1.32;
      const lines = wrapTextToWidth(block.text, fontBold, size, maxW);
      const blockH = lines.length * lineH + (block.level === 1 ? 9 : 5);
      ensureSpace(Math.min(blockH + 18, maxPageUsableH));

      if (pageHasContent && cursorY < pageH - marginTop - 4) {
        cursorY -= block.level === 1 ? 5 : 6;
      }
      if (mediaOpts?.headingsOut) {
        mediaOpts.headingsOut.push({
          level: block.level,
          title: block.text,
          pageIndex: pdfDoc.getPageCount() - 1,
          topY: Math.min(pageH, cursorY + 8),
        });
      }
      for (const l of lines) {
        cursorY -= size;
        safeDrawText(page, l, {
          x: marginX,
          y: cursorY,
          size,
          font: fontBold,
          color: block.level === 1 ? rgb(0.059, 0.09, 0.165) : rgb(0.059, 0.161, 0.259),
        });
        cursorY -= lineH - size;
      }
      if (block.level === 1) {
        page.drawLine({
          start: { x: marginX, y: cursorY + 1 },
          end: { x: marginX + maxW, y: cursorY + 1 },
          thickness: 0.7,
          color: rgb(0.79, 0.84, 0.89),
        });
        cursorY -= 6;
      } else {
        cursorY -= 2.5;
      }
      pageHasContent = true;
      continue;
    }

    if (block.kind === 'paragraph' || block.kind === 'list_item') {
      const isBox = block.kind === 'paragraph' && Boolean(block.isBox);
      const isFootnote = block.kind === 'paragraph' && Boolean(block.isFootnote);
      const fontSize = isFootnote ? 7.8 : isBox ? 8.6 : 9.0;
      const lineH = fontSize * 1.36;
      const indent = block.kind === 'list_item' ? 12 : 0;
      const boxPadX = isBox ? 9 : 0;
      const boxPadY = isBox ? 6 : 0;
      const textWidth = maxW - indent - boxPadX * 2;
      const prefix = block.kind === 'list_item' ? '— ' : '';
      const runs = sanitizeRunsForPdf(block.runs, block.text, block.links, prefix);
      const lines = wrapRunsToWidth(runs, false, fontSize, textWidth);
      if (lines.length === 0) continue;

      if (isBox) {
        const boxH = lines.length * lineH + boxPadY * 2;
        if (boxH <= pageH - marginTop - activeMarginBottom) {
          ensureSpace(boxH + 4);
        }
        const startY = cursorY;
        const rectBottom = Math.max(activeMarginBottom, startY - boxH);
        const actualH = startY - rectBottom;
        page.drawRectangle({
          x: marginX,
          y: rectBottom,
          width: maxW,
          height: actualH,
          color: rgb(0.973, 0.98, 0.988),
          borderColor: rgb(0.796, 0.835, 0.882),
          borderWidth: 0.7,
        });
        cursorY -= boxPadY;
        const boxTextColor = rgb(0.118, 0.161, 0.231);
        for (const lineSegs of lines) {
          if (cursorY - lineH < activeMarginBottom) {
            flushLinksAndNewPage();
          }
          cursorY -= fontSize;
          if (lineSegs.length > 0) {
            drawWrappedInlineLine(
              lineSegs,
              marginX + boxPadX,
              cursorY,
              false,
              fontSize,
              boxTextColor,
              true,
            );
          }
          cursorY -= lineH - fontSize;
        }
        cursorY -= boxPadY + 5;
      } else {
        const paraColor = isFootnote ? rgb(0.28, 0.34, 0.42) : rgb(0.15, 0.2, 0.28);
        for (const lineSegs of lines) {
          if (cursorY - lineH < activeMarginBottom) {
            flushLinksAndNewPage();
          }
          cursorY -= fontSize;
          if (lineSegs.length > 0) {
            drawWrappedInlineLine(
              lineSegs,
              marginX + indent,
              cursorY,
              false,
              fontSize,
              paraColor,
              true,
            );
          }
          cursorY -= lineH - fontSize;
        }
        cursorY -= isFootnote ? 3 : block.kind === 'list_item' ? 2 : 4.5;
      }
      pageHasContent = true;
      continue;
    }

    if (block.kind === 'image') {
      htmlImageIndex++;
      await yieldToMain(mediaOpts?.signal);
      try {
        const targetW = mediaOpts?.targetWidth ?? 1200;
        const jpegQ = mediaOpts?.jpegQuality ?? 0.6;
        const uncompressed = Boolean(mediaOpts?.uncompressedMode);
        const bwScan = Boolean(mediaOpts?.bwScan);

        let embeddedImg: Awaited<ReturnType<PDFDocument['embedJpg']>> | null = null;
        let bw1BitRef: ReturnType<typeof register1BitFlateImageXObject> | null = null;
        let imgNaturalW = 0;
        let imgNaturalH = 0;
        let embeddedBytesLen = 0;
        let previewUrl: string | undefined;
        let used1Bit = false;

        const isRawJpeg = /^data:image\/jpe?g;base64,/i.test(block.dataUrl);
        const isRawPng = /^data:image\/png;base64,/i.test(block.dataUrl);

        if (uncompressed && (isRawJpeg || isRawPng)) {
          const commaIdx = block.dataUrl.indexOf(',');
          const rawBytes = decodeBase64ToUint8Array(block.dataUrl.slice(commaIdx + 1));
          embeddedBytesLen = rawBytes.byteLength;
          embeddedImg = isRawPng
            ? await pdfDoc.embedPng(rawBytes)
            : await pdfDoc.embedJpg(rawBytes);
          imgNaturalW = embeddedImg.width;
          imgNaturalH = embeddedImg.height;
        } else {
          const cacheKey = `html-img-${htmlImageIndex}`;
          const cached = mediaOpts?.imageCache?.[cacheKey];
          let canvas: HTMLCanvasElement | null = null;
          if (cached && cached.maxDim === targetW && cached.bwScan === bwScan) {
            canvas = cached.canvas;
          } else {
            canvas = await renderDataUrlImageToCanvas(block.dataUrl, targetW, bwScan);
            if (canvas && mediaOpts?.imageCache) {
              mediaOpts.imageCache[cacheKey] = {
                maxDim: targetW,
                bwScan,
                canvas,
                width: canvas.width,
                height: canvas.height,
              };
            }
          }
          if (!canvas) continue;
          const encoded = await encodeCanvasForPdf(canvas, jpegQ, bwScan && !uncompressed);
          if (!encoded) continue;
          embeddedBytesLen = encoded.bytes.byteLength;
          previewUrl = encoded.previewDataUrl;
          imgNaturalW = encoded.width;
          imgNaturalH = encoded.height;
          if (encoded.kind === 'flate_1bit') {
            bw1BitRef = register1BitFlateImageXObject(
              pdfDoc,
              encoded.bytes,
              encoded.width,
              encoded.height,
            );
            used1Bit = true;
          } else {
            embeddedImg = await pdfDoc.embedJpg(encoded.bytes);
          }
        }

        mediaOpts?.onImageBytes?.(embeddedBytesLen);
        if (previewUrl && mediaOpts?.previewsOut && htmlPreviewsAdded < 3) {
          htmlPreviewsAdded++;
          const isEnHtml = mediaOpts.locale === 'en';
          mediaOpts.previewsOut.push({
            label: isEnHtml
              ? `${mediaOpts.previewPrefix || 'HTML'} — Photo #${htmlImageIndex} (${used1Bit ? '1-bit B&W + vector' : 'vector text'})`
              : `${mediaOpts.previewPrefix || 'HTML'} — Фото #${htmlImageIndex} (${used1Bit ? '1-бит Ч/Б + вектор' : 'текст вектор'})`,
            dataUrl: previewUrl,
          });
        }

        // Reserve space for accompanying table/table_pair on phototable sheets so photo + tables stay on ONE sheet
        const nextBlock = blocks[bIdx + 1];
        const followedByTable =
          nextBlock && (nextBlock.kind === 'table' || nextBlock.kind === 'table_pair');
        let availH = cursorY - activeMarginBottom;
        if (availH < 100 && pageHasContent) {
          flushLinksAndNewPage();
          availH = cursorY - activeMarginBottom;
        }
        const maxDrawH = followedByTable
          ? Math.min(availH * 0.56, maxPageUsableH * 0.56)
          : Math.min(availH - 8, maxPageUsableH * 0.72);
        const ratio = Math.min(maxW / imgNaturalW, Math.max(40, maxDrawH) / imgNaturalH);
        const drawW = imgNaturalW * ratio;
        const drawH = imgNaturalH * ratio;

        if (cursorY - drawH < activeMarginBottom && pageHasContent) {
          flushLinksAndNewPage();
        }
        const drawY = cursorY - drawH;
        const drawX = marginX + (maxW - drawW) / 2;
        if (bw1BitRef) {
          drawImageXObjectOnPage(page, bw1BitRef, {
            x: drawX,
            y: drawY,
            width: drawW,
            height: drawH,
          });
        } else if (embeddedImg) {
          page.drawImage(embeddedImg, {
            x: drawX,
            y: drawY,
            width: drawW,
            height: drawH,
          });
        }
        cursorY = drawY - 6;
        pageHasContent = true;
      } catch {
        // Skip corrupted data URL image gracefully without breaking document compilation
      }
      continue;
    }

    if (block.kind === 'table_pair') {
      const gap = 10;
      const halfW = (maxW - gap) / 2;
      const leftH = measureTableTotalHeight(block.left, halfW, true);
      const rightH = measureTableTotalHeight(block.right, halfW, true);
      const pairMaxH = Math.max(leftH, rightH);
      const availH = cursorY - activeMarginBottom;

      if (pairMaxH <= availH) {
        const startY = cursorY;
        drawSingleTable(block.left, marginX, halfW, true);
        const leftEndY = cursorY;
        cursorY = startY;
        drawSingleTable(block.right, marginX + halfW + gap, halfW, true);
        const rightEndY = cursorY;
        cursorY = Math.min(leftEndY, rightEndY) - 5;
      } else if (pairMaxH <= maxPageUsableH && pageHasContent) {
        flushLinksAndNewPage();
        const startY = cursorY;
        drawSingleTable(block.left, marginX, halfW, true);
        const leftEndY = cursorY;
        cursorY = startY;
        drawSingleTable(block.right, marginX + halfW + gap, halfW, true);
        const rightEndY = cursorY;
        cursorY = Math.min(leftEndY, rightEndY) - 5;
      } else {
        // Very tall pair: render sequentially at full width so nothing clips across page breaks
        drawSingleTable(block.left, marginX, maxW, false);
        cursorY -= 6;
        drawSingleTable(block.right, marginX, maxW, false);
        cursorY -= 8;
      }
      continue;
    }

    if (block.kind === 'table') {
      drawSingleTable(block, marginX, maxW, false);
      cursorY -= 8;
    }
  }

  attachUriAnnotationsToPage(pdfDoc, page, pageLinks);
  return true;
}

function paginateTextToCanvases(
  plainText: string,
  title: string,
  widthPx: number,
  orientation: 'portrait' | 'landscape' = 'portrait',
): HTMLCanvasElement[] {
  const heightPx =
    orientation === 'landscape'
      ? Math.round(widthPx / 1.4142)
      : Math.round(widthPx * 1.4142);
  const s = widthPx / (orientation === 'landscape' ? 1123 : 794);
  const margin = 50 * s;
  const maxW = widthPx - margin * 2;
  const lineHeight = 18.5 * s;
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = `${12.8 * s}px "DejaVu Sans", "Segoe UI", Arial, sans-serif`;

  const paragraphs = (plainText || '').split(/\r?\n/);
  const allLines: string[] = [];
  for (const p of paragraphs) {
    if (!p.trim()) {
      allLines.push('');
      continue;
    }
    const words = p.split(/\s+/);
    let line = '';
    for (let i = 0; i < words.length; i++) {
      const test = `${line}${words[i]} `;
      if (mCtx.measureText(test).width > maxW && i > 0) {
        allLines.push(line.trim());
        line = `${words[i]} `;
      } else {
        line = test;
      }
    }
    if (line.trim()) allLines.push(line.trim());
  }

  const pages: HTMLCanvasElement[] = [];
  let idx = 0;
  let pageNo = 1;
  while (idx < allLines.length || pageNo === 1) {
    const c = document.createElement('canvas');
    c.width = widthPx;
    c.height = heightPx;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, widthPx, heightPx);
    let y = margin;
    if (pageNo === 1 && title) {
      ctx.font = `bold ${15.5 * s}px "DejaVu Sans", "Segoe UI", Arial, sans-serif`;
      ctx.fillStyle = '#0f2942';
      ctx.fillText(title, margin, y);
      y += 24 * s;
    }
    ctx.font = `${12.8 * s}px "DejaVu Sans", "Segoe UI", Arial, sans-serif`;
    ctx.fillStyle = '#000000';
    while (idx < allLines.length && y < heightPx - margin) {
      ctx.fillText(allLines[idx], margin, y);
      y += lineHeight;
      idx++;
    }
    pages.push(c);
    pageNo++;
  }
  return pages;
}

function getEffectiveRedactionsForPdfPage(
  src: SourceItem,
  page: number,
  buildAudience: BuildAudience,
): RedactionRect[] {
  const manual = getRedactionsForPage(src.redactions, page, buildAudience);
  if (buildAudience !== 'public_no_pii') return manual;
  const dynamic = src.cache.dynamicPhraseRedactions?.[page];
  if (!dynamic || dynamic.length === 0) return manual;
  return manual.length === 0 ? dynamic : [...manual, ...dynamic];
}

async function ensureSourcePrepared(
  src: SourceItem,
  targetWidth: number,
  uncompressedMode = false,
  sectionOrientation: PageOrientationSetting = 'auto',
  signal?: AbortSignal,
  locale: AppLocale = 'ru',
  customProxyUrl?: string,
  buildAudience: BuildAudience = 'official',
  piiMaskPhrases?: readonly string[],
): Promise<void> {
  throwIfAborted(signal);
  if (src.kind === 'missing_file') return;

  const activeMaskPhrases =
    buildAudience === 'public_no_pii' ? normalizePiiMaskPhrases(piiMaskPhrases) : [];
  const phraseMaskSig = computePiiMaskPhrasesSignature(activeMaskPhrases);

  const effectiveOrientation = resolveEffectiveOrientationSetting(
    sectionOrientation,
    src.pageOrientation,
  );
  const srcRot = normalizePageRotation(src.rotation);

  if (src.kind === 'inline_text') {
    src.cache.extractedText = src.inlineText || '';
    src.detectedOrientation = 'portrait';
    return;
  }

  if (src.kind === 'file') {
    if (!src.file) return;
    if (!src.cache.rawBuffer || src.cache.rawBuffer.byteLength === 0) {
      src.cache.rawBuffer = await src.file.arrayBuffer();
    }
  } else if (src.kind === 'web_doc') {
    if (!src.cache.rawBuffer && src.cache.extractedText === null) {
      await fetchWebDocSource(src, locale, customProxyUrl);
    }
  }

  if (src.fileType === 'docx') {
    src.detectedOrientation = 'portrait';
    if ((src.cache.extractedText === null || !src.cache.rawHtml) && src.cache.rawBuffer) {
      const extracted = await extractDocxContent(src.cache.rawBuffer);
      src.cache.rawHtml = extracted.html;
      if (src.cache.extractedText === null || extracted.text) {
        src.cache.extractedText = extracted.text;
      }
    }
    if (src.mode === 'vector_text' || uncompressedMode) return;
    const resolvedOrient = resolveOrientationForTextSource(effectiveOrientation, 'portrait');
    if (
      src.cache.renderedWidth === targetWidth &&
      src.cache.renderedOrientation === resolvedOrient &&
      (src.cache.renderedRotation ?? 0) === srcRot &&
      (src.cache.renderedPhraseMaskSig ?? '') === phraseMaskSig &&
      Object.keys(src.cache.canvases).length > 0
    ) {
      return;
    }
    const docxPlain =
      activeMaskPhrases.length > 0
        ? maskPiiInPlainText(src.cache.extractedText || '', activeMaskPhrases, locale).text
        : src.cache.extractedText || '';
    const pages = paginateTextToCanvases(
      docxPlain,
      src.fileName.replace(/\.[^.]+$/, ''),
      targetWidth,
      resolvedOrient,
    );
    const pageDims = applyRotationToDims(
      resolvedOrient === 'landscape' ? A4_LANDSCAPE : A4_PORTRAIT,
      srcRot,
    );
    src.cache.canvases = {};
    src.cache.viewports = {};
    pages.forEach((c, idx) => {
      src.cache.canvases[idx + 1] = rotateCanvasClockwise(c, srcRot);
      src.cache.viewports[idx + 1] = { ...pageDims };
    });
    src.cache.renderedWidth = targetWidth;
    src.cache.renderedOrientation = resolvedOrient;
    src.cache.renderedRotation = srcRot;
    src.cache.renderedPhraseMaskSig = phraseMaskSig;
    return;
  }

  if (src.fileType === 'text') {
    const htmlSource = isHtmlFileName(src.fileName, src.webResolvedKind);
    if (src.cache.extractedText === null && src.cache.rawBuffer) {
      const dec = new TextDecoder('utf-8').decode(src.cache.rawBuffer);
      if (htmlSource) {
        src.cache.rawHtml = dec;
        src.cache.extractedText = htmlToStructuredText(dec);
        src.detectedOrientation = detectHtmlOrientation(dec);
      } else {
        src.cache.rawHtml = null;
        src.cache.extractedText = dec;
        src.detectedOrientation = 'portrait';
      }
    } else if (htmlSource && !src.cache.rawHtml && src.cache.rawBuffer) {
      const dec = new TextDecoder('utf-8').decode(src.cache.rawBuffer);
      src.cache.rawHtml = dec;
      src.detectedOrientation = detectHtmlOrientation(dec);
    } else if (!src.detectedOrientation) {
      src.detectedOrientation =
        htmlSource && src.cache.rawHtml
          ? detectHtmlOrientation(src.cache.rawHtml)
          : 'portrait';
    }

    if (src.mode === 'vector_text' || uncompressedMode) return;
    const resolvedOrient = resolveOrientationForTextSource(
      effectiveOrientation,
      src.detectedOrientation,
    );
    if (
      src.cache.renderedWidth === targetWidth &&
      src.cache.renderedOrientation === resolvedOrient &&
      (src.cache.renderedRotation ?? 0) === srcRot &&
      (src.cache.renderedPhraseMaskSig ?? '') === phraseMaskSig &&
      Object.keys(src.cache.canvases).length > 0
    ) {
      return;
    }
    const textPlain =
      activeMaskPhrases.length > 0
        ? maskPiiInPlainText(src.cache.extractedText || '', activeMaskPhrases, locale).text
        : src.cache.extractedText || '';
    const pages = paginateTextToCanvases(
      textPlain,
      src.fileName.replace(/\.[^.]+$/, ''),
      targetWidth,
      resolvedOrient,
    );
    const pageDims = applyRotationToDims(
      resolvedOrient === 'landscape' ? A4_LANDSCAPE : A4_PORTRAIT,
      srcRot,
    );
    src.cache.canvases = {};
    src.cache.viewports = {};
    pages.forEach((c, idx) => {
      src.cache.canvases[idx + 1] = rotateCanvasClockwise(c, srcRot);
      src.cache.viewports[idx + 1] = { ...pageDims };
    });
    src.cache.renderedWidth = targetWidth;
    src.cache.renderedOrientation = resolvedOrient;
    src.cache.renderedRotation = srcRot;
    src.cache.renderedPhraseMaskSig = phraseMaskSig;
    return;
  }

  if (src.fileType === 'pdf' && src.cache.rawBuffer) {
    if (!src.cache.pdfJsDoc) {
      src.cache.pdfJsDoc = await openPdfJsDocument(src.cache.rawBuffer).promise;
    }
    const pdfDocProxy = src.cache.pdfJsDoc as pdfjsLib.PDFDocumentProxy;
    const maxP = pdfDocProxy.numPages;
    const selectedPages = parsePageRange(src.pageRange, maxP);
    src.cache.selectedPages = selectedPages;

    const redactedPageNums = getRedactedPagesForAudience(src.redactions, buildAudience);

    // Dynamically locate user-configured PII phrases (e.g. home address, email) on PDF text layers
    // during Public (No-PII) builds so edits in Google Docs / PDFs never shift coordinates off-target.
    if (activeMaskPhrases.length > 0) {
      const needPhraseRescan =
        (src.cache.renderedPhraseMaskSig ?? '') !== phraseMaskSig ||
        (src.cache.renderedRotation ?? 0) !== srcRot ||
        !src.cache.dynamicPhraseRedactions;
      if (needPhraseRescan) {
        const dynamicMap: Record<number, RedactionRect[]> = {};
        src.cache.pageTextItems = src.cache.pageTextItems || {};
        for (const p of selectedPages) {
          await yieldToMain(signal);
          const pg = await pdfDocProxy.getPage(p);
          const origVp = pg.getViewport({ scale: 1.0 });
          const textItems =
            src.cache.pageTextItems[p] ?? (await extractPageTextItemsSafe(pg, origVp, srcRot));
          src.cache.pageTextItems[p] = textItems;
          const hits = detectCustomPhraseRectsOnPdfPage({
            page: p,
            items: textItems,
            phrases: activeMaskPhrases,
            existingRedactions: getRedactionsForPage(src.redactions, p, buildAudience),
            locale,
            idPrefix: `pii-mask-s${src.id}`,
          });
          if (hits.length > 0) {
            dynamicMap[p] = hits;
          }
        }
        src.cache.dynamicPhraseRedactions = dynamicMap;
        src.cache.renderedPhraseMaskSig = phraseMaskSig;
      }
      for (const pStr of Object.keys(src.cache.dynamicPhraseRedactions || {})) {
        const pNum = Number(pStr);
        if ((src.cache.dynamicPhraseRedactions?.[pNum]?.length ?? 0) > 0) {
          redactedPageNums.add(pNum);
        }
      }
    } else if (src.cache.dynamicPhraseRedactions || src.cache.renderedPhraseMaskSig) {
      src.cache.dynamicPhraseRedactions = undefined;
      src.cache.renderedPhraseMaskSig = '';
    }

    const redactedSig = `${computeRedactedPagesSignature(redactedPageNums)}|${phraseMaskSig}`;
    const isBw1Bit = src.bwScan && !uncompressedMode;

    if (uncompressedMode || src.mode === 'vector' || src.mode === 'smart_images') {
      const seenOrients = new Set<'portrait' | 'landscape'>();
      const checkPages = selectedPages.slice(0, 5);
      for (const p of checkPages) {
        const pg = await pdfDocProxy.getPage(p);
        const vp = pg.getViewport({ scale: 1.0 });
        src.cache.viewports[p] = applyRotationToDims({ width: vp.width, height: vp.height }, srcRot);
        seenOrients.add(vp.width > vp.height * 1.02 ? 'landscape' : 'portrait');
      }
      // Any PDF page carrying active visual redactions for this build audience MUST be rasterized
      // so irreversible pixel burn-in destroys underlying text/images on that page, while
      // preserving a protected high-DPI floor and leak-proof invisible searchable text layer.
      if (redactedPageNums.size > 0) {
        const renderWidth = computeRedactedPageQualityFloor({
          targetWidth,
          jpegQuality: 0.48,
          bw1BitMode: isBw1Bit,
          uncompressedMode,
          isDocumentPdf: true,
        }).renderWidth;
        const needsRedactedRender =
          src.cache.renderedWidth !== renderWidth ||
          src.cache.renderedBw !== isBw1Bit ||
          (src.cache.renderedRotation ?? 0) !== srcRot ||
          (src.cache.renderedRedactionsSig ?? '') !== redactedSig ||
          selectedPages.some(
            (p) =>
              redactedPageNums.has(p) &&
              (!src.cache.canvases[p] || !src.cache.pageTextItems?.[p]),
          );

        if (needsRedactedRender) {
          src.cache.pageTextItems = src.cache.pageTextItems || {};
          for (const p of selectedPages) {
            if (!redactedPageNums.has(p)) continue;
            await yieldToMain(signal);
            const page = await pdfDocProxy.getPage(p);
            const origVp = page.getViewport({ scale: 1.0 });
            const rotVpDims = applyRotationToDims(
              { width: origVp.width, height: origVp.height },
              srcRot,
            );
            src.cache.viewports[p] = rotVpDims;
            const scale = renderWidth / Math.max(1, rotVpDims.width);
            const vp = page.getViewport({ scale });
            const rawCanvas = document.createElement('canvas');
            rawCanvas.width = Math.max(1, Math.floor(vp.width));
            rawCanvas.height = Math.max(1, Math.floor(vp.height));
            const ctx = rawCanvas.getContext('2d')!;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
            await page.render({ canvasContext: ctx, viewport: vp, canvas: rawCanvas }).promise;
            src.cache.canvases[p] = rotateCanvasClockwise(rawCanvas, srcRot);
            src.cache.pageTextItems[p] = await extractPageTextItemsSafe(page, origVp, srcRot);
          }
          src.cache.renderedWidth = renderWidth;
          src.cache.renderedBw = isBw1Bit;
          src.cache.renderedRotation = srcRot;
          src.cache.renderedRedactionsSig = redactedSig;
        }
      }
      src.detectedOrientation =
        seenOrients.size > 1 ? 'mixed' : seenOrients.has('landscape') ? 'landscape' : 'portrait';
      return;
    }

    const baseRenderWidth = isBw1Bit
      ? computeEffective1BitWidth(targetWidth, false)
      : targetWidth;

    const needsMissingRedactedCanvas = Array.from(redactedPageNums).some(
      (p) =>
        selectedPages.includes(p) &&
        (!src.cache.canvases[p] || !src.cache.pageTextItems?.[p]),
    );
    if (
      !needsMissingRedactedCanvas &&
      src.cache.renderedWidth === baseRenderWidth &&
      src.cache.renderedBw === src.bwScan &&
      (src.cache.renderedRotation ?? 0) === srcRot &&
      (src.cache.renderedRedactionsSig ?? '') === redactedSig &&
      Object.keys(src.cache.canvases).length > 0
    ) {
      return;
    }

    src.cache.canvases = {};
    src.cache.viewports = {};
    src.cache.pageTextItems = {};
    const seenOrients = new Set<'portrait' | 'landscape'>();
    for (const p of selectedPages) {
      await yieldToMain(signal);
      const page = await pdfDocProxy.getPage(p);
      const origVp = page.getViewport({ scale: 1.0 });
      const rotVpDims = applyRotationToDims({ width: origVp.width, height: origVp.height }, srcRot);
      src.cache.viewports[p] = rotVpDims;
      seenOrients.add(origVp.width > origVp.height * 1.02 ? 'landscape' : 'portrait');

      const isRedactedPage = redactedPageNums.has(p);
      if (p === 1 && src.mode === 'hybrid_p1_vector' && !isRedactedPage) continue;

      const pageRenderWidth = isRedactedPage
        ? computeRedactedPageQualityFloor({
            targetWidth,
            jpegQuality: 0.48,
            bw1BitMode: isBw1Bit,
            uncompressedMode,
            isDocumentPdf: src.mode === 'hybrid_p1_vector',
          }).renderWidth
        : baseRenderWidth;

      const scale = pageRenderWidth / Math.max(1, rotVpDims.width);
      const vp = page.getViewport({ scale });
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = Math.max(1, Math.floor(vp.width));
      rawCanvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = rawCanvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas: rawCanvas }).promise;
      src.cache.canvases[p] = rotateCanvasClockwise(rawCanvas, srcRot);
      if (isRedactedPage) {
        src.cache.pageTextItems[p] = await extractPageTextItemsSafe(page, origVp, srcRot);
      }
    }
    src.detectedOrientation =
      seenOrients.size > 1 ? 'mixed' : seenOrients.has('landscape') ? 'landscape' : 'portrait';
    src.cache.renderedWidth = baseRenderWidth;
    src.cache.renderedBw = src.bwScan;
    src.cache.renderedRotation = srcRot;
    src.cache.renderedRedactionsSig = redactedSig;
  } else if (src.fileType === 'image' && src.file) {
    const hasActiveImgRedactions = getRedactionsForPage(src.redactions, 1, buildAudience).length > 0;
    if (uncompressedMode && !hasActiveImgRedactions) {
      const img = await loadImageFromFile(src.file);
      src.detectedOrientation = img.width > img.height * 1.02 ? 'landscape' : 'portrait';
      const rotDims = applyRotationToDims({ width: img.width, height: img.height }, srcRot);
      const isLand = rotDims.width > rotDims.height * 1.02;
      src.cache.viewports[1] = isLand ? { ...A4_LANDSCAPE } : { ...A4_PORTRAIT };
      return;
    }
    const isBw1Bit = src.bwScan && !uncompressedMode;
    const effectiveImgWidth = uncompressedMode
      ? 4096
      : hasActiveImgRedactions
        ? computeRedactedPageQualityFloor({
            targetWidth,
            jpegQuality: 0.48,
            bw1BitMode: isBw1Bit,
            uncompressedMode: false,
            isDocumentPdf: false,
          }).renderWidth
        : isBw1Bit
          ? computeEffective1BitWidth(targetWidth, false)
          : targetWidth;
    if (
      src.cache.renderedWidth === effectiveImgWidth &&
      src.cache.renderedBw === src.bwScan &&
      (src.cache.renderedRotation ?? 0) === srcRot &&
      src.cache.canvases[1]
    ) {
      return;
    }
    const img = await loadImageFromFile(src.file);
    src.detectedOrientation = img.width > img.height * 1.02 ? 'landscape' : 'portrait';
    const visualRawW = srcRot === 90 || srcRot === 270 ? img.height : img.width;
    const scale = visualRawW > effectiveImgWidth ? effectiveImgWidth / visualRawW : 1;
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = Math.max(1, Math.floor(img.width * scale));
    rawCanvas.height = Math.max(1, Math.floor(img.height * scale));
    const ctx = rawCanvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
    ctx.drawImage(img, 0, 0, rawCanvas.width, rawCanvas.height);
    const rotated = rotateCanvasClockwise(rawCanvas, srcRot);
    const isLand = rotated.width > rotated.height * 1.02;
    src.cache.canvases[1] = rotated;
    src.cache.viewports[1] = isLand ? { ...A4_LANDSCAPE } : { ...A4_PORTRAIT };
    src.cache.renderedWidth = effectiveImgWidth;
    src.cache.renderedBw = src.bwScan;
    src.cache.renderedRotation = srcRot;
  }
}

/**
 * Appends a full section directly onto `targetDoc`, sharing embedded Cyrillic fonts across
 * all sections and batching `copyPages` / `embedPages` per source PDF to prevent font duplication.
 */
async function appendSectionToPdfDoc(
  targetDoc: PDFDocument,
  sec: SectionItem,
  jpegQuality: number,
  previewsOut: PreviewItem[],
  uncompressedMode = false,
  targetWidth = 1200,
  signal?: AbortSignal,
  locale: AppLocale = 'ru',
  buildAudience: BuildAudience = 'official',
  redactionStyle: RedactionStyle = DEFAULT_REDACTION_STYLE,
  piiMaskPhrases?: readonly string[],
): Promise<{
  rasterBytes: number;
  vectorBytes: number;
  sourceSpans: SourceOutlineSpan[];
  redactedPagesCount: number;
}> {
  const isEn = locale === 'en';
  const activeMaskPhrases =
    buildAudience === 'public_no_pii' ? normalizePiiMaskPhrases(piiMaskPhrases) : [];
  const validLinks = sec.cloudLinks.filter((l) => l.url && l.url.trim());
  const hasTitle = sec.printTitleInBanner && sec.title && sec.title.trim();
  const hasBannerNote = Boolean(sec.bannerNote && sec.bannerNote.trim());
  const hasHeaderContent = validLinks.length > 0 || Boolean(hasTitle) || hasBannerNote;
  const sectionOrientSetting: PageOrientationSetting = sec.pageOrientation || 'auto';

  let rasterBytes = 0;
  let vectorBytes = 0;
  let redactedPagesCount = 0;
  const sourceSpans: SourceOutlineSpan[] = [];

  if (hasHeaderContent && sec.headerMode === 'cover_page') {
    const coverOrient = resolveOrientationForTextSource(
      sectionOrientSetting,
      getSectionDetectedOrientation(sec),
    );
    const coverDims = coverOrient === 'landscape' ? A4_LANDSCAPE : A4_PORTRAIT;
    const coverPage = targetDoc.addPage([coverDims.width, coverDims.height]);
    await stampBannerOnPage(targetDoc, coverPage, sec, true, locale);
    vectorBytes += 2000;
  }

  const needBannerOnFirstPage =
    hasHeaderContent &&
    (sec.headerMode === 'top_banner' || sec.headerMode === 'bottom_banner');
  let isVeryFirstPageOfSection = true;

  let activeSourceIdx = 0;
  for (const src of sec.sources) {
    if (!isSourceCompilable(src)) continue;
    const srcOutlineIdx = activeSourceIdx++;
    const srcStartPageIndex = targetDoc.getPageCount();
    let srcHeadings: PdfOutlineNode[] | undefined;
    const recordSourceSpan = (headings?: PdfOutlineNode[]) => {
      const endPageIndex = targetDoc.getPageCount();
      if (endPageIndex > srcStartPageIndex) {
        sourceSpans.push({
          title: formatSourceOutlineTitle(src, srcOutlineIdx, locale),
          startPageIndex: srcStartPageIndex,
          pageCount: endPageIndex - srcStartPageIndex,
          ...(headings && headings.length > 0 ? { headings } : {}),
        });
      }
    };

    const effectiveOrientSetting = resolveEffectiveOrientationSetting(
      sectionOrientSetting,
      src.pageOrientation,
    );
    const srcRot = normalizePageRotation(src.rotation);

    // 1. Pure vector HTML / DOCX / text (.html, .txt, .md, .docx, inline_text, web_doc text/html/docx)
    //    Rendered directly into `targetDoc` so all sections share ONE embedded DejaVu Sans font subset.
    if (
      (src.kind === 'inline_text' ||
        src.fileType === 'text' ||
        src.fileType === 'docx') &&
      (src.mode === 'vector_text' || uncompressedMode)
    ) {
      const targetOrient = resolveOrientationForTextSource(
        effectiveOrientSetting,
        src.detectedOrientation,
      );
      const dims = targetOrient === 'landscape' ? A4_LANDSCAPE : A4_PORTRAIT;
      const needB = isVeryFirstPageOfSection && needBannerOnFirstPage;

      let firstPageInset: { top?: number; bottom?: number } | undefined;
      if (needB) {
        const bannerH = await measureBannerHeight(targetDoc, dims.width, sec, locale);
        if (bannerH > 0) {
          firstPageInset =
            sec.headerMode === 'bottom_banner'
              ? { bottom: bannerH + 14 }
              : { top: bannerH + 14 };
        }
      }

      const startPageIndex = targetDoc.getPageCount();
      let ok = false;
      let htmlEmbeddedImageBytes = 0;
      const extractedHeadings: ExtractedHeadingItem[] = [];

      if (
        src.cache.rawHtml &&
        (src.fileType === 'docx' || isHtmlFileName(src.fileName, src.webResolvedKind))
      ) {
        const htmlForPdf =
          activeMaskPhrases.length > 0
            ? maskPiiInHtml(src.cache.rawHtml, activeMaskPhrases, locale).html
            : src.cache.rawHtml;
        const blocks = parseHtmlToPdfBlocks(htmlForPdf);
        if (blocks.length > 0) {
          if (!src.cache.smartImageCache) {
            src.cache.smartImageCache = {};
          }
          ok = await appendHtmlBlocksToPdfDoc(targetDoc, blocks, targetOrient, firstPageInset, {
            targetWidth,
            jpegQuality,
            uncompressedMode,
            bwScan: src.bwScan,
            locale,
            imageCache: src.cache.smartImageCache,
            previewsOut,
            previewPrefix: `${sec.title} (${src.fileName})`,
            onImageBytes: (bytes) => {
              htmlEmbeddedImageBytes += bytes;
            },
            headingsOut: extractedHeadings,
            signal,
          });
        }
      }

      if (!ok) {
        extractedHeadings.length = 0;
        const rawHeading =
          src.kind === 'inline_text'
            ? src.inlineHeading
            : src.kind === 'web_doc'
              ? src.fileName
              : '';
        const heading =
          activeMaskPhrases.length > 0
            ? maskPiiInPlainText(rawHeading, activeMaskPhrases, locale).text
            : rawHeading;
        const bodyForPdf =
          activeMaskPhrases.length > 0
            ? maskPiiInPlainText(src.cache.extractedText || '', activeMaskPhrases, locale).text
            : src.cache.extractedText || '';
        ok = await appendVectorTextPagesToPdfDoc(
          targetDoc,
          bodyForPdf,
          heading,
          targetOrient,
          firstPageInset,
          extractedHeadings,
        );
      }

      if (ok) {
        const endPageIndex = targetDoc.getPageCount();
        const pagesAdded = Math.max(1, endPageIndex - startPageIndex);
        if (needB && startPageIndex < endPageIndex) {
          await stampBannerOnPage(targetDoc, targetDoc.getPage(startPageIndex), sec, false, locale);
        }
        if (srcRot !== 0) {
          for (let pi = startPageIndex; pi < endPageIndex; pi++) {
            const pg = targetDoc.getPage(pi);
            const curRot = normalizePageRotation(pg.getRotation().angle);
            pg.setRotation(degrees(normalizePageRotation(curRot + srcRot)));
          }
        }
        const textLen = (src.cache.extractedText || '').length;
        vectorBytes += Math.max(1800, pagesAdded * 1600 + Math.round(textLen * 0.35));
        rasterBytes += htmlEmbeddedImageBytes;
        isVeryFirstPageOfSection = false;
        recordSourceSpan(buildNestedOutlineNodesFromHeadings(extractedHeadings));
        continue;
      }
    }

    // 2. PDF files (local OR fetched Google Docs / Sheets / Slides / Web PDF)
    if (
      (src.kind === 'file' || src.kind === 'web_doc') &&
      src.fileType === 'pdf' &&
      src.cache.rawBuffer
    ) {
      const srcPdf = await PDFDocument.load(src.cache.rawBuffer);
      const totalSrcPages = Math.max(1, srcPdf.getPageCount());
      const selectedPages = src.cache.selectedPages || [1];

      // 2a. Smart image-only compression: keep 100% of vector text, tables, fonts & links intact
      //     while downscaling and JPEG-recompressing ONLY embedded raster Image XObjects in-place.
      let activeSrcPdf = srcPdf;
      let pageIndexForNum = (p: number) => p - 1;
      let smartStats: {
        origImageBytes: number;
        finalImageBytes: number;
      } | null = null;

      if (!uncompressedMode && src.mode === 'smart_images') {
        const isSubset = selectedPages.length < totalSrcPages;
        if (isSubset) {
          const subsetDoc = await PDFDocument.create();
          const copied = await subsetDoc.copyPages(
            srcPdf,
            selectedPages.map((p) => p - 1),
          );
          for (const cp of copied) subsetDoc.addPage(cp);
          activeSrcPdf = subsetDoc;
          const idxByPageNum = new Map<number, number>();
          selectedPages.forEach((p, idx) => idxByPageNum.set(p, idx));
          pageIndexForNum = (p: number) => idxByPageNum.get(p) ?? 0;
        }

        if (!src.cache.smartImageCache) {
          src.cache.smartImageCache = {};
        }
        const imgCache = src.cache.smartImageCache;
        const rangeScope = (src.pageRange || 'all').trim();

        const stats = await recompressPdfEmbeddedImages(activeSrcPdf, {
          targetWidth,
          pageCount: selectedPages.length,
          maxSamplePreviews: 3,
          onTick: () => yieldToMain(signal),
          reencodeImage: async (
            cand: SmartImageCandidate,
            effectiveMaxDim: number,
            wantPreview: boolean,
          ): Promise<ReencodedImageResult | null> => {
            const cacheKey = `${rangeScope}:${cand.refKey}`;
            const cached = imgCache[cacheKey];
            let canvas: HTMLCanvasElement | null = null;
            if (
              cached &&
              cached.maxDim === effectiveMaxDim &&
              cached.bwScan === src.bwScan
            ) {
              canvas = cached.canvas;
            } else {
              canvas = await renderSmartImageCandidateToCanvas(cand, effectiveMaxDim, src.bwScan);
              if (!canvas) return null;
              imgCache[cacheKey] = {
                maxDim: effectiveMaxDim,
                bwScan: src.bwScan,
                canvas,
                width: canvas.width,
                height: canvas.height,
              };
            }
            const encoded = await encodeCanvasForPdf(canvas, jpegQuality, src.bwScan);
            if (!encoded) return null;
            return {
              jpegBytes: encoded.kind === 'jpeg' ? encoded.bytes : new Uint8Array(0),
              flate1BitBytes: encoded.kind === 'flate_1bit' ? encoded.bytes : undefined,
              width: encoded.width,
              height: encoded.height,
              // Canvas JPEG encoder always emits 3-channel YCbCr JPEG (even for B&W pixels)
              isGrayscale: encoded.kind === 'flate_1bit',
              previewDataUrl: wantPreview ? encoded.previewDataUrl : undefined,
            };
          },
        });

        smartStats = {
          origImageBytes: stats.origImageBytes,
          finalImageBytes: stats.finalImageBytes,
        };

        for (const sample of stats.samplePreviews) {
          previewsOut.push({
            label: isEn
              ? `${sec.title} (${src.fileName}) — Photo #${sample.index} (${src.bwScan ? '1-bit B&W + vector' : 'vector text'})`
              : `${sec.title} (${src.fileName}) — Фото #${sample.index} (${src.bwScan ? '1-бит Ч/Б + вектор' : 'текст вектор'})`,
            dataUrl: sample.dataUrl,
          });
        }
      }

      // Pre-plan all vector pages so copyPages() and embedPages() each execute ONCE per source PDF
      // (eliminating N× embedded-font duplication inside pdf-lib!).
      type PageStep =
        | {
            type: 'vector';
            pageNum: number;
            planIdx: number;
            needB: boolean;
            targetDims: { width: number; height: number };
            totalRotCw: PageRotationDegrees;
          }
        | {
            type: 'raster';
            pageNum: number;
            needB: boolean;
          };

      const steps: PageStep[] = [];
      const transferPlans: PdfPageTransferPlan[] = [];
      let simFirstPage = isVeryFirstPageOfSection;
      let vectorPageCount = 0;

      for (const p of selectedPages) {
        const pageRedactions = getEffectiveRedactionsForPdfPage(src, p, buildAudience);
        const useVectorForThisPage =
          pageRedactions.length === 0 &&
          (uncompressedMode ||
            src.mode === 'vector' ||
            src.mode === 'smart_images' ||
            (p === 1 && src.mode === 'hybrid_p1_vector'));
        const needB = simFirstPage && needBannerOnFirstPage;

        if (useVectorForThisPage) {
          const srcIdx = pageIndexForNum(p);
          const origPage = activeSrcPdf.getPage(srcIdx);
          const origSize = origPage.getSize();
          const nativePageRot = normalizePageRotation(origPage.getRotation().angle);
          const totalRotCw = normalizePageRotation(nativePageRot + srcRot);
          const visualOrigDims = applyRotationToDims(origSize, totalRotCw);
          const targetDims = resolvePageDimensions(effectiveOrientSetting, visualOrigDims);
          const dimsChanged =
            Math.abs(targetDims.width - visualOrigDims.width) > 1 ||
            Math.abs(targetDims.height - visualOrigDims.height) > 1;
          const planIdx = transferPlans.length;
          transferPlans.push({
            srcPageIndex: srcIdx,
            kind: needB || dimsChanged || srcRot !== 0 ? 'embed' : 'copy',
          });
          steps.push({ type: 'vector', pageNum: p, planIdx, needB, targetDims, totalRotCw });
          vectorPageCount++;
        } else {
          steps.push({ type: 'raster', pageNum: p, needB });
        }
        simFirstPage = false;
      }

      const transferred = await transferPdfPagesBatched(targetDoc, activeSrcPdf, transferPlans);
      const pdfPageMapping = new Map<number, PdfPagePlacement>();

      for (const step of steps) {
        if (step.type === 'vector') {
          const item = transferred[step.planIdx];
          if (item.kind === 'embed') {
            const embPage = item.embeddedPage;
            const pW = step.targetDims.width;
            const pH = step.targetDims.height;
            const newPage = targetDoc.addPage([pW, pH]);
            const targetPageIndex = targetDoc.getPageCount() - 1;
            const bannerH = step.needB ? await measureBannerHeight(targetDoc, pW, sec, locale) : 0;
            const bannerReserve = bannerH > 0 ? Math.min(pH * 0.48, bannerH + 14) : 0;
            const boxW = bannerReserve > 0 ? pW - 16 : pW;
            const boxH = bannerReserve > 0 ? Math.max(100, pH - bannerReserve - 8) : pH;
            const boxX = (pW - boxW) / 2;
            const boxY =
              bannerReserve > 0 && sec.headerMode === 'bottom_banner' ? bannerReserve + 4 : 4;
            const place = computeRotatedEmbedPlacement(
              embPage.width,
              embPage.height,
              boxX,
              boxY,
              boxW,
              boxH,
              step.totalRotCw,
            );
            newPage.drawPage(embPage, {
              x: place.x,
              y: place.y,
              width: place.width,
              height: place.height,
              ...(place.pdfRotateDeg !== 0 ? { rotate: degrees(place.pdfRotateDeg) } : {}),
            });
            pdfPageMapping.set(step.pageNum, {
              targetPageIndex,
              scale: place.scale,
              yOffset: place.visualY,
              targetHeight: pH,
            });
            if (step.needB) await stampBannerOnPage(targetDoc, newPage, sec, false, locale);
          } else {
            const addedPage = targetDoc.addPage(item.page);
            pdfPageMapping.set(step.pageNum, {
              targetPageIndex: targetDoc.getPageCount() - 1,
              scale: 1,
              yOffset: 0,
              targetHeight: addedPage.getSize().height,
            });
          }
        } else {
          const p = step.pageNum;
          const nativeVp = src.cache.viewports[p];
          const rawCanvas = src.cache.canvases[p];
          if (!nativeVp || !rawCanvas) continue;
          const pageRedactions = getEffectiveRedactionsForPdfPage(src, p, buildAudience);
          const isBw1Bit = src.bwScan && !uncompressedMode;
          const c =
            pageRedactions.length > 0
              ? cloneCanvasWithRedactions(rawCanvas, pageRedactions, {
                  style: redactionStyle,
                  locale,
                  bw1BitMode: isBw1Bit,
                })
              : rawCanvas;
          if (pageRedactions.length > 0) redactedPagesCount += 1;
          const targetVp = resolvePageDimensions(effectiveOrientSetting, nativeVp);
          const isDocumentPdf =
            src.mode === 'vector' ||
            src.mode === 'smart_images' ||
            src.mode === 'hybrid_p1_vector';
          const effectiveJpegQ =
            pageRedactions.length > 0
              ? computeRedactedPageQualityFloor({
                  targetWidth,
                  jpegQuality,
                  bw1BitMode: isBw1Bit,
                  uncompressedMode,
                  isDocumentPdf,
                }).jpegQuality
              : jpegQuality;
          const encoded = await encodeCanvasForPdf(c, effectiveJpegQ, isBw1Bit);
          if (!encoded) continue;
          rasterBytes += encoded.bytes.byteLength + 512;
          previewsOut.push({
            label: isEn
              ? `${sec.title} (${src.fileName}) — Page ${p}${encoded.kind === 'flate_1bit' ? ' (1-bit B&W)' : ''}${pageRedactions.length > 0 ? ' [PII Redacted]' : ''}`
              : `${sec.title} (${src.fileName}) — Стр. ${p}${encoded.kind === 'flate_1bit' ? ' (1-бит Ч/Б)' : ''}${pageRedactions.length > 0 ? ' [Замазка ПДн]' : ''}`,
            dataUrl: encoded.previewDataUrl,
          });
          const newPage = targetDoc.addPage([targetVp.width, targetVp.height]);
          const targetPageIndex = targetDoc.getPageCount() - 1;
          const bannerH = step.needB
            ? await measureBannerHeight(targetDoc, targetVp.width, sec, locale)
            : 0;
          const bannerReserve =
            bannerH > 0 ? Math.min(targetVp.height * 0.48, bannerH + 14) : 0;
          const availH =
            bannerReserve > 0 ? Math.max(100, targetVp.height - bannerReserve - 8) : targetVp.height;
          const availW = bannerReserve > 0 ? targetVp.width - 16 : targetVp.width;
          const ratio = Math.min(availW / c.width, availH / c.height);
          const drawW = c.width * ratio;
          const drawH = c.height * ratio;
          const yBase =
            bannerReserve > 0 && sec.headerMode === 'bottom_banner' ? bannerReserve + 4 : 4;
          const drawRect = {
            x: (targetVp.width - drawW) / 2,
            y: yBase + (availH - drawH) / 2,
            width: drawW,
            height: drawH,
          };

          if (encoded.kind === 'flate_1bit') {
            const bwRef = register1BitFlateImageXObject(
              targetDoc,
              encoded.bytes,
              encoded.width,
              encoded.height,
            );
            drawImageXObjectOnPage(newPage, bwRef, drawRect);
          } else {
            const jpg = await targetDoc.embedJpg(encoded.bytes);
            newPage.drawImage(jpg, drawRect);
          }

          // Re-inject strictly non-overlapping original text as an invisible (3 Tr) Unicode layer
          // so surrounding document text remains searchable & copyable while redacted PII is 100% absent.
          if (pageRedactions.length > 0) {
            const extractedItems = src.cache.pageTextItems?.[p];
            if (extractedItems && extractedItems.length > 0) {
              const safeItems = filterTextItemsOutsideRedactions(extractedItems, pageRedactions);
              if (safeItems.length > 0) {
                const fonts = await getEmbeddedCyrillicFonts(targetDoc);
                if (fonts) {
                  drawInvisibleTextLayerOnPage({
                    page: newPage,
                    font: fonts.reg,
                    items: safeItems,
                    drawRect,
                  });
                }
              }
            }
          }

          pdfPageMapping.set(p, {
            targetPageIndex,
            scale: drawH / Math.max(1, nativeVp.height),
            yOffset: drawRect.y,
            targetHeight: targetVp.height,
          });
          if (step.needB) await stampBannerOnPage(targetDoc, newPage, sec, false, locale);
        }
        isVeryFirstPageOfSection = false;
      }

      try {
        const extracted = extractPdfSourceOutlines(srcPdf, pdfPageMapping);
        if (extracted.length > 0) {
          srcHeadings = extracted;
        }
      } catch {
        // Ignore malformed source outlines gracefully
      }

      if (smartStats) {
        const ratio = Math.min(1, selectedPages.length / totalSrcPages);
        const origSelectedBytes = Math.round(src.cache.rawBuffer.byteLength * ratio);
        rasterBytes += smartStats.finalImageBytes;
        vectorBytes += Math.max(2048, origSelectedBytes - smartStats.origImageBytes);
      } else if (vectorPageCount > 0) {
        const ratio = Math.min(1, vectorPageCount / totalSrcPages);
        vectorBytes += Math.max(2048, Math.round(src.cache.rawBuffer.byteLength * ratio));
      }
    } else if (
      src.kind === 'file' &&
      src.fileType === 'image' &&
      uncompressedMode &&
      src.file &&
      src.cache.rawBuffer &&
      !(getRedactionsForPage(src.redactions, 1, buildAudience).length > 0)
    ) {
      const isPng = /\.png$/i.test(src.fileName) || src.file.type === 'image/png';
      let embImg;
      if (isPng) {
        embImg = await targetDoc.embedPng(src.cache.rawBuffer);
        rasterBytes += src.cache.rawBuffer.byteLength;
      } else if (/\.jpe?g$/i.test(src.fileName) || src.file.type === 'image/jpeg') {
        embImg = await targetDoc.embedJpg(src.cache.rawBuffer);
        rasterBytes += src.cache.rawBuffer.byteLength;
      } else {
        const img = await loadImageFromFile(src.file);
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        c.getContext('2d')!.drawImage(img, 0, 0);
        const pngUrl = c.toDataURL('image/png');
        rasterBytes += estimateDataUrlByteLength(pngUrl);
        embImg = await targetDoc.embedPng(pngUrl);
      }
      const visualImgDims = applyRotationToDims(
        { width: embImg.width, height: embImg.height },
        srcRot,
      );
      const nativeVp =
        visualImgDims.width > visualImgDims.height * 1.02 ? { ...A4_LANDSCAPE } : { ...A4_PORTRAIT };
      const vp = resolvePageDimensions(effectiveOrientSetting, nativeVp);
      const newPage = targetDoc.addPage([vp.width, vp.height]);
      const needB = isVeryFirstPageOfSection && needBannerOnFirstPage;
      const bannerH = needB ? await measureBannerHeight(targetDoc, vp.width, sec, locale) : 0;
      const bannerReserve = bannerH > 0 ? Math.min(vp.height * 0.48, bannerH + 14) : 0;
      const maxAreaH =
        bannerReserve > 0 ? Math.max(100, vp.height - bannerReserve - 12) : vp.height - 20;
      const yBase =
        bannerReserve > 0 && sec.headerMode === 'bottom_banner' ? bannerReserve + 4 : 10;
      const place = computeRotatedEmbedPlacement(
        embImg.width,
        embImg.height,
        10,
        yBase,
        vp.width - 20,
        maxAreaH,
        srcRot,
      );

      newPage.drawImage(embImg, {
        x: place.x,
        y: place.y,
        width: place.width,
        height: place.height,
        ...(place.pdfRotateDeg !== 0 ? { rotate: degrees(place.pdfRotateDeg) } : {}),
      });
      if (needB) await stampBannerOnPage(targetDoc, newPage, sec, false, locale);
      isVeryFirstPageOfSection = false;
    } else {
      const pageKeys = Object.keys(src.cache.canvases)
        .map(Number)
        .sort((a, b) => a - b);
      for (const p of pageKeys) {
        const rawCanvas = src.cache.canvases[p];
        const nativeVp = src.cache.viewports[p];
        if (!rawCanvas || !nativeVp) continue;
        const pageRedactions = getRedactionsForPage(src.redactions, p, buildAudience);
        const isBw1Bit = src.bwScan && !uncompressedMode;
        const c =
          pageRedactions.length > 0
            ? cloneCanvasWithRedactions(rawCanvas, pageRedactions, {
                style: redactionStyle,
                locale,
                bw1BitMode: isBw1Bit,
              })
            : rawCanvas;
        if (pageRedactions.length > 0) redactedPagesCount += 1;
        const vp = resolvePageDimensions(effectiveOrientSetting, nativeVp);
        const effectiveJpegQ =
          pageRedactions.length > 0
            ? computeRedactedPageQualityFloor({
                targetWidth,
                jpegQuality,
                bw1BitMode: isBw1Bit,
                uncompressedMode,
                isDocumentPdf: false,
              }).jpegQuality
            : jpegQuality;
        const encoded = await encodeCanvasForPdf(c, effectiveJpegQ, isBw1Bit);
        if (!encoded) continue;
        rasterBytes += encoded.bytes.byteLength + 512;
        previewsOut.push({
          label: isEn
            ? `${sec.title} (${src.fileName}) — Page ${p}${encoded.kind === 'flate_1bit' ? ' (1-bit B&W)' : ''}${pageRedactions.length > 0 ? ' [PII Redacted]' : ''}`
            : `${sec.title} (${src.fileName}) — Стр. ${p}${encoded.kind === 'flate_1bit' ? ' (1-бит Ч/Б)' : ''}${pageRedactions.length > 0 ? ' [Замазка ПДн]' : ''}`,
          dataUrl: encoded.previewDataUrl,
        });
        const newPage = targetDoc.addPage([vp.width, vp.height]);

        const needB = isVeryFirstPageOfSection && needBannerOnFirstPage;
        const bannerH = needB ? await measureBannerHeight(targetDoc, vp.width, sec, locale) : 0;
        const bannerReserve = bannerH > 0 ? Math.min(vp.height * 0.48, bannerH + 14) : 0;
        const maxAreaH =
          bannerReserve > 0 ? Math.max(100, vp.height - bannerReserve - 12) : vp.height - 20;
        const ratio = Math.min((vp.width - 20) / c.width, maxAreaH / c.height);
        const drawW = c.width * ratio;
        const drawH = c.height * ratio;
        const yBase =
          bannerReserve > 0 && sec.headerMode === 'bottom_banner' ? bannerReserve + 4 : 4;
        const drawRect = {
          x: (vp.width - drawW) / 2,
          y: yBase + (maxAreaH - drawH) / 2 + 6,
          width: drawW,
          height: drawH,
        };

        if (encoded.kind === 'flate_1bit') {
          const bwRef = register1BitFlateImageXObject(
            targetDoc,
            encoded.bytes,
            encoded.width,
            encoded.height,
          );
          drawImageXObjectOnPage(newPage, bwRef, drawRect);
        } else {
          const jpg = await targetDoc.embedJpg(encoded.bytes);
          newPage.drawImage(jpg, drawRect);
        }

        if (needB) await stampBannerOnPage(targetDoc, newPage, sec, false, locale);
        isVeryFirstPageOfSection = false;
      }
    }
    recordSourceSpan(srcHeadings);
  }

  return { rasterBytes, vectorBytes, sourceSpans, redactedPagesCount };
}

export async function compileSingleSectionPdf(params: {
  section: SectionItem;
  targetWidth: number;
  jpegQuality: number;
  chapterChildTitles?: string[];
  webDocProxyUrl?: string;
  redactionStyle?: RedactionStyle;
  locale?: AppLocale;
  signal?: AbortSignal;
  onStatus?: (msg: string) => void;
}): Promise<{ bytes: Uint8Array; sizeKB: number }> {
  const {
    section,
    targetWidth,
    jpegQuality,
    chapterChildTitles = [],
    webDocProxyUrl,
    redactionStyle = DEFAULT_REDACTION_STYLE,
    locale = 'ru',
    signal,
    onStatus,
  } = params;
  const isEn = locale === 'en';
  await yieldToMain(signal);
  const secDoc = await PDFDocument.create();

  if (isChapterDivider(section)) {
    onStatus?.(
      isEn
        ? `Building chapter divider "${section.title}"...`
        : `Сборка титульного разделителя «${section.title}»...`,
    );
    await appendChapterDividerToPdfDoc(secDoc, section, chapterChildTitles, locale);
    applyPdfDocumentMetadata(secDoc, { title: section.title, locale });
    const bytes = await secDoc.save({ useObjectStreams: true });
    return { bytes, sizeKB: Math.max(1, Math.round(bytes.byteLength / 1024)) };
  }

  onStatus?.(
    isEn
      ? `Refreshing sources and compiling section "${section.title}"...`
      : `Обновление источников и сборка раздела «${section.title}»...`,
  );
  // Allow standalone single-section export even if the section is toggled off in the full package,
  // while still honoring individual per-item exclude switches inside that section.
  const sectionForSingleExport: SectionItem = section.excluded
    ? { ...section, excluded: false }
    : section;
  await refreshAllFilesFromDisk([sectionForSingleExport], onStatus, locale, webDocProxyUrl);
  await yieldToMain(signal);
  for (const src of sectionForSingleExport.sources) {
    if (!isSourceCompilable(src)) continue;
    await ensureSourcePrepared(
      src,
      targetWidth,
      false,
      sectionForSingleExport.pageOrientation || 'auto',
      signal,
      locale,
      webDocProxyUrl,
    );
    await yieldToMain(signal);
  }
  const previews: PreviewItem[] = [];
  const secEst = await appendSectionToPdfDoc(
    secDoc,
    sectionForSingleExport,
    jpegQuality,
    previews,
    false,
    targetWidth,
    signal,
    locale,
    'official',
    normalizeRedactionStyle(redactionStyle),
  );
  if (secDoc.getPageCount() > 0) {
    const singleTree = buildPackageOutlineTree(
      [
        {
          sectionId: section.id,
          isChapter: false,
          title: section.title,
          startPageIndex: 0,
          pageCount: secDoc.getPageCount(),
          sources: secEst.sourceSpans,
          isMainAppeal: true,
        },
      ],
      locale,
    );
    applyPdfOutlines(secDoc, singleTree, { openPanelIfMultiple: true });
    applyPdfDocumentMetadata(secDoc, { title: section.title, locale });
  }
  const bytes = await secDoc.save({ useObjectStreams: true });
  return { bytes, sizeKB: Math.max(1, Math.round(bytes.byteLength / 1024)) };
}

export async function compilePackagePdf(params: {
  sections: SectionItem[];
  targetWidth: number;
  jpegQuality: number;
  pageNumberPos: PageNumberPosition;
  uncompressedMode?: boolean;
  skipDiskRefresh?: boolean;
  buildAudience?: BuildAudience;
  insertPiiPlaceholders?: boolean;
  redactionStyle?: RedactionStyle;
  piiMaskPhrases?: string[];
  webDocProxyUrl?: string;
  projectTemplate?: ProjectConfigExport | null;
  projectTitle?: string;
  locale?: AppLocale;
  signal?: AbortSignal;
  onStatus?: (msg: string) => void;
  onProgress?: (update: CompileProgressUpdate) => void;
}): Promise<CompilationResult> {
  const {
    sections,
    targetWidth,
    jpegQuality,
    pageNumberPos,
    uncompressedMode = false,
    skipDiskRefresh = false,
    buildAudience = 'official',
    insertPiiPlaceholders = true,
    redactionStyle = DEFAULT_REDACTION_STYLE,
    piiMaskPhrases,
    webDocProxyUrl,
    projectTemplate = null,
    projectTitle,
    locale = 'ru',
    signal,
    onStatus,
    onProgress,
  } = params;
  const resolvedRedactionStyle = normalizeRedactionStyle(redactionStyle);
  const isEn = locale === 'en';

  throwIfAborted(signal);
  const activeSections = sections.filter((s) => isSectionCompilable(s));
  if (activeSections.length === 0) {
    throw new Error(
      isEn
        ? 'No enabled sections or items to compile. Enable at least one section/item or add documents.'
        : 'Нет включённых разделов или элементов для компиляции. Включите хотя бы один раздел/элемент или добавьте материалы.',
    );
  }

  const sectionWeights = activeSections.map((sec) => estimateSectionWorkUnits(sec, buildAudience));
  const totalWorkUnits = Math.max(
    1,
    sectionWeights.reduce((acc, w) => acc + w, 0),
  );
  let completedWorkUnits = 0;
  const emitSectionProgress = (extraUnits = 0, isFinalizing = false) => {
    if (!onProgress) return;
    const rawRatio = Math.min(1, Math.max(0, (completedWorkUnits + extraUnits) / totalWorkUnits));
    const fraction = isFinalizing ? 0.96 : 0.04 + rawRatio * 0.9;
    onProgress({
      fraction,
      completedUnits: Math.min(totalWorkUnits, Math.round(completedWorkUnits + extraUnits)),
      totalUnits: Math.round(totalWorkUnits),
      isFinalizing,
    });
  };

  onProgress?.({
    fraction: 0.01,
    completedUnits: 0,
    totalUnits: Math.round(totalWorkUnits),
  });

  const sectionsToRefresh = activeSections.filter(
    (s) => !isChapterDivider(s) && !isSectionHiddenByAudience(s, buildAudience),
  );

  if (!skipDiskRefresh && sectionsToRefresh.length > 0) {
    onStatus?.(
      isEn
        ? 'Refreshing local files and fetching web documents...'
        : 'Перечитывание локальных файлов и загрузка веб-документов...',
    );
    await yieldToMain(signal);
    await refreshAllFilesFromDisk(sectionsToRefresh, onStatus, locale, webDocProxyUrl);
  }
  emitSectionProgress(0);

  const previews: PreviewItem[] = [];
  const mergedDoc = await PDFDocument.create();
  const sectionEstimates: RawSectionByteEstimate[] = [];
  const sectionSpans: SectionOutlineSpan[] = [];
  const sectionStartPageById = new Map<number, number>();
  const pendingChapterTocs: Array<{
    dividerPageIndex: number;
    tocLinkRects: ChapterTocLinkRect[];
    childSectionIds: number[];
  }> = [];
  let redactedPiiSectionsCount = 0;
  let redactedPagesCount = 0;

  // Build effective list of sections that actually render into the PDF (for chapter TOC accuracy)
  const renderableSections = activeSections.filter((s) => {
    if (!isSectionHiddenByAudience(s, buildAudience)) return true;
    return insertPiiPlaceholders;
  });

  if (renderableSections.length === 0) {
    throw new Error(
      isEn
        ? 'All enabled sections are marked as PII and hidden in Public (No-PII) mode. Enable "Insert redaction notice page", add non-PII sections, or switch to Official (Full) mode.'
        : 'Все включённые разделы помечены как содержащие ПДн и скрыты в публичной сборке. Включите «Лист-заглушку», добавьте разделы без ПДн или переключитесь на «Официальную сборку».',
    );
  }

  for (let i = 0; i < activeSections.length; i++) {
    await yieldToMain(signal);
    const sec = activeSections[i];
    const isHiddenPii = isSectionHiddenByAudience(sec, buildAudience);

    if (isHiddenPii) {
      redactedPiiSectionsCount += 1;
      if (!insertPiiPlaceholders) {
        continue;
      }
      const secStartPageIndex = mergedDoc.getPageCount();
      onStatus?.(
        isEn
          ? `Inserting PII redaction notice for "${sec.title}"...`
          : `Вставка листа-заглушки (без ПДн) для «${sec.title}»...`,
      );
      const est = await appendPiiPlaceholderPageToPdfDoc(mergedDoc, sec, locale);
      const pagesAdded = mergedDoc.getPageCount() - secStartPageIndex;
      if (pagesAdded > 0) {
        sectionStartPageById.set(sec.id, secStartPageIndex);
        sectionSpans.push({
          sectionId: sec.id,
          isChapter: false,
          title: isEn ? `[PII redacted] ${sec.title}` : `[ПДн скрыты] ${sec.title}`,
          startPageIndex: secStartPageIndex,
          pageCount: pagesAdded,
          sources: [],
        });
      }
      sectionEstimates.push({
        sectionId: sec.id,
        rasterBytes: est.rasterBytes,
        vectorBytes: est.vectorBytes,
      });
      completedWorkUnits += sectionWeights[i];
      emitSectionProgress(0);
      continue;
    }

    const secStartPageIndex = mergedDoc.getPageCount();
    onStatus?.(
      isEn
        ? `${uncompressedMode ? 'Building uncompressed' : 'Compiling'}: section ${i + 1} of ${activeSections.length} (${sec.title})...`
        : `${uncompressedMode ? 'Сборка без сжатия' : 'Компиляция'}: раздел ${i + 1} из ${activeSections.length} (${sec.title})...`,
    );

    if (isChapterDivider(sec)) {
      const renderIdx = renderableSections.findIndex((candidate) => candidate.id === sec.id);
      const childTitles =
        renderIdx >= 0 ? getChapterChildTitles(renderableSections, renderIdx, locale) : [];
      const childSectionIds: number[] = [];
      if (renderIdx >= 0) {
        for (let j = renderIdx + 1; j < renderableSections.length; j++) {
          if (isChapterDivider(renderableSections[j])) break;
          childSectionIds.push(renderableSections[j].id);
        }
      }
      const est = await appendChapterDividerToPdfDoc(mergedDoc, sec, childTitles, locale);
      const pagesAdded = mergedDoc.getPageCount() - secStartPageIndex;
      if (pagesAdded > 0) {
        sectionStartPageById.set(sec.id, secStartPageIndex);
        sectionSpans.push({
          sectionId: sec.id,
          isChapter: true,
          title: sec.title,
          startPageIndex: secStartPageIndex,
          pageCount: pagesAdded,
          sources: [],
        });
        if (est.tocLinkRects.length > 0 && childSectionIds.length > 0) {
          pendingChapterTocs.push({
            dividerPageIndex: est.pageIndex,
            tocLinkRects: est.tocLinkRects,
            childSectionIds,
          });
        }
      }
      sectionEstimates.push({
        sectionId: sec.id,
        rasterBytes: est.rasterBytes,
        vectorBytes: est.vectorBytes,
      });
      completedWorkUnits += sectionWeights[i];
      emitSectionProgress(0);
    } else {
      let preparedSourceUnits = 0;
      for (const src of sec.sources) {
        if (!isSourceCompilable(src)) continue;
        await ensureSourcePrepared(
          src,
          uncompressedMode ? 2200 : targetWidth,
          uncompressedMode,
          sec.pageOrientation || 'auto',
          signal,
          locale,
          webDocProxyUrl,
          buildAudience,
          piiMaskPhrases,
        );
        preparedSourceUnits += estimateSourceWorkUnits(src, buildAudience) * 0.55;
        emitSectionProgress(Math.min(sectionWeights[i] * 0.75, preparedSourceUnits));
        await yieldToMain(signal);
      }
      const est = await appendSectionToPdfDoc(
        mergedDoc,
        sec,
        uncompressedMode ? 0.98 : jpegQuality,
        previews,
        uncompressedMode,
        uncompressedMode ? 2200 : targetWidth,
        signal,
        locale,
        buildAudience,
        resolvedRedactionStyle,
        piiMaskPhrases,
      );
      redactedPagesCount += est.redactedPagesCount;
      const pagesAdded = mergedDoc.getPageCount() - secStartPageIndex;
      if (pagesAdded > 0) {
        sectionStartPageById.set(sec.id, secStartPageIndex);
        sectionSpans.push({
          sectionId: sec.id,
          isChapter: false,
          title: sec.title,
          startPageIndex: secStartPageIndex,
          pageCount: pagesAdded,
          sources: est.sourceSpans,
          isMainAppeal: classifySectionVisualCategory(sec, activeSections, i) === 'main_appeal',
        });
      }
      sectionEstimates.push({
        sectionId: sec.id,
        rasterBytes: est.rasterBytes,
        vectorBytes: est.vectorBytes,
      });
      completedWorkUnits += sectionWeights[i];
      emitSectionProgress(0);
    }
  }

  await yieldToMain(signal);
  const totalPages = mergedDoc.getPageCount();
  await applyPageNumbering(mergedDoc, pageNumberPos);

  // Wire clickable internal /GoTo links on chapter divider TOC rows
  for (const chapterToc of pendingChapterTocs) {
    if (chapterToc.dividerPageIndex < 0 || chapterToc.dividerPageIndex >= totalPages) continue;
    const dividerPage = mergedDoc.getPage(chapterToc.dividerPageIndex);
    for (const entry of chapterToc.tocLinkRects) {
      const targetSecId = chapterToc.childSectionIds[entry.childIndex];
      const targetPageIndex =
        targetSecId !== undefined ? sectionStartPageById.get(targetSecId) : undefined;
      if (targetPageIndex !== undefined) {
        addInternalPageLinkAnnotation(mergedDoc, dividerPage, entry.rect, targetPageIndex);
      }
    }
  }

  // Always embed 3-level PDF Outlines (Chapters -> Sections -> Collapsed composite sources)
  // and privacy-safe /Title + /Lang catalog metadata (~1-3 KB overhead).
  const outlineTree = buildPackageOutlineTree(sectionSpans, locale);
  applyPdfOutlines(mergedDoc, outlineTree, { openPanelIfMultiple: true });
  const rawDocTitle = projectTitle || projectTemplate?.projectTitle;
  const effectiveDocTitle =
    buildAudience === 'public_no_pii' && rawDocTitle
      ? `${rawDocTitle} (${isEn ? 'Public · No PII' : 'Публичная · без ПДн'})`
      : rawDocTitle;
  applyPdfDocumentMetadata(mergedDoc, {
    title: effectiveDocTitle,
    locale,
  });

  let hasEmbeddedTemplate = false;
  if (projectTemplate) {
    const safeTemplate =
      buildAudience === 'public_no_pii'
        ? sanitizeProjectTemplateForPublicPdf(projectTemplate, locale)
        : projectTemplate;
    embedProjectTemplateInPdf(mergedDoc, safeTemplate);
    hasEmbeddedTemplate = true;
  }

  emitSectionProgress(0, true);
  await yieldToMain(signal);
  const pdfBytes = await mergedDoc.save({ useObjectStreams: true });
  const sha256Hex = await computeSha256Hex(pdfBytes);
  onProgress?.({
    fraction: 1,
    completedUnits: Math.round(totalWorkUnits),
    totalUnits: Math.round(totalWorkUnits),
    isFinalizing: true,
  });
  const reconciled = reconcileSectionSizes(pdfBytes.byteLength, sectionEstimates);

  return {
    pdfBytes,
    sha256Hex,
    totalPages,
    totalKB: reconciled.totalKB,
    vectorKB: reconciled.vectorKB,
    rasterKB: reconciled.rasterKB,
    previews,
    sectionSizes: reconciled.sectionSizes,
    hasEmbeddedTemplate,
    isUncompressed: Boolean(uncompressedMode),
    buildAudience,
    redactedPiiSectionsCount,
    redactedPagesCount,
  };
}

interface RawVolumeChunk {
  pdfBytes: Uint8Array;
  totalPages: number;
  sectionTitles: string[];
  partNote?: string;
}

/**
 * Splits a single compiled PDF whose byte size still exceeds targetLimitKB along exact page
 * boundaries using binary search over PDFDocument.copyPages() so every output chunk fits
 * under maxBytes (unless an individual atomic page by itself exceeds maxBytes).
 */
async function splitPdfBytesByLimit(
  sourceBytes: Uint8Array,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<Array<{ pdfBytes: Uint8Array; startPage: number; endPage: number; totalPages: number }>> {
  const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = srcDoc.getPageCount();
  if (total <= 1 || sourceBytes.byteLength <= maxBytes) {
    return [{ pdfBytes: sourceBytes, startPage: 1, endPage: total, totalPages: total }];
  }

  const buildSlice = async (startIdx: number, endIdxExclusive: number): Promise<Uint8Array> => {
    throwIfAborted(signal);
    const outDoc = await PDFDocument.create();
    const indices: number[] = [];
    for (let i = startIdx; i < endIdxExclusive; i++) indices.push(i);
    const copied = await outDoc.copyPages(srcDoc, indices);
    for (const pg of copied) outDoc.addPage(pg);
    return outDoc.save({ useObjectStreams: true });
  };

  const chunks: Array<{ pdfBytes: Uint8Array; startPage: number; endPage: number; totalPages: number }> = [];
  let cursor = 0;

  while (cursor < total) {
    await yieldToMain(signal);
    const remaining = total - cursor;
    // Try remaining pages directly first
    const fullRemainingBytes = await buildSlice(cursor, total);
    if (fullRemainingBytes.byteLength <= maxBytes || remaining === 1) {
      chunks.push({
        pdfBytes: fullRemainingBytes,
        startPage: cursor + 1,
        endPage: total,
        totalPages: remaining,
      });
      break;
    }

    // Binary search for the largest page count [1..remaining-1] that fits under maxBytes
    let lo = 1;
    let hi = remaining - 1;
    let bestCount = 1;
    let bestBytes: Uint8Array | null = null;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const candidateBytes = await buildSlice(cursor, cursor + mid);
      if (candidateBytes.byteLength <= maxBytes) {
        bestCount = mid;
        bestBytes = candidateBytes;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (!bestBytes) {
      // Even 1 atomic page exceeds maxBytes — emit it standalone so no content is lost
      bestCount = 1;
      bestBytes = await buildSlice(cursor, cursor + 1);
    }

    chunks.push({
      pdfBytes: bestBytes,
      startPage: cursor + 1,
      endPage: cursor + bestCount,
      totalPages: bestCount,
    });
    cursor += bestCount;
  }

  return chunks;
}

/**
 * Compiles an oversized dossier into sequential multi-volume PDFs (Volume 1 of N, Volume 2 of N, ...)
 * respecting section boundaries first and falling back to exact page-range splitting if a single
 * section still exceeds targetLimitKB. Stamps every volume with localized volume/page footers,
 * embeds the invisible project template in Volume 1 (when enabled), and produces a combined SHA-256 inventory.
 */
export async function compileMultiVolumePackage(params: {
  sections: SectionItem[];
  targetLimitKB: number;
  targetWidth: number;
  jpegQuality: number;
  pageNumberPos: PageNumberPosition;
  uncompressedMode?: boolean;
  skipDiskRefresh?: boolean;
  buildAudience?: BuildAudience;
  insertPiiPlaceholders?: boolean;
  redactionStyle?: RedactionStyle;
  piiMaskPhrases?: string[];
  webDocProxyUrl?: string;
  projectTemplate?: ProjectConfigExport | null;
  projectTitle: string;
  measuredSectionSizes?: Record<number, number>;
  locale?: AppLocale;
  signal?: AbortSignal;
  onStatus?: (msg: string) => void;
  onProgress?: (update: CompileProgressUpdate) => void;
}): Promise<MultiVolumeResult> {
  const {
    sections,
    targetLimitKB,
    targetWidth,
    jpegQuality,
    pageNumberPos,
    uncompressedMode = false,
    skipDiskRefresh = false,
    buildAudience = 'official',
    insertPiiPlaceholders = true,
    redactionStyle = DEFAULT_REDACTION_STYLE,
    piiMaskPhrases,
    webDocProxyUrl,
    projectTemplate = null,
    projectTitle,
    measuredSectionSizes,
    locale = 'ru',
    signal,
    onStatus,
    onProgress,
  } = params;
  const resolvedRedactionStyle = normalizeRedactionStyle(redactionStyle);

  const isEn = locale === 'en';
  const safeLimitKB = Math.max(150, Math.floor(targetLimitKB || 1945));
  const maxBytes = safeLimitKB * 1024;
  // Reserve headroom during page-level splitting so post-split Cyrillic footer + template embedding stays <= targetLimitKB
  const splitHeadroomKB = Math.min(48, Math.floor(safeLimitKB * 0.22));
  const splitTargetBytes = Math.max(100 * 1024, (safeLimitKB - splitHeadroomKB) * 1024);

  throwIfAborted(signal);
  const activeSections = sections.filter((s) => isSectionCompilable(s));
  if (activeSections.length === 0) {
    throw new Error(
      isEn
        ? 'No enabled sections or items to split into volumes.'
        : 'Нет включённых разделов для разбиения на тома.',
    );
  }

  // Refresh disk/web sources once upfront
  const sectionsToRefresh = activeSections.filter(
    (s) => !isChapterDivider(s) && !isSectionHiddenByAudience(s, buildAudience),
  );
  if (!skipDiskRefresh && sectionsToRefresh.length > 0) {
    onStatus?.(
      isEn
        ? 'Multi-volume split: refreshing source files...'
        : 'Разбиение на тома: перечитывание исходных файлов...',
    );
    await refreshAllFilesFromDisk(sectionsToRefresh, onStatus, locale, webDocProxyUrl);
  }

  // Obtain measured section KB sizes if we don't already have them from a recent build
  let effectiveSectionSizes = measuredSectionSizes;
  if (!effectiveSectionSizes || Object.keys(effectiveSectionSizes).length === 0) {
    onStatus?.(
      isEn
        ? 'Multi-volume split: measuring section sizes...'
        : 'Разбиение на тома: оценка объёма каждого раздела...',
    );
    const probe = await compilePackagePdf({
      sections,
      targetWidth,
      jpegQuality,
      pageNumberPos: 'none',
      uncompressedMode,
      skipDiskRefresh: true,
      buildAudience,
      insertPiiPlaceholders,
      redactionStyle: resolvedRedactionStyle,
      piiMaskPhrases,
      webDocProxyUrl,
      projectTemplate: null,
      projectTitle,
      locale,
      signal,
      onProgress: (u) =>
        onProgress?.({
          fraction: 0.04 + u.fraction * 0.24,
          completedUnits: u.completedUnits,
          totalUnits: u.totalUnits,
        }),
    });
    effectiveSectionSizes = probe.sectionSizes;
  }

  const plannedGroups = planVolumeSectionGroups({
    sections,
    sectionSizes: effectiveSectionSizes,
    targetLimitKB: safeLimitKB,
    buildAudience,
    insertPiiPlaceholders,
  });

  if (plannedGroups.length === 0) {
    throw new Error(
      isEn
        ? 'No renderable sections remain after audience filtering.'
        : 'После фильтрации ПДн не осталось разделов для сборки томов.',
    );
  }

  const rawChunks: RawVolumeChunk[] = [];
  let totalRedactedPii = 0;

  for (let gIdx = 0; gIdx < plannedGroups.length; gIdx++) {
    throwIfAborted(signal);
    const group = plannedGroups[gIdx];
    onStatus?.(
      isEn
        ? `Compiling volume group ${gIdx + 1} of ${plannedGroups.length}...`
        : `Компиляция группы тома ${gIdx + 1} из ${plannedGroups.length}...`,
    );

    const compiledGroup = await compilePackagePdf({
      sections: group.sections,
      targetWidth,
      jpegQuality,
      // Defer page-number + volume badge stamping until final total volume count is known
      pageNumberPos: 'none',
      uncompressedMode,
      skipDiskRefresh: true,
      buildAudience,
      insertPiiPlaceholders,
      redactionStyle: resolvedRedactionStyle,
      piiMaskPhrases,
      webDocProxyUrl,
      projectTemplate: null,
      projectTitle,
      locale,
      signal,
      onProgress: (u) => {
        const groupStart = 0.28 + (gIdx / Math.max(1, plannedGroups.length)) * 0.56;
        const groupSpan = 0.56 / Math.max(1, plannedGroups.length);
        onProgress?.({
          fraction: groupStart + u.fraction * groupSpan,
          completedUnits: gIdx + 1,
          totalUnits: plannedGroups.length,
        });
      },
    });
    totalRedactedPii += compiledGroup.redactedPiiSectionsCount ?? 0;

    const groupTitles = group.sections
      .filter((s) => !isChapterDivider(s) || group.sections.length === 1)
      .map((s) => s.title);

    if (
      !uncompressedMode &&
      compiledGroup.pdfBytes.byteLength > maxBytes &&
      compiledGroup.totalPages > 1
    ) {
      onStatus?.(
        isEn
          ? `Volume group ${gIdx + 1} (${compiledGroup.totalKB} KB) exceeds ${safeLimitKB} KB — splitting by page ranges...`
          : `Группа ${gIdx + 1} (${compiledGroup.totalKB} КБ) превышает ${safeLimitKB} КБ — постраничное деление...`,
      );
      const subChunks = await splitPdfBytesByLimit(
        compiledGroup.pdfBytes,
        splitTargetBytes,
        signal,
      );
      subChunks.forEach((sc, partIdx) => {
        const rangeSuffix =
          subChunks.length > 1
            ? isEn
              ? ` (pp. ${sc.startPage}–${sc.endPage}, part ${partIdx + 1}/${subChunks.length})`
              : ` (стр. ${sc.startPage}–${sc.endPage}, ч. ${partIdx + 1}/${subChunks.length})`
            : '';
        rawChunks.push({
          pdfBytes: sc.pdfBytes,
          totalPages: sc.totalPages,
          sectionTitles: groupTitles.map((t, i) => (i === 0 ? `${t}${rangeSuffix}` : t)),
        });
      });
    } else if (
      !uncompressedMode &&
      compiledGroup.pdfBytes.byteLength > splitTargetBytes &&
      compiledGroup.totalPages === 1
    ) {
      // Single-page raster/photo still exceeds portal limit: try up to 2 proportional downscale passes
      // so the individual volume also lands <= targetLimitKB whenever physically possible.
      let bestBytes = compiledGroup.pdfBytes;
      let curW = targetWidth;
      let curQ = jpegQuality;
      for (let attempt = 0; attempt < 2 && bestBytes.byteLength > splitTargetBytes; attempt++) {
        throwIfAborted(signal);
        const ratio = Math.sqrt((splitTargetBytes * 0.9) / Math.max(1, bestBytes.byteLength));
        const nextW = Math.max(480, Math.round((curW * Math.min(0.88, Math.max(0.45, ratio))) / 25) * 25);
        const nextQ = Math.max(0.24, Math.round(curQ * Math.min(0.88, Math.max(0.55, ratio)) * 100) / 100);
        if (nextW === curW && nextQ === curQ) break;
        curW = nextW;
        curQ = nextQ;
        onStatus?.(
          isEn
            ? `Volume group ${gIdx + 1} (1 page) exceeds ${safeLimitKB} KB — tightening raster (${curW}px, q=${curQ})...`
            : `Том ${gIdx + 1} (1 стр.) превышает ${safeLimitKB} КБ — дожимаем растр (${curW}px, q=${curQ})...`,
        );
        const retry = await compilePackagePdf({
          sections: group.sections,
          targetWidth: curW,
          jpegQuality: curQ,
          pageNumberPos: 'none',
          uncompressedMode: false,
          skipDiskRefresh: true,
          buildAudience,
          insertPiiPlaceholders,
          redactionStyle: resolvedRedactionStyle,
          piiMaskPhrases,
          webDocProxyUrl,
          projectTemplate: null,
          projectTitle,
          locale,
          signal,
        });
        if (retry.pdfBytes.byteLength < bestBytes.byteLength) {
          bestBytes = retry.pdfBytes;
        }
      }
      rawChunks.push({
        pdfBytes: bestBytes,
        totalPages: compiledGroup.totalPages,
        sectionTitles: groupTitles,
      });
    } else {
      rawChunks.push({
        pdfBytes: compiledGroup.pdfBytes,
        totalPages: compiledGroup.totalPages,
        sectionTitles: groupTitles,
      });
    }
  }

  // Final pass: stamp exact "Том X/N · [ p / total ]" footers, embed project template in Volume 1,
  // apply clean metadata titles, and compute exact SHA-256 digests.
  const totalVolumes = rawChunks.length;
  const finalVolumes: VolumeBuildItem[] = [];

  for (let idx = 0; idx < totalVolumes; idx++) {
    throwIfAborted(signal);
    const volNum = idx + 1;
    const chunk = rawChunks[idx];
    onStatus?.(
      isEn
        ? `Finalizing Volume ${volNum} of ${totalVolumes} (numbering & SHA-256)...`
        : `Финализация Тома ${volNum} из ${totalVolumes} (нумерация и SHA-256)...`,
    );
    onProgress?.({
      fraction: 0.86 + (idx / Math.max(1, totalVolumes)) * 0.12,
      completedUnits: volNum,
      totalUnits: totalVolumes,
      isFinalizing: true,
    });

    const volDoc = await PDFDocument.load(chunk.pdfBytes, { ignoreEncryption: true });
    const badge = formatVolumeFooterBadge(volNum, totalVolumes, locale);
    await applyPageNumbering(volDoc, pageNumberPos, badge);

    const volDocTitle = `${projectTitle || (isEn ? 'Appeal Project' : 'Проект обращения')} (${badge})`;
    applyPdfDocumentMetadata(volDoc, {
      title:
        buildAudience === 'public_no_pii'
          ? `${volDocTitle} · ${isEn ? 'Public · No PII' : 'Публичная · без ПДн'}`
          : volDocTitle,
      locale,
    });

    if (idx === 0 && projectTemplate) {
      const safeTemplate =
        buildAudience === 'public_no_pii'
          ? sanitizeProjectTemplateForPublicPdf(projectTemplate, locale)
          : projectTemplate;
      embedProjectTemplateInPdf(volDoc, safeTemplate);
    }

    const finalBytes = await volDoc.save({ useObjectStreams: true });
    const finalKB = Math.max(1, Math.round(finalBytes.byteLength / 1024));
    const sha256Hex = await computeSha256Hex(finalBytes);
    const fileName = buildVolumeFileName({
      projectTitle,
      volumeIndex: volNum,
      totalVolumes,
      locale,
      buildAudience,
      isUncompressed: Boolean(uncompressedMode),
    });

    finalVolumes.push({
      volumeIndex: volNum,
      totalVolumes,
      fileName,
      pdfBytes: finalBytes,
      sha256Hex,
      totalPages: volDoc.getPageCount(),
      totalKB: finalKB,
      sectionTitles: chunk.sectionTitles,
      exceedsLimit: !uncompressedMode && finalKB > safeLimitKB,
    });
  }

  const totalPages = finalVolumes.reduce((acc, v) => acc + v.totalPages, 0);
  const totalKB = finalVolumes.reduce((acc, v) => acc + v.totalKB, 0);
  const combinedSummaryText = buildMultiVolumeSummaryText({
    volumes: finalVolumes,
    sections,
    targetLimitKB: safeLimitKB,
    locale,
    buildAudience,
    redactedPiiSectionsCount: totalRedactedPii,
  });

  return {
    volumes: finalVolumes,
    targetLimitKB: safeLimitKB,
    totalPages,
    totalKB,
    buildAudience,
    redactedPiiSectionsCount: totalRedactedPii,
    isUncompressed: Boolean(uncompressedMode),
    combinedSummaryText,
  };
}

export interface StandaloneRedactedPdfResult {
  pdfBytes: Uint8Array<ArrayBuffer>;
  sha256Hex: string;
  totalPages: number;
  totalKB: number;
  redactedPagesCount: number;
  fileName: string;
}

/**
 * Compiles a single PDF or image source into a clean, standalone PDF with ALL supplied visual
 * redaction boxes permanently burned into raster pixels (destroying underlying text/images on
 * redacted pages while keeping unredacted PDF pages lossless vector).
 * Produces a neutral PDF with zero appeal banners and zero embedded APC1 project metadata,
 * making it safe for cloud mirrors or standalone filing.
 */
export async function compileStandaloneRedactedSourcePdf(params: {
  source: SourceItem;
  redactions?: RedactionRect[];
  redactionStyle?: RedactionStyle;
  maxWidthPx?: number;
  jpegQuality?: number;
  bwScan?: boolean;
  locale?: AppLocale;
  signal?: AbortSignal;
}): Promise<StandaloneRedactedPdfResult> {
  const {
    source,
    redactions,
    redactionStyle = DEFAULT_REDACTION_STYLE,
    maxWidthPx = 1800,
    jpegQuality = 0.88,
    bwScan,
    locale = 'ru',
    signal,
  } = params;
  const resolvedRedactionStyle = normalizeRedactionStyle(redactionStyle);
  const isEn = locale === 'en';
  const effectiveRedactions = redactions ?? source.redactions ?? [];
  const srcRot = normalizePageRotation(source.rotation);
  const useBw = typeof bwScan === 'boolean' ? bwScan : Boolean(source.bwScan);
  const outDoc = await PDFDocument.create();
  let redactedPagesCount = 0;

  if (source.fileType === 'pdf') {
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
          ? 'PDF bytes are unavailable — attach the original file from disk first.'
          : 'PDF-файл недоступен — сначала подключите оригинал с диска.',
      );
    }

    const srcPdf = await PDFDocument.load(rawBuf, { ignoreEncryption: true });
    const pdfDocProxy = await openPdfJsDocument(rawBuf).promise;
    const totalSrcPages = pdfDocProxy.numPages;

    type StandaloneStep =
      | {
          type: 'vector';
          pageNum: number;
          planIdx: number;
          targetDims: { width: number; height: number };
          totalRotCw: PageRotationDegrees;
        }
      | {
          type: 'raster';
          pageNum: number;
          rects: RedactionRect[];
        };

    const steps: StandaloneStep[] = [];
    const transferPlans: PdfPageTransferPlan[] = [];

    for (let p = 1; p <= totalSrcPages; p++) {
      const pageRects = getRedactionsForPage(effectiveRedactions, p);
      if (pageRects.length === 0) {
        const srcIdx = p - 1;
        const origPage = srcPdf.getPage(srcIdx);
        const origSize = origPage.getSize();
        const nativePageRot = normalizePageRotation(origPage.getRotation().angle);
        const totalRotCw = normalizePageRotation(nativePageRot + srcRot);
        const targetDims = applyRotationToDims(origSize, totalRotCw);
        const planIdx = transferPlans.length;
        transferPlans.push({
          srcPageIndex: srcIdx,
          kind: srcRot !== 0 ? 'embed' : 'copy',
        });
        steps.push({ type: 'vector', pageNum: p, planIdx, targetDims, totalRotCw });
      } else {
        steps.push({ type: 'raster', pageNum: p, rects: pageRects });
      }
    }

    const transferred =
      transferPlans.length > 0 ? await transferPdfPagesBatched(outDoc, srcPdf, transferPlans) : [];

    for (const step of steps) {
      await yieldToMain(signal);
      if (step.type === 'vector') {
        const item = transferred[step.planIdx];
        if (item.kind === 'embed') {
          const embPage = item.embeddedPage;
          const pW = step.targetDims.width;
          const pH = step.targetDims.height;
          const newPage = outDoc.addPage([pW, pH]);
          const place = computeRotatedEmbedPlacement(
            embPage.width,
            embPage.height,
            0,
            0,
            pW,
            pH,
            step.totalRotCw,
          );
          newPage.drawPage(embPage, {
            x: place.x,
            y: place.y,
            width: place.width,
            height: place.height,
            ...(place.pdfRotateDeg !== 0 ? { rotate: degrees(place.pdfRotateDeg) } : {}),
          });
        } else {
          outDoc.addPage(item.page);
        }
      } else {
        const page = await pdfDocProxy.getPage(step.pageNum);
        const origVp = page.getViewport({ scale: 1.0 });
        const rotVpDims = applyRotationToDims(
          { width: origVp.width, height: origVp.height },
          srcRot,
        );
        const floor = computeRedactedPageQualityFloor({
          targetWidth: maxWidthPx,
          jpegQuality,
          bw1BitMode: useBw,
          uncompressedMode: false,
          isDocumentPdf: true,
        });
        const renderWidth = Math.max(floor.renderWidth, Math.min(2400, maxWidthPx));
        const scale = renderWidth / Math.max(1, rotVpDims.width);
        const vp = page.getViewport({ scale });
        const rawCanvas = document.createElement('canvas');
        rawCanvas.width = Math.max(1, Math.floor(vp.width));
        rawCanvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = rawCanvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas: rawCanvas }).promise;
        const rotated = rotateCanvasClockwise(rawCanvas, srcRot);
        const burned = cloneCanvasWithRedactions(rotated, step.rects, {
          style: resolvedRedactionStyle,
          locale,
          bw1BitMode: useBw,
        });
        const encoded = await encodeCanvasForPdf(burned, floor.jpegQuality, useBw);
        if (!encoded) continue;

        const newPage = outDoc.addPage([rotVpDims.width, rotVpDims.height]);
        const drawRect = { x: 0, y: 0, width: rotVpDims.width, height: rotVpDims.height };
        if (encoded.kind === 'flate_1bit') {
          const bwRef = register1BitFlateImageXObject(
            outDoc,
            encoded.bytes,
            encoded.width,
            encoded.height,
          );
          drawImageXObjectOnPage(newPage, bwRef, drawRect);
        } else {
          const jpg = await outDoc.embedJpg(encoded.bytes);
          newPage.drawImage(jpg, drawRect);
        }

        const extractedItems = await extractPageTextItemsSafe(page, origVp, srcRot);
        const safeItems = filterTextItemsOutsideRedactions(extractedItems, step.rects);
        if (safeItems.length > 0) {
          const fonts = await getEmbeddedCyrillicFonts(outDoc);
          if (fonts) {
            drawInvisibleTextLayerOnPage({
              page: newPage,
              font: fonts.reg,
              items: safeItems,
              drawRect,
            });
          }
        }
        redactedPagesCount += 1;
      }
    }
  } else if (source.fileType === 'image') {
    if (!source.file) {
      throw new Error(
        isEn
          ? 'Image file is unavailable — attach the original file from disk first.'
          : 'Файл изображения недоступен — сначала подключите оригинал с диска.',
      );
    }
    const img = await loadImageFromFile(source.file);
    const visualRawW = srcRot === 90 || srcRot === 270 ? img.height : img.width;
    const capW = Math.max(1200, Math.min(2800, maxWidthPx));
    const scale = visualRawW > capW ? capW / visualRawW : 1;
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = Math.max(1, Math.floor(img.width * scale));
    rawCanvas.height = Math.max(1, Math.floor(img.height * scale));
    const ctx = rawCanvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
    ctx.drawImage(img, 0, 0, rawCanvas.width, rawCanvas.height);
    const rotated = rotateCanvasClockwise(rawCanvas, srcRot);
    const pageRects = getRedactionsForPage(effectiveRedactions, 1);
    const burned =
      pageRects.length > 0
        ? cloneCanvasWithRedactions(rotated, pageRects, {
            style: resolvedRedactionStyle,
            locale,
            bw1BitMode: useBw,
          })
        : rotated;
    if (pageRects.length > 0) redactedPagesCount += 1;

    const encoded = await encodeCanvasForPdf(burned, jpegQuality, useBw);
    if (!encoded) {
      throw new Error(
        isEn ? 'Failed to encode redacted image.' : 'Не удалось закодировать замазанное изображение.',
      );
    }
    const isLand = burned.width > burned.height * 1.02;
    const vp = isLand ? { ...A4_LANDSCAPE } : { ...A4_PORTRAIT };
    const newPage = outDoc.addPage([vp.width, vp.height]);
    const availW = vp.width - 20;
    const availH = vp.height - 20;
    const ratio = Math.min(availW / burned.width, availH / burned.height);
    const drawW = burned.width * ratio;
    const drawH = burned.height * ratio;
    const drawRect = {
      x: (vp.width - drawW) / 2,
      y: (vp.height - drawH) / 2,
      width: drawW,
      height: drawH,
    };
    if (encoded.kind === 'flate_1bit') {
      const bwRef = register1BitFlateImageXObject(
        outDoc,
        encoded.bytes,
        encoded.width,
        encoded.height,
      );
      drawImageXObjectOnPage(newPage, bwRef, drawRect);
    } else {
      const jpg = await outDoc.embedJpg(encoded.bytes);
      newPage.drawImage(jpg, drawRect);
    }
  } else {
    throw new Error(
      isEn
        ? 'Standalone redacted PDF export is supported for PDF and image files.'
        : 'Экспорт отдельного замазанного PDF поддерживается для PDF и изображений.',
    );
  }

  const fileName = formatRedactedStandaloneFileName(source.fileName, locale);
  applyPdfDocumentMetadata(outDoc, {
    title: fileName.replace(/\.pdf$/i, ''),
    locale,
  });

  const rawPdfBytes = await outDoc.save({ useObjectStreams: true });
  const pdfBytes = new Uint8Array(rawPdfBytes);
  const sha256Hex = await computeSha256Hex(pdfBytes);
  const totalKB = Math.max(1, Math.round(pdfBytes.byteLength / 1024));

  return {
    pdfBytes,
    sha256Hex,
    totalPages: outDoc.getPageCount(),
    totalKB,
    redactedPagesCount,
    fileName,
  };
}
