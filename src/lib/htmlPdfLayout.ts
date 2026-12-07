/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

/**
 * Pure HTML orientation detector and structured block/table parser for vector PDF rendering.
 * Runs cleanly in both browser and Node.js (no DOMParser dependency) so it is fast and unit-testable.
 */

export type PdfRgbTuple = [number, number, number];

export interface HtmlInlineRun {
  text: string;
  /** Present only for clickable `<a href="http(s)://...">` inline runs */
  href?: string;
  /** True for `<strong>`, `<b>`, `font-weight: bold/600..900`, or CSS bold classes */
  isBold?: boolean;
  /** Optional inline RGB text color from `style="color: ..."` or CSS class */
  color?: PdfRgbTuple;
}

export interface WrappedInlineSegment {
  text: string;
  /** Horizontal offset in pt from line start */
  xOffset: number;
  /** Measured width in pt of this segment */
  width: number;
  /** Present only for clickable hyperlink segments */
  href?: string;
  /** True when this segment must render with the bold font face */
  isBold?: boolean;
  /** Optional inline RGB text color */
  color?: PdfRgbTuple;
}

export type WrappedInlineLine = WrappedInlineSegment[];

export interface HtmlTableCell {
  text: string;
  /** Ordered inline runs preserving exact hyperlink boundaries inside mixed text/multi-link cells */
  runs?: HtmlInlineRun[];
  isBold?: boolean;
  bgColor?: PdfRgbTuple;
  textColor?: PdfRgbTuple;
  links: string[];
  /** Number of columns spanned by this cell (default 1) */
  colSpan?: number;
  /** True for synthetic grid slots covered by a preceding cell with `colSpan > 1` */
  isMergedContinuation?: boolean;
}

export interface HtmlTableBlock {
  kind: 'table';
  headers: HtmlTableCell[][];
  rows: HtmlTableCell[][];
  colWeights: number[];
}

export type HtmlPdfBlock =
  | { kind: 'page_break' }
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | {
      kind: 'paragraph';
      text: string;
      runs?: HtmlInlineRun[];
      isBox?: boolean;
      isFootnote?: boolean;
      links: string[];
    }
  | { kind: 'list_item'; text: string; runs?: HtmlInlineRun[]; links: string[] }
  | { kind: 'image'; dataUrl: string; alt: string }
  | HtmlTableBlock
  | { kind: 'table_pair'; left: HtmlTableBlock; right: HtmlTableBlock };

export function isHtmlFileName(fileName: string, webResolvedKind?: string): boolean {
  return /\.html?$/i.test(String(fileName || '').trim()) || webResolvedKind === 'html';
}

function toMillimeters(value: number, unit: string): number {
  switch (unit.toLowerCase()) {
    case 'mm':
      return value;
    case 'cm':
      return value * 10;
    case 'in':
      return value * 25.4;
    case 'pt':
      return (value * 25.4) / 72;
    case 'px':
      return (value * 25.4) / 96;
    default:
      return value;
  }
}

/**
 * Detects whether an HTML document declares landscape or portrait print orientation.
 * Priority:
 * 1. Explicit CSS `@page { size: ... landscape | portrait }`
 * 2. Explicit CSS `@page { size: <width><unit> <height><unit> }` (width > height -> landscape)
 * 3. Wide printable container hint (e.g. `max-width: 297mm` / `width: 297mm`) combined with a wide table
 * 4. Default: `'portrait'`
 */
export function detectHtmlOrientation(html: string): 'portrait' | 'landscape' {
  const raw = String(html || '');
  if (!raw.trim()) return 'portrait';

  // Extract all <style> blocks; fall back to full string if raw CSS was passed
  const styleBlocks: string[] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let m: RegExpExecArray | null;
  while ((m = styleRe.exec(raw)) !== null) {
    styleBlocks.push(m[1]);
  }
  const cssCorpus = styleBlocks.length > 0 ? styleBlocks.join('\n') : raw;
  // Strip CSS comments so commented-out @page rules don't trigger false matches
  const cleanCss = cssCorpus.replace(/\/\*[\s\S]*?\*\//g, '');

  // 1. Inspect every @page { ... } block (last explicit rule wins per CSS cascade)
  let pageOrientation: 'portrait' | 'landscape' | null = null;
  const pageRuleRe = /@page\b[^{]*\{([\s\S]*?)\}/gi;
  while ((m = pageRuleRe.exec(cleanCss)) !== null) {
    const body = m[1];
    const sizeRe = /\bsize\s*:\s*([^;}\n]+)/gi;
    let sm: RegExpExecArray | null;
    while ((sm = sizeRe.exec(body)) !== null) {
      const sizeVal = sm[1].trim();
      if (/\blandscape\b/i.test(sizeVal)) {
        pageOrientation = 'landscape';
        continue;
      }
      if (/\bportrait\b/i.test(sizeVal)) {
        pageOrientation = 'portrait';
        continue;
      }
      const dims = sizeVal.match(
        /(\d+(?:\.\d+)?)\s*(mm|cm|in|pt|px)\s+(\d+(?:\.\d+)?)\s*(mm|cm|in|pt|px)/i,
      );
      if (dims) {
        const wMm = toMillimeters(parseFloat(dims[1]), dims[2]);
        const hMm = toMillimeters(parseFloat(dims[3]), dims[4]);
        if (Number.isFinite(wMm) && Number.isFinite(hMm) && wMm > 0 && hMm > 0) {
          pageOrientation = wMm > hMm * 1.02 ? 'landscape' : 'portrait';
        }
      }
    }
  }

  if (pageOrientation) return pageOrientation;

  // 2. Fallback heuristic: wide document container (>= 250mm / >= 960px) with a multi-column table
  const hasWideContainer =
    /\b(?:max-width|width)\s*:\s*(\d+(?:\.\d+)?)\s*(mm|cm|in|pt|px)/gi;
  let wideContainerFound = false;
  while ((m = hasWideContainer.exec(cleanCss)) !== null) {
    const mm = toMillimeters(parseFloat(m[1]), m[2]);
    if (mm >= 250 && mm <= 450) {
      wideContainerFound = true;
      break;
    }
  }
  if (wideContainerFound && /<table\b/i.test(raw)) {
    const firstRowMatch = raw.match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/i);
    if (firstRowMatch) {
      const cellMatches = firstRowMatch[1].match(/<(?:th|td)\b/gi);
      if (cellMatches && cellMatches.length >= 4) {
        return 'landscape';
      }
    }
  }

  return 'portrait';
}

export function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '...')
    .replace(/&bull;/gi, '•')
    .replace(/&numero;/gi, '№')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    });
}

function unwrapRedirectUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (
      (parsed.hostname === 'www.google.com' || parsed.hostname === 'google.com') &&
      parsed.pathname === '/url'
    ) {
      const target = parsed.searchParams.get('q') || parsed.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) {
        return target;
      }
    }
  } catch {
    // Keep original URL
  }
  return rawUrl;
}

function extractLinksFromHtmlFragment(fragment: string): string[] {
  const links: string[] = [];
  const seen = new Set<string>();
  const hrefRe = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRe.exec(fragment)) !== null) {
    const rawUrl = decodeHtmlEntities(m[1] || m[2] || m[3] || '').trim();
    const cleanUrl = unwrapRedirectUrl(rawUrl);
    if (/^https?:\/\//i.test(cleanUrl) && !seen.has(cleanUrl)) {
      seen.add(cleanUrl);
      links.push(cleanUrl);
    }
  }
  return links;
}

