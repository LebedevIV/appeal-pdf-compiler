/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoAssembledDossier,
  decodeAgentFileUpload,
  inferMimeTypeFromFileName,
} from './dossierAutoAssembler';
import { DEFAULT_SETTINGS, createEmptyCache } from './compilerLogic';
import type { SectionItem } from '../types/compiler';

function makeSection(
  id: number,
  title: string,
  fileName: string,
  fileType: 'pdf' | 'image' | 'text',
  fileSizeKB = 120,
): SectionItem {
  return {
    id,
    title,
    printTitleInBanner: true,
    headerMode: 'top_banner',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [
      {
        id: id * 10,
        kind: 'file',
        file: null,
        fileHandle: null,
        fileName,
        fileSizeKB,
        fileType,
        mode: fileType === 'text' ? 'vector_text' : fileType === 'pdf' ? 'vector' : 'compress_all',
        bwScan: false,
        pageRange: '',
        inlineHeading: '',
        inlineText: '',
        cache: createEmptyCache(),
      },
    ],
  };
}

test('decodeAgentFileUpload decodes base64, data URLs, and UTF-8 textContent cleanly', () => {
  const b64 = Buffer.from('hello-pdf', 'utf-8').toString('base64');
  const r1 = decodeAgentFileUpload({ fileName: 'folder/Appeal.pdf', base64: b64 });
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.equal(r1.file.fileName, 'folder_Appeal.pdf');
    assert.equal(r1.file.mimeType, 'application/pdf');
    assert.equal(Buffer.from(r1.file.bytes).toString('utf-8'), 'hello-pdf');
  }

  const r2 = decodeAgentFileUpload({
    fileName: 'photo.png',
    base64: `data:image/png;base64,${b64}`,
  });
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.equal(r2.file.mimeType, 'image/png');
  }

  const r3 = decodeAgentFileUpload({
    fileName: 'petition.html',
    textContent: '<h1>Collective Petition</h1>',
  });
  assert.equal(r3.ok, true);
  if (r3.ok) {
    assert.equal(r3.file.mimeType, 'text/html;charset=utf-8');
    assert.ok(r3.file.bytes.byteLength > 10);
  }

  const bad = decodeAgentFileUpload({ fileName: '', textContent: 'abc' });
  assert.equal(bad.ok, false);
  assert.equal(inferMimeTypeFromFileName('scan.webp'), 'image/webp');
});

test('buildAutoAssembledDossier sorts petition first, orders appendices, flags signature sheets PII + 1-bit B&W, enables Smart Compress on heavy PDFs, and fills Page-1 Dossier Header', () => {
  const sections: SectionItem[] = [
    makeSection(1, 'Приложение 2 — Фототаблица', 'App2_Photos.pdf', 'pdf', 1800),
    makeSection(2, 'Подписные листы граждан', 'Подписные_листы.png', 'image', 600),
    makeSection(3, 'Приложение 1 — Выписка', 'App1_Extract.pdf', 'pdf', 90),
    makeSection(4, 'Коллективное обращение по безопасности', 'Petition.html', 'text', 20),
  ];

  const plan = buildAutoAssembledDossier({
    sections,
    settings: { ...DEFAULT_SETTINGS, autoFit: false },
    options: { preset: 'duma_2mb_safe' },
    locale: 'ru',
  });

  assert.equal(plan.readyToCompile, true);
  assert.equal(plan.settingsPatch.autoFit, true);
  assert.equal(plan.settingsPatch.targetLimitKB, 1945);

  // Order: Main petition -> Appendix 1 -> Appendix 2 -> Signature sheets
  assert.deepEqual(
    plan.sections.map((s) => s.id),
    [4, 3, 1, 2],
  );

  // Heavy PDF switched to smart_images; small PDF stays vector
  const heavySec = plan.sections.find((s) => s.id === 1)!;
  assert.equal(heavySec.sources[0].mode, 'smart_images');
  const smallSec = plan.sections.find((s) => s.id === 3)!;
  assert.equal(smallSec.sources[0].mode, 'vector');

  // Signature sheets auto-flagged PII + 1-bit B&W Flate
  const sigSec = plan.sections.find((s) => s.id === 2)!;
  assert.equal(sigSec.containsPii, true);
  assert.equal(sigSec.sources[0].bwScan, true);
  assert.equal(plan.piiSectionsCount, 1);

  // Page-1 Dossier Header auto-populated on main petition
  const mainSec = plan.sections[0];
  assert.ok(mainSec.bannerNote && mainSec.bannerNote.length > 20);
  assert.ok(plan.appliedChanges.length >= 4);
});
