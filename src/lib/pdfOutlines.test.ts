/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mammoth from 'mammoth';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFRef,
  PDFString,
} from 'pdf-lib';
import {
  addInternalPageLinkAnnotation,
  applyPdfDocumentMetadata,
  applyPdfOutlines,
  buildNestedOutlineNodesFromHeadings,
  buildPackageOutlineTree,
  encodePdfUtf16BeHex,
  extractPdfSourceOutlines,
  formatSourceOutlineTitle,
  humanizeFileNameForOutline,
  sanitizeOutlineTitle,
  type PdfPagePlacement,
  type SectionOutlineSpan,
} from './pdfOutlines.ts';
import { parseHtmlToPdfBlocks } from './htmlPdfLayout.ts';
import { extractLegacyStructureFromPdf } from './pdfTemplateCodec.ts';

/**
 * Builds a valid uncompressed ZIP (STORED, method 0) in pure JS so tests can synthesize real `.docx`
 * OpenXML packages without external dependencies.
 */
function buildStoredZip(entries: Array<{ name: string; content: string }>): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.from(entry.content, 'utf8');
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

describe('pdfOutlines — 3-level UTF-16BE PDF bookmarks, GoTo links & metadata', () => {
  it('encodes Cyrillic, English, dashes, and guillemets as UTF-16BE with BOM and round-trips cleanly', () => {
    const sample = 'Приложение № 7 — Фототаблица «Осмотр СИМ» (2026)';
    const hex = encodePdfUtf16BeHex(sample);
    assert.ok(hex instanceof PDFHexString);
    assert.ok(hex.asString().startsWith('FEFF'), 'Expected UTF-16BE BOM prefix FEFF');
    assert.equal(hex.decodeText(), sample);
  });

  it('auto-cleans sort prefixes and underscores while honoring explicit outlineTitle overrides verbatim', () => {
    assert.equal(sanitizeOutlineTitle('  Раздел\n\t № 1  '), 'Раздел № 1');
    assert.equal(sanitizeOutlineTitle('', 'Fallback'), 'Fallback');

    assert.equal(
      humanizeFileNameForOutline('01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf'),
      'Ответ мэрии 18.11.2026 27.1-18-3927',
    );
    assert.equal(
      humanizeFileNameForOutline('02_Письмо_Whoosh_угрозы_УФАС_09.04.2026.pdf'),
      'Письмо Whoosh угрозы УФАС 09.04.2026',
    );
    assert.equal(
      humanizeFileNameForOutline('03_Письмо_Юрент_отказ_знаки_3.35_09.04.2026.pdf'),
      'Письмо Юрент отказ знаки 3.35 09.04.2026',
    );
    assert.equal(
      humanizeFileNameForOutline('04_Письмо_Яндекс_ММ-Тех_отказ_20кмч.pdf'),
      'Письмо Яндекс ММ-Тех отказ 20кмч',
    );
    // Preserve years, law codes, and reg numbers that are NOT numeric sort prefixes
    assert.equal(humanizeFileNameForOutline('2026_Отчёт_МВД.pdf'), '2026 Отчёт МВД');
    assert.equal(humanizeFileNameForOutline('59-ФЗ_Текст.pdf'), '59-ФЗ Текст');
    assert.equal(humanizeFileNameForOutline('27.1-18-3927_Ответ.pdf'), '27.1-18-3927 Ответ');
    assert.equal(humanizeFileNameForOutline('01. Ответ мэрии.pdf'), 'Ответ мэрии');
    assert.equal(humanizeFileNameForOutline('01-Ответ_мэрии.pdf'), 'Ответ мэрии');
    assert.equal(humanizeFileNameForOutline('01.pdf'), '01');

    assert.equal(
      formatSourceOutlineTitle(
        { kind: 'file', fileName: 'Ответ_Дептранса.pdf', inlineHeading: '', pageRange: '1-3' },
        0,
        'ru',
      ),
      'Ответ Дептранса (стр. 1-3)',
    );
    assert.equal(
      formatSourceOutlineTitle(
        {
          kind: 'file',
          fileName: '01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf',
          outlineTitle: 'Ответ мэрии 18.11.2026_27.1-18-3927',
          inlineHeading: '',
          pageRange: '',
        },
        0,
        'ru',
      ),
      'Ответ мэрии 18.11.2026_27.1-18-3927',
    );
    assert.equal(
      formatSourceOutlineTitle(
        { kind: 'file', fileName: 'Exhibit_Photo_01.jpg', inlineHeading: '', pageRange: '' },
        0,
        'en',
      ),
      'Exhibit Photo 01',
    );
    assert.equal(
      formatSourceOutlineTitle(
        { kind: 'inline_text', fileName: '', inlineHeading: '', pageRange: '' },
        1,
        'en',
      ),
      'Text block 2',
    );
  });

  it('builds a 3-level hierarchy (Chapter -> Section -> collapsed level-3 sources for composite sections only)', () => {
    const spans: SectionOutlineSpan[] = [
      {
        sectionId: 1,
        isChapter: false,
        title: 'Основной текст обращения',
        startPageIndex: 0,
        pageCount: 3,
        sources: [{ title: 'Обращение', startPageIndex: 0, pageCount: 3 }],
      },
      {
        sectionId: 2,
        isChapter: true,
        title: 'Часть II. Доказательная база',
        startPageIndex: 3,
        pageCount: 1,
        sources: [],
      },
      {
        sectionId: 3,
        isChapter: false,
        title: 'Приложение 1. Фотофиксация',
        startPageIndex: 4,
        pageCount: 4,
        sources: [
          { title: 'Фото_01', startPageIndex: 4, pageCount: 2 },
          { title: 'Фото_02', startPageIndex: 6, pageCount: 2 },
        ],
      },
      {
        sectionId: 4,
        isChapter: false,
        title: 'Приложение 2. Ответ ведомства',
        startPageIndex: 8,
        pageCount: 2,
        sources: [{ title: 'Ответ', startPageIndex: 8, pageCount: 2 }],
      },
    ];

    const tree = buildPackageOutlineTree(spans, 'ru');
    assert.equal(tree.length, 2);
    assert.equal(tree[0].title, 'Основной текст обращения');
    assert.equal(tree[0].children, undefined);

    const chapter = tree[1];
    assert.equal(chapter.title, 'Часть II. Доказательная база');
    assert.equal(chapter.bold, true);
    assert.equal(chapter.expanded, true);
    assert.equal(chapter.children?.length, 2);

    const composite = chapter.children![0];
    assert.equal(composite.title, 'Приложение 1. Фотофиксация');
    assert.equal(composite.expanded, false, 'Level-3 source children should be collapsed by default');
    assert.equal(composite.children?.length, 2);
    assert.equal(composite.children![0].pageIndex, 4);
    assert.equal(composite.children![1].pageIndex, 6);

    const singleFileSec = chapter.children![1];
    assert.equal(singleFileSec.children, undefined, 'Single-source section should not create redundant child');
  });

  it('writes valid ISO 32000 /Outlines tree with exact open/closed /Count, /XYZ dests, /PageMode /UseOutlines, and /Lang', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 6; i++) {
      doc.addPage([595.28, 841.89]);
    }

    const tree = buildPackageOutlineTree(
      [
        {
          sectionId: 1,
          isChapter: true,
          title: 'Часть I — Обращение',
          startPageIndex: 0,
          pageCount: 1,
          sources: [],
        },
        {
          sectionId: 2,
          isChapter: false,
          title: 'Приложение Г — Фототаблица',
          startPageIndex: 1,
          pageCount: 5,
          sources: [
            { title: 'Фото 1', startPageIndex: 1, pageCount: 2 },
            { title: 'Фото 2', startPageIndex: 3, pageCount: 3 },
          ],
        },
      ],
      'ru',
    );

    const totalWritten = applyPdfOutlines(doc, tree, { openPanelIfMultiple: true });
    assert.equal(totalWritten, 4);
    applyPdfDocumentMetadata(doc, { title: 'Обращение по СИМ', locale: 'ru' });

    const saved = await doc.save({ useObjectStreams: true });
    const reloaded = await PDFDocument.load(saved);

    // Check Catalog /PageMode, /Lang, and /Title
    assert.equal(reloaded.catalog.get(PDFName.of('PageMode')), PDFName.of('UseOutlines'));
    assert.equal(reloaded.getTitle(), 'Обращение по СИМ');
    assert.equal(reloaded.getAuthor(), undefined);
    const lang = reloaded.catalog.get(PDFName.of('Lang'));
    assert.ok(lang && 'decodeText' in lang && (lang as { decodeText: () => string }).decodeText() === 'ru-RU');

    // Check /Outlines root
    const outlines = reloaded.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
    assert.ok(outlines, 'Expected /Outlines dictionary in catalog');
    // Root visible count: Chapter (1) + its visible child Section (1) = 2 (the 2 level-3 files are collapsed!)
    const rootCount = outlines.lookupMaybe(PDFName.of('Count'), PDFNumber);
    assert.equal(rootCount?.asNumber(), 2);

    // Inspect Chapter node
    const chapterRef = outlines.get(PDFName.of('First')) as PDFRef;
    const chapterDict = reloaded.context.lookupMaybe(chapterRef, PDFDict);
    assert.ok(chapterDict);
    const chapterTitle = chapterDict.lookup(PDFName.of('Title'));
    assert.ok(chapterTitle instanceof PDFHexString);
    assert.equal(chapterTitle.decodeText(), 'Часть I — Обращение');
    assert.equal(chapterDict.lookupMaybe(PDFName.of('F'), PDFNumber)?.asNumber(), 2);
    assert.equal(chapterDict.lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber(), 1);

    // Inspect /Dest on Chapter -> [page0Ref, /XYZ, null, 842, null]
    const chapterDest = chapterDict.lookupMaybe(PDFName.of('Dest'), PDFArray);
    assert.ok(chapterDest);
    assert.equal(chapterDest.get(0), reloaded.getPages()[0].ref);
    assert.equal(chapterDest.get(1), PDFName.of('XYZ'));

    // Inspect Section node (child of chapter) -> closed with Count = -2
    const secRef = chapterDict.get(PDFName.of('First')) as PDFRef;
    const secDict = reloaded.context.lookupMaybe(secRef, PDFDict);
    assert.ok(secDict);
    assert.equal(
      (secDict.lookup(PDFName.of('Title')) as PDFHexString).decodeText(),
      'Приложение Г — Фототаблица',
    );
    assert.equal(secDict.lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber(), -2);

    // Inspect level-3 source children
    const src1Ref = secDict.get(PDFName.of('First')) as PDFRef;
    const src1Dict = reloaded.context.lookupMaybe(src1Ref, PDFDict);
    assert.ok(src1Dict);
    assert.equal((src1Dict.lookup(PDFName.of('Title')) as PDFHexString).decodeText(), 'Фото 1');
    const src2Ref = src1Dict.get(PDFName.of('Next')) as PDFRef;
    const src2Dict = reloaded.context.lookupMaybe(src2Ref, PDFDict);
    assert.ok(src2Dict);
    assert.equal((src2Dict.lookup(PDFName.of('Title')) as PDFHexString).decodeText(), 'Фото 2');
    assert.equal(src2Dict.lookupMaybe(PDFName.of('Dest'), PDFArray)?.get(0), reloaded.getPages()[3].ref);

    // Verify extractLegacyStructureFromPdf cleanly reads our UTF-16BE /Outlines too
    const recovered = await extractLegacyStructureFromPdf(saved, 'Appeal.pdf', 'ru');
    assert.ok(recovered);
    assert.equal(recovered.usedOutlines, true);
  });

  it('does not force /PageMode /UseOutlines on a single-entry document', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595.28, 841.89]);
    applyPdfOutlines(doc, [{ title: 'Single Page Letter', pageIndex: 0 }], {
      openPanelIfMultiple: true,
    });
    assert.equal(doc.catalog.get(PDFName.of('PageMode')), undefined);
  });

  it('adds clickable internal /GoTo link annotations on chapter divider TOC entries', async () => {
    const doc = await PDFDocument.create();
    const p0 = doc.addPage([595.28, 841.89]);
    const p1 = doc.addPage([595.28, 841.89]);
    const ok = addInternalPageLinkAnnotation(doc, p0, [64, 500, 520, 514], 1);
    assert.equal(ok, true);
    assert.equal(addInternalPageLinkAnnotation(doc, p0, [0, 0, 10, 10], 99), false);

    const saved = await doc.save();
    const reloaded = await PDFDocument.load(saved);
    const annots = reloaded.getPages()[0].node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    assert.ok(annots && annots.size() === 1);
    const annotDict = reloaded.context.lookupMaybe(annots.get(0), PDFDict);
    assert.ok(annotDict);
    assert.equal(annotDict.get(PDFName.of('Subtype')), PDFName.of('Link'));
    const dest = annotDict.lookupMaybe(PDFName.of('Dest'), PDFArray);
    assert.ok(dest);
    assert.equal(dest.get(0), reloaded.getPages()[1].ref);
    assert.equal(dest.get(1), PDFName.of('XYZ'));
    assert.ok(p1);
  });

  it('builds nested H1 -> H2 -> H3 trees from flat HTML/DOCX/Markdown headings and filters junk', () => {
    const nested = buildNestedOutlineNodesFromHeadings([
      { level: 1, title: '1. Фактические обстоятельства', pageIndex: 0, topY: 760 },
      { level: 2, title: '1.1. Инцидент на переходе', pageIndex: 0, topY: 510 },
      { level: 3, title: 'Видеофиксация', pageIndex: 1, topY: 790 },
      { level: 2, title: '1.2. Нарушенные нормы', pageIndex: 1, topY: 420 },
      { level: 1, title: '2. Требования', pageIndex: 2, topY: 780 },
    ]);

    assert.equal(nested.length, 2);
    assert.equal(nested[0].title, '1. Фактические обстоятельства');
    assert.equal(nested[0].topY, 760);
    assert.equal(nested[0].children?.length, 2);
    assert.equal(nested[0].children![0].title, '1.1. Инцидент на переходе');
    assert.equal(nested[0].children![0].children?.length, 1);
    assert.equal(nested[0].children![0].children![0].title, 'Видеофиксация');
    assert.equal(nested[0].children![1].title, '1.2. Нарушенные нормы');
    assert.equal(nested[1].title, '2. Требования');

    // H2-first documents (no H1) should promote H2 to root cleanly
    const h2First = buildNestedOutlineNodesFromHeadings([
      { level: 2, title: 'Раздел А', pageIndex: 0, topY: 700 },
      { level: 3, title: 'Подраздел А.1', pageIndex: 0, topY: 500 },
    ]);
    assert.equal(h2First.length, 1);
    assert.equal(h2First[0].title, 'Раздел А');
    assert.equal(h2First[0].children?.[0].title, 'Подраздел А.1');

    // Pure page-number junk sets should be filtered out
    const junk = buildNestedOutlineNodesFromHeadings([
      { level: 1, title: 'Page 1', pageIndex: 0 },
      { level: 1, title: 'Стр. 2', pageIndex: 1 },
      { level: 1, title: '3', pageIndex: 2 },
    ]);
    assert.deepEqual(junk, []);
  });

  it('extracts Google Docs Named Destination outlines (/Names /Dests B-tree, /A /GoTo, legacy /Dests) with pageRange & Y scaling', async () => {
    const srcPdf = await PDFDocument.create();
    const p1 = srcPdf.addPage([595.28, 841.89]);
    const p2 = srcPdf.addPage([595.28, 841.89]);
    const p3 = srcPdf.addPage([595.28, 841.89]);
    const ctx = srcPdf.context;

    // Build Google Docs-style Catalog /Names /Dests Name Tree with /Kids -> leaf /Names
    const leaf1 = ctx.obj({
      Names: [
        PDFString.of('h.gjdgxs'),
        ctx.obj([p1.ref, PDFName.of('XYZ'), PDFNumber.of(0), PDFNumber.of(700), PDFNumber.of(0)]),
        PDFString.of('h.excluded_p2'),
        ctx.obj({
          D: [p2.ref, PDFName.of('FitH'), PDFNumber.of(600)],
        }),
      ],
    });
    const leaf1Ref = ctx.register(leaf1);

    const leaf2 = ctx.obj({
      Names: [
        PDFString.of('h.reqs_p3'),
        ctx.obj({
          D: [p3.ref, PDFName.of('FitH'), PDFNumber.of(500)],
        }),
      ],
    });
    const leaf2Ref = ctx.register(leaf2);

    const destsTreeRef = ctx.register(ctx.obj({ Kids: [leaf1Ref, leaf2Ref] }));
    const namesDictRef = ctx.register(ctx.obj({ Dests: destsTreeRef }));
    srcPdf.catalog.set(PDFName.of('Names'), namesDictRef);

    // Also add legacy PDF 1.1 Catalog /Dests entry
    const legacyDests = PDFDict.withContext(ctx);
    legacyDests.set(
      PDFName.of('LegacySub'),
      ctx.obj([p3.ref, PDFName.of('XYZ'), PDFNull, PDFNumber.of(300), PDFNull]),
    );
    srcPdf.catalog.set(PDFName.of('Dests'), ctx.register(legacyDests));

    // Build /Outlines:
    // - H1 "I. Введение" -> /Dest (h.gjdgxs)  [Page 1, Y=700]
    // - H1 "II. Пропущенная страница" -> /Dest (h.excluded_p2) [Page 2 - excluded by pageRange!]
    // - H1 "III. Требования" -> /A << /S /GoTo /D (h.reqs_p3) >> [Page 3, Y=500]
    //     - H2 "III.1. Подпункт" -> /Dest /LegacySub [Page 3, Y=300]
    const rootRef = ctx.nextRef();
    const n1Ref = ctx.nextRef();
    const n2Ref = ctx.nextRef();
    const n3Ref = ctx.nextRef();
    const n3ChildRef = ctx.nextRef();

    const n1 = PDFDict.withContext(ctx);
    n1.set(PDFName.of('Title'), encodePdfUtf16BeHex('I. Введение'));
    n1.set(PDFName.of('Parent'), rootRef);
    n1.set(PDFName.of('Next'), n2Ref);
    n1.set(PDFName.of('Dest'), PDFString.of('h.gjdgxs'));
    ctx.assign(n1Ref, n1);

    const n2 = PDFDict.withContext(ctx);
    n2.set(PDFName.of('Title'), encodePdfUtf16BeHex('II. Пропущенная страница'));
    n2.set(PDFName.of('Parent'), rootRef);
    n2.set(PDFName.of('Prev'), n1Ref);
    n2.set(PDFName.of('Next'), n3Ref);
    n2.set(PDFName.of('Dest'), PDFString.of('h.excluded_p2'));
    ctx.assign(n2Ref, n2);

    const n3Child = PDFDict.withContext(ctx);
    n3Child.set(PDFName.of('Title'), encodePdfUtf16BeHex('III.1. Подпункт'));
    n3Child.set(PDFName.of('Parent'), n3Ref);
    n3Child.set(PDFName.of('Dest'), PDFName.of('LegacySub'));
    ctx.assign(n3ChildRef, n3Child);

    const n3 = PDFDict.withContext(ctx);
    n3.set(PDFName.of('Title'), encodePdfUtf16BeHex('III. Требования'));
    n3.set(PDFName.of('Parent'), rootRef);
    n3.set(PDFName.of('Prev'), n2Ref);
    n3.set(PDFName.of('First'), n3ChildRef);
    n3.set(PDFName.of('Last'), n3ChildRef);
    n3.set(
      PDFName.of('A'),
      ctx.obj({
        S: PDFName.of('GoTo'),
        D: PDFString.of('h.reqs_p3'),
      }),
    );
    ctx.assign(n3Ref, n3);

    const outlinesRoot = PDFDict.withContext(ctx);
    outlinesRoot.set(PDFName.of('Type'), PDFName.of('Outlines'));
    outlinesRoot.set(PDFName.of('First'), n1Ref);
    outlinesRoot.set(PDFName.of('Last'), n3Ref);
    ctx.assign(rootRef, outlinesRoot);
    srcPdf.catalog.set(PDFName.of('Outlines'), rootRef);

    // Reload from serialized bytes (just like real loaded Google Docs PDF)
    const reloadedSrc = await PDFDocument.load(await srcPdf.save());

    // Simulate pageRange = "1, 3" mapped to compiled pages 5 (embedded with banner scale=0.88, yOffset=20) & 6 (1:1 copy)
    const pageMapping = new Map<number, PdfPagePlacement>([
      [1, { targetPageIndex: 5, scale: 0.88, yOffset: 20, targetHeight: 841.89 }],
      [3, { targetPageIndex: 6, scale: 1, yOffset: 0, targetHeight: 841.89 }],
    ]);

    const extracted = extractPdfSourceOutlines(reloadedSrc, pageMapping);
    assert.equal(extracted.length, 2, 'Excluded page 2 outline should be omitted');
    assert.equal(extracted[0].title, 'I. Введение');
    assert.equal(extracted[0].pageIndex, 5);
    assert.equal(Math.round(extracted[0].topY!), Math.round(20 + 700 * 0.88));

    assert.equal(extracted[1].title, 'III. Требования');
    assert.equal(extracted[1].pageIndex, 6);
    assert.equal(extracted[1].topY, 500);
    assert.equal(extracted[1].children?.length, 1);
    assert.equal(extracted[1].children![0].title, 'III.1. Подпункт');
    assert.equal(extracted[1].children![0].pageIndex, 6);
    assert.equal(extracted[1].children![0].topY, 300);
  });

  it('deduplicates leading H1 matching section title, expands Main Appeal headings, collapses Appendix headings, and writes exact topY', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 6; i++) {
      doc.addPage([595.28, 841.89]);
    }

    const tree = buildPackageOutlineTree(
      [
        {
          sectionId: 1,
          isChapter: false,
          title: 'Основной текст обращения',
          startPageIndex: 0,
          pageCount: 3,
          isMainAppeal: true,
          sources: [
            {
              title: 'Обращение',
              startPageIndex: 0,
              pageCount: 3,
              headings: [
                {
                  // Matches section title on page 0 -> should be deduplicated, promoting its children!
                  title: 'Основной текст обращения:',
                  pageIndex: 0,
                  topY: 790,
                  children: [
                    {
                      title: '1. Суть проблемы',
                      pageIndex: 0,
                      topY: 640,
                      children: [{ title: '1.1. Статистика', pageIndex: 1, topY: 710 }],
                    },
                    { title: '2. Просительная часть', pageIndex: 2, topY: 520 },
                  ],
                },
              ],
            },
          ],
        },
        {
          sectionId: 2,
          isChapter: false,
          title: 'Приложение 1 — Экспертиза',
          startPageIndex: 3,
          pageCount: 3,
          isMainAppeal: false,
          sources: [
            {
              title: 'Экспертиза',
              startPageIndex: 3,
              pageCount: 3,
              headings: [
                { title: 'Методика', pageIndex: 3, topY: 680 },
                { title: 'Выводы', pageIndex: 5, topY: 410 },
              ],
            },
          ],
        },
      ],
      'ru',
    );

    assert.equal(tree.length, 2);
    // Main appeal: deduplicated H1, expanded = true, children = ['1. Суть проблемы', '2. Просительная часть']
    assert.equal(tree[0].expanded, true);
    assert.equal(tree[0].children?.length, 2);
    assert.equal(tree[0].children![0].title, '1. Суть проблемы');
    assert.equal(tree[0].children![0].expanded, false, 'H2 sub-children inside Main Appeal stay collapsed');
    assert.equal(tree[0].children![0].children?.[0].title, '1.1. Статистика');
    assert.equal(tree[0].children![1].title, '2. Просительная часть');

    // Appendix: internal headings collapsed by default
    assert.equal(tree[1].expanded, false);
    assert.equal(tree[1].children?.length, 2);

    const written = applyPdfOutlines(doc, tree, { openPanelIfMultiple: true });
    assert.equal(written, 7);

    const reloaded = await PDFDocument.load(await doc.save({ useObjectStreams: true }));
    const outlines = reloaded.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict)!;
    // Root visible: MainAppeal (1) + its 2 visible H1 children (2) + Appendix (1) = 4
    assert.equal(outlines.lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber(), 4);

    const mainRef = outlines.get(PDFName.of('First')) as PDFRef;
    const mainDict = reloaded.context.lookupMaybe(mainRef, PDFDict)!;
    assert.equal(mainDict.lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber(), 2);

    const h1Ref = mainDict.get(PDFName.of('First')) as PDFRef;
    const h1Dict = reloaded.context.lookupMaybe(h1Ref, PDFDict)!;
    assert.equal((h1Dict.lookup(PDFName.of('Title')) as PDFHexString).decodeText(), '1. Суть проблемы');
    assert.equal(h1Dict.lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber(), -1);
    const h1Dest = h1Dict.lookupMaybe(PDFName.of('Dest'), PDFArray)!;
    assert.equal((h1Dest.get(3) as PDFNumber).asNumber(), 640, 'Exact topY coordinate should be written to /XYZ');
  });

  it('converts a real DOCX OpenXML package with Heading1 & Heading2 via mammoth -> HTML blocks -> nested outlines', async () => {
    const docxBuffer = buildStoredZip([
      {
        name: '[Content_Types].xml',
        content:
          '<?xml version="1.0" encoding="UTF-8"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
          '</Types>',
      },
      {
        name: '_rels/.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
          '</Relationships>',
      },
      {
        name: 'word/_rels/document.xml.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          '</Relationships>',
      },
      {
        name: 'word/styles.xml',
        content:
          '<?xml version="1.0" encoding="UTF-8"?>' +
          '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
          '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>' +
          '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style>' +
          '</w:styles>',
      },
      {
        name: 'word/document.xml',
        content:
          '<?xml version="1.0" encoding="UTF-8"?>' +
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
          '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Раздел 1. Обстоятельства</w:t></w:r></w:p>' +
          '<w:p><w:r><w:t>Основной абзац документа.</w:t></w:r></w:p>' +
          '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>1.1. Хронология событий</w:t></w:r></w:p>' +
          '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Раздел 2. Просьба</w:t></w:r></w:p>' +
          '</w:body></w:document>',
      },
    ]);

    const htmlRes = await mammoth.convertToHtml({ buffer: docxBuffer });
    assert.ok(htmlRes.value.includes('<h1>Раздел 1. Обстоятельства</h1>'));
    assert.ok(htmlRes.value.includes('<h2>1.1. Хронология событий</h2>'));

    const blocks = parseHtmlToPdfBlocks(htmlRes.value);
    const headings = blocks
      .filter((b): b is Extract<typeof b, { kind: 'heading' }> => b.kind === 'heading')
      .map((b, idx) => ({ level: b.level, title: b.text, pageIndex: idx === 2 ? 1 : 0, topY: 700 - idx * 80 }));

    const tree = buildNestedOutlineNodesFromHeadings(headings);
    assert.equal(tree.length, 2);
    assert.equal(tree[0].title, 'Раздел 1. Обстоятельства');
    assert.equal(tree[0].children?.length, 1);
    assert.equal(tree[0].children![0].title, '1.1. Хронология событий');
    assert.equal(tree[1].title, 'Раздел 2. Просьба');
  });
});
