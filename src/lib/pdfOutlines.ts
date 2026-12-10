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
  PDFNull,
  PDFNumber,
  PDFPage,
  PDFRef,
  PDFString,
} from 'pdf-lib';
import type { AppLocale } from '../i18n/locale';
import type { SourceItem } from '../types/compiler';

export interface PdfOutlineNode {
  title: string;
  /** 0-based page index in the target PDFDocument */
  pageIndex: number;
  /** Optional PDF user-space Y coordinate (from bottom of page) for `/XYZ null topY null` */
  topY?: number;
  /** Child outline nodes (e.g., sections under a chapter, sources in a composite section, or internal headings) */
  children?: PdfOutlineNode[];
  /** Whether children are initially expanded in viewers (default true; false for collapsed subtrees) */
  expanded?: boolean;
  /** Render outline title in bold (ISO 32000 /F bit 2 = 2), used for chapter dividers */
  bold?: boolean;
}

export interface ExtractedHeadingItem {
  /** Heading hierarchy level (1 = H1, 2 = H2, 3 = H3) */
  level: number;
  /** Visible heading text */
  title: string;
  /** 0-based page index in the target PDFDocument */
  pageIndex: number;
  /** Optional PDF user-space Y coordinate (from bottom of page) */
  topY?: number;
}

export interface PdfPagePlacement {
  /** 0-based page index in the compiled target PDFDocument */
  targetPageIndex: number;
  /** Vertical scale factor applied when embedding or rasterizing the source page (default 1) */
  scale?: number;
  /** Bottom Y offset in target page coordinates in points (default 0) */
  yOffset?: number;
  /** Height of the target page in points for clamping */
  targetHeight?: number;
}

export interface SourceOutlineSpan {
  title: string;
  startPageIndex: number;
  pageCount: number;
  /** Extracted internal headings or source PDF outlines mapped into target page coordinates */
  headings?: PdfOutlineNode[];
}

export interface SectionOutlineSpan {
  sectionId: number;
  isChapter: boolean;
  title: string;
  startPageIndex: number;
  pageCount: number;
  sources: SourceOutlineSpan[];
  /** Marks the primary appeal / main document section so its level-1 internal headings start expanded */
  isMainAppeal?: boolean;
}

const STRIP_EXTENSION_RE = /\.(pdf|docx?|jpe?g|png|webp|gif|bmp|html?|txt|md)$/i;
const JUNK_BOOKMARK_TITLE_RE =
  /^(?:(?:page|slide|sheet|p\.?|стр\.?|страница|слайд|лист)\s*\d+|\d+)$/i;

/**
 * Sanitizes a bookmark title (removes control chars/newlines, trims, caps extreme length).
 */
