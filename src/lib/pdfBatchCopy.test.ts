/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {
  estimateDataUrlByteLength,
  reconcileSectionSizes,
  transferPdfPagesBatched,
} from './pdfBatchCopy.ts';

async function buildSampleCyrillicPdf(pageCount: number): Promise<Uint8Array> {
  const fontBytes = readFileSync(resolve(process.cwd(), 'public/fonts/DejaVuSans.ttf'));
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: true });
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([595, 842]);
    p.drawText(
      `Страница ${i + 1} — Обращение граждан Российской Федерации по ФЗ № 59-ФЗ.`,
      { x: 40, y: 760, size: 11, font },
    );
  }
  return doc.save({ useObjectStreams: true });
}

describe('pdfBatchCopy — zero font bloat & size reconciliation', () => {
  it('copies all pages of a multi-page Cyrillic PDF in one batch without duplicating embedded fonts', async () => {
    const origBytes = await buildSampleCyrillicPdf(6);
    const srcDoc = await PDFDocument.load(origBytes);
    const targetDoc = await PDFDocument.create();

    const transferred = await transferPdfPagesBatched(
      targetDoc,
      srcDoc,
      srcDoc.getPageIndices().map((srcPageIndex) => ({ srcPageIndex, kind: 'copy' as const })),
    );
    for (const item of transferred) {
      assert.equal(item.kind, 'copy');
      targetDoc.addPage(item.page);
    }

    const outBytes = await targetDoc.save({ useObjectStreams: true });
    assert.equal(targetDoc.getPageCount(), 6);
    // Previously 1-by-1 copyPages bloated a 6-page Cyrillic PDF by ~4.46x.
    // Batched transfer must stay essentially 1:1 (<= 1.15x).
    assert.ok(
      outBytes.byteLength <= origBytes.byteLength * 1.15,
      `Expected batched copy (${outBytes.byteLength} B) <= 1.15x original (${origBytes.byteLength} B)`,
    );
  });

  it('batches mixed embed + copy plans in exact page order without per-page font multiplication', async () => {
    const origBytes = await buildSampleCyrillicPdf(6);
    const srcDoc = await PDFDocument.load(origBytes);
    const targetDoc = await PDFDocument.create();

    const transferred = await transferPdfPagesBatched(targetDoc, srcDoc, [
      { srcPageIndex: 0, kind: 'embed' },
      { srcPageIndex: 1, kind: 'copy' },
      { srcPageIndex: 2, kind: 'copy' },
      { srcPageIndex: 3, kind: 'copy' },
      { srcPageIndex: 4, kind: 'copy' },
      { srcPageIndex: 5, kind: 'copy' },
    ]);

    assert.equal(transferred.length, 6);
    assert.equal(transferred[0].kind, 'embed');
    const p0 = targetDoc.addPage([595, 842]);
    p0.drawPage(transferred[0].embeddedPage, { x: 0, y: 0, width: 595, height: 740 });
    for (let i = 1; i < transferred.length; i++) {
      const item = transferred[i];
      assert.equal(item.kind, 'copy');
      targetDoc.addPage(item.page);
    }

    const outBytes = await targetDoc.save({ useObjectStreams: true });
    assert.equal(targetDoc.getPageCount(), 6);
    // At most 2x (1 embed copier + 1 copy copier), never 6x!
    assert.ok(
      outBytes.byteLength <= origBytes.byteLength * 2.25,
      `Expected mixed transfer (${outBytes.byteLength} B) <= 2.25x original (${origBytes.byteLength} B)`,
    );
  });

  it('embeds DejaVu Sans only once when multiple sections draw directly into one shared PDFDocument', async () => {
    const fontBytes = readFileSync(resolve(process.cwd(), 'public/fonts/DejaVuSans.ttf'));

    const singleSection = await PDFDocument.create();
    singleSection.registerFontkit(fontkit);
    const f1 = await singleSection.embedFont(fontBytes, { subset: true });
    singleSection.addPage([595, 842]).drawText('Раздел 1 — текст обращения.', { x: 40, y: 760, size: 11, font: f1 });
    const oneSecBytes = await singleSection.save({ useObjectStreams: true });

    const fiveSectionsUnified = await PDFDocument.create();
    fiveSectionsUnified.registerFontkit(fontkit);
    const fShared = await fiveSectionsUnified.embedFont(fontBytes, { subset: true });
    for (let s = 1; s <= 5; s++) {
      fiveSectionsUnified
        .addPage([595, 842])
        .drawText(`Раздел ${s} — текст обращения с общим шрифтом.`, { x: 40, y: 760, size: 11, font: fShared });
    }
    const fiveSecBytes = await fiveSectionsUnified.save({ useObjectStreams: true });

    assert.ok(
      fiveSecBytes.byteLength < oneSecBytes.byteLength * 1.5,
      `Expected 5 unified sections (${fiveSecBytes.byteLength} B) to stay < 1.5x single section (${oneSecBytes.byteLength} B)`,
    );
  });

  it('estimates base64 data URL byte length accurately and reconciles section sizes to total PDF bytes', () => {
    const raw = Buffer.from('Hello, Appeal PDF Compiler!', 'utf-8');
    const dataUrl = `data:image/jpeg;base64,${raw.toString('base64')}`;
    assert.equal(estimateDataUrlByteLength(dataUrl), raw.byteLength);

    const reconciled = reconcileSectionSizes(700 * 1024, [
      { sectionId: 1, rasterBytes: 0, vectorBytes: 486 * 1024 },
      { sectionId: 2, rasterBytes: 200 * 1024, vectorBytes: 0 },
      { sectionId: 3, rasterBytes: 0, vectorBytes: 14 * 1024 },
    ]);
    assert.equal(reconciled.totalKB, 700);
    assert.equal(reconciled.rasterKB, 200);
    assert.equal(reconciled.vectorKB, 500);
    assert.equal(reconciled.sectionSizes[1], 486);
    assert.equal(reconciled.sectionSizes[2], 200);
    assert.equal(reconciled.sectionSizes[3], 14);
  });
});
