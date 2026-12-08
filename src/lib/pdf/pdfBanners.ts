/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  rgb,
  type PDFFont,
} from 'pdf-lib';
import type { AppLocale } from '../../i18n/locale';
import type { PageNumberPosition, SectionItem } from '../../types/compiler';
import {
  A4_LANDSCAPE,
  A4_PORTRAIT,
  buildPublicPiiPlaceholderInfo,
} from '../compilerLogic';
import {
  getEmbeddedCyrillicFonts,
  measureFontWidth,
  safeDrawText,
  wrapTextToWidth,
} from './pdfFonts';

export interface BannerLayoutModel {
  boxX: number;
  boxW: number;
  padXLeft: number;
  padXRight: number;
  padY: number;
  innerW: number;
  titleSize: number;
  titleLineH: number;
  noteHeadingSize: number;
  noteHeadingLineH: number;
  noteBodySize: number;
  noteBodyLineH: number;
  bodySize: number;
  bodyLineH: number;
  hasNote: boolean;
  titleLines: string[];
  noteBlocks: Array<{ isHeading: boolean; lines: string[] }>;
  introLines: string[];
  linkRows: Array<{
    prefix: string;
    url: string;
    prefixWidth: number;
    urlLines: string[];
    sameLineFirst: boolean;
  }>;
  bannerH: number;
}

export interface ChapterTocLinkRect {
  childIndex: number;
  rect: [number, number, number, number];
}

export function buildBannerLayoutModel(
  pageWidth: number,
  sec: SectionItem,
  fontReg: PDFFont,
  fontBold: PDFFont,
  locale: AppLocale,
): BannerLayoutModel | null {
  const isEn = locale === 'en';
  const validLinks = sec.cloudLinks.filter((l) => l.url && l.url.trim());
  const hasTitle = Boolean(sec.printTitleInBanner && sec.title && sec.title.trim());
  const rawNote = (sec.bannerNote || '').replace(/\r\n/g, '\n').trim();
  const hasNote = rawNote.length > 0;
  if ((!validLinks.length && !hasTitle && !hasNote) || sec.headerMode === 'none') return null;

  const boxX = 10;
  const boxW = pageWidth - 20;
  const padXLeft = hasNote ? 12 : 10;
  const padXRight = 10;
  const padY = hasNote ? 7 : 8;
  const innerW = boxW - padXLeft - padXRight;

  const titleSize = 9.2;
  const titleLineH = 12;
  const noteHeadingSize = 8.1;
  const noteHeadingLineH = 10.6;
  const noteBodySize = 7.3;
  const noteBodyLineH = 9.8;
  const bodySize = 7.6;
  const bodyLineH = 10.6;

  const titleLines = hasTitle ? wrapTextToWidth(sec.title.trim(), fontBold, titleSize, innerW) : [];

  const noteBlocks: Array<{ isHeading: boolean; lines: string[] }> = [];
  if (hasNote) {
    const rawParas = rawNote
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    rawParas.forEach((para, idx) => {
      const isHeading = idx === 0;
      const lines = wrapTextToWidth(
        para,
        isHeading ? fontBold : fontReg,
        isHeading ? noteHeadingSize : noteBodySize,
        innerW,
      );
      if (lines.length > 0) {
        noteBlocks.push({ isHeading, lines });
      }
    });
  }

  const introLines =
    validLinks.length > 0 && sec.cloudIntro && sec.cloudIntro.trim()
      ? wrapTextToWidth(sec.cloudIntro.trim(), fontBold, bodySize, innerW)
      : [];

  const linkRows = validLinks.map((lnk, idx) => {
    const fallbackLabel = isEn ? `Mirror ${idx + 1}` : `Зеркало ${idx + 1}`;
    const prefix = `• ${lnk.label || fallbackLabel}: `;
    const prefixWidth = measureFontWidth(fontBold, prefix, bodySize);
    const url = lnk.url.trim();
    const availSameLine = innerW - prefixWidth;
    if (availSameLine > 110 && measureFontWidth(fontReg, url, bodySize) <= availSameLine) {
      return { prefix, url, prefixWidth, urlLines: [url], sameLineFirst: true };
    }
    if (availSameLine > 160) {
      const wrapped = wrapTextToWidth(url, fontReg, bodySize, availSameLine);
      return { prefix, url, prefixWidth, urlLines: wrapped, sameLineFirst: true };
    }
    const wrapped = wrapTextToWidth(url, fontReg, bodySize, innerW - 10);
    return { prefix, url, prefixWidth, urlLines: wrapped, sameLineFirst: false };
  });

  let contentH = 0;
  if (titleLines.length > 0) contentH += titleLines.length * titleLineH + 2;
  if (noteBlocks.length > 0) {
    noteBlocks.forEach((blk, idx) => {
      const lh = blk.isHeading ? noteHeadingLineH : noteBodyLineH;
      contentH += blk.lines.length * lh;
      if (idx < noteBlocks.length - 1) contentH += 2;
    });
    if (validLinks.length > 0) contentH += 6;
  }
  if (introLines.length > 0) contentH += introLines.length * bodyLineH + 2;
  for (const row of linkRows) {
    contentH += row.sameLineFirst
      ? row.urlLines.length * bodyLineH
      : (1 + row.urlLines.length) * bodyLineH;
  }

  const bannerH = Math.max(24, padY * 2 + contentH);

  return {
    boxX,
    boxW,
    padXLeft,
    padXRight,
    padY,
    innerW,
    titleSize,
    titleLineH,
    noteHeadingSize,
    noteHeadingLineH,
    noteBodySize,
    noteBodyLineH,
    bodySize,
    bodyLineH,
    hasNote,
    titleLines,
    noteBlocks,
    introLines,
    linkRows,
    bannerH,
  };
}

