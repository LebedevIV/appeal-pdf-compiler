/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';

export interface ParsedClipboardDocument {
  kind: 'html' | 'text';
  suggestedTitle: string;
  fileName: string;
  htmlDocument?: string;
  plainText: string;
}

/**
 * Strips scripts, iframes, event handlers, and Google Docs' infamous
 * `<b style="font-weight:normal;" id="docs-internal-guid-...">` outer wrapper
 * so pasted Google Docs / Word fragments render cleanly through htmlPdfLayout.
 */
export function sanitizeClipboardHtml(rawHtml: string): string {
  let html = String(rawHtml || '').trim();
  if (!html) return '';

  // Extract <body> inner content if full document was placed on clipboard (e.g. Word/LibreOffice)
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    html = bodyMatch[1];
  }

  // Strip StartFragment/EndFragment comments & conditional Word comments
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // Remove dangerous or non-content tags completely
  html = html.replace(
    /<(script|style|iframe|object|embed|form|input|button|textarea|select|head|meta|link|title|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,
    '',
  );
  html = html.replace(/<(meta|link|base|input)\b[^>]*\/?>/gi, '');

  // Unwrap Google Docs root wrapper <b style="font-weight:normal;" id="docs-internal-guid-...">...</b>
  // Without this, naive HTML parsers render the entire pasted document in bold!
  html = html.replace(
    /<b\b[^>]*\b(?:id=["']docs-internal-guid-[^"']*["']|style=["'][^"']*font-weight\s*:\s*normal[^"']*["'])[^>]*>/gi,
    '<span>',
  );
  // Balance closing </b> only if we opened a replacement <span>? Safer: unwrap opening & matching outer wrapper cleanly:
  // Actually, if we replace the opening <b ...docs-internal-guid...> with <div data-gdocs-root="1"> and the final </b> if unbalanced:
  const openSpanCount = (html.match(/<span>/g) || []).length;
  if (openSpanCount > 0) {
    // Replace corresponding trailing </b> tags from the end so inner <b> tags stay intact
    for (let i = 0; i < openSpanCount; i++) {
      const lastBClose = html.lastIndexOf('</b>');
      if (lastBClose !== -1) {
        html = `${html.slice(0, lastBClose)}</span>${html.slice(lastBClose + 4)}`;
      }
    }
  }

  // Strip inline JS event handlers and javascript:/data:text/html URLs
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(
    /(href|src)\s*=\s*(['"])\s*(?:javascript:|vbscript:|data:text\/html)/gi,
    '$1=$2#blocked:',
  );

  return html.trim();
}

/**
 * Returns true if sanitized HTML contains real structural formatting worth
 * rendering via the vector HTML engine (headings, tables, lists, bold/links, multi-paragraph layout).
 */
export function hasMeaningfulHtmlMarkup(sanitizedHtml: string): boolean {
  if (!sanitizedHtml) return false;
  return /<(h[1-6]|table|tr|td|th|ul|ol|li|strong|b|em|i|a\s+href|blockquote|p\b|div\b|br\b)/i.test(
    sanitizedHtml,
  );
}

function stripTagsToPlainText(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function extractSuggestedTitle(
  sanitizedHtml: string,
  plainText: string,
  locale: AppLocale,
): string {
  const headingMatch = sanitizedHtml.match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i);
  const rawCandidate = headingMatch
    ? stripTagsToPlainText(headingMatch[1])
    : plainText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length >= 3) || '';

  const cleaned = rawCandidate.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return locale === 'en' ? 'Pasted Document (Clipboard)' : 'Документ из буфера обмена';
  }
  return cleaned.length > 84 ? `${cleaned.slice(0, 81).trimEnd()}…` : cleaned;
}

function makeSafeHtmlFilename(title: string, locale: AppLocale): string {
  const base = title
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const fallback = locale === 'en' ? 'Clipboard_Document' : 'Документ_из_буфера';
  return `${base || fallback}.html`;
}

export function buildClipboardDocument(params: {
  html?: string | null;
  plainText?: string | null;
  locale: AppLocale;
}): ParsedClipboardDocument | null {
  const { html, plainText, locale } = params;
  const sanitized = sanitizeClipboardHtml(html || '');
  const textFallback = String(plainText || '').trim() || stripTagsToPlainText(sanitized);

  if (!sanitized && !textFallback) {
    return null;
  }

  const suggestedTitle = extractSuggestedTitle(sanitized, textFallback, locale);

  if (sanitized && hasMeaningfulHtmlMarkup(sanitized)) {
    const escapedTitle = suggestedTitle
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const htmlDocument = `<!DOCTYPE html>
<html lang="${locale === 'en' ? 'en' : 'ru'}">
<head>
<meta charset="UTF-8" />
<title>${escapedTitle}</title>
</head>
<body>
${sanitized}
</body>
</html>`;
    return {
      kind: 'html',
      suggestedTitle,
      fileName: makeSafeHtmlFilename(suggestedTitle, locale),
      htmlDocument,
      plainText: textFallback,
    };
  }

  return {
    kind: 'text',
    suggestedTitle,
    fileName: locale === 'en' ? 'Pasted_Text.txt' : 'Текст_из_буфера.txt',
    plainText: textFallback,
  };
}