function cleanInlineSlicePreservingEdgeSpaces(fragment: string): string {
  const withBreaks = String(fragment || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(withBreaks)
    .replace(/[ \t\r]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

function cleanInlineFragmentToText(fragment: string): string {
  return cleanInlineSlicePreservingEdgeSpaces(fragment).trim();
}

function rgbTuplesEqual(a?: PdfRgbTuple, b?: PdfRgbTuple): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    Math.abs(a[0] - b[0]) < 1e-4 &&
    Math.abs(a[1] - b[1]) < 1e-4 &&
    Math.abs(a[2] - b[2]) < 1e-4
  );
}

/**
 * Parses an HTML inline fragment into ordered styled runs preserving exact boundaries for:
 * - `<a href="http(s)://...">` hyperlinks (only anchor text becomes clickable),
 * - `<strong>`, `<b>`, inline `font-weight: bold/600..900`, and CSS bold classes,
 * - inline `style="color: ..."` and CSS class text colors,
 * - `<br>` and block-closing line breaks (`</p>`, `</div>`, `</li>`).
 */
export function parseInlineRunsFromHtmlFragment(
  fragment: string,
  cssHints?: ParsedCssHints,
): HtmlInlineRun[] {
  const src = String(fragment || '');
  if (!src) return [];

  interface StyleFrame {
    tag: string;
    href?: string;
    isBold: boolean;
    color?: PdfRgbTuple;
  }

  const stack: StyleFrame[] = [];
  const rawRuns: HtmlInlineRun[] = [];

  const currentStyle = (): { href?: string; isBold: boolean; color?: PdfRgbTuple } => {
    let href: string | undefined;
    let isBold = false;
    let color: PdfRgbTuple | undefined;
    for (let i = 0; i < stack.length; i++) {
      const f = stack[i];
      if (f.href) href = f.href;
      if (f.isBold) isBold = true;
      if (f.color) color = f.color;
    }
    return { href, isBold, color };
  };

  const pushRaw = (text: string, style: { href?: string; isBold: boolean; color?: PdfRgbTuple }) => {
    if (!text) return;
    let normalized = text;
    const prev = rawRuns[rawRuns.length - 1];
    if (prev && prev.text.endsWith(' ') && normalized.startsWith(' ')) {
      normalized = normalized.slice(1);
    }
    if (prev && prev.text.endsWith('\n') && normalized.startsWith(' ')) {
      normalized = normalized.replace(/^ +/, '');
    }
    if (!normalized) return;

    if (
      prev &&
      prev.href === style.href &&
      Boolean(prev.isBold) === style.isBold &&
      rgbTuplesEqual(prev.color, style.color)
    ) {
      prev.text += normalized;
    } else {
      rawRuns.push({
        text: normalized,
        ...(style.href ? { href: style.href } : {}),
        ...(style.isBold ? { isBold: true } : {}),
        ...(style.color ? { color: style.color } : {}),
      });
    }
  };

  const pushTextChunk = (rawChunk: string) => {
    if (!rawChunk) return;
    const decoded = decodeHtmlEntities(rawChunk)
      .replace(/[ \t\r\n]+/g, ' ');
    if (!decoded) return;
    const style = currentStyle();
    if (style.href) {
      // Keep leading/trailing whitespace outside clickable anchor runs
      const leadSpace = decoded.match(/^( +)/)?.[1] || '';
      const trailSpace = decoded.match(/( +)$/)?.[1] || '';
      const coreText = decoded.slice(leadSpace.length, decoded.length - trailSpace.length);
      if (leadSpace) pushRaw(leadSpace, { isBold: style.isBold, color: style.color });
      if (coreText) pushRaw(coreText, style);
      if (trailSpace) pushRaw(trailSpace, { isBold: style.isBold, color: style.color });
    } else {
      pushRaw(decoded, style);
    }
  };

  const pushNewline = () => {
    const prev = rawRuns[rawRuns.length - 1];
    if (prev) {
      prev.text = prev.text.replace(/ +$/, '');
      if (prev.text.endsWith('\n\n')) return;
    }
    pushRaw('\n', { isBold: false });
  };

  const isInlineBoldTag = (tag: string, attrs: string): boolean => {
    if (tag === 'strong' || tag === 'b' || tag === 'th') return true;
    if (/\bfont-weight\s*:\s*(?:bold|[6-9]00)\b/i.test(attrs)) return true;
    const classes = readClassList(attrs);
    if (cssHints && classes.some((c) => cssHints.boldClasses.has(c))) return true;
    return classes.some((c) => c === 'bold' || c === 'font-bold' || c === 'code-cell');
  };

  const resolveInlineColor = (attrs: string): PdfRgbTuple | undefined => {
    const inline = extractInlineTextColor(attrs);
    if (inline) return inline;
    if (cssHints) {
      for (const cls of readClassList(attrs)) {
        const hit = cssHints.classTextColors.get(cls);
        if (hit) return hit;
      }
    }
    return undefined;
  };

  const VOID_TAGS = new Set(['br', 'img', 'hr', 'input', 'meta', 'link', 'col', 'wbr', 'area', 'base']);
  const tagRe = /<(\/)?([a-zA-Z0-9]+)\b([^>]*)>/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(src)) !== null) {
    if (m.index > lastIndex) {
      pushTextChunk(src.slice(lastIndex, m.index));
    }
    const isClose = Boolean(m[1]);
    const tag = m[2].toLowerCase();
    const attrs = m[3] || '';
    const isSelfClosing = /\/\s*$/.test(attrs) || VOID_TAGS.has(tag);

    if (tag === 'br') {
      pushNewline();
    } else if (isClose) {
      if (tag === 'p' || tag === 'div' || tag === 'li') {
        pushNewline();
      }
      // Pop nearest matching open tag from stack (tolerant of unclosed tags)
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          stack.splice(i, 1);
          break;
        }
      }
    } else if (!isSelfClosing) {
      let href: string | undefined;
      if (tag === 'a') {
        const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
        const rawHref = decodeHtmlEntities(
          hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || '',
        ).trim();
        const cleanHref = rawHref ? unwrapRedirectUrl(rawHref) : '';
        if (/^https?:\/\//i.test(cleanHref)) {
          href = cleanHref;
        }
      }
      stack.push({
        tag,
        href,
        isBold: isInlineBoldTag(tag, attrs),
        color: resolveInlineColor(attrs),
      });
    }

    lastIndex = tagRe.lastIndex;
  }

  if (lastIndex < src.length) {
    pushTextChunk(src.slice(lastIndex));
  }

  // Collapse excess newlines and trim outer leading/trailing whitespace
  for (const r of rawRuns) {
    r.text = r.text.replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n');
  }
  while (rawRuns.length > 0) {
    rawRuns[0].text = rawRuns[0].text.replace(/^[ \n]+/, '');
    if (!rawRuns[0].text) rawRuns.shift();
    else break;
  }
  while (rawRuns.length > 0) {
    const last = rawRuns[rawRuns.length - 1];
    last.text = last.text.replace(/[ \n]+$/, '');
    if (!last.text) rawRuns.pop();
    else break;
  }

  return rawRuns;
}

/**
 * Removes balanced HTML elements whose opening tag matches a predicate (e.g. `.toolbar` or `.no-print`).
 */
