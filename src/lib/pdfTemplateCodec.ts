/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
} from 'pdf-lib';
import type { ProjectConfigExport } from '../types/compiler';
import type { AppLocale } from '../i18n/locale';

const TEMPLATE_INFO_KEY = 'AppealProjectTemplate';
const LEGACY_TEMPLATE_INFO_KEYS = [
  TEMPLATE_INFO_KEY,
  'AppealProject',
  'AppealCompilerProject',
  'ProjectTemplate',
  'Keywords',
  'Subject',
];
const TEMPLATE_PREFIX = 'APC1:';
const TEMPLATE_PREFIX_RE = /APC\d+:/;

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToUtf8(base64: string): string {
  const cleaned = base64.replace(/[\r\n\t ]+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function decodePdfStringLike(rawVal: unknown): string {
  if (rawVal instanceof PDFString || rawVal instanceof PDFHexString) {
    return rawVal.decodeText();
  }
  if (rawVal && typeof (rawVal as { asString?: () => string }).asString === 'function') {
    return (rawVal as { asString: () => string }).asString();
  }
  return '';
}

function looksLikeProjectJson(parsed: unknown): boolean {
  if (Array.isArray(parsed)) {
    return parsed.some(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        ('sourcesMeta' in item ||
          'cloudLinks' in item ||
          'headerMode' in item ||
          'printTitleInBanner' in item ||
          'title' in item),
    );
  }
  if (!parsed || typeof parsed !== 'object') return false;
  const obj = parsed as Record<string, unknown>;
  return (
    obj.format === 'appeal-pdf-compiler-project' ||
    Array.isArray(obj.sections) ||
    (obj.settings !== null && typeof obj.settings === 'object') ||
    (obj.project !== null && typeof obj.project === 'object')
  );
}

function tryDecodeTemplatePayload(rawField: string): string | null {
  const trimmed = rawField.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return null;

  // 1. Versioned prefix format: APC1:<base64> (or legacy APC0:/APC2:), tolerating line wraps / PDF escapes
  const prefixMatch = trimmed.match(TEMPLATE_PREFIX_RE);
  if (prefixMatch && prefixMatch.index !== undefined) {
    const afterPrefix = trimmed.slice(prefixMatch.index + prefixMatch[0].length);
    const unescaped = afterPrefix.replace(/\\\r?\n/g, '').replace(/\\([()\\])/g, '$1');
    const b64Match = unescaped.match(/^\s*([A-Za-z0-9+/=\r\n\t ]{16,})/);
    if (b64Match) {
      try {
        const jsonStr = base64ToUtf8(b64Match[1]);
        const parsed = JSON.parse(jsonStr.replace(/^\uFEFF/, ''));
        if (looksLikeProjectJson(parsed)) return jsonStr;
      } catch {
        // Continue to raw JSON / URI-encoded fallbacks
      }
    }
    // Plain JSON directly after APC prefix (e.g., APC1:{...})
    if (unescaped.trimStart().startsWith('{') || unescaped.trimStart().startsWith('[')) {
      try {
        const parsed = JSON.parse(unescaped.trim());
        if (looksLikeProjectJson(parsed)) return unescaped.trim();
      } catch {
        // Continue
      }
    }
  }

  // 2. Direct unprefixed JSON stored in legacy Info key
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (looksLikeProjectJson(parsed)) return trimmed;
    } catch {
      // Continue
    }
  }

  // 3. Direct unprefixed base64 JSON stored in legacy Info key
  if (/^[A-Za-z0-9+/=\r\n\t ]{24,}$/.test(trimmed)) {
    try {
      const jsonStr = base64ToUtf8(trimmed);
      const parsed = JSON.parse(jsonStr.replace(/^\uFEFF/, ''));
      if (looksLikeProjectJson(parsed)) return jsonStr;
    } catch {
      // Ignore
    }
  }

  return null;
}

/**
 * Embeds the serialized project structure invisibly into the PDF's standard Info dictionary
 * so any compiled PDF can later be opened as a project template (restoring sections,
 * cloud mirrors, Google Docs / Web URLs, inline texts, and local-file slots) without
 * altering visible pages or adding PDF file attachments.
 */
