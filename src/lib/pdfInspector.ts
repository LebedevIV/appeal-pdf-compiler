/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { PDFDocument, PDFName, PDFDict, PDFString, PDFHexString } from 'pdf-lib';
import type { AppLocale } from '../i18n/locale';
import { extractProjectTemplateFromPdf } from './pdfTemplateCodec';

export type Sha256MatchStatus = 'not_provided' | 'invalid_expected' | 'match' | 'mismatch';

export interface PdfMetadataAuditFinding {
  severity: 'ok' | 'warn' | 'risk';
  code:
    | 'clean_metadata'
    | 'personal_author_or_creator'
    | 'local_disk_path_in_template'
    | 'custom_proxy_in_template'
    | 'pii_section_present_in_template'
    | 'exceeds_2mb'
    | 'exceeds_5mb'
    | 'exceeds_10mb';
  message: string;
}

export interface PdfInspectionReport {
  fileName: string;
  sizeBytes: number;
  sizeKB: number;
  pageCount: number;
  sha256Hex: string;
  sha256Match: Sha256MatchStatus;
  normalizedExpectedSha256: string;
  metadata: {
    title: string;
    author: string;
    subject: string;
    creator: string;
    producer: string;
    keywords: string;
    creationDateIso: string;
    modificationDateIso: string;
  };
  hasEmbeddedTemplate: boolean;
  embeddedTemplateVersion: number | null;
  embeddedTemplateSectionsCount: number | null;
  outlineCount: number;
  topOutlines: string[];
  portalFit: {
    fits2MB: boolean;
    fits5MB: boolean;
    fits10MB: boolean;
  };
  findings: PdfMetadataAuditFinding[];
}

export function normalizeSha256Input(raw: string): string {
  return raw.replace(/[^a-fA-F0-9]/g, '').toLowerCase();
}

export function compareSha256Hash(
  actualHex: string,
  expectedRaw?: string,
): { status: Sha256MatchStatus; normalizedExpected: string } {
  const actual = normalizeSha256Input(actualHex);
  const expected = normalizeSha256Input(expectedRaw || '');
  if (!expected) {
    return { status: 'not_provided', normalizedExpected: '' };
  }
  if (expected.length !== 64) {
    return { status: 'invalid_expected', normalizedExpected: expected };
  }
  return {
    status: actual === expected ? 'match' : 'mismatch',
    normalizedExpected: expected,
  };
}