function stripBalancedElementsByClass(html: string, hiddenClasses: Set<string>): string {
  if (hiddenClasses.size === 0) return html;
  let result = '';
  let i = 0;
  const tagRe = /<(\/)?([a-zA-Z0-9]+)\b([^>]*)>/g;

  while (i < html.length) {
    tagRe.lastIndex = i;
    const match = tagRe.exec(html);
    if (!match) {
      result += html.slice(i);
      break;
    }

    const isClose = Boolean(match[1]);
    const tagName = match[2].toLowerCase();
    const attrs = match[3] || '';
    const isSelfClosing = /\/\s*$/.test(attrs);

    if (!isClose && !isSelfClosing) {
      const classMatch = attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const classList = (classMatch?.[1] || classMatch?.[2] || '')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      const shouldHide =
        classList.some((c) => hiddenClasses.has(c)) ||
        /\bdisplay\s*:\s*none\b/i.test(attrs) ||
        /\bhidden\b/i.test(attrs);

      if (shouldHide) {
        result += html.slice(i, match.index);
        // Skip forward until matching closing tag for tagName
        let depth = 1;
        let cursor = tagRe.lastIndex;
        const innerRe = new RegExp(`<(\\/)?${tagName}\\b([^>]*)>`, 'gi');
        while (depth > 0) {
          innerRe.lastIndex = cursor;
          const nextTag = innerRe.exec(html);
          if (!nextTag) {
            cursor = html.length;
            break;
          }
          const innerClose = Boolean(nextTag[1]);
          const innerSelf = /\/\s*$/.test(nextTag[2] || '');
          if (innerClose) depth--;
          else if (!innerSelf) depth++;
          cursor = innerRe.lastIndex;
        }
        i = cursor;
        continue;
      }
    }

    result += html.slice(i, tagRe.lastIndex);
    i = tagRe.lastIndex;
  }

  return result;
}

function extractMediaPrintBlocks(css: string): { printBlocks: string[]; unwrappedCss: string } {
  const printBlocks: string[] = [];
  let unwrapped = '';
  let i = 0;
  const mediaRe = /@media\b([^{]*)\{/gi;

  while (i < css.length) {
    mediaRe.lastIndex = i;
    const match = mediaRe.exec(css);
    if (!match) {
      unwrapped += css.slice(i);
      break;
    }

    const mediaCond = (match[1] || '').toLowerCase();
    // Find matching closing brace for this @media block
    let depth = 1;
    let cursor = mediaRe.lastIndex;
    while (cursor < css.length && depth > 0) {
      const ch = css[cursor++];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    const inner = css.slice(mediaRe.lastIndex, Math.max(mediaRe.lastIndex, cursor - 1));
    unwrapped += css.slice(i, match.index);
    if (mediaCond.includes('print')) {
      printBlocks.push(inner);
      unwrapped += `\n${inner}\n`;
    } else {
      unwrapped += css.slice(match.index, cursor);
    }
    i = cursor;
  }

  return { printBlocks, unwrappedCss: unwrapped };
}

function collectPrintHiddenClasses(html: string): Set<string> {
  const hidden = new Set<string>(['toolbar', 'no-print', 'noprint', 'print-hide', 'screen-only']);
  const styleBlocks: string[] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = styleRe.exec(html)) !== null) {
    styleBlocks.push(sm[1]);
  }
  const css = styleBlocks.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const { printBlocks } = extractMediaPrintBlocks(css);
  for (const block of printBlocks) {
    const hideRuleRe = /\.([a-zA-Z0-9_-]+)[^{]*\{[^}]*display\s*:\s*none/gi;
    let hm: RegExpExecArray | null;
    while ((hm = hideRuleRe.exec(block)) !== null) {
      hidden.add(hm[1].toLowerCase());
    }
  }
  return hidden;
}

/**
 * Parses hex (`#rgb`, `#rrggbb`) or `rgb(r, g, b)` CSS color strings into normalized `[0..1, 0..1, 0..1]` RGB tuples.
 */
export function parseCssColorToRgb(raw: string): PdfRgbTuple | null {
  const clean = String(raw || '')
    .replace(/!important/gi, '')
    .trim()
    .toLowerCase();
  const hex6 = clean.match(/^#([0-9a-f]{6})$/);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const hex3 = clean.match(/^#([0-9a-f]{3})$/);
  if (hex3) {
    const r = parseInt(hex3[1][0] + hex3[1][0], 16);
    const g = parseInt(hex3[1][1] + hex3[1][1], 16);
    const b = parseInt(hex3[1][2] + hex3[1][2], 16);
    return [r / 255, g / 255, b / 255];
  }
  const rgbMatch = clean.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [
      Math.min(255, parseInt(rgbMatch[1], 10)) / 255,
      Math.min(255, parseInt(rgbMatch[2], 10)) / 255,
      Math.min(255, parseInt(rgbMatch[3], 10)) / 255,
    ];
  }
  return null;
}

interface ParsedCssHints {
  classBgColors: Map<string, PdfRgbTuple>;
  classTextColors: Map<string, PdfRgbTuple>;
  boldClasses: Set<string>;
  pageBreakBeforeClasses: Set<string>;
  pageBreakAvoidClasses: Set<string>;
  flexGridClasses: Set<string>;
}

function collectCssHints(html: string): ParsedCssHints {
  const classBgColors = new Map<string, PdfRgbTuple>();
  const classTextColors = new Map<string, PdfRgbTuple>();
  const boldClasses = new Set<string>(['code-cell', 'font-bold', 'bold', 'total-row', 'section-row']);
  const pageBreakBeforeClasses = new Set<string>(['page-break', 'pagebreak']);
  const pageBreakAvoidClasses = new Set<string>(['first-page', 'no-break']);
  const flexGridClasses = new Set<string>(['tables-grid', 'two-col-tables', 'side-by-side']);

  const styleBlocks: string[] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = styleRe.exec(html)) !== null) {
    styleBlocks.push(sm[1]);
  }
  const css = styleBlocks.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const { unwrappedCss: flatCss } = extractMediaPrintBlocks(css);

  const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
  let rm: RegExpExecArray | null;
  while ((rm = ruleRe.exec(flatCss)) !== null) {
    const selectorList = rm[1].split(',');
    const decls = rm[2];

    const bgMatch = decls.match(/\bbackground(?:-color)?\s*:\s*([^;}\n]+)/i);
    const bgRgb = bgMatch ? parseCssColorToRgb(bgMatch[1].trim().split(/\s+/)[0]) : null;
    const fgMatch = decls.match(/(?:^|[;\s])color\s*:\s*([^;}\n]+)/i);
    const fgRgb = fgMatch ? parseCssColorToRgb(fgMatch[1].trim().split(/\s+/)[0]) : null;
    const isBoldDecl = /\bfont-weight\s*:\s*(?:bold|[6-9]00)\b/i.test(decls);
    const hasBreakBefore = /\b(?:page-)?break-before\s*:\s*(?:always|page)\b/i.test(decls);
    const hasBreakAvoid = /\b(?:page-)?break-before\s*:\s*(?:avoid|auto)\b/i.test(decls);
    const hasFlexOrGrid = /\bdisplay\s*:\s*(?:flex|grid)\b/i.test(decls);

    for (const rawSel of selectorList) {
      const sel = rawSel.trim();
      const classes = Array.from(sel.matchAll(/\.([a-zA-Z0-9_-]+)/g)).map((c) => c[1].toLowerCase());
      if (classes.length === 0) continue;

      if (hasBreakAvoid && classes.length >= 1) {
        // e.g. `.page-sheet.first-page { page-break-before: avoid; }` -> register modifier class `first-page`
        pageBreakAvoidClasses.add(classes[classes.length - 1]);
      } else if (hasBreakBefore) {
        pageBreakBeforeClasses.add(classes[classes.length - 1]);
      }

      if (hasFlexOrGrid) {
        flexGridClasses.add(classes[classes.length - 1]);
      }

      const targetClass = classes[classes.length - 1];
      if (bgRgb) {
        classBgColors.set(targetClass, bgRgb);
      }
      if (fgRgb) {
        classTextColors.set(targetClass, fgRgb);
      }
      if (isBoldDecl) {
        boldClasses.add(targetClass);
      }
    }
  }

  return {
    classBgColors,
    classTextColors,
    boldClasses,
    pageBreakBeforeClasses,
    pageBreakAvoidClasses,
    flexGridClasses,
  };
}

