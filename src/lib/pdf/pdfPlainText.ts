/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';
import type { SectionItem } from '../../types/compiler';
import { isChapterDivider } from '../compilerLogic';
import { isHtmlFileName } from '../htmlPdfLayout';
import { htmlToPortalPlainText, normalizePortalPlainText } from '../portalWebForm';
import { initPdfJsWorker } from './pdfFonts';

export async function extractPdfBytesPlainText(bytes: Uint8Array): Promise<string> {
  initPdfJsWorker();
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice(0) });
  const pdf = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      let pageText = '';
      for (const rawItem of tc.items) {
        const item = rawItem as { str?: string; hasEOL?: boolean };
        if (typeof item.str !== 'string') continue;
        pageText += item.str;
        pageText += item.hasEOL ? '\n' : ' ';
      }
      const trimmed = pageText.trim();
      if (trimmed) pages.push(trimmed);
    }
    return pages.join('\n\n');
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Extracts clean plain text from an appeal section (inline text, TXT/MD, HTML, DOCX, PDF,
 * or cached web_doc) for pasting into strict unformatted government web-form text boxes.
 */
export async function extractSectionPlainText(section: SectionItem): Promise<string> {
  if (isChapterDivider(section)) {
    return normalizePortalPlainText(
      [section.title, section.chapterSubtitle || ''].filter(Boolean).join('\n\n'),
    );
  }

  const parts: string[] = [];

  for (const src of section.sources) {
    if (src.excluded) continue;

    if (src.kind === 'inline_text') {
      const block = [src.inlineHeading.trim(), src.inlineText.trim()].filter(Boolean).join('\n\n');
      if (block) parts.push(block);
      continue;
    }

    if (src.kind === 'file' && src.file) {
      try {
        if (src.fileType === 'text') {
          const rawText = await src.file.text();
          if (isHtmlFileName(src.fileName, src.webResolvedKind)) {
            const plain = htmlToPortalPlainText(rawText);
            if (plain) parts.push(plain);
          } else if (rawText.trim()) {
            parts.push(rawText);
          }
        } else if (src.fileType === 'docx') {
          const ab = await src.file.arrayBuffer();
          const res = await mammoth.extractRawText({ arrayBuffer: ab });
          if (res.value.trim()) parts.push(res.value);
        } else if (src.fileType === 'pdf') {
          const bytes = new Uint8Array(await src.file.arrayBuffer());
          const pdfText = await extractPdfBytesPlainText(bytes);
          if (pdfText.trim()) parts.push(pdfText);
        }
      } catch {
        // Ignore unreadable binary/corrupt source gracefully
      }
      continue;
    }

    if (src.kind === 'web_doc') {
      try {
        if (src.cache.rawHtml && src.cache.rawHtml.trim()) {
          const plain = htmlToPortalPlainText(src.cache.rawHtml);
          if (plain) parts.push(plain);
        } else if (src.cache.extractedText && src.cache.extractedText.trim()) {
          parts.push(src.cache.extractedText);
        } else if (src.cache.rawBuffer && src.cache.rawBuffer.byteLength > 0) {
          if (src.webResolvedKind === 'pdf') {
            const pdfText = await extractPdfBytesPlainText(new Uint8Array(src.cache.rawBuffer));
            if (pdfText.trim()) parts.push(pdfText);
          } else if (src.webResolvedKind === 'docx') {
            const res = await mammoth.extractRawText({ arrayBuffer: src.cache.rawBuffer.slice(0) });
            if (res.value.trim()) parts.push(res.value);
          } else if (src.webResolvedKind === 'html') {
            const decoded = new TextDecoder('utf-8').decode(src.cache.rawBuffer);
            const plain = htmlToPortalPlainText(decoded);
            if (plain) parts.push(plain);
          } else {
            const decoded = new TextDecoder('utf-8').decode(src.cache.rawBuffer);
            if (decoded.trim()) parts.push(decoded);
          }
        }
      } catch {
        // Ignore cached web_doc extraction error gracefully
      }
    }
  }

  return normalizePortalPlainText(parts.join('\n\n'));
}