export function embedProjectTemplateInPdf(
  pdfDoc: PDFDocument,
  config: ProjectConfigExport,
): void {
  const jsonText = JSON.stringify(config);
  const encoded = `${TEMPLATE_PREFIX}${utf8ToBase64(jsonText)}`;
  const infoDict = pdfDoc.context.lookup(pdfDoc.context.trailerInfo.Info);

  // Ensure standard metadata fields exist so pdfDoc creates the Info dictionary
  pdfDoc.setCreator('Appeal PDF Compiler');
  pdfDoc.setProducer(`Appeal PDF Compiler (Embedded Project Template v${config.version || 6})`);
  if (config.projectTitle && config.projectTitle.trim()) {
    pdfDoc.setTitle(config.projectTitle.trim());
  }

  // Access the Info dictionary via pdf-lib's internal trailerInfo.Info reference
  const dict =
    infoDict && 'set' in infoDict
      ? (infoDict as { set: (k: PDFName, v: PDFString) => void })
      : (pdfDoc.context.lookup(pdfDoc.context.trailerInfo.Info) as
          | { set: (k: PDFName, v: PDFString) => void }
          | undefined);

  if (dict && typeof dict.set === 'function') {
    dict.set(PDFName.of(TEMPLATE_INFO_KEY), PDFString.of(encoded));
  }
}

/**
 * Extracts the invisible Appeal PDF Compiler project template from a PDF file.
 * Supports current (v5) and legacy (v1..v4) embedded templates across Info dictionary keys,
 * XMP metadata streams, and flattened/line-wrapped PDF streams.
 * Returns the raw JSON string ready for mergeImportedProjectConfig, or null if not found.
 */
export async function extractProjectTemplateFromPdf(
  pdfBytes: ArrayBuffer | Uint8Array,
): Promise<string | null> {
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);

  try {
    const pdfDoc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });

    // 1. Check standard & legacy Info dictionary keys
    const infoRef = pdfDoc.context.trailerInfo.Info;
    if (infoRef) {
      const infoObj = pdfDoc.context.lookup(infoRef);
      if (infoObj && 'lookup' in infoObj && typeof infoObj.lookup === 'function') {
        const lookup = (infoObj as { lookup: (k: PDFName) => unknown }).lookup.bind(infoObj);
        for (const key of LEGACY_TEMPLATE_INFO_KEYS) {
          const rawVal = lookup(PDFName.of(key));
          const decodedField = decodePdfStringLike(rawVal);
          if (!decodedField) continue;
          const jsonStr = tryDecodeTemplatePayload(decodedField);
          if (jsonStr) return jsonStr;
        }
      }
    }

    // 2. Check XMP Metadata stream in Catalog (/Metadata)
    try {
      const metadataObj = pdfDoc.catalog.lookup(PDFName.of('Metadata'));
      if (metadataObj instanceof PDFRawStream || metadataObj instanceof PDFStream) {
        const streamBytes =
          metadataObj instanceof PDFRawStream ? metadataObj.contents : metadataObj.getContents();
        const xmpText = new TextDecoder('utf-8', { fatal: false }).decode(streamBytes);
        const match = xmpText.match(TEMPLATE_PREFIX_RE);
        if (match && match.index !== undefined) {
          const jsonStr = tryDecodeTemplatePayload(xmpText.slice(match.index));
          if (jsonStr) return jsonStr;
        }
      }
    } catch {
      // Ignore unreadable XMP metadata
    }
  } catch {
    // Fall through to raw marker scan below
  }

  // 3. Fallback raw scan in case an external tool flattened or re-wrapped the Info dictionary
  try {
    const latin = new TextDecoder('latin1').decode(bytes);
    const markerMatch = latin.match(TEMPLATE_PREFIX_RE);
    if (markerMatch && markerMatch.index !== undefined) {
      const tail = latin.slice(markerMatch.index);
      const jsonStr = tryDecodeTemplatePayload(tail);
      if (jsonStr) return jsonStr;
    }
  } catch {
    return null;
  }

  return null;
}

