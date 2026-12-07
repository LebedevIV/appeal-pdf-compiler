/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import {
  embedProjectTemplateInPdf,
  extractLegacyStructureFromPdf,
  extractProjectTemplateFromPdf,
} from './pdfTemplateCodec.ts';
import { mergeImportedProjectConfig } from './compilerLogic.ts';
import type { ProjectConfigExport } from '../types/compiler.ts';

describe('pdfTemplateCodec — invisible PDF project structure round-trip & legacy recovery', () => {
  it('embeds and extracts Cyrillic Russian project template invisibly inside a PDF', async () => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([595.28, 841.89]);

    const config: ProjectConfigExport = {
      version: 5,
      projectTitle: 'Обращение по проблеме СИМ (Редакция 2)',
      projectFolderName: 'Обращение_СИМ_2026',
      settings: {
        preset: '1945',
        targetLimitKB: 1945,
        resPx: 1375,
        jpegQual: 0.48,
        pageNumberPos: 'bottom_right',
        embedTemplateInPdf: true,
      },
      sections: [
        {
          title: 'Основной текст обращения в Госдуму РФ',
          printTitleInBanner: false,
          headerMode: 'top_banner',
          showCloudPanel: true,
          cloudIntro: 'Оригиналы в облаке:',
          cloudLinks: [{ label: 'Яндекс.Диск', url: 'https://disk.yandex.ru/d/test' }],
          sourcesMeta: [
            {
              kind: 'web_doc',
              fileName: 'Google_Doc_Test.pdf',
              fileType: 'pdf',
              mode: 'vector',
              bwScan: false,
              pageRange: '1-5',
              inlineHeading: '',
              inlineText: '',
              sourceUrl: 'https://docs.google.com/document/d/1AbCdEfGh/edit',
              webExportFormat: 'pdf',
            },
            {
              kind: 'file',
              fileName: 'Ответ_Дептранса.pdf',
              relativePath: '02_Ответы/Ответ_Дептранса.pdf',
              fileSizeBytes: 245760,
              fileType: 'pdf',
              mode: 'hybrid_p1_vector',
              bwScan: true,
              pageRange: '',
              inlineHeading: '',
              inlineText: '',
            },
          ],
        },
      ],
    };

    embedProjectTemplateInPdf(pdfDoc, config);
    const savedBytes = await pdfDoc.save({ useObjectStreams: true });

    const extractedJson = await extractProjectTemplateFromPdf(savedBytes);
    assert.ok(extractedJson, 'Expected embedded JSON template to be extracted');

    const parsed = JSON.parse(extractedJson) as ProjectConfigExport;
    assert.equal(parsed.projectTitle, 'Обращение по проблеме СИМ (Редакция 2)');
    assert.equal(parsed.projectFolderName, 'Обращение_СИМ_2026');
    assert.equal(parsed.sections.length, 1);
    assert.equal(parsed.sections[0].sourcesMeta.length, 2);
    assert.equal(parsed.sections[0].sourcesMeta[0].kind, 'web_doc');
    assert.equal(
      parsed.sections[0].sourcesMeta[0].sourceUrl,
      'https://docs.google.com/document/d/1AbCdEfGh/edit',
    );
    assert.equal(parsed.sections[0].sourcesMeta[1].fileName, 'Ответ_Дептранса.pdf');
    assert.equal(parsed.sections[0].sourcesMeta[1].relativePath, '02_Ответы/Ответ_Дептранса.pdf');
    assert.equal(parsed.sections[0].sourcesMeta[1].fileSizeBytes, 245760);
    assert.equal(parsed.sections[0].sourcesMeta[1].bwScan, true);
  });

  it('extracts legacy v2 JSON stored in older Info keys or with older APC0 prefix and fills defaults via mergeImportedProjectConfig', async () => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([595.28, 841.89]);
    pdfDoc.setCreator('Appeal PDF Compiler');

    const legacyV2 = {
      version: 2,
      settings: { targetLimitKB: 4850, resPx: 1400 },
      sections: [
        {
          title: 'Обращение (старый PDF v2)',
          sourcesMeta: [{ kind: 'file', fileName: 'Основной_текст.docx' }],
        },
      ],
    };
    const b64 = Buffer.from(JSON.stringify(legacyV2), 'utf-8').toString('base64');
    const infoDict = pdfDoc.context.lookupMaybe(pdfDoc.context.trailerInfo.Info, PDFDict);
    assert.ok(infoDict, 'Expected Info dictionary to exist');
    // Simulate legacy key + APC0 prefix with line break
    infoDict.set(
      PDFName.of('AppealProject'),
      PDFString.of(`APC0:${b64.slice(0, 20)}\n${b64.slice(20)}`),
    );

    const bytes = await pdfDoc.save();
    const extracted = await extractProjectTemplateFromPdf(bytes);
    assert.ok(extracted, 'Expected legacy PDF template to be extracted');

    let secId = 1;
    let srcId = 1;
    const merged = mergeImportedProjectConfig(extracted, [], () => secId++, () => srcId++);
    assert.equal(merged.sourceVersion, 2);
    assert.equal(merged.upgradedFromLegacy, true);
    assert.equal(merged.settings.targetLimitKB, 4850);
    assert.equal(merged.settings.preset, '4850');
    assert.equal(merged.sections[0].title, 'Обращение (старый PDF v2)');
    assert.equal(merged.sections[0].sources[0].fileType, 'docx');
  });

  it('recovers sections, page ranges, orientations, and cloud-mirror URI links from legacy PDFs without embedded templates', async () => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.setTitle('Коллективное обращение по СИМ');
    pdfDoc.setCreator('Appeal PDF Compiler v2');

    // Page 1: Portrait appeal (no cloud links)
    pdfDoc.addPage([595.28, 841.89]);
    // Page 2: Landscape analytical table with Yandex.Disk + Google Drive URI annotations
    const p2 = pdfDoc.addPage([841.89, 595.28]);
    const annot1 = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [20, 560, 300, 580],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://disk.yandex.ru/d/legacy-mirror-1') },
      }),
    );
    const annot2 = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [310, 560, 600, 580],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://drive.google.com/drive/folders/legacy-2') },
      }),
    );
    p2.node.set(PDFName.of('Annots'), pdfDoc.context.obj([annot1, annot2]));

    const bytes = await pdfDoc.save();
    assert.equal(await extractProjectTemplateFromPdf(bytes), null);

    const recovered = await extractLegacyStructureFromPdf(bytes, 'Пакет_СИМ_v2.pdf');
    assert.ok(recovered, 'Expected legacy structural recovery to succeed');
    assert.equal(recovered.sectionsRecovered, 2);
    assert.equal(recovered.cloudLinksRecovered, 2);

    let secId = 1;
    let srcId = 1;
    const merged = mergeImportedProjectConfig(recovered.rawJson, [], () => secId++, () => srcId++);
    assert.equal(merged.projectTitle, 'Коллективное обращение по СИМ');
    assert.equal(merged.sections.length, 2);
    assert.equal(merged.sections[0].sources[0].pageRange, '1');
    assert.equal(merged.sections[1].pageOrientation, 'landscape');
    assert.equal(merged.sections[1].sources[0].pageRange, '2');
    assert.equal(merged.sections[1].cloudLinks.length, 2);
    assert.equal(merged.sections[1].cloudLinks[0].url, 'https://disk.yandex.ru/d/legacy-mirror-1');
    assert.equal(merged.sections[1].cloudLinks[1].url, 'https://drive.google.com/drive/folders/legacy-2');
  });

  it('returns null cleanly for ordinary PDFs without embedded template metadata or compiler signatures', async () => {
    const plainDoc = await PDFDocument.create();
    plainDoc.addPage([595.28, 841.89]);
    const bytes = await plainDoc.save();

    assert.equal(await extractProjectTemplateFromPdf(bytes), null);
    assert.equal(await extractLegacyStructureFromPdf(bytes, 'ordinary_scan.pdf'), null);
  });

  it('round-trips v6 PDF template with smart_images, bwScan guards, pdfDiagnostics, webExportFormat html, and EN locale', async () => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([595.28, 841.89]);

    const config: ProjectConfigExport = {
      format: 'appeal-pdf-compiler-project',
      version: 6,
      locale: 'en',
      projectTitle: 'Public Safety Petition',
      settings: {
        preset: '1945',
        targetLimitKB: 1945,
        resPx: 600,
        jpegQual: 0.15,
        pageNumberPos: 'bottom_right',
        embedTemplateInPdf: true,
        compileMode: 'uncompressed',
        autoFit: false,
      },
      sections: [
        {
          title: 'Exhibit A — Field Photos',
          printTitleInBanner: true,
          headerMode: 'top_banner',
          bannerNote: 'DOCUMENTARY & ANALYTICAL DOSSIER SUPPORTING THE PETITION:\n1) Full formatted edition.',
          pageOrientation: 'landscape',
          showCloudPanel: false,
          cloudIntro: '',
          cloudLinks: [],
          sourcesMeta: [
            {
              kind: 'file',
              fileName: 'Exhibit_A.pdf',
              fileType: 'pdf',
              mode: 'smart_images',
              modeUserModified: true,
              bwScan: false,
              bwScanUserModified: true,
              pageOrientation: 'portrait',
              rotation: 90,
              detectedOrientation: 'landscape',
              pdfDiagnostics: {
                kind: 'vector_with_photos',
                pageCount: 4,
                hasSelectableText: true,
                imageCount: 8,
                recompressibleImageCount: 8,
                imageBytesKB: 910,
              },
              pageRange: '',
              inlineHeading: '',
              inlineText: '',
            },
            {
              kind: 'web_doc',
              fileName: 'Appeal_Text.html',
              fileType: 'text',
              mode: 'vector_text',
              modeUserModified: false,
              bwScan: false,
              bwScanUserModified: false,
              pageOrientation: 'landscape',
              rotation: 270,
              sourceUrl: 'https://docs.google.com/document/d/1TestDocId/edit',
              webExportFormat: 'html',
              webResolvedKind: 'html',
              pageRange: '',
              inlineHeading: '',
              inlineText: '',
            },
          ],
        },
      ],
    };

    embedProjectTemplateInPdf(pdfDoc, config);
    const bytes = await pdfDoc.save({ useObjectStreams: true });
    const extracted = await extractProjectTemplateFromPdf(bytes);
    assert.ok(extracted);

    let secId = 1;
    let srcId = 1;
    const merged = mergeImportedProjectConfig(extracted, [], () => secId++, () => srcId++, 'en');
    assert.equal(merged.sourceVersion, 6);
    assert.equal(merged.upgradedFromLegacy, false);
    assert.equal(merged.settings.resPx, 600);
    assert.equal(merged.settings.jpegQual, 0.15);
    assert.equal(merged.settings.compileMode, 'uncompressed');
    assert.equal(merged.settings.autoFit, false);
    assert.equal(merged.sections[0].sources[0].mode, 'smart_images');
    assert.equal(merged.sections[0].sources[0].modeUserModified, true);
    assert.equal(merged.sections[0].sources[0].bwScanUserModified, true);
    assert.equal(merged.sections[0].sources[0].pageOrientation, 'portrait');
    assert.equal(merged.sections[0].sources[0].rotation, 90);
    assert.equal(
      merged.sections[0].bannerNote,
      'DOCUMENTARY & ANALYTICAL DOSSIER SUPPORTING THE PETITION:\n1) Full formatted edition.',
    );
    assert.equal(merged.sections[0].sources[0].detectedOrientation, 'landscape');
    assert.equal(merged.sections[0].sources[0].pdfDiagnostics?.recompressibleImageCount, 8);
    assert.equal(merged.sections[0].sources[1].webExportFormat, 'html');
    assert.equal(merged.sections[0].sources[1].webResolvedKind, 'html');
    assert.equal(merged.sections[0].sources[1].pageOrientation, 'landscape');
    assert.equal(merged.sections[0].sources[1].rotation, 270);
  });

  it('localizes legacy PDF structural recovery labels into English when locale is en', async () => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.setCreator('Appeal PDF Compiler v2');
    const p1 = pdfDoc.addPage([595.28, 841.89]);
    const annot = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [20, 800, 300, 820],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://disk.yandex.ru/d/en-mirror') },
      }),
    );
    p1.node.set(PDFName.of('Annots'), pdfDoc.context.obj([annot]));

    const bytes = await pdfDoc.save();
    const recovered = await extractLegacyStructureFromPdf(bytes, 'Legacy_Package.pdf', 'en');
    assert.ok(recovered);
    const parsed = JSON.parse(recovered.rawJson) as ProjectConfigExport;
    assert.equal(parsed.locale, 'en');
    assert.match(parsed.sections[0].title, /^Section 1 from PDF/);
    assert.equal(parsed.sections[0].cloudLinks[0].label, 'Yandex Disk (from PDF)');
  });
});