export function sanitizeOutlineTitle(raw: string, fallback = 'Untitled'): string {
  const cleaned = String(raw || '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.length > 180 ? `${cleaned.slice(0, 177).trimEnd()}...` : cleaned;
}

function normalizeOutlineTitleForCompare(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'„“”()[\].,:;!?—–-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isJunkOutlineTree(nodes: PdfOutlineNode[]): boolean {
  let count = 0;
  let allJunk = true;
  const walk = (list: PdfOutlineNode[]) => {
    for (const node of list) {
      count += 1;
      if (!JUNK_BOOKMARK_TITLE_RE.test(node.title.trim())) {
        allJunk = false;
      }
      if (node.children && node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return count === 0 || allJunk;
}

function setOutlineTreeExpanded(nodes: PdfOutlineNode[], expanded: boolean): PdfOutlineNode[] {
  return nodes.map((node) => ({
    ...node,
    expanded: node.children && node.children.length > 0 ? expanded : undefined,
    children:
      node.children && node.children.length > 0
        ? setOutlineTreeExpanded(node.children, false)
        : undefined,
  }));
}

/**
 * Deduplicates a leading internal heading when it repeats the parent section/source title on the
 * exact same starting page, promoting any nested subheadings up one level so structure is preserved.
 */
function dedupeLeadingHeadings(
  headings: PdfOutlineNode[] | undefined,
  parentTitle: string,
  parentStartPageIndex: number,
): PdfOutlineNode[] {
  if (!headings || headings.length === 0) return [];
  const normParent = normalizeOutlineTitleForCompare(parentTitle);
  if (!normParent) return headings;

  const first = headings[0];
  const normFirst = normalizeOutlineTitleForCompare(first.title);
  if (normFirst && normFirst === normParent && first.pageIndex === parentStartPageIndex) {
    return [...(first.children || []), ...headings.slice(1)];
  }
  return headings;
}

/**
 * Encodes any Unicode string (including Cyrillic, dashes, guillemets, and UTF-16 surrogate pairs)
 * as a PDF UTF-16BE hex string with BOM (`FEFF`), guaranteeing crisp rendering in Adobe Acrobat,
 * Chrome/Edge, Firefox, macOS Preview, and government DMS viewers.
 */
export function encodePdfUtf16BeHex(text: string): PDFHexString {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    hex += code.toString(16).toUpperCase().padStart(4, '0');
  }
  return PDFHexString.of(hex);
}

const LEADING_SORT_PREFIX_RE =
  /^(?:(?:\d{1,2}|0\d{2})_(?=\S)|(?:\d{1,2}|0\d{2})(?:\.\s+|\)\s*|\s+[-–—]\s+)(?=\S)|0\d{1,2}-(?=[A-Za-zА-Яа-яЁё«"(\[]))/;

/**
 * Produces a clean human-readable default bookmark title from a raw disk filename:
 * - Strips known document/image file extensions (`.pdf`, `.docx`, `.jpg`, etc.)
 * - Strips leading numeric sort-order prefixes (`01_`, `02_`, `001_`, `01. `, `01 - `, `1) `, `01-`)
 *   while preserving 4-digit years (`2026_...`), statute codes (`59-ФЗ_...`), and reg numbers (`27.1-18-3927`).
 * - Replaces underscores (`_`) with spaces and collapses repeated whitespace.
 * Never mutates the underlying filename or relativePath.
 */
export function humanizeFileNameForOutline(fileName: string): string {
  const raw = (fileName || '').trim();
  if (!raw) return '';
  const stripped = raw.replace(STRIP_EXTENSION_RE, '').trim();
  const base = stripped || raw;
  const withoutPrefix = base.replace(LEADING_SORT_PREFIX_RE, '').trim();
  const effective = withoutPrefix || base;
  const spaced = effective.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced || base;
}

/**
 * Produces a clean human-readable level-3 bookmark title for a source inside a composite section.
 * Honors an explicit user-edited `outlineTitle` verbatim; otherwise auto-cleans the filename via
 * `humanizeFileNameForOutline`.
 */
export function formatSourceOutlineTitle(
  src: Pick<SourceItem, 'kind' | 'fileName' | 'inlineHeading' | 'pageRange'> & {
    outlineTitle?: string;
  },
  indexInSection: number,
  locale: AppLocale = 'ru',
): string {
  const isEn = locale === 'en';
  let base = '';
  const customOutline = (src.outlineTitle || '').trim();
  if (customOutline) {
    base = customOutline;
  } else if (src.kind === 'inline_text') {
    base = (src.inlineHeading || '').trim();
    if (!base) {
      base = isEn ? `Text block ${indexInSection + 1}` : `Текстовый блок ${indexInSection + 1}`;
    }
  } else {
    base = humanizeFileNameForOutline(src.fileName);
    if (!base) {
      base = isEn ? `Document ${indexInSection + 1}` : `Документ ${indexInSection + 1}`;
    }
  }

  const range = (src.pageRange || '').trim();
  const suffix = range ? (isEn ? ` (pp. ${range})` : ` (стр. ${range})`) : '';
  return sanitizeOutlineTitle(`${base}${suffix}`, isEn ? 'Document' : 'Документ');
}

/**
 * Converts a flat sequence of extracted headings (from HTML, DOCX, or Markdown) into a nested
 * `PdfOutlineNode[]` hierarchy (H1 -> H2 -> H3), enforcing depth/node limits and filtering junk.
 */
export function buildNestedOutlineNodesFromHeadings(
  headings: ExtractedHeadingItem[],
  options?: { maxDepth?: number; maxNodes?: number },
): PdfOutlineNode[] {
  const maxDepth = Math.max(1, Math.min(4, options?.maxDepth ?? 3));
  const maxNodes = Math.max(1, options?.maxNodes ?? 100);

  const roots: PdfOutlineNode[] = [];
  const stack: Array<{ level: number; node: PdfOutlineNode }> = [];
  let added = 0;

  for (const h of headings) {
    if (added >= maxNodes) break;
    const title = sanitizeOutlineTitle(h.title, '');
    if (!title) continue;
    if (!Number.isFinite(h.pageIndex) || h.pageIndex < 0) continue;

    const level = Math.max(1, Math.min(maxDepth, Math.trunc(h.level || 1)));
    const node: PdfOutlineNode = {
      title,
      pageIndex: Math.trunc(h.pageIndex),
      ...(typeof h.topY === 'number' && Number.isFinite(h.topY) ? { topY: h.topY } : {}),
      expanded: false,
    };

    while (stack.length > 0 && stack[stack.length - 1].level >= level) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(node);
    } else {
      const parent = stack[stack.length - 1].node;
      if (!parent.children) parent.children = [];
      parent.children.push(node);
    }

    stack.push({ level, node });
    added += 1;
  }

  return isJunkOutlineTree(roots) ? [] : roots;
}

function decodePdfTextValue(obj: unknown): string {
  if (obj instanceof PDFHexString || obj instanceof PDFString || obj instanceof PDFName) {
    try {
      return obj.decodeText();
    } catch {
      return '';
    }
  }
  return '';
}

function collectNamedDestinations(srcPdf: PDFDocument): Map<string, PDFArray> {
  const result = new Map<string, PDFArray>();
  const context = srcPdf.context;

  const extractDestArray = (rawVal: unknown): PDFArray | null => {
    const resolved = rawVal instanceof PDFRef ? context.lookup(rawVal) : rawVal;
    if (resolved instanceof PDFArray) return resolved;
    if (resolved instanceof PDFDict) {
      const d = resolved.lookupMaybe(PDFName.of('D'), PDFArray);
      if (d) return d;
    }
    return null;
  };

  // 1. Legacy PDF 1.1 Catalog /Dests dictionary
  const legacyDests = srcPdf.catalog.lookupMaybe(PDFName.of('Dests'), PDFDict);
  if (legacyDests) {
    for (const [key, val] of legacyDests.entries()) {
      const name = decodePdfTextValue(key);
      if (!name) continue;
      const arr = extractDestArray(val);
      if (arr) result.set(name, arr);
    }
  }

  // 2. Modern PDF 1.2+ Catalog /Names /Dests Name Tree (used by Google Docs, Word, LibreOffice, Chrome)
  const namesDict = srcPdf.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const destsTree = namesDict?.lookupMaybe(PDFName.of('Dests'), PDFDict);
  if (destsTree) {
    const visited = new Set<string>();
    const walkNameTree = (node: PDFDict, depth: number) => {
      if (depth > 24) return;
      const namesArr = node.lookupMaybe(PDFName.of('Names'), PDFArray);
      if (namesArr) {
        for (let i = 0; i + 1 < namesArr.size(); i += 2) {
          const rawKey = namesArr.get(i);
          const resolvedKey = rawKey instanceof PDFRef ? context.lookup(rawKey) : rawKey;
          const keyStr = decodePdfTextValue(resolvedKey);
          if (!keyStr) continue;
          const arr = extractDestArray(namesArr.get(i + 1));
          if (arr) result.set(keyStr, arr);
        }
      }
      const kidsArr = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
      if (kidsArr) {
        for (let i = 0; i < kidsArr.size(); i++) {
          const kidRef = kidsArr.get(i);
          const key = kidRef instanceof PDFRef ? kidRef.toString() : `inline-${depth}-${i}`;
          if (visited.has(key)) continue;
          visited.add(key);
          const kidDict =
            kidRef instanceof PDFRef
              ? context.lookupMaybe(kidRef, PDFDict)
              : kidRef instanceof PDFDict
                ? kidRef
                : undefined;
          if (kidDict) walkNameTree(kidDict, depth + 1);
        }
      }
    };
    walkNameTree(destsTree, 0);
  }

  return result;
}

/**
 * Extracts internal `/Outlines` (bookmarks) from a source `PDFDocument` — supporting direct `/Dest`
 * arrays, `/A << /S /GoTo /D ... >>` actions, legacy `/Dests`, and Google Docs / Word Named
 * Destinations (`Catalog /Names /Dests` B-tree) — and remaps page indices & Y coordinates through
 * `pageMapping` (1-based source page number -> target placement).
 */
export function extractPdfSourceOutlines(
  srcPdf: PDFDocument,
  pageMapping: Map<number, PdfPagePlacement>,
  options?: { maxDepth?: number; maxNodes?: number },
): PdfOutlineNode[] {
  if (pageMapping.size === 0) return [];
  const outlinesRoot = srcPdf.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
  if (!outlinesRoot) return [];

  const firstRef = outlinesRoot.get(PDFName.of('First'));
  if (!firstRef) return [];

  const maxDepth = Math.max(1, Math.min(4, options?.maxDepth ?? 3));
  const maxNodes = Math.max(1, options?.maxNodes ?? 100);
  const context = srcPdf.context;
  const pages = srcPdf.getPages();
  const pageRefToNum = new Map<string, number>();
  pages.forEach((p, idx) => {
    pageRefToNum.set(p.ref.toString(), idx + 1);
  });

  const namedDests = collectNamedDestinations(srcPdf);

  const resolveDestArray = (item: PDFDict): PDFArray | null => {
    let destObj = item.get(PDFName.of('Dest'));
    if (!destObj) {
      const action = item.lookupMaybe(PDFName.of('A'), PDFDict);
      if (action) {
        const sObj = action.get(PDFName.of('S'));
        const resolvedS = sObj instanceof PDFRef ? context.lookup(sObj) : sObj;
        if (resolvedS === PDFName.of('GoTo')) {
          destObj = action.get(PDFName.of('D'));
        }
      }
    }
    if (!destObj) return null;

    const resolved = destObj instanceof PDFRef ? context.lookup(destObj) : destObj;
    if (resolved instanceof PDFArray) return resolved;
    if (resolved instanceof PDFDict) {
      const d = resolved.lookupMaybe(PDFName.of('D'), PDFArray);
      if (d) return d;
    }
    const destName = decodePdfTextValue(resolved);
    if (destName && namedDests.has(destName)) {
      return namedDests.get(destName)!;
    }
    return null;
  };

  const resolveMappedDestination = (
    item: PDFDict,
  ): { pageIndex: number; topY?: number } | null => {
    const destArr = resolveDestArray(item);
    if (!destArr || destArr.size() < 1) return null;

    const rawPage = destArr.get(0);
    let srcPageNum: number | undefined;
    if (rawPage instanceof PDFRef) {
      srcPageNum = pageRefToNum.get(rawPage.toString());
    } else if (rawPage instanceof PDFNumber) {
      const candidate = Math.trunc(rawPage.asNumber()) + 1;
      if (candidate >= 1 && candidate <= pages.length) {
        srcPageNum = candidate;
      }
    }
    if (!srcPageNum) return null;

    const placement = pageMapping.get(srcPageNum);
    if (!placement) return null;

    let srcTopY: number | undefined;
    if (destArr.size() >= 2) {
      const rawFit = destArr.get(1);
      const fitName = rawFit instanceof PDFRef ? context.lookup(rawFit) : rawFit;
      const readNum = (idx: number): number | undefined => {
        if (idx >= destArr.size()) return undefined;
        const raw = destArr.get(idx);
        const val = raw instanceof PDFRef ? context.lookup(raw) : raw;
        return val instanceof PDFNumber && Number.isFinite(val.asNumber())
          ? val.asNumber()
          : undefined;
      };

      if (fitName === PDFName.of('XYZ')) {
        srcTopY = readNum(3);
      } else if (fitName === PDFName.of('FitH') || fitName === PDFName.of('FitBH')) {
        srcTopY = readNum(2);
      } else if (fitName === PDFName.of('FitR')) {
        srcTopY = readNum(5);
      }
    }

    let targetTopY: number | undefined;
    if (typeof srcTopY === 'number' && Number.isFinite(srcTopY)) {
      const scale = placement.scale ?? 1;
      const yOffset = placement.yOffset ?? 0;
      const mapped = yOffset + srcTopY * scale;
      targetTopY =
        typeof placement.targetHeight === 'number'
          ? Math.max(0, Math.min(placement.targetHeight, mapped))
          : Math.max(0, mapped);
    }

    return {
      pageIndex: placement.targetPageIndex,
      ...(typeof targetTopY === 'number' ? { topY: targetTopY } : {}),
    };
  };

  const visited = new Set<string>();
  let nodesExtracted = 0;

  const walkSiblingChain = (startObj: unknown, depth: number): PdfOutlineNode[] => {
    const out: PdfOutlineNode[] = [];
    let currentObj: unknown = startObj;

    while (currentObj && nodesExtracted < maxNodes) {
      const key = currentObj instanceof PDFRef ? currentObj.toString() : '';
      if (key) {
        if (visited.has(key)) break;
        visited.add(key);
      }

      const dict =
        currentObj instanceof PDFRef
          ? context.lookupMaybe(currentObj, PDFDict)
          : currentObj instanceof PDFDict
            ? currentObj
            : undefined;
      if (!dict) break;

      const rawTitleObj = dict.get(PDFName.of('Title'));
      const resolvedTitleObj =
        rawTitleObj instanceof PDFRef ? context.lookup(rawTitleObj) : rawTitleObj;
      const title = sanitizeOutlineTitle(decodePdfTextValue(resolvedTitleObj), '');

      const mappedDest = resolveMappedDestination(dict);
      const willEmitWithOwnDest = Boolean(title && mappedDest);
      if (willEmitWithOwnDest) {
        nodesExtracted += 1;
      }

      const childFirst =
        depth < maxDepth && nodesExtracted < maxNodes ? dict.get(PDFName.of('First')) : undefined;
      const children = childFirst ? walkSiblingChain(childFirst, depth + 1) : [];

      const effectiveDest =
        mappedDest ||
        (children.length > 0
          ? { pageIndex: children[0].pageIndex, topY: children[0].topY }
          : null);

      if (title && effectiveDest) {
        if (!willEmitWithOwnDest) {
          if (nodesExtracted >= maxNodes) {
            out.push(...children);
            currentObj = dict.get(PDFName.of('Next'));
            continue;
          }
          nodesExtracted += 1;
        }
        out.push({
          title,
          pageIndex: effectiveDest.pageIndex,
          ...(typeof effectiveDest.topY === 'number' ? { topY: effectiveDest.topY } : {}),
          ...(children.length > 0 ? { children, expanded: false } : {}),
        });
      } else if (children.length > 0) {
        // If parent was untitled or excluded, still preserve valid children
        out.push(...children);
      }

      currentObj = dict.get(PDFName.of('Next'));
    }

    return out;
  };

  const extracted = walkSiblingChain(firstRef, 1);
  return isJunkOutlineTree(extracted) ? [] : extracted;
}

/**
 * Builds a multi-level PDF outline hierarchy from compiled section & source page spans:
 * - Level 1: Chapter dividers (expanded, bold) or top-level sections when no chapter precedes them
 * - Level 2: Document sections nested inside the active chapter
 * - Level 3+:
 *   - Single-source section: internal headings (Google Docs / PDF / DOCX / HTML / Markdown) nested
 *     directly under the section (expanded on the Main Appeal, collapsed on appendices)
 *   - Composite section (>= 2 sources): collapsed source nodes, each optionally containing its own
 *     internal headings (collapsed by default)
 */
export function buildPackageOutlineTree(
  spans: SectionOutlineSpan[],
  locale: AppLocale = 'ru',
): PdfOutlineNode[] {
  const isEn = locale === 'en';
  const roots: PdfOutlineNode[] = [];
  let activeChapter: PdfOutlineNode | null = null;

  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    if (span.pageCount <= 0 || span.startPageIndex < 0) continue;

    const fallbackTitle = isEn ? `Section ${i + 1}` : `Раздел ${i + 1}`;
    const title = sanitizeOutlineTitle(span.title, fallbackTitle);

    if (span.isChapter) {
      const chapterNode: PdfOutlineNode = {
        title,
        pageIndex: span.startPageIndex,
        children: [],
        expanded: true,
        bold: true,
      };
      roots.push(chapterNode);
      activeChapter = chapterNode;
      continue;
    }

    const renderedSources = span.sources.filter((s) => s.pageCount > 0 && s.startPageIndex >= 0);
    let secChildren: PdfOutlineNode[] = [];
    let secExpanded = false;

    if (renderedSources.length >= 2) {
      secChildren = renderedSources.map((s, sIdx) => {
        const srcTitle = sanitizeOutlineTitle(
          s.title,
          isEn ? `Document ${sIdx + 1}` : `Документ ${sIdx + 1}`,
        );
        const srcHeadings = dedupeLeadingHeadings(s.headings, srcTitle, s.startPageIndex);
        return {
          title: srcTitle,
          pageIndex: s.startPageIndex,
          ...(srcHeadings.length > 0
            ? { children: setOutlineTreeExpanded(srcHeadings, false), expanded: false }
            : {}),
        };
      });
      secExpanded = false;
    } else if (renderedSources.length === 1) {
      const single = renderedSources[0];
      const deduped = dedupeLeadingHeadings(single.headings, title, span.startPageIndex);
      if (deduped.length > 0) {
        secChildren = setOutlineTreeExpanded(deduped, false);
        secExpanded = Boolean(span.isMainAppeal);
      }
    }

    const secNode: PdfOutlineNode = {
      title,
      pageIndex: span.startPageIndex,
      ...(secChildren.length > 0 ? { children: secChildren, expanded: secExpanded } : {}),
    };

    if (activeChapter) {
      activeChapter.children!.push(secNode);
    } else {
      roots.push(secNode);
    }
  }

  return roots;
}

interface BuiltOutlineResult {
  ref: PDFRef;
  /** Number of items visible in the outline tree (this item + visible descendants if expanded) */
  visibleCount: number;
}

/**
 * Writes an ISO 32000-1 §12.3.3 `/Outlines` bookmark tree into a `PDFDocument`.
 * Uses UTF-16BE hex titles for universal Cyrillic/Unicode support and `/XYZ null topY null`
 * destinations so clicking a bookmark jumps cleanly while preserving the reader's zoom level.
 *
 * Returns the total number of outline items written.
 */
export function applyPdfOutlines(
  pdfDoc: PDFDocument,
  nodes: PdfOutlineNode[],
  options?: { openPanelIfMultiple?: boolean },
): number {
  const pages = pdfDoc.getPages();
  if (pages.length === 0 || nodes.length === 0) return 0;

  const filterValid = (list: PdfOutlineNode[]): PdfOutlineNode[] => {
    const out: PdfOutlineNode[] = [];
    for (const node of list) {
      const clampedIdx = Math.max(0, Math.min(pages.length - 1, Math.trunc(node.pageIndex)));
      const validChildren = node.children ? filterValid(node.children) : [];
      out.push({
        title: sanitizeOutlineTitle(node.title),
        pageIndex: clampedIdx,
        ...(typeof node.topY === 'number' && Number.isFinite(node.topY)
          ? { topY: node.topY }
          : {}),
        children: validChildren.length > 0 ? validChildren : undefined,
        expanded: node.expanded,
        bold: node.bold,
      });
    }
    return out;
  };

  const validRoots = filterValid(nodes);
  if (validRoots.length === 0) return 0;

  const context = pdfDoc.context;
  const outlinesRootRef = context.nextRef();
  let totalItemsWritten = 0;

  const buildLevel = (
    items: PdfOutlineNode[],
    parentRef: PDFRef,
  ): {
    firstRef: PDFRef;
    lastRef: PDFRef;
    visibleDescendants: number;
  } => {
    const refs = items.map(() => context.nextRef());
    let visibleDescendants = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const itemRef = refs[i];
      totalItemsWritten += 1;

      const targetPage = pages[item.pageIndex];
      const { height } = targetPage.getSize();
      const destY =
        typeof item.topY === 'number' && Number.isFinite(item.topY)
          ? Math.max(0, Math.min(Math.round(height), Math.round(item.topY)))
          : Math.round(height);
      const destArray = context.obj([
        targetPage.ref,
        PDFName.of('XYZ'),
        PDFNull,
        PDFNumber.of(destY),
        PDFNull,
      ]);

      const dict = PDFDict.withContext(context);
      dict.set(PDFName.of('Title'), encodePdfUtf16BeHex(item.title));
      dict.set(PDFName.of('Parent'), parentRef);
      dict.set(PDFName.of('Dest'), destArray);

      if (i > 0) {
        dict.set(PDFName.of('Prev'), refs[i - 1]);
      }
      if (i < items.length - 1) {
        dict.set(PDFName.of('Next'), refs[i + 1]);
      }
      if (item.bold) {
        // ISO 32000-1 Table 154: bit 1 = italic (1), bit 2 = bold (2)
        dict.set(PDFName.of('F'), PDFNumber.of(2));
      }

      const built: BuiltOutlineResult = { ref: itemRef, visibleCount: 1 };
      if (item.children && item.children.length > 0) {
        const sub = buildLevel(item.children, itemRef);
        dict.set(PDFName.of('First'), sub.firstRef);
        dict.set(PDFName.of('Last'), sub.lastRef);
        const isExpanded = item.expanded !== false;
        // ISO 32000-1 Table 153:
        // Open node: positive count of visible descendant items.
        // Closed node: negative count of descendants that would become visible if opened.
        dict.set(
          PDFName.of('Count'),
          PDFNumber.of(isExpanded ? sub.visibleDescendants : -sub.visibleDescendants),
        );
        if (isExpanded) {
          built.visibleCount += sub.visibleDescendants;
        }
      }

      context.assign(itemRef, dict);
      visibleDescendants += built.visibleCount;
    }

    return {
      firstRef: refs[0],
      lastRef: refs[refs.length - 1],
      visibleDescendants,
    };
  };

  const top = buildLevel(validRoots, outlinesRootRef);

  const outlinesDict = PDFDict.withContext(context);
  outlinesDict.set(PDFName.of('Type'), PDFName.of('Outlines'));
  outlinesDict.set(PDFName.of('First'), top.firstRef);
  outlinesDict.set(PDFName.of('Last'), top.lastRef);
  outlinesDict.set(PDFName.of('Count'), PDFNumber.of(top.visibleDescendants));
  context.assign(outlinesRootRef, outlinesDict);

  pdfDoc.catalog.set(PDFName.of('Outlines'), outlinesRootRef);

  // Open the bookmarks panel automatically when there are at least 2 visible entries
  if (options?.openPanelIfMultiple !== false && top.visibleDescendants >= 2) {
    pdfDoc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  }

  return totalItemsWritten;
}

/**
 * Adds a borderless clickable internal `/GoTo` link annotation on `sourcePage` pointing
 * to the top of `targetPageIndex` (preserving the reader's current zoom level).
 */
export function addInternalPageLinkAnnotation(
  pdfDoc: PDFDocument,
  sourcePage: PDFPage,
  rect: [number, number, number, number],
  targetPageIndex: number,
): boolean {
  const pages = pdfDoc.getPages();
  if (targetPageIndex < 0 || targetPageIndex >= pages.length) return false;
  const targetPage = pages[targetPageIndex];
  const { height } = targetPage.getSize();

  const annotRef = pdfDoc.context.register(
    pdfDoc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      Border: [0, 0, 0],
      Dest: [targetPage.ref, PDFName.of('XYZ'), PDFNull, PDFNumber.of(Math.round(height)), PDFNull],
    }),
  );

  const annotsKey = PDFName.of('Annots');
  const existingAnnots = sourcePage.node.lookupMaybe(annotsKey, PDFArray);
  if (existingAnnots) {
    existingAnnots.push(annotRef);
  } else {
    sourcePage.node.set(annotsKey, pdfDoc.context.obj([annotRef]));
  }
  return true;
}

/**
 * Writes clean, privacy-safe PDF catalog metadata (`/Title`, `/Lang`, `Creator`).
 * Intentionally omits `/Author` so personal identity is never leaked into public releases.
 */
export function applyPdfDocumentMetadata(
  pdfDoc: PDFDocument,
  params: { title?: string; locale?: AppLocale },
): void {
  const cleanTitle = (params.title || '').trim();
  if (cleanTitle) {
    pdfDoc.setTitle(cleanTitle);
  }
  pdfDoc.setCreator('Appeal PDF Compiler');
  pdfDoc.catalog.set(
    PDFName.of('Lang'),
    PDFString.of(params.locale === 'en' ? 'en-US' : 'ru-RU'),
  );
}
