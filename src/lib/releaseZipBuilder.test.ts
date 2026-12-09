/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  buildReleaseZipBytes,
  buildReleaseZipFileName,
  buildReleaseZipManifest,
} from './releaseZipBuilder';
import type { CompilationResult } from '../types/compiler';

function makeFakeResult(sha: string, kb: number, pages: number): CompilationResult {
  return {
    pdfBytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]),
    sha256Hex: sha,
    totalPages: pages,
    totalKB: kb,
    vectorKB: kb,
    rasterKB: 0,
    previews: [],
    sectionSizes: {},
    hasEmbeddedTemplate: true,
  };
}

test('buildReleaseZipFileName formats RU and EN release archive names safely', () => {
  assert.equal(
    buildReleaseZipFileName('Обращение в Госдуму: СИМ', 'ru'),
    'Обращение_в_Госдуму_СИМ_Release_Paket.zip',
  );
  assert.equal(
    buildReleaseZipFileName('Civic Petition / 2026', 'en'),
    'Civic_Petition_2026_Release_Package.zip',
  );
});

test('buildReleaseZipBytes creates a valid readable ZIP containing official, public, inventory, web text, template, and manifest', async () => {
  const input = {
    projectTitle: 'Appeal 2026',
    locale: 'en' as const,
    official: {
      fileName: 'Appeal_2026_OFFICIAL.pdf',
      result: makeFakeResult('a'.repeat(64), 1200, 14),
    },
    publicNoPii: {
      fileName: 'Appeal_2026_PUBLIC_NO_PII.pdf',
      result: {
        ...makeFakeResult('b'.repeat(64), 980, 12),
        buildAudience: 'public_no_pii' as const,
        redactedPiiSectionsCount: 1,
        redactedPagesCount: 2,
      },
    },
    summaryText: 'SHA-256 inventory text',
    webFormText: 'Plain text for web portal',
    sanitizedProjectConfig: {
      version: 5,
      settings: {
        preset: 'duma_2mb_strict',
        targetLimitKB: 1945,
        resPx: 1375,
        jpegQual: 0.48,
        pageNumberPos: 'bottom_right' as const,
        embedTemplateInPdf: true,
      },
      sections: [],
    },
    generatedAtIso: '2026-12-09T09:00:00.000Z',
  };

  const manifest = buildReleaseZipManifest(input);
  assert.equal(manifest.artifacts.length, 5);
  assert.equal(manifest.artifacts[1].redactedPagesCount, 2);

  const built = await buildReleaseZipBytes(input);
  assert.equal(built.fileName, 'Appeal_2026_Release_Package.zip');
  assert.equal(built.entryPaths.includes('01_OFFICIAL/Appeal_2026_OFFICIAL.pdf'), true);
  assert.equal(built.entryPaths.includes('02_PUBLIC_NO_PII/Appeal_2026_PUBLIC_NO_PII.pdf'), true);
  assert.equal(built.entryPaths.includes('03_INVENTORY_SHA256.txt'), true);
  assert.equal(built.entryPaths.includes('04_WEB_FORM_TEXT.txt'), true);
  assert.equal(built.entryPaths.includes('05_PROJECT_TEMPLATE.json'), true);
  assert.equal(built.entryPaths.includes('MANIFEST.json'), true);

  // Verify real ZIP can be parsed back with JSZip
  const loaded = await JSZip.loadAsync(built.zipBytes);
  const manifestText = await loaded.file('MANIFEST.json')?.async('string');
  assert.ok(manifestText);
  const parsedManifest = JSON.parse(manifestText);
  assert.equal(parsedManifest.format, 'appeal-pdf-compiler-release-bundle');
  assert.equal(parsedManifest.artifacts.length, 5);

  const webText = await loaded.file('04_WEB_FORM_TEXT.txt')?.async('string');
  assert.equal(webText?.trim(), 'Plain text for web portal');
});