export async function measureBannerHeight(
  pdfDoc: PDFDocument,
  pageWidth: number,
  sec: SectionItem,
  locale: AppLocale = 'ru',
): Promise<number> {
  const fonts = await getEmbeddedCyrillicFonts(pdfDoc);
  if (!fonts) return 0;
  const model = buildBannerLayoutModel(pageWidth, sec, fonts.reg, fonts.bold, locale);
  return model ? model.bannerH : 0;
}

/**
 * Draws the vector header banner (dossier note, optional title, and clickable cloud mirrors)
 * as 100% pure vector PDF graphics & selectable Cyrillic text while preserving existing URI links.
 */
export async function stampBannerOnPage(
  pdfDoc: PDFDocument,
  pdfPage: ReturnType<PDFDocument['addPage']>,
  sec: SectionItem,
  forceTop = false,
  locale: AppLocale = 'ru',
): Promise<void> {
  const fonts = await getEmbeddedCyrillicFonts(pdfDoc);
  if (!fonts) return;
  const { reg: fontReg, bold: fontBold } = fonts;

  const { width: pW, height: pH } = pdfPage.getSize();
  const model = buildBannerLayoutModel(pW, sec, fontReg, fontBold, locale);
  if (!model) return;

  const {
    boxX,
    boxW,
    padXLeft,
    padY,
    innerW,
    titleSize,
    titleLineH,
    noteHeadingSize,
    noteHeadingLineH,
    noteBodySize,
    noteBodyLineH,
    bodySize,
    bodyLineH,
    hasNote,
    titleLines,
    noteBlocks,
    introLines,
    linkRows,
    bannerH,
  } = model;

  const isBottom = !forceTop && sec.headerMode === 'bottom_banner';
  const boxY = isBottom ? 8 : pH - bannerH - 8;

  pdfPage.drawRectangle({
    x: boxX,
    y: boxY,
    width: boxW,
    height: bannerH,
    color: hasNote ? rgb(0.953, 0.973, 0.992) : rgb(0.941, 0.976, 1.0),
    borderColor: rgb(0.059, 0.161, 0.259),
    borderWidth: hasNote ? 0.75 : 0.9,
  });

  if (hasNote) {
    pdfPage.drawRectangle({
      x: boxX,
      y: boxY,
      width: 3,
      height: bannerH,
      color: rgb(0.059, 0.161, 0.259),
    });
  }

  let cursorY = boxY + bannerH - padY;
  const textLeft = boxX + padXLeft;

  for (const tLine of titleLines) {
    cursorY -= titleSize;
    safeDrawText(pdfPage, tLine, {
      x: textLeft,
      y: cursorY,
      size: titleSize,
      font: fontBold,
      color: rgb(0.059, 0.161, 0.259),
    });
    cursorY -= titleLineH - titleSize;
  }
  if (titleLines.length > 0) cursorY -= 2;

  if (noteBlocks.length > 0) {
    noteBlocks.forEach((blk, blkIdx) => {
      const fSize = blk.isHeading ? noteHeadingSize : noteBodySize;
      const lHeight = blk.isHeading ? noteHeadingLineH : noteBodyLineH;
      const fFont = blk.isHeading ? fontBold : fontReg;
      const fColor = blk.isHeading ? rgb(0.059, 0.161, 0.259) : rgb(0.118, 0.161, 0.231);
      for (const nLine of blk.lines) {
        cursorY -= fSize;
        safeDrawText(pdfPage, nLine, {
          x: textLeft,
          y: cursorY,
          size: fSize,
          font: fFont,
          color: fColor,
        });
        cursorY -= lHeight - fSize;
      }
      if (blkIdx < noteBlocks.length - 1) cursorY -= 2;
    });

    if (linkRows.length > 0) {
      const divY = cursorY - 2.5;
      pdfPage.drawLine({
        start: { x: textLeft, y: divY },
        end: { x: boxX + boxW - 10, y: divY },
        thickness: 0.5,
        color: rgb(0.76, 0.84, 0.91),
      });
      cursorY -= 6;
    }
  }

  for (const iLine of introLines) {
    cursorY -= bodySize;
    safeDrawText(pdfPage, iLine, {
      x: textLeft,
      y: cursorY,
      size: bodySize,
      font: fontBold,
      color: rgb(0.059, 0.09, 0.165),
    });
    cursorY -= bodyLineH - bodySize;
  }
  if (introLines.length > 0) cursorY -= 2;

  const linkBoxes: Array<{ url: string; x1: number; y1: number; x2: number; y2: number }> = [];

  for (const row of linkRows) {
    cursorY -= bodySize;
    safeDrawText(pdfPage, row.prefix, {
      x: textLeft,
      y: cursorY,
      size: bodySize,
      font: fontBold,
      color: rgb(0.118, 0.161, 0.231),
    });

    if (row.sameLineFirst) {
      row.urlLines.forEach((uLine, lineIdx) => {
        if (lineIdx > 0) {
          cursorY -= bodyLineH;
        }
        const ux = textLeft + row.prefixWidth;
        const uw = Math.min(innerW - row.prefixWidth, measureFontWidth(fontReg, uLine, bodySize));
        safeDrawText(pdfPage, uLine, {
          x: ux,
          y: cursorY,
          size: bodySize,
          font: fontReg,
          color: rgb(0.012, 0.412, 0.631),
        });
        pdfPage.drawLine({
          start: { x: ux, y: cursorY - 1.2 },
          end: { x: ux + uw, y: cursorY - 1.2 },
          thickness: 0.5,
          color: rgb(0.012, 0.412, 0.631),
        });
        linkBoxes.push({
          url: row.url,
          x1: ux,
          y1: cursorY - 2,
          x2: ux + uw,
          y2: cursorY + bodySize + 1,
        });
      });
      cursorY -= bodyLineH - bodySize;
    } else {
      cursorY -= bodyLineH - bodySize;
      for (const uLine of row.urlLines) {
        cursorY -= bodySize;
        const ux = textLeft + 10;
        const uw = Math.min(innerW - 10, measureFontWidth(fontReg, uLine, bodySize));
        safeDrawText(pdfPage, uLine, {
          x: ux,
          y: cursorY,
          size: bodySize,
          font: fontReg,
          color: rgb(0.012, 0.412, 0.631),
        });
        pdfPage.drawLine({
          start: { x: ux, y: cursorY - 1.2 },
          end: { x: ux + uw, y: cursorY - 1.2 },
          thickness: 0.5,
          color: rgb(0.012, 0.412, 0.631),
        });
        linkBoxes.push({
          url: row.url,
          x1: ux,
          y1: cursorY - 2,
          x2: ux + uw,
          y2: cursorY + bodySize + 1,
        });
        cursorY -= bodyLineH - bodySize;
      }
    }
  }

  if (linkBoxes.length > 0) {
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
}

export async function appendChapterDividerToPdfDoc(
  targetDoc: PDFDocument,
  sec: SectionItem,
  childTitles: string[] = [],
  locale: AppLocale = 'ru',
): Promise<{
  rasterBytes: number;
  vectorBytes: number;
  pageIndex: number;
  tocLinkRects: ChapterTocLinkRect[];
}> {
  const isEn = locale === 'en';
  const dims = sec.pageOrientation === 'landscape' ? A4_LANDSCAPE : A4_PORTRAIT;
  const pageW = dims.width;
  const pageH = dims.height;
  const dividerPageIndex = targetDoc.getPageCount();
  const page = targetDoc.addPage([pageW, pageH]);
  const tocLinkRects: ChapterTocLinkRect[] = [];

  const fonts = await getEmbeddedCyrillicFonts(targetDoc);
  const fontReg = fonts ? fonts.reg : await targetDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = fonts ? fonts.bold : await targetDoc.embedFont(StandardFonts.HelveticaBold);

  const marginX = 56;
  const maxW = pageW - marginX * 2;

  let cursorY = sec.pageOrientation === 'landscape' ? 430 : 585;
  page.drawRectangle({
    x: marginX,
    y: cursorY,
    width: 72,
    height: 3.5,
    color: rgb(0.059, 0.161, 0.259),
  });
  cursorY -= 24;

  safeDrawText(page, isEn ? 'DOCUMENT PACKAGE SECTION' : 'РАЗДЕЛ ПАКЕТА МАТЕРИАЛОВ', {
    x: marginX,
    y: cursorY,
    size: 8.5,
    font: fontBold,
    color: rgb(0.39, 0.45, 0.55),
  });
  cursorY -= 32;

  const headingText = (sec.title || (isEn ? 'Section' : 'Раздел')).trim();
  const titleLines = wrapTextToWidth(headingText, fontBold, 20, maxW);
  for (const line of titleLines) {
    safeDrawText(page, line, {
      x: marginX,
      y: cursorY,
      size: 20,
      font: fontBold,
      color: rgb(0.059, 0.161, 0.259),
    });
    cursorY -= 27;
  }

  const subtitle = (sec.chapterSubtitle || '').trim();
  if (subtitle) {
    cursorY -= 4;
    const subLines = wrapTextToWidth(subtitle, fontReg, 11.2, maxW);
    for (const sLine of subLines) {
      safeDrawText(page, sLine, {
        x: marginX,
        y: cursorY,
        size: 11.2,
        font: fontReg,
        color: rgb(0.28, 0.33, 0.41),
      });
      cursorY -= 16;
    }
  }

  cursorY -= 14;
  page.drawLine({
    start: { x: marginX, y: cursorY },
    end: { x: pageW - marginX, y: cursorY },
    thickness: 0.75,
    color: rgb(0.82, 0.85, 0.9),
  });
  cursorY -= 24;

  const showToc = sec.includeChapterToc !== false && childTitles.length > 0;
  if (showToc) {
    safeDrawText(
      page,
      isEn
        ? `Materials in this section (${childTitles.length}):`
        : `Материалы в данном разделе (${childTitles.length}):`,
      {
        x: marginX,
        y: cursorY,
        size: 9.5,
        font: fontBold,
        color: rgb(0.2, 0.25, 0.33),
      },
    );
    cursorY -= 18;

    const bottomLimit = 64;
    for (let i = 0; i < childTitles.length; i++) {
      const itemLabel = `${i + 1}. ${childTitles[i]}`;
      const wrapped = wrapTextToWidth(itemLabel, fontReg, 9.6, maxW - 8);
      if (cursorY - wrapped.length * 14 < bottomLimit) {
        const remaining = childTitles.length - i;
        safeDrawText(
          page,
          isEn ? `... and ${remaining} more item(s)` : `... и ещё ${remaining} позиц.`,
          {
            x: marginX + 8,
            y: cursorY,
            size: 9,
            font: fontReg,
            color: rgb(0.45, 0.5, 0.58),
          },
        );
        break;
      }
      const itemTopY = cursorY;
      for (const wLine of wrapped) {
        safeDrawText(page, wLine, {
          x: marginX + 8,
          y: cursorY,
          size: 9.6,
          font: fontReg,
          color: rgb(0.08, 0.24, 0.44),
        });
        cursorY -= 14;
      }
      const itemBottomY = cursorY + 11;
      tocLinkRects.push({
        childIndex: i,
        rect: [marginX + 6, Math.max(0, itemBottomY - 2), pageW - marginX, itemTopY + 10],
      });
      cursorY -= 3;
    }
  }

  return { rasterBytes: 0, vectorBytes: 2500, pageIndex: dividerPageIndex, tocLinkRects };
}

export async function applyPageNumbering(
  mergedDoc: PDFDocument,
  pos: PageNumberPosition,
  volumeBadge?: string,
): Promise<void> {
  const totalPages = mergedDoc.getPageCount();
  if (pos === 'none' || (!volumeBadge && totalPages <= 1)) return;

  const badge = volumeBadge?.trim() || '';
  const needsUnicode = Boolean(badge && /[^\x20-\x7E]/.test(badge));
  let font: PDFFont;
  let safeBadge = badge;

  if (needsUnicode) {
    const cyr = await getEmbeddedCyrillicFonts(mergedDoc);
    if (cyr) {
      font = cyr.bold;
    } else {
      font = await mergedDoc.embedFont(StandardFonts.HelveticaBold);
      safeBadge = badge.replace(/[^\x20-\x7E]+/g, 'Vol.').trim();
    }
  } else {
    font = await mergedDoc.embedFont(StandardFonts.HelveticaBold);
  }

  const pages = mergedDoc.getPages();
  pages.forEach((pg, idx) => {
    const { width, height } = pg.getSize();
    const label = safeBadge
      ? `[ ${safeBadge} · ${idx + 1} / ${totalPages} ]`
      : `[ ${idx + 1} / ${totalPages} ]`;
    const textW = font.widthOfTextAtSize(label, 8.5);
    let x = width - textW - 14;
    let y = 10;
    if (pos === 'top_right') {
      y = height - 16;
    } else if (pos === 'bottom_center') {
      x = (width - textW) / 2;
    }
    pg.drawText(label, {
      x,
      y,
      size: 8.5,
      font,
      color: rgb(0.25, 0.3, 0.4),
    });
  });
}

/**
 * Appends a crisp, 1-page pure-vector A4 legal notice replacing a PII-marked section
 * (e.g., signature sheets) when compiling in `public_no_pii` (Supporters / Public) mode.
 */
export async function appendPiiPlaceholderPageToPdfDoc(
  pdfDoc: PDFDocument,
  sec: SectionItem,
  locale: AppLocale = 'ru',
): Promise<{ vectorBytes: number; rasterBytes: number }> {
  const fonts = await getEmbeddedCyrillicFonts(pdfDoc);
  const page = pdfDoc.addPage([A4_PORTRAIT.width, A4_PORTRAIT.height]);
  const { width: pW, height: pH } = page.getSize();
  const info = buildPublicPiiPlaceholderInfo(sec, locale);

  const marginX = 48;
  const cardTop = pH - 120;
  const cardW = pW - marginX * 2;
  const cardH = 380;
  const cardBottom = cardTop - cardH;

  page.drawRectangle({
    x: marginX,
    y: cardBottom,
    width: cardW,
    height: cardH,
    color: rgb(0.996, 0.992, 0.98),
    borderColor: rgb(0.82, 0.62, 0.2),
    borderWidth: 1.25,
  });

  page.drawRectangle({
    x: marginX,
    y: cardTop - 6,
    width: cardW,
    height: 6,
    color: rgb(0.76, 0.48, 0.08),
  });

  if (fonts) {
    const { reg: fontReg, bold: fontBold } = fonts;
    const innerX = marginX + 26;
    const innerW = cardW - 52;
    let cursorY = cardTop - 36;

    page.drawText(info.badge, {
      x: innerX,
      y: cursorY,
      size: 9,
      font: fontBold,
      color: rgb(0.65, 0.38, 0.04),
    });
    cursorY -= 26;

    const headingLines = wrapTextToWidth(info.heading, fontBold, 16, innerW);
    for (const line of headingLines) {
      page.drawText(line, {
        x: innerX,
        y: cursorY,
        size: 16,
        font: fontBold,
        color: rgb(0.06, 0.16, 0.26),
      });
      cursorY -= 22;
    }
    cursorY -= 8;

    const titleLines = wrapTextToWidth(info.sectionTitle, fontBold, 11.5, innerW - 20);
    const titleBoxH = Math.max(30, titleLines.length * 16 + 16);
    page.drawRectangle({
      x: innerX,
      y: cursorY - titleBoxH + 10,
      width: innerW,
      height: titleBoxH,
      color: rgb(0.96, 0.97, 0.985),
      borderColor: rgb(0.82, 0.85, 0.89),
      borderWidth: 0.75,
    });
    let ty = cursorY - 6;
    for (const line of titleLines) {
      page.drawText(line, {
        x: innerX + 10,
        y: ty,
        size: 11.5,
        font: fontBold,
        color: rgb(0.12, 0.16, 0.22),
      });
      ty -= 16;
    }
    cursorY = cursorY - titleBoxH - 12;

    const summaryLines = wrapTextToWidth(info.summaryLine, fontBold, 10, innerW);
    for (const line of summaryLines) {
      page.drawText(line, {
        x: innerX,
        y: cursorY,
        size: 10,
        font: fontBold,
        color: rgb(0.18, 0.24, 0.31),
      });
      cursorY -= 15;
    }
    cursorY -= 10;

    const legalLines = wrapTextToWidth(info.legalNotice, fontReg, 9.5, innerW);
    for (const line of legalLines) {
      page.drawText(line, {
        x: innerX,
        y: cursorY,
        size: 9.5,
        font: fontReg,
        color: rgb(0.24, 0.29, 0.36),
      });
      cursorY -= 14.5;
    }

    const footY = cardBottom + 24;
    page.drawLine({
      start: { x: innerX, y: footY + 14 },
      end: { x: innerX + innerW, y: footY + 14 },
      thickness: 0.5,
      color: rgb(0.84, 0.8, 0.72),
    });
    const footLines = wrapTextToWidth(info.footnote, fontReg, 8, innerW);
    let fy = footY;
    for (const line of footLines) {
      page.drawText(line, {
        x: innerX,
        y: fy,
        size: 8,
        font: fontReg,
        color: rgb(0.42, 0.46, 0.52),
      });
      fy -= 11;
    }
  }

  return { vectorBytes: 2400, rasterBytes: 0 };
}
