/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import {
  auditPdfMetadataForPublicRelease,
  compareSha256Hash,
  inspectCompiledPdfBytes,
  normalizeSha256Input,
} from './pdfInspector';
import { embedProjectTemplateInPdf } from './pdfTemplateCodec';

test('normalizeSha256Input and compareSha256Hash validate hashes with whitespace and uppercase', () => {
  const hash = 'A1B2C3D4'.repeat(8);
  assert.equal(normalizeSha256Input(`  ${hash} \n `), hash.toLowerCase());
  assert.equal(compareSha256Hash(hash.toLowerCase(), '').status, 'not_provided');
  assert.equal(compareSha256Hash(hash.toLowerCase(), 'abc123').status, 'invalid_expected');
  assert.equal(compareSha256Hash(hash.toLowerCase(), `  ${hash}  `).status, 'match');
  assert.equal(compareSha256Hash(hash.toLowerCase(), 'f'.repeat(64)).status, 'mismatch');
});

test('auditPdfMetadataForPublicRelease flags personal author, local disk paths, and active PII sections', () => {
  const leakyTemplate = JSON.stringify({
    version: 5,
    projectBaseDir: 'C:\\Users\\Ivan\\Appeals',
    settings: { webDocProxyUrl: 'https://my-proxy.workers.dev' },
    sections: [
      {
        title: 'Подписные листы',
        containsPii: true,
        excluded: false,
        sourcesMeta: [{ absolutePath: 'C:\\Users\\Ivan\\Appeals\\scan1.jpg' }],
      },
    ],
  });

  const findings = auditPdfMetadataForPublicRelease({
    author: 'Иван Петров',
    creator: 'Word',
    sizeKB: 2500,
    templateJsonStr: leakyTemplate,
    locale: 'ru',
  });

  const codes = new Set(findings.map((f) => f.code));
  assert.equal(codes.has('personal_author_or_creator'), true);
  assert.equal(codes.has('local_disk_path_in_template'), true);
  assert.equal(codes.has('custom_proxy_in_template'), true);
  assert.equal(codes.has('pii_section_present_in_template'), true);
  assert.equal(codes.has('exceeds_2mb'), true);
});

test('inspectCompiledPdfBytes computes SHA-256, reads metadata, and detects embedded APC1 template', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  doc.addPage([595, 842]);
  doc.setTitle('Public Anonymized Petition');
  doc.setAuthor('Appeal PDF Compiler');
  embedProjectTemplateInPdf(doc, {
    version: 5,
    settings: {
      preset: 'duma_2mb_strict',
      targetLimitKB: 1945,
      resPx: 1375,
      jpegQual: 0.48,
      pageNumberPos: 'bottom_right',
      embedTemplateInPdf: true,
    },
    sections: [
      {
        title: 'Main Appeal',
        printTitleInBanner: true,
        headerMode: 'top_banner',
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        sourcesMeta: [],
      },
    ],
  });
  const bytes = await doc.save();

  const first = await inspectCompiledPdfBytes(bytes, 'test_public.pdf', { locale: 'en' });
  assert.equal(first.pageCount, 2);
  assert.equal(first.sha256Hex.length, 64);
  assert.equal(first.sha256Match, 'not_provided');
  assert.equal(first.hasEmbeddedTemplate, true);
  assert.equal(first.embeddedTemplateVersion, 5);
  assert.equal(first.embeddedTemplateSectionsCount, 1);
  assert.equal(first.portalFit.fits2MB, true);
  assert.equal(first.findings[0].severity, 'ok');

  const verified = await inspectCompiledPdfBytes(bytes, 'test_public.pdf', {
    expectedSha256: first.sha256Hex.toUpperCase(),
    locale: 'en',
  });
  assert.equal(verified.sha256Match, 'match');
});