async function computeSha256HexUniversal(bytes: Uint8Array): Promise<string> {
  if (globalThis.crypto && globalThis.crypto.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const nodeCrypto = await import('node:crypto');
  return nodeCrypto.createHash('sha256').update(bytes).digest('hex');
}

function decodePdfTitleObject(obj: unknown): string {
  if (obj instanceof PDFString) {
    return obj.decodeText().trim();
  }
  if (obj instanceof PDFHexString) {
    return obj.decodeText().trim();
  }
  return '';
}

function collectPdfOutlines(pdfDoc: PDFDocument, maxItems = 25): { count: number; topTitles: string[] } {
  try {
    const outlinesObj = pdfDoc.catalog.lookup(PDFName.of('Outlines'));
    if (!(outlinesObj instanceof PDFDict)) return { count: 0, topTitles: [] };
    const topTitles: string[] = [];
    let count = 0;
    const visited = new Set<unknown>();

    const walkLevel = (firstRef: unknown, depth: number) => {
      let currentRef = firstRef;
      let guard = 0;
      while (currentRef && guard < 500) {
        guard += 1;
        const item = pdfDoc.context.lookup(currentRef as never);
        if (!(item instanceof PDFDict) || visited.has(item)) break;
        visited.add(item);
        count += 1;
        if (depth === 0 && topTitles.length < maxItems) {
          const titleObj = item.lookup(PDFName.of('Title'));
          const title = decodePdfTitleObject(titleObj);
          if (title) topTitles.push(title);
        }
        const childFirst = item.get(PDFName.of('First'));
        if (childFirst) walkLevel(childFirst, depth + 1);
        currentRef = item.get(PDFName.of('Next'));
      }
    };

    const rootFirst = outlinesObj.get(PDFName.of('First'));
    if (rootFirst) walkLevel(rootFirst, 0);
    return { count, topTitles };
  } catch {
    return { count: 0, topTitles: [] };
  }
}

export function auditPdfMetadataForPublicRelease(params: {
  author: string;
  creator: string;
  sizeKB: number;
  templateJsonStr: string | null;
  locale: AppLocale;
}): PdfMetadataAuditFinding[] {
  const isEn = params.locale === 'en';
  const findings: PdfMetadataAuditFinding[] = [];

  const authorClean = params.author.trim();
  const isGenericAuthor =
    !authorClean ||
    /^(appeal pdf compiler|anonymous|public|civic|обезличен|граждан)/i.test(authorClean);
  if (!isGenericAuthor) {
    findings.push({
      severity: 'warn',
      code: 'personal_author_or_creator',
      message: isEn
        ? `PDF Author metadata contains "${authorClean}" — verify it does not disclose personal identity before public GitHub/GitVerse release.`
        : `Поле метаданных Author содержит «${authorClean}» — проверьте перед публикацией в GitHub / GitVerse, что там нет личных ФИО.`,
    });
  }

  if (params.templateJsonStr) {
    try {
      const parsed = JSON.parse(params.templateJsonStr) as Record<string, unknown>;
      const settings = (parsed.settings && typeof parsed.settings === 'object'
        ? parsed.settings
        : {}) as Record<string, unknown>;
      const sections = Array.isArray(parsed.sections) ? parsed.sections : [];

      const hasBaseDir =
        (typeof parsed.projectBaseDir === 'string' && parsed.projectBaseDir.trim().length > 0) ||
        (typeof settings.projectBaseDir === 'string' && settings.projectBaseDir.trim().length > 0);
      const hasAbsolutePaths = sections.some((sec) => {
        const s = sec as Record<string, unknown>;
        const sources = Array.isArray(s.sourcesMeta) ? s.sourcesMeta : [];
        return sources.some((src) => {
          const m = src as Record<string, unknown>;
          return typeof m.absolutePath === 'string' && m.absolutePath.trim().length > 0;
        });
      });

      if (hasBaseDir || hasAbsolutePaths) {
        findings.push({
          severity: 'risk',
          code: 'local_disk_path_in_template',
          message: isEn
            ? 'Embedded APC1 project template contains local OS disk paths (use "Public (No PII)" mode to strip local paths automatically).'
            : 'Во вшитом шаблоне APC1 присутствуют локальные пути к дискам ПК (собирайте в режиме «Публичная (без ПДн)», чтобы вычистить их автоматически).',
        });
      }

      if (typeof settings.webDocProxyUrl === 'string' && settings.webDocProxyUrl.trim().length > 0) {
        findings.push({
          severity: 'warn',
          code: 'custom_proxy_in_template',
          message: isEn
            ? 'Embedded template includes a custom CORS proxy URL — clear it or rebuild in Public (No PII) mode.'
            : 'Во вшитом шаблоне указан персональный URL CORS-прокси — очистите его или пересоберите в публичном режиме.',
        });
      }

      const piiCount = sections.filter((sec) => {
        const s = sec as Record<string, unknown>;
        return s.containsPii === true && s.excluded !== true;
      }).length;
      if (piiCount > 0) {
        findings.push({
          severity: 'risk',
          code: 'pii_section_present_in_template',
          message: isEn
            ? `Embedded template marks ${piiCount} active section(s) as containing PII — this looks like an Official agency PDF, not a Public No-PII release.`
            : `Во вшитом шаблоне ${piiCount} активных разделов помечены как содержащие ПДн — это официальная сборка для ведомства, не публикуйте её в открытый доступ.`,
        });
      }
    } catch {
      // Ignore malformed template JSON during heuristic audit
    }
  }

  if (params.sizeKB > 10 * 1024) {
    findings.push({
      severity: 'warn',
      code: 'exceeds_10mb',
      message: isEn
        ? `File size (${params.sizeKB} KB) exceeds typical 10 MB portal limits.`
        : `Размер файла (${params.sizeKB} КБ) превышает стандартный лимит 10 МБ для приёмных.`,
    });
  } else if (params.sizeKB > 5 * 1024) {
    findings.push({
      severity: 'warn',
      code: 'exceeds_5mb',
      message: isEn
        ? `File size (${params.sizeKB} KB) exceeds 5 MB limits (fits 10 MB portals only).`
        : `Размер файла (${params.sizeKB} КБ) превышает лимит 5 МБ (пройдёт только в приёмные до 10 МБ).`,
    });
  } else if (params.sizeKB > 1945) {
    findings.push({
      severity: 'warn',
      code: 'exceeds_2mb',
      message: isEn
        ? `File size (${params.sizeKB} KB) exceeds strict 2 MB (1,945 KB) portal cap — fits 5 MB / 10 MB portals.`
        : `Размер файла (${params.sizeKB} КБ) превышает строгий лимит 2 МБ (1945 КБ) Госдумы РФ — подходит для приёмных 5 МБ / 10 МБ.`,
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'ok',
      code: 'clean_metadata',
      message: isEn
        ? 'Metadata and embedded template look clean for public release and fit strict 2 MB portal limits.'
        : 'Метаданные и вшитый шаблон чисты от локальных путей и ПДн, а размер укладывается в строгий лимит 2 МБ.',
    });
  }

  return findings;
}

/**
 * Fully local browser/Node PDF cryptographic verifier & metadata/PII auditor.
 */
export async function inspectCompiledPdfBytes(
  pdfBytes: Uint8Array | ArrayBuffer,
  fileName: string,
  options: {
    expectedSha256?: string;
    locale?: AppLocale;
  } = {},
): Promise<PdfInspectionReport> {
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const locale: AppLocale = options.locale === 'en' ? 'en' : 'ru';
  const sha256Hex = await computeSha256HexUniversal(bytes);
  const { status: sha256Match, normalizedExpected } = compareSha256Hash(
    sha256Hex,
    options.expectedSha256,
  );

  const pdfDoc = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });

  const sizeBytes = bytes.byteLength;
  const sizeKB = Math.max(1, Math.round(sizeBytes / 1024));
  const pageCount = pdfDoc.getPageCount();

  const title = pdfDoc.getTitle() || '';
  const author = pdfDoc.getAuthor() || '';
  const subject = pdfDoc.getSubject() || '';
  const creator = pdfDoc.getCreator() || '';
  const producer = pdfDoc.getProducer() || '';
  const keywords = pdfDoc.getKeywords() || '';
  const creationDate = pdfDoc.getCreationDate();
  const modificationDate = pdfDoc.getModificationDate();

  const templateJsonStr = await extractProjectTemplateFromPdf(bytes);
  let embeddedTemplateVersion: number | null = null;
  let embeddedTemplateSectionsCount: number | null = null;
  if (templateJsonStr) {
    try {
      const parsed = JSON.parse(templateJsonStr) as Record<string, unknown>;
      if (typeof parsed.version === 'number') embeddedTemplateVersion = parsed.version;
      if (Array.isArray(parsed.sections)) embeddedTemplateSectionsCount = parsed.sections.length;
    } catch {
      // ignore
    }
  }

  const { count: outlineCount, topTitles: topOutlines } = collectPdfOutlines(pdfDoc);
  const findings = auditPdfMetadataForPublicRelease({
    author,
    creator,
    sizeKB,
    templateJsonStr,
    locale,
  });

  return {
    fileName: fileName || 'document.pdf',
    sizeBytes,
    sizeKB,
    pageCount,
    sha256Hex,
    sha256Match,
    normalizedExpectedSha256: normalizedExpected,
    metadata: {
      title,
      author,
      subject,
      creator,
      producer,
      keywords,
      creationDateIso: creationDate ? creationDate.toISOString() : '',
      modificationDateIso: modificationDate ? modificationDate.toISOString() : '',
    },
    hasEmbeddedTemplate: Boolean(templateJsonStr),
    embeddedTemplateVersion,
    embeddedTemplateSectionsCount,
    outlineCount,
    topOutlines,
    portalFit: {
      fits2MB: sizeKB <= 1945,
      fits5MB: sizeKB <= 5 * 1024,
      fits10MB: sizeKB <= 10 * 1024,
    },
    findings,
  };
}