const CLOUD_MIRROR_HOST_RE =
  /(?:disk\.yandex|yadi\.sk|drive\.google\.com|docs\.google\.com|cloud\.mail\.ru|dropbox\.com|github\.com|gitverse\.ru|mega\.nz|onedrive\.live\.com)/i;

function labelForRecoveredMirrorUrl(
  url: string,
  index: number,
  locale: AppLocale = 'ru',
): string {
  const isEn = locale === 'en';
  const low = url.toLowerCase();
  if (low.includes('disk.yandex') || low.includes('yadi.sk')) {
    return isEn ? 'Yandex Disk (from PDF)' : 'Яндекс.Диск (из PDF)';
  }
  if (low.includes('drive.google.com')) {
    return isEn ? 'Google Drive (from PDF)' : 'Google Диск (из PDF)';
  }
  if (low.includes('docs.google.com')) {
    return isEn ? 'Google Doc (from PDF)' : 'Google Документ (из PDF)';
  }
  if (low.includes('cloud.mail.ru')) {
    return isEn ? 'Mail.ru Cloud (from PDF)' : 'Облако Mail.ru (из PDF)';
  }
  if (low.includes('github.com')) {
    return isEn ? 'GitHub (from PDF)' : 'GitHub (из PDF)';
  }
  if (low.includes('gitverse.ru')) {
    return isEn ? 'GitVerse (from PDF)' : 'GitVerse (из PDF)';
  }
  return isEn ? `Cloud Mirror #${index + 1}` : `Облачное зеркало № ${index + 1}`;
}

function extractPageUriLinks(pdfDoc: PDFDocument, pageIndex: number): string[] {
  const page = pdfDoc.getPage(pageIndex);
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) return [];

  const urls: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < annots.size(); i++) {
    const annot = annots.lookupMaybe(i, PDFDict);
    if (!annot) continue;
    const action = annot.lookupMaybe(PDFName.of('A'), PDFDict);
    if (!action) continue;
    const rawUri = action.lookup(PDFName.of('URI'));
    const uri = decodePdfStringLike(rawUri).trim();
    if (uri && /^https?:\/\//i.test(uri) && !seen.has(uri.toLowerCase())) {
      seen.add(uri.toLowerCase());
      urls.push(uri);
    }
  }
  return urls;
}

function extractOutlineEntries(
  pdfDoc: PDFDocument,
): Array<{ title: string; pageNumber: number }> {
  const outlines = pdfDoc.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
  if (!outlines) return [];

  const pageRefMap = new Map<string, number>();
  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    pageRefMap.set(p.ref.toString(), idx + 1);
  });

  const entries: Array<{ title: string; pageNumber: number }> = [];
  const visited = new Set<string>();

  const resolveDestPageNumber = (item: PDFDict): number | null => {
    const dest = item.lookup(PDFName.of('Dest'));
    if (dest instanceof PDFArray && dest.size() > 0) {
      const first = dest.get(0);
      if (first instanceof PDFRef) {
        return pageRefMap.get(first.toString()) ?? null;
      }
    }
    const action = item.lookupMaybe(PDFName.of('A'), PDFDict);
    if (action) {
      const actionDest = action.lookup(PDFName.of('D'));
      if (actionDest instanceof PDFArray && actionDest.size() > 0) {
        const first = actionDest.get(0);
        if (first instanceof PDFRef) {
          return pageRefMap.get(first.toString()) ?? null;
        }
      }
    }
    return null;
  };

  let curRef = outlines.get(PDFName.of('First'));
  while (curRef instanceof PDFRef && entries.length < 200) {
    const key = curRef.toString();
    if (visited.has(key)) break;
    visited.add(key);

    const item = pdfDoc.context.lookupMaybe(curRef, PDFDict);
    if (!item) break;
    const title = decodePdfStringLike(item.lookup(PDFName.of('Title'))).trim();
    const pageNum = resolveDestPageNumber(item);
    if (title && pageNum !== null) {
      entries.push({ title, pageNumber: pageNum });
    }
    curRef = item.get(PDFName.of('Next'));
  }

  return entries;
}