function readClassList(attrs: string): string[] {
  const m = attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return (m?.[1] || m?.[2] || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

function extractInlineBgColor(attrs: string): PdfRgbTuple | null {
  const styleMatch = attrs.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const styleVal = styleMatch?.[1] || styleMatch?.[2] || '';
  if (!styleVal) return null;
  const bgMatch = styleVal.match(/\bbackground(?:-color)?\s*:\s*([^;]+)/i);
  if (!bgMatch) return null;
  return parseCssColorToRgb(bgMatch[1].trim().split(/\s+/)[0]);
}

function extractInlineTextColor(attrs: string): PdfRgbTuple | null {
  const styleMatch = attrs.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const styleVal = styleMatch?.[1] || styleMatch?.[2] || '';
  if (!styleVal) return null;
  const fgMatch = styleVal.match(/(?:^|[;\s])color\s*:\s*([^;]+)/i);
  if (!fgMatch) return null;
  return parseCssColorToRgb(fgMatch[1].trim().split(/\s+/)[0]);
}

function extractExplicitWidthSpec(attrs: string): { value: number; unit: 'pct' | 'abs' } | null {
  const styleMatch = attrs.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const styleVal = styleMatch?.[1] || styleMatch?.[2] || '';
  if (styleVal) {
    const cssWidth = styleVal.match(/(?:^|[;\s])width\s*:\s*(\d+(?:\.\d+)?)\s*(%|px|mm|cm|pt|in)/i);
    if (cssWidth) {
      const val = parseFloat(cssWidth[1]);
      if (Number.isFinite(val) && val > 0) {
        const unit = cssWidth[2].toLowerCase();
        return {
          value: unit === '%' ? val : toMillimeters(val, unit),
          unit: unit === '%' ? 'pct' : 'abs',
        };
      }
    }
  }
  const attrWidth = attrs.match(/\bwidth\s*=\s*(?:"(\d+(?:\.\d+)?)(%|px)?"|'(\d+(?:\.\d+)?)(%|px)?'|(\d+(?:\.\d+)?)(%)?)/i);
  if (attrWidth) {
    const numStr = attrWidth[1] || attrWidth[3] || attrWidth[5] || '';
    const unitStr = (attrWidth[2] || attrWidth[4] || attrWidth[6] || '').toLowerCase();
    const val = parseFloat(numStr);
    if (Number.isFinite(val) && val > 0) {
      return { value: val, unit: unitStr === '%' ? 'pct' : 'abs' };
    }
  }
  return null;
}

function extractEmbeddedImagesFromFragment(
  fragment: string,
): Array<{ dataUrl: string; alt: string }> {
  const out: Array<{ dataUrl: string; alt: string }> = [];
  const imgRe = /<img\b([^>]*)>/gi;
  let im: RegExpExecArray | null;
  while ((im = imgRe.exec(fragment)) !== null) {
    const attrs = im[1] || '';
    const srcMatch = attrs.match(
      /\bsrc\s*=\s*(?:"(data:image\/(?:jpeg|jpg|png|webp);base64,[^"]+)"|'(data:image\/(?:jpeg|jpg|png|webp);base64,[^']+)')/i,
    );
    const dataUrl = (srcMatch?.[1] || srcMatch?.[2] || '').trim();
    if (!dataUrl || dataUrl.length < 48) continue;
    // Skip tiny spacer/icon images (<= 20px explicit width/height)
    const wMatch = attrs.match(/\bwidth\s*=\s*["']?(\d+)/i);
    const hMatch = attrs.match(/\bheight\s*=\s*["']?(\d+)/i);
    if (
      (wMatch && parseInt(wMatch[1], 10) <= 20) ||
      (hMatch && parseInt(hMatch[1], 10) <= 20)
    ) {
      continue;
    }
    const altMatch = attrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const alt = decodeHtmlEntities(altMatch?.[1] || altMatch?.[2] || '').trim();
    out.push({ dataUrl, alt });
  }
  return out;
}

function injectPageBreakSentinels(html: string, cssHints: ParsedCssHints): string {
  const openTagRe = /<(div|section|article)\b([^>]*)>/gi;
  return html.replace(openTagRe, (full, _tag, attrs) => {
    const classes = readClassList(attrs);
    const hasAvoid = classes.some((c) => cssHints.pageBreakAvoidClasses.has(c));
    if (hasAvoid) return full;
    const hasBreakClass = classes.some((c) => cssHints.pageBreakBeforeClasses.has(c));
    const hasInlineBreak = /\b(?:page-)?break-before\s*:\s*(?:always|page)\b/i.test(attrs);
    if (hasBreakClass || hasInlineBreak) {
      return `<apc-page-break/>${full}`;
    }
    return full;
  });
}

export function computeTableColWeights(
  headers: HtmlTableCell[][],
  rows: HtmlTableCell[][],
  explicitWidths?: Array<{ value: number; unit: 'pct' | 'abs' } | null>,
): number[] {
  const allRows = [...headers, ...rows];
  const colCount = allRows.reduce((max, r) => Math.max(max, r.length), 0);
  if (colCount <= 0) return [];
  if (colCount === 1) return [1];

  const rawScores = new Array<number>(colCount).fill(4);

  for (let c = 0; c < colCount; c++) {
    const lengths: number[] = [];
    let maxHeaderLen = 0;
    for (const hRow of headers) {
      const cell = hRow[c];
      if (!cell || cell.isMergedContinuation || (cell.colSpan && cell.colSpan > 1)) continue;
      const len = cell.text.replace(/\s+/g, ' ').trim().length;
      if (len > maxHeaderLen) maxHeaderLen = len;
    }
    for (const bRow of rows) {
      const cell = bRow[c];
      if (!cell || cell.isMergedContinuation || (cell.colSpan && cell.colSpan > 1)) continue;
      const text = cell.text.replace(/\s+/g, ' ').trim();
      lengths.push(text.length);
    }
    lengths.sort((a, b) => a - b);
    const p80 =
      lengths.length > 0 ? lengths[Math.min(lengths.length - 1, Math.floor(lengths.length * 0.8))] : 0;
    const avg =
      lengths.length > 0 ? lengths.reduce((sum, v) => sum + v, 0) / lengths.length : 0;
    const representative = Math.max(maxHeaderLen * 0.85, p80 * 0.65 + avg * 0.35, 3);
    // Square-root dampening prevents huge URL/description columns from crushing short columns
    rawScores[c] = Math.max(2.2, Math.sqrt(representative) * 2.4);
  }

  const total = rawScores.reduce((sum, v) => sum + v, 0) || 1;
  // Clamp each column weight between a safe minimum (6%) and maximum (52%)
  const minFrac = Math.min(0.12, 0.55 / colCount);
  const clamped = rawScores.map((s) => Math.max(minFrac, Math.min(0.52, s / total)));
  const clampedSum = clamped.reduce((sum, v) => sum + v, 0) || 1;
  const heuristicWeights = clamped.map((v) => v / clampedSum);

  // Respect explicit HTML column widths (<th style="width: ...%">, <col>, etc.) when present
  if (explicitWidths && explicitWidths.length === colCount) {
    const valid = explicitWidths.filter((w): w is { value: number; unit: 'pct' | 'abs' } => Boolean(w));
    if (valid.length === colCount) {
      const allSameUnit = valid.every((w) => w.unit === valid[0].unit);
      if (allSameUnit) {
        const expSum = valid.reduce((sum, w) => sum + w.value, 0);
        if (expSum > 0) {
          return explicitWidths.map((w) => Math.max(0.03, (w!.value) / expSum));
        }
      }
    } else if (valid.length > 0 && valid.every((w) => w.unit === 'pct')) {
      const pctSum = valid.reduce((sum, w) => sum + w.value, 0);
      if (pctSum > 0 && pctSum < 96) {
        const remainingFrac = (100 - pctSum) / 100;
        let unspecifiedHeuristicSum = 0;
        for (let c = 0; c < colCount; c++) {
          if (!explicitWidths[c]) unspecifiedHeuristicSum += heuristicWeights[c];
        }
        const blended = explicitWidths.map((w, c) =>
          w
            ? Math.max(0.03, w.value / 100)
            : remainingFrac * (heuristicWeights[c] / (unspecifiedHeuristicSum || 1)),
        );
        const blendedSum = blended.reduce((sum, v) => sum + v, 0) || 1;
        return blended.map((v) => v / blendedSum);
      }
    }
  }

  return heuristicWeights;
}

/**
 * Splits an oversized single token (such as a URL or hyphenated date range like `Август–октябрь`)
 * at natural delimiter boundaries first, falling back to balanced character breaks without leaving
 * 1–2 character orphan stubs whenever possible.
 */
function breakOversizedToken(
  token: string,
  maxWidth: number,
  measureWidth: (s: string) => number,
): string[] {
  if (!token) return [];
  if (measureWidth(token) <= maxWidth) return [token];

  const isUrlLike = /^(?:https?:\/\/|www\.)/i.test(token) || token.includes('://');
  const splitRe = isUrlLike
    ? /(?<=[/?&=_\-.#;:])/
    : /(?<=[-–—/×;,])/;
  const rawSegments = token.split(splitRe).filter((s) => s.length > 0);

  const pushCharBalanced = (seg: string, target: string[]) => {
    const pieces: string[] = [];
    let part = '';
    for (const ch of seg) {
      if (measureWidth(part + ch) > maxWidth && part.length > 0) {
        pieces.push(part);
        part = ch;
      } else {
        part += ch;
      }
    }
    if (part) pieces.push(part);

    // Avoid a 1-2 character orphan tail on the last chunk if pulling 1-2 chars from previous keeps it readable
    if (pieces.length >= 2) {
      const last = pieces[pieces.length - 1];
      const prev = pieces[pieces.length - 2];
      if (last.length <= 2 && prev.length >= 5) {
        const shift = Math.min(2, prev.length - 3);
        const candidateLast = prev.slice(prev.length - shift) + last;
        if (measureWidth(candidateLast) <= maxWidth) {
          pieces[pieces.length - 2] = prev.slice(0, prev.length - shift);
          pieces[pieces.length - 1] = candidateLast;
        }
      }
    }
    target.push(...pieces);
  };

  if (rawSegments.length <= 1) {
    const out: string[] = [];
    pushCharBalanced(token, out);
    return out;
  }

  const lines: string[] = [];
  let cur = '';
  for (const seg of rawSegments) {
    const candidate = cur + seg;
    if (measureWidth(candidate) <= maxWidth) {
      cur = candidate;
    } else {
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      if (measureWidth(seg) <= maxWidth) {
        cur = seg;
      } else {
        const broken: string[] = [];
        pushCharBalanced(seg, broken);
        if (broken.length > 0) {
          lines.push(...broken.slice(0, -1));
          cur = broken[broken.length - 1];
        }
      }
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Pure, font-metric-driven word wrapper used for vector PDF tables and paragraphs.
 * Never breaks normal words mid-word when they fit on a line; breaks oversized tokens
 * at natural hyphen/dash/URL boundaries first with anti-orphan balancing.
 */
export function wrapTextWithMeasurer(
  text: string,
  maxWidth: number,
  measureWidth: (s: string) => number,
): string[] {
  const cleaned = String(text || '').trim();
  if (!cleaned) return [];
  const safeMax = Math.max(8, maxWidth);
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let line = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = line ? `${line} ${word}` : word;
    if (measureWidth(candidate) <= safeMax) {
      line = candidate;
    } else {
      if (line) {
        lines.push(line);
        line = '';
      }
      if (measureWidth(word) <= safeMax) {
        line = word;
      } else {
        const broken = breakOversizedToken(word, safeMax, measureWidth);
        if (broken.length > 0) {
          lines.push(...broken.slice(0, -1));
          line = broken[broken.length - 1];
        }
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Pure, font-metric-driven inline run wrapper for vector PDF tables, paragraphs, and lists.
 * Preserves exact hyperlink, bold (`<strong>`/`<b>`), and inline text color boundaries across
 * line wraps, computing per-segment `xOffset` and `width` using the exact regular or bold font face.
 */
export function wrapInlineRunsWithMeasurer(
  runs: HtmlInlineRun[],
  maxWidth: number,
  measureWidth: (s: string, isBold?: boolean) => number,
): WrappedInlineLine[] {
  if (!runs || runs.length === 0) return [];
  const safeMax = Math.max(8, maxWidth);

  interface RawSeg {
    text: string;
    href?: string;
    isBold?: boolean;
    color?: PdfRgbTuple;
  }

  const sameSegStyle = (a: RawSeg, b: RawSeg): boolean =>
    a.href === b.href &&
    Boolean(a.isBold) === Boolean(b.isBold) &&
    rgbTuplesEqual(a.color, b.color);

  // Split runs across explicit `\n` hard line breaks
  const hardLines: HtmlInlineRun[][] = [[]];
  for (const run of runs) {
    const parts = String(run.text || '').split(/\r?\n/);
    for (let p = 0; p < parts.length; p++) {
      if (p > 0) hardLines.push([]);
      if (parts[p].length > 0) {
        hardLines[hardLines.length - 1].push({
          text: parts[p],
          ...(run.href ? { href: run.href } : {}),
          ...(run.isBold ? { isBold: true } : {}),
          ...(run.color ? { color: run.color } : {}),
        });
      }
    }
  }

  const result: WrappedInlineLine[] = [];

  const finalizeRawLine = (rawSegs: RawSeg[]): WrappedInlineLine => {
    const trimmed = rawSegs.map((s) => ({ ...s }));
    while (trimmed.length > 0) {
      const last = trimmed[trimmed.length - 1];
      last.text = last.text.replace(/ +$/, '');
      if (!last.text) trimmed.pop();
      else break;
    }
    let x = 0;
    const out: WrappedInlineLine = [];
    for (const seg of trimmed) {
      const w = measureWidth(seg.text, Boolean(seg.isBold));
      out.push({
        text: seg.text,
        xOffset: x,
        width: w,
        ...(seg.href ? { href: seg.href } : {}),
        ...(seg.isBold ? { isBold: true } : {}),
        ...(seg.color ? { color: seg.color } : {}),
      });
      x += w;
    }
    return out;
  };

  const measureRawLineWidth = (rawSegs: RawSeg[]): number => {
    let total = 0;
    for (const seg of rawSegs) {
      total += measureWidth(seg.text, Boolean(seg.isBold));
    }
    return total;
  };

  const appendToRawLine = (rawSegs: RawSeg[], seg: RawSeg) => {
    if (!seg.text) return;
    const last = rawSegs[rawSegs.length - 1];
    if (last && sameSegStyle(last, seg)) {
      last.text += seg.text;
    } else {
      rawSegs.push({
        text: seg.text,
        ...(seg.href ? { href: seg.href } : {}),
        ...(seg.isBold ? { isBold: true } : {}),
        ...(seg.color ? { color: seg.color } : {}),
      });
    }
  };

  for (const hLine of hardLines) {
    const hasContent = hLine.some((r) => r.text.trim().length > 0);
    if (!hasContent) {
      if (result.length > 0) result.push([]);
      continue;
    }

    let curSegs: RawSeg[] = [];
    let pendingSpace = false;
    let pendingSpaceHref: string | undefined;
    let pendingSpaceBold = false;
    let pendingSpaceColor: PdfRgbTuple | undefined;

    for (const run of hLine) {
      const pieces = run.text.split(/(\s+)/);
      for (const piece of pieces) {
        if (!piece) continue;
        if (/^\s+$/.test(piece)) {
          if (curSegs.length > 0) {
            if (!pendingSpace) {
              pendingSpace = true;
              pendingSpaceHref = run.href;
              pendingSpaceBold = Boolean(run.isBold);
              pendingSpaceColor = run.color;
            } else if (pendingSpaceHref !== run.href) {
              pendingSpaceHref = undefined;
            }
          }
          continue;
        }

        const tok = piece;
        const href = run.href;
        const isBold = Boolean(run.isBold);
        const color = run.color;

        const trialSegs = curSegs.map((s) => ({ ...s }));
        if (curSegs.length > 0 && pendingSpace) {
          const spaceHref =
            pendingSpaceHref && pendingSpaceHref === href && curSegs[curSegs.length - 1]?.href === href
              ? href
              : undefined;
          appendToRawLine(trialSegs, {
            text: ' ',
            ...(spaceHref ? { href: spaceHref } : {}),
            ...(pendingSpaceBold && isBold ? { isBold: true } : {}),
            ...(pendingSpaceColor && rgbTuplesEqual(pendingSpaceColor, color)
              ? { color: pendingSpaceColor }
              : {}),
          });
        }
        appendToRawLine(trialSegs, {
          text: tok,
          ...(href ? { href } : {}),
          ...(isBold ? { isBold: true } : {}),
          ...(color ? { color } : {}),
        });

        if (measureRawLineWidth(trialSegs) <= safeMax) {
          curSegs = trialSegs;
          pendingSpace = false;
          pendingSpaceHref = undefined;
          pendingSpaceBold = false;
          pendingSpaceColor = undefined;
        } else {
          if (curSegs.length > 0) {
            result.push(finalizeRawLine(curSegs));
            curSegs = [];
          }
          pendingSpace = false;
          pendingSpaceHref = undefined;
          pendingSpaceBold = false;
          pendingSpaceColor = undefined;

          if (measureWidth(tok, isBold) <= safeMax) {
            appendToRawLine(curSegs, {
              text: tok,
              ...(href ? { href } : {}),
              ...(isBold ? { isBold: true } : {}),
              ...(color ? { color } : {}),
            });
          } else {
            const broken = breakOversizedToken(tok, safeMax, (s) => measureWidth(s, isBold));
            if (broken.length > 0) {
              for (let b = 0; b < broken.length - 1; b++) {
                result.push(
                  finalizeRawLine([
                    {
                      text: broken[b],
                      ...(href ? { href } : {}),
                      ...(isBold ? { isBold: true } : {}),
                      ...(color ? { color } : {}),
                    },
                  ]),
                );
              }
              appendToRawLine(curSegs, {
                text: broken[broken.length - 1],
                ...(href ? { href } : {}),
                ...(isBold ? { isBold: true } : {}),
                ...(color ? { color } : {}),
              });
            }
          }
        }
      }
    }

    if (curSegs.length > 0) {
      result.push(finalizeRawLine(curSegs));
    }
  }

  return result;
}

/**
 * CSS `table-layout: auto`-inspired column width refinement:
 * Ensures narrow columns (e.g. `[Ж-38]`, `Дата`, `Код`) are wide enough to hold their unbreakable
 * words without mid-word character splits, borrowing the minimal extra width proportionally from
 * wide columns with surplus space while preserving `sum(widths) === tableW`.
 */
export function adjustColWidthsForMinWords(
  baseWidths: number[],
  headers: HtmlTableCell[][],
  rows: HtmlTableCell[][],
  cellPadX: number,
  measureWord: (word: string, isBold: boolean) => number,
): number[] {
  const colCount = baseWidths.length;
  if (colCount <= 1) return [...baseWidths];

  const tableW = baseWidths.reduce((s, w) => s + w, 0);
  if (tableW <= 0) return [...baseWidths];

  const maxAllowedMin = tableW * 0.28;
  const reqMin = new Array<number>(colCount).fill(cellPadX * 2 + 12);

  const inspectRow = (row: HtmlTableCell[], forceBold: boolean) => {
    for (let c = 0; c < Math.min(colCount, row.length); c++) {
      const cell = row[c];
      if (!cell || cell.isMergedContinuation || (cell.colSpan && cell.colSpan > 1)) continue;
      const isBold = forceBold || Boolean(cell.isBold);
      const tokens = cell.text.split(/\s+/).filter(Boolean);
      for (const tok of tokens) {
        // Ignore URLs and super-long opaque IDs (they are meant to wrap at delimiters)
        if (/^(?:https?:\/\/|www\.)/i.test(tok) || tok.includes('://')) continue;
        // Keep short hyphenated codes (e.g. [Ж-38], 59-ФЗ, 2024–2026) intact on one line;
        // split longer hyphenated/slashed ranges so they do not over-expand narrow columns.
        const subWords = tok.length <= 10 ? [tok] : tok.split(/[-–—/]+/).filter(Boolean);
        for (const sw of subWords) {
          if (sw.length > 18) continue;
          const w = measureWord(sw, isBold) + cellPadX * 2 + 2.5;
          if (w > reqMin[c]) reqMin[c] = w;
        }
      }
    }
  };

  for (const hr of headers) inspectRow(hr, true);
  for (const br of rows) inspectRow(br, false);

  const cappedMin = reqMin.map((m) => Math.min(m, maxAllowedMin));
  const widths = [...baseWidths];

  let totalDeficit = 0;
  for (let c = 0; c < colCount; c++) {
    if (widths[c] < cappedMin[c]) {
      totalDeficit += cappedMin[c] - widths[c];
    }
  }
  if (totalDeficit <= 0.5) return widths;

  // Compute available surplus from wider columns that can spare space cleanly
  const surpluses = widths.map((w, c) => Math.max(0, w - Math.max(cappedMin[c], 36)));
  const totalSurplus = surpluses.reduce((s, v) => s + v, 0);
  if (totalSurplus <= 0.5) return widths;

  const grantRatio = Math.min(1, totalSurplus / totalDeficit);
  let actualGranted = 0;
  for (let c = 0; c < colCount; c++) {
    if (widths[c] < cappedMin[c]) {
      const delta = (cappedMin[c] - widths[c]) * grantRatio;
      widths[c] += delta;
      actualGranted += delta;
    }
  }

  for (let c = 0; c < colCount; c++) {
    if (surpluses[c] > 0) {
      widths[c] -= actualGranted * (surpluses[c] / totalSurplus);
    }
  }

  return widths;
}

function parseTableElement(
  tableInnerHtml: string,
  cssHints?: ParsedCssHints,
): HtmlTableBlock | null {
  const headers: HtmlTableCell[][] = [];
  const rows: HtmlTableCell[][] = [];

  // Extract optional <colgroup><col ...></colgroup> widths
  const colgroupWidths: Array<{ value: number; unit: 'pct' | 'abs' } | null> = [];
  const colRe = /<col\b([^>]*)>/gi;
  let colMatch: RegExpExecArray | null;
  while ((colMatch = colRe.exec(tableInnerHtml)) !== null) {
    const attrs = colMatch[1] || '';
    const spanMatch = attrs.match(/\bspan\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i);
    const span = Math.max(
      1,
      Math.min(12, parseInt(spanMatch?.[1] || spanMatch?.[2] || spanMatch?.[3] || '1', 10) || 1),
    );
    const spec = extractExplicitWidthSpec(attrs);
    for (let s = 0; s < span; s++) {
      colgroupWidths.push(spec);
    }
  }

  // Identify <thead> section if present
  let theadHtml = '';
  const bodyHtml = tableInnerHtml.replace(/<thead\b[^>]*>([\s\S]*?)<\/thead>/gi, (_, inner) => {
    theadHtml += inner;
    return '';
  });

  const resolveBg = (attrs: string, fallback?: PdfRgbTuple): PdfRgbTuple | undefined => {
    const inline = extractInlineBgColor(attrs);
    if (inline) return inline;
    if (cssHints) {
      for (const cls of readClassList(attrs)) {
        const hit = cssHints.classBgColors.get(cls);
        if (hit) return hit;
      }
    }
    return fallback;
  };

  const resolveTextColor = (attrs: string, fallback?: PdfRgbTuple): PdfRgbTuple | undefined => {
    const inline = extractInlineTextColor(attrs);
    if (inline) return inline;
    if (cssHints) {
      for (const cls of readClassList(attrs)) {
        const hit = cssHints.classTextColors.get(cls);
        if (hit) return hit;
      }
    }
    return fallback;
  };

  const hasBoldHint = (attrs: string): boolean => {
    if (/\bfont-weight\s*:\s*(?:bold|[6-9]00)\b/i.test(attrs)) return true;
    const classes = readClassList(attrs);
    if (cssHints && classes.some((c) => cssHints.boldClasses.has(c))) return true;
    return /\b(?:code-cell|font-bold|bold|total-row|section-row)\b/i.test(attrs);
  };

  const explicitCellWidths: Array<{ value: number; unit: 'pct' | 'abs' } | null> = [];

  const parseRowsFromFragment = (
    frag: string,
    forceHeader: boolean,
  ): Array<{ isHeaderRow: boolean; cells: HtmlTableCell[] }> => {
    const parsed: Array<{ isHeaderRow: boolean; cells: HtmlTableCell[] }> = [];
    const trRe = /<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = trRe.exec(frag)) !== null) {
      const rowAttrs = tm[1] || '';
      const rowInner = tm[2];
      const rowBg = resolveBg(rowAttrs);
      const rowTextColor = resolveTextColor(rowAttrs);
      const rowBold = hasBoldHint(rowAttrs);
      const cells: HtmlTableCell[] = [];
      let thCount = 0;
      let totalCells = 0;
      let colCursor = 0;

      const cellRe = /<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRe.exec(rowInner)) !== null) {
        const tag = cm[1].toLowerCase();
        const attrs = cm[2] || '';
        const content = cm[3] || '';
        const colspanMatch = attrs.match(/\bcolspan\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i);
        const colspan = Math.max(
          1,
          Math.min(12, parseInt(colspanMatch?.[1] || colspanMatch?.[2] || colspanMatch?.[3] || '1', 10) || 1),
        );
        if (colspan === 1 && !explicitCellWidths[colCursor]) {
          const widthSpec = extractExplicitWidthSpec(attrs);
          if (widthSpec) {
            explicitCellWidths[colCursor] = widthSpec;
          }
        }
        const bgColor = resolveBg(attrs, rowBg);
        const textColor = resolveTextColor(attrs, rowTextColor);
        const runs = parseInlineRunsFromHtmlFragment(content, cssHints);
        const allRunsBold =
          runs.length > 0 && runs.every((r) => !r.text.trim() || Boolean(r.isBold));
        const isBold = tag === 'th' || rowBold || hasBoldHint(attrs) || allRunsBold;
        const cell: HtmlTableCell = {
          text: cleanInlineFragmentToText(content),
          ...(runs.length > 0 ? { runs } : {}),
          isBold,
          ...(bgColor ? { bgColor } : {}),
          ...(textColor ? { textColor } : {}),
          links: extractLinksFromHtmlFragment(content),
          ...(colspan > 1 ? { colSpan: colspan } : {}),
        };
        if (tag === 'th') thCount++;
        totalCells++;
        cells.push(cell);
        for (let k = 1; k < colspan; k++) {
          cells.push({
            text: '',
            isBold: false,
            ...(bgColor ? { bgColor } : {}),
            links: [],
            isMergedContinuation: true,
          });
        }
        colCursor += colspan;
      }

      if (cells.length > 0 && cells.some((c) => c.text.length > 0)) {
        parsed.push({
          isHeaderRow: forceHeader || (totalCells > 0 && thCount === totalCells),
          cells,
        });
      }
    }
    return parsed;
  };

  if (theadHtml) {
    for (const r of parseRowsFromFragment(theadHtml, true)) {
      headers.push(r.cells);
    }
  }

  const bodyParsed = parseRowsFromFragment(bodyHtml, false);
  for (let i = 0; i < bodyParsed.length; i++) {
    const r = bodyParsed[i];
    if (headers.length === 0 && i === 0 && r.isHeaderRow) {
      headers.push(r.cells);
    } else {
      rows.push(r.cells);
    }
  }

  if (headers.length === 0 && rows.length === 0) return null;

  // Normalize all rows to equal column count
  const maxCols = [...headers, ...rows].reduce((m, r) => Math.max(m, r.length), 0);
  const padRow = (r: HtmlTableCell[]): HtmlTableCell[] => {
    const clamped = r.slice(0, maxCols).map((cell, idx) => {
      if (cell.colSpan && cell.colSpan > maxCols - idx) {
        return { ...cell, colSpan: maxCols - idx };
      }
      return cell;
    });
    if (clamped.length >= maxCols) return clamped;
    return [
      ...clamped,
      ...Array.from({ length: maxCols - clamped.length }, () => ({ text: '', links: [] as string[] })),
    ];
  };
  const normHeaders = headers.map(padRow);
  const normRows = rows.map(padRow);

  const mergedExplicitWidths: Array<{ value: number; unit: 'pct' | 'abs' } | null> = Array.from(
    { length: maxCols },
    (_, idx) => colgroupWidths[idx] || explicitCellWidths[idx] || null,
  );

  return {
    kind: 'table',
    headers: normHeaders,
    rows: normRows,
    colWeights: computeTableColWeights(normHeaders, normRows, mergedExplicitWidths),
  };
}

/**
 * Parses an HTML document into ordered vector PDF blocks (headings, paragraphs, lists, embedded images,
 * explicit print page breaks, single tables, and side-by-side table pairs).
 * Automatically omits print-hidden UI chrome (such as `.toolbar`, `.no-print`, or `@media print { display: none }`).
 */
export function parseHtmlToPdfBlocks(rawHtml: string): HtmlPdfBlock[] {
  const input = String(rawHtml || '');
  if (!input.trim()) return [];

  const hiddenClasses = collectPrintHiddenClasses(input);
  const cssHints = collectCssHints(input);

  // Extract <body> if present
  const bodyMatch = input.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  let html = bodyMatch ? bodyMatch[1] : input;

  // Remove non-content elements
  html = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/<(nav|footer|aside|button)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  html = stripBalancedElementsByClass(html, hiddenClasses);
  html = injectPageBreakSentinels(html, cssHints);

  // Match top-level semantic blocks in document order (including page breaks, embedded images, and side-by-side table grids)
  const blocks: HtmlPdfBlock[] = [];
  const blockRe =
    /<apc-page-break\/>|<div\b([^>]*\bclass\s*=\s*(?:"[^"]*(?:tables-grid|two-col-tables|side-by-side)[^"]*"|'[^']*(?:tables-grid|two-col-tables|side-by-side)[^']*')[^>]*)>([\s\S]*?)<\/div>|<table\b[^>]*>([\s\S]*?)<\/table>|<img\b([^>]*)>|<(h[1-4])\b[^>]*>([\s\S]*?)<\/\5>|<p\b[^>]*>([\s\S]*?)<\/p>|<li\b[^>]*>([\s\S]*?)<\/li>|<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>|<div\b([^>]*\bclass\s*=\s*(?:"[^"]*(?:frame-title|sheet-title|legend-bar|footnote|summary-box|callout|note|box)[^"]*"|'[^']*(?:frame-title|sheet-title|legend-bar|footnote|summary-box|callout|note|box)[^']*')[^>]*)>([\s\S]*?)<\/div>/gi;

  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(html)) !== null) {
    if (m[0] === '<apc-page-break/>') {
      if (blocks.length > 0 && blocks[blocks.length - 1].kind !== 'page_break') {
        blocks.push({ kind: 'page_break' });
      }
      continue;
    }

    if (m[2] !== undefined) {
      // Two-table flex/grid container (e.g. `.tables-grid`)
      const innerTables: HtmlTableBlock[] = [];
      const tblRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
      let tm: RegExpExecArray | null;
      while ((tm = tblRe.exec(m[2])) !== null) {
        const parsed = parseTableElement(tm[1], cssHints);
        if (parsed) innerTables.push(parsed);
      }
      if (innerTables.length === 2) {
        blocks.push({ kind: 'table_pair', left: innerTables[0], right: innerTables[1] });
      } else {
        for (const t of innerTables) blocks.push(t);
      }
      continue;
    }

    if (m[3] !== undefined) {
      const tbl = parseTableElement(m[3], cssHints);
      if (tbl) blocks.push(tbl);
      continue;
    }

    if (m[4] !== undefined) {
      const imgs = extractEmbeddedImagesFromFragment(`<img ${m[4]}>`);
      for (const img of imgs) {
        blocks.push({ kind: 'image', dataUrl: img.dataUrl, alt: img.alt });
      }
      continue;
    }

    if (m[5] && m[6] !== undefined) {
      const levelNum = parseInt(m[5].slice(1), 10);
      const level: 1 | 2 | 3 = levelNum <= 1 ? 1 : levelNum === 2 ? 2 : 3;
      const text = cleanInlineFragmentToText(m[6]);
      if (text) blocks.push({ kind: 'heading', level, text });
      continue;
    }

    if (m[7] !== undefined) {
      // Extract any inline data:image/* inside <p> (e.g. Google Docs HTML exports wrap images in <p><span><img></span></p>)
      const imgs = extractEmbeddedImagesFromFragment(m[7]);
      for (const img of imgs) {
        blocks.push({ kind: 'image', dataUrl: img.dataUrl, alt: img.alt });
      }
      const text = cleanInlineFragmentToText(m[7]);
      if (text) {
        const runs = parseInlineRunsFromHtmlFragment(m[7], cssHints);
        blocks.push({
          kind: 'paragraph',
          text,
          ...(runs.length > 0 ? { runs } : {}),
          links: extractLinksFromHtmlFragment(m[7]),
        });
      }
      continue;
    }

    if (m[8] !== undefined) {
      const text = cleanInlineFragmentToText(m[8]);
      if (text) {
        const runs = parseInlineRunsFromHtmlFragment(m[8], cssHints);
        blocks.push({
          kind: 'list_item',
          text,
          ...(runs.length > 0 ? { runs } : {}),
          links: extractLinksFromHtmlFragment(m[8]),
        });
      }
      continue;
    }

    if (m[9] !== undefined) {
      const text = cleanInlineFragmentToText(m[9]);
      if (text) {
        const runs = parseInlineRunsFromHtmlFragment(m[9], cssHints);
        blocks.push({
          kind: 'paragraph',
          text,
          ...(runs.length > 0 ? { runs } : {}),
          isBox: true,
          links: extractLinksFromHtmlFragment(m[9]),
        });
      }
      continue;
    }

    if (m[10] !== undefined && m[11] !== undefined) {
      const divClasses = readClassList(m[10]);
      // If a styled container (like `.photo-box`) holds an embedded image, emit the image block
      const imgs = extractEmbeddedImagesFromFragment(m[11]);
      if (imgs.length > 0) {
        for (const img of imgs) {
          blocks.push({ kind: 'image', dataUrl: img.dataUrl, alt: img.alt });
        }
        continue;
      }
      const text = cleanInlineFragmentToText(m[11]);
      if (!text) continue;
      if (divClasses.some((c) => c === 'frame-title' || c === 'sheet-title')) {
        blocks.push({ kind: 'heading', level: 2, text });
      } else if (divClasses.some((c) => c === 'legend-bar' || c === 'footnote')) {
        const runs = parseInlineRunsFromHtmlFragment(m[11], cssHints);
        blocks.push({
          kind: 'paragraph',
          text,
          ...(runs.length > 0 ? { runs } : {}),
          isFootnote: true,
          links: extractLinksFromHtmlFragment(m[11]),
        });
      } else {
        const runs = parseInlineRunsFromHtmlFragment(m[11], cssHints);
        blocks.push({
          kind: 'paragraph',
          text,
          ...(runs.length > 0 ? { runs } : {}),
          isBox: true,
          links: extractLinksFromHtmlFragment(m[11]),
        });
      }
    }
  }

  // Trim any trailing page_break
  while (blocks.length > 0 && blocks[blocks.length - 1].kind === 'page_break') {
    blocks.pop();
  }

  // Fallback if HTML used only plain <div> / bare text without semantic tags
  if (blocks.length === 0) {
    const plain = cleanInlineFragmentToText(html);
    for (const para of plain.split(/\n{2,}/)) {
      const trimmed = para.trim();
      if (trimmed) {
        blocks.push({ kind: 'paragraph', text: trimmed, links: [] });
      }
    }
  }

  return blocks;
}