function summarizeRangeOrientation(
  pages: ReturnType<PDFDocument['getPages']>,
  startPage: number,
  endPage: number,
): 'portrait' | 'landscape' | 'auto' {
  let hasLandscape = false;
  let hasPortrait = false;
  for (let p = startPage; p <= endPage; p++) {
    const page = pages[p - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    if (width > height * 1.02) hasLandscape = true;
    else hasPortrait = true;
  }
  if (hasLandscape && !hasPortrait) return 'landscape';
  if (hasPortrait && !hasLandscape) return 'portrait';
  return 'auto';
}

/**
 * Best-effort structural recovery for legacy PDFs compiled by older versions of Appeal Compiler
 * (e.g. v1/v2/v3 before invisible APC1 template embedding existed) or PDFs carrying bookmarks
 * and cloud-mirror URI link banners.
 * Returns a legacy-compatible JSON string + summary, or null for ordinary non-project PDFs.
 */
export async function extractLegacyStructureFromPdf(
  pdfBytes: ArrayBuffer | Uint8Array,
  fileName?: string,
  locale: AppLocale = 'ru',
): Promise<{
  rawJson: string;
  sectionsRecovered: number;
  cloudLinksRecovered: number;
  usedOutlines: boolean;
} | null> {
  const isEn = locale === 'en';
  const resolvedFileName = fileName || (isEn ? 'Legacy_Package.pdf' : 'Старый_пакет.pdf');
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);

  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
  } catch {
    return null;
  }

  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  if (totalPages === 0) return null;

  const creator = (pdfDoc.getCreator() || '').trim();
  const producer = (pdfDoc.getProducer() || '').trim();
  const docTitle = (pdfDoc.getTitle() || '').trim();
  const isAppealCompilerOrigin = /appeal\s*(pdf\s*)?compiler/i.test(`${creator} ${producer}`);

  const outlines = extractOutlineEntries(pdfDoc);
  const pageCloudLinks = new Map<number, string[]>();
  let totalCloudLinks = 0;

  for (let i = 0; i < totalPages; i++) {
    const links = extractPageUriLinks(pdfDoc, i).filter((u) => CLOUD_MIRROR_HOST_RE.test(u));
    if (links.length > 0) {
      pageCloudLinks.set(i + 1, links);
      totalCloudLinks += links.length;
    }
  }

  // Reject plain ordinary PDFs (scans, official replies) that have no compiler origin,
  // no bookmarks/outlines, and no cloud-mirror links so users aren't misled.
  if (!isAppealCompilerOrigin && outlines.length === 0 && totalCloudLinks === 0) {
    return null;
  }

  const createdAtDate = pdfDoc.getCreationDate();
  const modDate = pdfDoc.getModificationDate();
  const createdAtUnix =
    createdAtDate && !Number.isNaN(createdAtDate.getTime()) ? createdAtDate.getTime() : undefined;
  const savedAtUnix =
    modDate && !Number.isNaN(modDate.getTime()) ? modDate.getTime() : createdAtUnix;

  const recoveredSections: Array<Record<string, unknown>> = [];

  if (outlines.length > 0) {
    const sorted = [...outlines].sort((a, b) => a.pageNumber - b.pageNumber);
    for (let i = 0; i < sorted.length; i++) {
      const startPage = Math.max(1, Math.min(totalPages, sorted[i].pageNumber));
      const nextStart = i + 1 < sorted.length ? sorted[i + 1].pageNumber : totalPages + 1;
      const endPage = Math.max(startPage, Math.min(totalPages, nextStart - 1));
      const rangeStr = startPage === endPage ? `${startPage}` : `${startPage}-${endPage}`;

      const linksInSec: Array<{ label: string; url: string }> = [];
      const seenUrls = new Set<string>();
      for (let p = startPage; p <= endPage; p++) {
        for (const u of pageCloudLinks.get(p) || []) {
          if (!seenUrls.has(u.toLowerCase())) {
            seenUrls.add(u.toLowerCase());
            linksInSec.push({
              label: labelForRecoveredMirrorUrl(u, linksInSec.length, locale),
              url: u,
            });
          }
        }
      }

      const orient = summarizeRangeOrientation(pages, startPage, endPage);
      recoveredSections.push({
        title: sorted[i].title,
        pageOrientation: orient,
        printTitleInBanner: linksInSec.length > 0,
        headerMode: 'top_banner',
        showCloudPanel: linksInSec.length > 0,
        cloudLinks: linksInSec,
        sourcesMeta: [
          {
            kind: 'file',
            fileName: resolvedFileName,
            fileSizeBytes: bytes.byteLength,
            fileType: 'pdf',
            mode: 'vector',
            bwScan: false,
            pageRange: rangeStr,
            inlineHeading: '',
            inlineText: '',
          },
        ],
      });
    }
  } else if (pageCloudLinks.size > 0) {
    const anchorPages = Array.from(pageCloudLinks.keys()).sort((a, b) => a - b);
    // If pages exist before the first cloud-mirror banner, preserve them as section 1
    const segments: Array<{ startPage: number; endPage: number; links: string[] }> = [];
    if (anchorPages[0] > 1) {
      segments.push({ startPage: 1, endPage: anchorPages[0] - 1, links: [] });
    }
    for (let i = 0; i < anchorPages.length; i++) {
      const startPage = anchorPages[i];
      const endPage = i + 1 < anchorPages.length ? anchorPages[i + 1] - 1 : totalPages;
      segments.push({ startPage, endPage, links: pageCloudLinks.get(startPage) || [] });
    }

    segments.forEach((seg, idx) => {
      const rangeStr =
        seg.startPage === seg.endPage ? `${seg.startPage}` : `${seg.startPage}-${seg.endPage}`;
      const orient = summarizeRangeOrientation(pages, seg.startPage, seg.endPage);
      const secTitle =
        idx === 0 && docTitle
          ? docTitle
          : isEn
            ? `Section ${idx + 1} from PDF (pp. ${rangeStr})`
            : `Раздел ${idx + 1} из PDF (стр. ${rangeStr})`;
      recoveredSections.push({
        title: secTitle,
        pageOrientation: orient,
        printTitleInBanner: seg.links.length > 0,
        headerMode: 'top_banner',
        showCloudPanel: seg.links.length > 0,
        cloudLinks: seg.links.map((u, lIdx) => ({
          label: labelForRecoveredMirrorUrl(u, lIdx, locale),
          url: u,
        })),
        sourcesMeta: [
          {
            kind: 'file',
            fileName: resolvedFileName,
            fileSizeBytes: bytes.byteLength,
            fileType: 'pdf',
            mode: 'vector',
            bwScan: false,
            pageRange: rangeStr,
            inlineHeading: '',
            inlineText: '',
          },
        ],
      });
    });
  } else {
    const orient = summarizeRangeOrientation(pages, 1, totalPages);
    const baseTitle =
      docTitle ||
      resolvedFileName.replace(/\.pdf$/i, '') ||
      (isEn ? 'Recovered section from PDF' : 'Восстановленный раздел из PDF');
    recoveredSections.push({
      title: baseTitle,
      pageOrientation: orient,
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      sourcesMeta: [
        {
          kind: 'file',
          fileName: resolvedFileName,
          fileSizeBytes: bytes.byteLength,
          fileType: 'pdf',
          mode: 'vector',
          bwScan: false,
          pageRange: totalPages > 1 ? `1-${totalPages}` : '1',
          inlineHeading: '',
          inlineText: '',
        },
      ],
    });
  }

  const projectTitle =
    docTitle || resolvedFileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || undefined;

  const legacyPayload = {
    version: 2,
    locale,
    ...(projectTitle ? { projectTitle } : {}),
    ...(createdAtUnix ? { createdAtUnix } : {}),
    ...(savedAtUnix ? { savedAtUnix } : {}),
    sections: recoveredSections,
  };

  return {
    rawJson: JSON.stringify(legacyPayload),
    sectionsRecovered: recoveredSections.length,
    cloudLinksRecovered: totalCloudLinks,
    usedOutlines: outlines.length > 0,
  };
}

