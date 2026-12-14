/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { SectionItem, SourceItem } from '../types/compiler';
import {
  A4_LANDSCAPE,
  A4_PORTRAIT,
  DEFAULT_FOLDER_PROJECT_FILENAME,
  DEFAULT_NAV_WIDTH,
  DEFAULT_PROJECT_TITLE,
  DEFAULT_SETTINGS,
  MAX_NAV_WIDTH,
  MIN_NAV_WIDTH,
  PROJECT_CONFIG_FORMAT,
  applyRotationToDims,
  buildDossierHeaderFromSections,
  buildProjectFileName,
  buildPublicPiiPlaceholderInfo,
  buildSummaryText,
  calculateAutoTuneStep,
  clampNavWidth,
  classifySectionVisualCategory,
  compareAppendixOrderKeys,
  computeNextAutoTuneResolution,
  computeRotatedEmbedPlacement,
  computeSha256HexFallback,
  countExcludedItems,
  countPiiSections,
  createDemoSections,
  createEmptyCache,
  defaultModeForFile,
  deriveAutoProjectTitle,
  detectFileType,
  extractSourceToSection,
  findAppendixFolderGroup,
  findExistingSignatureSheetSectionIndex,
  findSignatureSheetFolderGroup,
  findUnreferencedFolderFiles,
  formatFileTimestamp,
  formatSizeBadge,
  getAutoFitCeilingForLimitKB,
  getChapterChildTitles,
  getCloudMirrorUrlPlaceholder,
  getSectionCategoryLabel,
  getSectionDetectedOrientation,
  getSectionPublicRedactionState,
  groupIncomingFileEntries,
  htmlToStructuredText,
  insertSectionsWithAppendixOrder,
  isChapterDivider,
  isGenericSignatureSheetTitle,
  isSectionAutoDetectedPii,
  isSectionCompilable,
  isSectionExcluded,
  isSectionHiddenByAudience,
  isSectionMarkedPii,
  isSignatureSheetName,
  isSourceCompilable,
  isSourceExcluded,
  matchFilesToMissingSlots,
  mergeImportedProjectConfig,
  mergeSections,
  moveArrayItem,
  nextRotationClockwise,
  normalizePageRotation,
  normalizeRelativePath,
  parseAppendixOrderKey,
  parseAppealProjectJsonCandidate,
  resolveSourceDisplayPath,
  sanitizeProjectTemplateForPublicPdf,
  parseFileNameTimestamp,
  parsePageRange,
  reorderArray,
  resolveEffectiveOrientationSetting,
  resolveOrientationForTextSource,
  resolvePageDimensions,
  runAdaptiveAutoTune,
  scanPrivacyRisks,
  selectLatestProjectJsonCandidate,
  serializeProjectConfig,
  sortAppendixSectionsInPlace,
} from './compilerLogic';

test('parsePageRange handles empty, single pages, ranges, clamping and deduplication', () => {
  assert.deepEqual(parsePageRange('', 4), [1, 2, 3, 4]);
  assert.deepEqual(parsePageRange('1-3, 2, 5, 99', 6), [1, 2, 3, 5]);
  assert.deepEqual(parsePageRange('4-2, invalid', 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(parsePageRange('2-4', 3), [2, 3]);
  assert.deepEqual(parsePageRange('1', 0), []);
});

test('detectFileType and defaultModeForFile classify inputs accurately', () => {
  assert.equal(detectFileType('appeal.PDF'), 'pdf');
  assert.equal(detectFileType('scan_01.webp'), 'image');
  assert.equal(detectFileType('draft.docx'), 'docx');
  assert.equal(detectFileType('table.html'), 'text');

  assert.deepEqual(defaultModeForFile('pdf', 'table.pdf', 300 * 1024), {
    mode: 'vector',
    bwScan: false,
  });
  assert.deepEqual(defaultModeForFile('pdf', 'scan_response.pdf', 3000 * 1024), {
    mode: 'hybrid_p1_vector',
    bwScan: true,
  });
  assert.deepEqual(defaultModeForFile('docx', 'text.docx', 50 * 1024), {
    mode: 'vector_text',
    bwScan: false,
  });
});

test('reorderArray moves elements to top, up, down, bottom cleanly', () => {
  const base = ['A', 'B', 'C', 'D'];
  assert.deepEqual(reorderArray(base, 2, 'top'), { next: ['C', 'A', 'B', 'D'], targetIndex: 0 });
  assert.deepEqual(reorderArray(base, 1, 'bottom'), { next: ['A', 'C', 'D', 'B'], targetIndex: 3 });
  assert.deepEqual(reorderArray(base, 2, 'up'), { next: ['A', 'C', 'B', 'D'], targetIndex: 1 });
  assert.deepEqual(reorderArray(base, 1, 'down'), { next: ['A', 'C', 'B', 'D'], targetIndex: 2 });
  assert.deepEqual(reorderArray(base, 0, 'up'), { next: base, targetIndex: 0 });
});

test('htmlToStructuredText preserves table structure and decodes Russian entities', () => {
  const html = `
    <style>body { color: red; }</style>
    <h1>Приложение &laquo;А&raquo;</h1>
    <table><tr><td>Москва</td><td>85 &mdash; лидер</td></tr></table>
  `;
  const text = htmlToStructuredText(html);
  assert.match(text, /Приложение «А»/);
  assert.match(text, /Москва \| 85 — лидер \|/);
  assert.equal(text.includes('color: red'), false);
});

test('serializeProjectConfig and mergeImportedProjectConfig restore inline text and create missing_file slots', () => {
  let secCounter = 1;
  let srcCounter = 1;
  const demo = createDemoSections(
    () => secCounter++,
    () => srcCounter++,
  );

  // Add a simulated file source into section 2
  demo[1].sources.push({
    id: srcCounter++,
    kind: 'file',
    file: null,
    fileHandle: null,
    fileName: 'Prilozhenie_G_photo.pdf',
    fileSizeKB: 4200,
    fileType: 'pdf',
    mode: 'hybrid_p1_vector',
    bwScan: false,
    pageRange: '1-15',
    inlineHeading: '',
    inlineText: '',
    cache: {
      rawBuffer: null,
      pdfJsDoc: null,
      extractedText: null,
      renderedWidth: 0,
      renderedBw: null,
      canvases: {},
      viewports: {},
    },
  });

  const exported = JSON.stringify(serializeProjectConfig(DEFAULT_SETTINGS, demo));
  const imported = mergeImportedProjectConfig(
    exported,
    [],
    () => secCounter++,
    () => srcCounter++,
  );

  assert.equal(imported.sections.length, 2);
  assert.equal(imported.missingSlotsCount, 1);
  assert.equal(imported.sections[1].sources.length, 2);
  assert.equal(imported.sections[1].sources[1].kind, 'missing_file');
  assert.equal(imported.sections[1].sources[1].fileName, 'Prilozhenie_G_photo.pdf');
  assert.equal(imported.sections[1].sources[1].pageRange, '1-15');
  assert.equal(imported.sections[1].sources[1].mode, 'hybrid_p1_vector');
});

test('scanPrivacyRisks flags signature sheets, phone numbers, apartments, and emails', () => {
  let secId = 1;
  let srcId = 1;
  const cleanDemo = createDemoSections(
    () => secId++,
    () => srcId++,
  );
  assert.equal(scanPrivacyRisks(cleanDemo).length, 0);

  const risky = createDemoSections(
    () => secId++,
    () => srcId++,
  );
  risky[0].title = 'Подписной лист к обращению';
  risky[0].sources[0].inlineText =
    'Инициатор: г. Екатеринбург, ул. Примерная, д. 10, кв. 42, тел. 89501234567, test@example.ru';

  const findings = scanPrivacyRisks(risky);
  const codes = findings.map((f) => f.code).sort();
  assert.deepEqual(codes, ['address', 'email', 'phone', 'signature_sheet']);
});

test('buildSummaryText includes page count, size, SHA-256 and active cloud mirrors', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
  );
  const text = buildSummaryText({
    sections: demo,
    totalPages: 12,
    totalKB: 1840,
    sha256Hex: 'a'.repeat(64),
  });
  assert.match(text, /12 л\., 1840 КБ/);
  assert.match(text, /SHA-256: a{64}/);
  assert.match(text, /Яндекс\.Диск \(основной для РФ\): https:\/\/disk\.yandex\.ru\/d\/demo-archive-mirror/);
});

test('calculateAutoTuneStep narrows binary search range properly', () => {
  const fit = calculateAutoTuneStep(0.16, 0.92, 1800, 1945, 0.25, 999999);
  assert.equal(fit.mid, 0.54);
  assert.equal(fit.bestQ, 0.54);
  assert.equal(fit.low, 0.55);
  assert.equal(fit.high, 0.92);

  const over = calculateAutoTuneStep(0.55, 0.92, 2200, 1945, 0.54, 1800);
  assert.equal(over.bestQ, 0.54);
  assert.equal(over.high < 0.92, true);
});

test('buildProjectFileName and formatSizeBadge generate clean Russian filenames with sortable date-time stamps', () => {
  const fixedDate = new Date(2026, 11, 3, 19, 35, 42);
  assert.equal(formatFileTimestamp(fixedDate), '2026-12-03_19-35-42');
  assert.equal(
    buildProjectFileName('Обращение по СИМ: Редакция 2', 'project_json', undefined, fixedDate),
    'Обращение_по_СИМ_Редакция_2_проект_2026-12-03_19-35-42.json',
  );
  assert.equal(
    buildProjectFileName('', 'project_json', undefined, fixedDate),
    'Проект_обращения_проект_2026-12-03_19-35-42.json',
  );
  assert.equal(
    parseFileNameTimestamp('Обращение_по_СИМ_проект_2026-12-03_19-35-42.json'),
    fixedDate.getTime(),
  );
  assert.equal(
    buildProjectFileName('Жалоба в Минтранс', 'compressed_pdf', '1850KB'),
    'Жалоба_в_Минтранс_1850KB.pdf',
  );
  assert.equal(formatSizeBadge(55), '55 КБ');
  assert.equal(formatSizeBadge(1945), '1.90 МБ');
});

test('normalizeRelativePath and moveArrayItem handle paths and drag-and-drop reordering cleanly', () => {
  assert.equal(normalizeRelativePath('./Ответы\\Дептранс//Скан.pdf'), 'Ответы/Дептранс/Скан.pdf');
  assert.equal(normalizeRelativePath('/docs/appeal.pdf'), 'docs/appeal.pdf');

  const items = ['Sec1', 'Sec2', 'Sec3', 'Sec4'];
  assert.deepEqual(moveArrayItem(items, 0, 2), ['Sec2', 'Sec3', 'Sec1', 'Sec4']);
  assert.deepEqual(moveArrayItem(items, 3, 1), ['Sec1', 'Sec4', 'Sec2', 'Sec3']);
  assert.deepEqual(moveArrayItem(items, 2, 2), items);
  assert.deepEqual(moveArrayItem(items, -1, 2), items);
  // Ensure original array is not mutated
  assert.deepEqual(items, ['Sec1', 'Sec2', 'Sec3', 'Sec4']);
});

test('v5 project serialization persists relativePath/fileSizeBytes/projectFolderName and matchFilesToMissingSlots relinks accurately', () => {
  let secCounter = 1;
  let srcCounter = 1;
  const demo = createDemoSections(
    () => secCounter++,
    () => srcCounter++,
  );

  demo[1].sources.push(
    {
      id: srcCounter++,
      kind: 'file',
      file: null,
      fileHandle: null,
      fileName: 'Ответ_Дептранса.pdf',
      relativePath: '02_Ответы/Ответ_Дептранса.pdf',
      fileSizeBytes: 5120,
      lastModified: 1700000000000,
      handleId: 'fh_test_1',
      fileSizeKB: 5,
      fileType: 'pdf',
      mode: 'hybrid_p1_vector',
      bwScan: true,
      pageRange: '1-3',
      inlineHeading: '',
      inlineText: '',
      cache: {
        rawBuffer: null,
        pdfJsDoc: null,
        extractedText: null,
        renderedWidth: 0,
        renderedBw: null,
        canvases: {},
        viewports: {},
      },
    },
    {
      id: srcCounter++,
      kind: 'file',
      file: null,
      fileHandle: null,
      fileName: 'Фото_01.jpg',
      relativePath: '03_Фото/Фото_01.jpg',
      fileSizeBytes: 2048,
      fileSizeKB: 2,
      fileType: 'image',
      mode: 'compress_all',
      bwScan: false,
      pageRange: '',
      inlineHeading: '',
      inlineText: '',
      cache: {
        rawBuffer: null,
        pdfJsDoc: null,
        extractedText: null,
        renderedWidth: 0,
        renderedBw: null,
        canvases: {},
        viewports: {},
      },
    },
  );

  const exported = JSON.stringify(
    serializeProjectConfig(DEFAULT_SETTINGS, demo, 'Обращение СИМ', 'Папка_СИМ_2026'),
  );
  const imported = mergeImportedProjectConfig(
    exported,
    [],
    () => secCounter++,
    () => srcCounter++,
  );

  assert.equal(imported.projectFolderName, 'Папка_СИМ_2026');
  assert.equal(imported.missingSlotsCount, 2);
  assert.equal(imported.sections[1].sources[1].relativePath, '02_Ответы/Ответ_Дептранса.pdf');
  assert.equal(imported.sections[1].sources[1].fileSizeBytes, 5120);
  assert.equal(imported.sections[1].sources[1].handleId, 'fh_test_1');

  const fakePdf = new File([new Uint8Array(5120)], 'Ответ_Дептранса.pdf', {
    type: 'application/pdf',
  });
  const fakeImg = new File([new Uint8Array(2048)], 'Фото_01.jpg', {
    type: 'image/jpeg',
  });

  // Simulate user picking a parent folder ("Папка_СИМ_2026/02_Ответы/...")
  const relinked = matchFilesToMissingSlots(imported.sections, [
    {
      file: fakePdf,
      handle: null,
      relativePath: 'Папка_СИМ_2026/02_Ответы/Ответ_Дептранса.pdf',
    },
    {
      file: fakeImg,
      handle: null,
      relativePath: '03_Фото/Фото_01.jpg',
    },
  ]);

  assert.equal(relinked.matchedCount, 2);
  assert.equal(relinked.remainingMissingCount, 0);
  assert.equal(relinked.sections[1].sources[1].kind, 'file');
  assert.equal(relinked.sections[1].sources[1].mode, 'hybrid_p1_vector');
  assert.equal(relinked.sections[1].sources[1].bwScan, true);
  assert.equal(relinked.sections[1].sources[1].pageRange, '1-3');
  assert.equal(relinked.sections[1].sources[2].kind, 'file');
});

test('mergeSections combines two sections into a composite section and deduplicates cloud links, and extractSourceToSection splits back cleanly', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
  );

  // Give section 0 a unique cloud link and merge section 0 into section 1
  demo[0].cloudLinks = [
    { label: 'Яндекс.Диск (дубль)', url: 'https://disk.yandex.ru/d/demo-archive-mirror' },
    { label: 'Облако Mail.ru', url: 'https://cloud.mail.ru/public/unique-link' },
  ];

  const merged = mergeSections(demo, 0, 1);
  assert.equal(merged.next.length, 1);
  assert.equal(merged.mergedTargetId, demo[1].id);
  assert.equal(merged.movedSourcesCount, 1);
  assert.equal(merged.next[0].sources.length, 2);
  // Original 2 links + 1 unique extra link = 3 links
  assert.equal(merged.next[0].cloudLinks.length, 3);
  assert.equal(
    merged.next[0].cloudLinks.some((l) => l.url === 'https://cloud.mail.ru/public/unique-link'),
    true,
  );

  // Self-merge is a safe no-op
  const selfMerge = mergeSections(merged.next, 0, 0);
  assert.equal(selfMerge.mergedTargetId, null);
  assert.equal(selfMerge.next.length, 1);

  // Extract second source back out into its own standalone section
  const extracted = extractSourceToSection(merged.next, 0, 1, () => secId++);
  assert.ok(extracted.createdSectionId !== null);
  assert.equal(extracted.next.length, 2);
  assert.equal(extracted.next[0].sources.length, 1);
  assert.equal(extracted.next[1].sources.length, 1);
  assert.equal(
    extracted.next[1].title,
    'ОБРАЗЕЦ ПРЕДЛОЖЕНИЯ В ГОСУДАРСТВЕННУЮ ДУМУ ФС РФ (ПО ФЗ № 59-ФЗ)',
  );

  // Extracting from a single-source section is a no-op
  const noopExtract = extractSourceToSection(extracted.next, 1, 0, () => secId++);
  assert.equal(noopExtract.createdSectionId, null);
  assert.equal(noopExtract.next.length, 2);
});

test('findAppendixFolderGroup and groupIncomingFileEntries auto-group folders named "Приложение" into composite sections', () => {
  // Standalone file whose own filename contains "Приложение" is NOT grouped as a folder
  assert.equal(findAppendixFolderGroup('Приложение_А.pdf'), null);
  assert.equal(findAppendixFolderGroup('Компиляция/Приложение_А.pdf'), null);

  // Nested file inside a folder containing "Приложение" matches the folder title
  assert.deepEqual(
    findAppendixFolderGroup('Компиляция/Приложение 3. Официальные ответы/вложенная/скан_1.jpg'),
    {
      groupKey: 'компиляция/приложение 3. официальные ответы',
      title: 'Приложение 3. Официальные ответы',
    },
  );

  // Direct pick of a root folder named "Приложение ..." groups root-level files too
  assert.deepEqual(
    findAppendixFolderGroup('scan_01.jpg', 'Приложение Б. Фотофиксация'),
    {
      groupKey: '__root__:приложение б. фотофиксация',
      title: 'Приложение Б. Фотофиксация',
    },
  );

  const grouped = groupIncomingFileEntries(
    [
      { file: { name: 'скан_10.jpg' }, relativePath: 'Компиляция/Приложение 2. Ответы/скан_10.jpg' },
      { file: { name: 'скан_2.jpg' }, relativePath: 'Компиляция/Приложение 2. Ответы/скан_2.jpg' },
      { file: { name: 'Обращение.pdf' }, relativePath: 'Компиляция/Обращение.pdf' },
      { file: { name: 'фото_1.png' }, relativePath: 'Компиляция/Приложение 10. Фото/фото_1.png' },
      { file: { name: 'фото_2.png' }, relativePath: 'Компиляция/Приложение 10. Фото/подпапка/фото_2.png' },
    ],
    'Компиляция',
  );

  assert.equal(grouped.length, 3);
  assert.equal(grouped[0].title, 'Обращение');
  assert.equal(grouped[0].isAppendixGroup, false);
  assert.equal(grouped[0].entries.length, 1);

  assert.equal(grouped[1].title, 'Приложение 2. Ответы');
  assert.equal(grouped[1].isAppendixGroup, true);
  assert.deepEqual(
    grouped[1].entries.map((e) => e.file.name),
    ['скан_2.jpg', 'скан_10.jpg'],
  );

  assert.equal(grouped[2].title, 'Приложение 10. Фото');
  assert.equal(grouped[2].isAppendixGroup, true);
  assert.deepEqual(
    grouped[2].entries.map((e) => e.file.name),
    ['фото_1.png', 'фото_2.png'],
  );
});

test('chapter dividers collect child titles, refuse merges, and round-trip via project JSON serialization', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
  );

  const divider1 = {
    id: secId++,
    sectionKind: 'chapter_divider' as const,
    title: 'Раздел I. Основной текст и реестр',
    chapterSubtitle: 'Базовые материалы обращения по ФЗ № 59-ФЗ',
    includeChapterToc: true,
    printTitleInBanner: false,
    headerMode: 'none' as const,
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [],
  };

  const divider2 = {
    ...divider1,
    id: secId++,
    title: 'Раздел II. Доказательная база',
    chapterSubtitle: '',
    includeChapterToc: false,
  };

  const list = [divider1, demo[0], demo[1], divider2];
  assert.equal(isChapterDivider(divider1), true);
  assert.equal(isChapterDivider(demo[0]), false);

  assert.deepEqual(getChapterChildTitles(list, 0), [
    'Коллективное обращение (обезличенный образец, Редакция 2)',
    'Приложение А. Сводный реестр источников и облачные зеркала (демо)',
  ]);
  assert.deepEqual(getChapterChildTitles(list, 3), []);

  // Merging into or from a chapter divider must be a safe no-op
  assert.equal(mergeSections(list, 1, 0).mergedTargetId, null);
  assert.equal(mergeSections(list, 0, 1).mergedTargetId, null);

  // Serialization + import round-trip preserves chapter divider metadata
  const exported = JSON.stringify(serializeProjectConfig(DEFAULT_SETTINGS, list, 'Тест глав'));
  const imported = mergeImportedProjectConfig(
    exported,
    [],
    () => secId++,
    () => srcId++,
  );
  assert.equal(imported.sections.length, 4);
  assert.equal(imported.sections[0].sectionKind, 'chapter_divider');
  assert.equal(imported.sections[0].chapterSubtitle, 'Базовые материалы обращения по ФЗ № 59-ФЗ');
  assert.equal(imported.sections[0].includeChapterToc, true);
  assert.equal(imported.sections[0].sources.length, 0);
  assert.equal(imported.sections[3].sectionKind, 'chapter_divider');
  assert.equal(imported.sections[3].includeChapterToc, false);
});

test('signature sheet identification groups multiple "Подписной лист" / "Подписные листы" files and folders into one composite section', () => {
  assert.equal(isSignatureSheetName('Подписной лист 1.pdf'), true);
  assert.equal(isSignatureSheetName('Подписные листы'), true);
  assert.equal(isSignatureSheetName('Подписной листы'), true);
  assert.equal(isSignatureSheetName('04_Подписной_лист-02.jpg'), true);
  assert.equal(isSignatureSheetName('Обращение.pdf'), false);

  assert.equal(isGenericSignatureSheetTitle('Подписной лист'), true);
  assert.equal(isGenericSignatureSheetTitle('Подписной лист 1'), true);
  assert.equal(isGenericSignatureSheetTitle('Подписные листы'), true);
  assert.equal(isGenericSignatureSheetTitle('Подписные листы (Екатеринбург)'), false);

  // Case 1: Multiple standalone signature-sheet files -> 1 composite section "Подписные листы" in natural order
  const multiFiles = groupIncomingFileEntries([
    { file: { name: 'Подписной лист 10.jpg' } },
    { file: { name: 'Обращение.pdf' } },
    { file: { name: 'Подписной лист 2.jpg' } },
    { file: { name: 'Подписные листы 1.pdf' } },
  ]);
  assert.equal(multiFiles.length, 2);
  assert.equal(multiFiles[0].title, 'Обращение');
  assert.equal(multiFiles[0].isSignatureSheetGroup, false);

  assert.equal(multiFiles[1].title, 'Подписные листы');
  assert.equal(multiFiles[1].isSignatureSheetGroup, true);
  assert.equal(multiFiles[1].isAppendixGroup, false);
  assert.deepEqual(
    multiFiles[1].entries.map((e) => e.file.name),
    ['Подписной лист 2.jpg', 'Подписной лист 10.jpg', 'Подписные листы 1.pdf'],
  );

  // Case 2: Folder named "Подписной листы" or "Подписной лист" (as subfolder or directly picked root)
  assert.deepEqual(
    findSignatureSheetFolderGroup('Дело/Подписной листы/скан_1.jpg'),
    { groupKey: 'дело/подписной листы', title: 'Подписной листы' },
  );
  assert.deepEqual(
    findSignatureSheetFolderGroup('скан_1.jpg', 'Подписной лист'),
    { groupKey: '__root__:подписной лист', title: 'Подписной лист' },
  );

  const rootSigFolder = groupIncomingFileEntries(
    [
      { file: { name: 'scan_10.jpg' }, relativePath: 'scan_10.jpg' },
      { file: { name: 'scan_2.jpg' }, relativePath: 'scan_2.jpg' },
    ],
    'Подписной листы',
  );
  assert.equal(rootSigFolder.length, 1);
  assert.equal(rootSigFolder[0].title, 'Подписные листы');
  assert.equal(rootSigFolder[0].isSignatureSheetGroup, true);
  assert.deepEqual(
    rootSigFolder[0].entries.map((e) => e.file.name),
    ['scan_2.jpg', 'scan_10.jpg'],
  );

  // Case 3: Folder "Подписной лист" inside project + loose signature sheet + appendix folder + main appeal
  const mixedBatch = groupIncomingFileEntries(
    [
      { file: { name: 'Обращение.pdf' }, relativePath: 'Дело/Обращение.pdf' },
      { file: { name: 'Подписной лист 3.pdf' }, relativePath: 'Дело/Подписной лист 3.pdf' },
      { file: { name: 'лист_1.jpg' }, relativePath: 'Дело/Подписной лист/лист_1.jpg' },
      { file: { name: 'лист_2.jpg' }, relativePath: 'Дело/Подписной лист/вложенная/лист_2.jpg' },
      { file: { name: 'ответ_1.pdf' }, relativePath: 'Дело/Приложение 1. Ответы/ответ_1.pdf' },
      { file: { name: 'ответ_2.pdf' }, relativePath: 'Дело/Приложение 1. Ответы/ответ_2.pdf' },
    ],
    'Дело',
  );
  assert.equal(mixedBatch.length, 3);
  assert.equal(mixedBatch[0].title, 'Обращение');
  assert.equal(mixedBatch[1].title, 'Подписные листы');
  assert.equal(mixedBatch[1].isSignatureSheetGroup, true);
  assert.equal(mixedBatch[1].entries.length, 3);
  assert.equal(mixedBatch[2].title, 'Приложение 1. Ответы');
  assert.equal(mixedBatch[2].isAppendixGroup, true);
  assert.equal(mixedBatch[2].entries.length, 2);

  // Case 4: Descriptive signature-sheet folder keeps its custom name
  const namedSigFolder = groupIncomingFileEntries(
    [
      { file: { name: 'p1.jpg' }, relativePath: 'Дело/Подписные листы (район ЦАО)/p1.jpg' },
      { file: { name: 'p2.jpg' }, relativePath: 'Дело/Подписные листы (район ЦАО)/p2.jpg' },
    ],
    'Дело',
  );
  assert.equal(namedSigFolder.length, 1);
  assert.equal(namedSigFolder[0].title, 'Подписные листы (район ЦАО)');
  assert.equal(namedSigFolder[0].isSignatureSheetGroup, true);

  // Case 5: Existing signature-sheet section lookup skips chapter dividers and appendix sections
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
  );
  assert.equal(findExistingSignatureSheetSectionIndex(demo), -1);
  demo.push({
    ...demo[0],
    id: secId++,
    title: 'Приложение 5. Подписные листы',
  });
  assert.equal(findExistingSignatureSheetSectionIndex(demo), -1);
  demo.push({
    ...demo[0],
    id: secId++,
    title: 'Подписной лист 1',
  });
  assert.equal(findExistingSignatureSheetSectionIndex(demo), 3);
});

test('computeSha256HexFallback matches Node crypto SHA-256 across empty, Cyrillic, and multi-block binary inputs', () => {
  const samples = [
    new Uint8Array(0),
    new TextEncoder().encode('abc'),
    new TextEncoder().encode('Обращение граждан РФ по ФЗ № 59-ФЗ и Подписные листы'),
    new Uint8Array(Array.from({ length: 1024 }, (_, i) => (i * 31) & 0xff)),
  ];
  for (const sample of samples) {
    const expected = createHash('sha256').update(sample).digest('hex');
    assert.equal(computeSha256HexFallback(sample), expected);
  }
});

test('deriveAutoProjectTitle prefers first text document section, skips dividers/placeholders/signature sheets, and projectTitleLocked round-trips', () => {
  assert.equal(DEFAULT_PROJECT_TITLE, 'Проект обращения');
  assert.equal(deriveAutoProjectTitle([]), null);

  let secId = 1;
  let srcId = 1;
  const emptyCache = {
    rawBuffer: null,
    pdfJsDoc: null,
    extractedText: null,
    renderedWidth: 0,
    renderedBw: null,
    canvases: {},
    viewports: {},
  };

  const dividerOnly = [
    {
      id: secId++,
      sectionKind: 'chapter_divider' as const,
      title: 'Раздел I. Документы',
      printTitleInBanner: false,
      headerMode: 'none' as const,
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
  ];
  assert.equal(deriveAutoProjectTitle(dividerOnly), null);

  // Image section first, then signature sheet, then text file -> should pick text file section
  const mixed = [
    ...dividerOnly,
    {
      id: secId++,
      title: 'Фото_перекрёстка',
      printTitleInBanner: false,
      headerMode: 'top_banner' as const,
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [
        {
          id: srcId++,
          kind: 'file' as const,
          file: null,
          fileHandle: null,
          fileName: 'Фото_перекрёстка.jpg',
          fileSizeKB: 120,
          fileType: 'image' as const,
          mode: 'compress_all' as const,
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: emptyCache,
        },
      ],
    },
    {
      id: secId++,
      title: 'Подписные листы',
      printTitleInBanner: false,
      headerMode: 'top_banner' as const,
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [
        {
          id: srcId++,
          kind: 'file' as const,
          file: null,
          fileHandle: null,
          fileName: 'Подписной лист 1.txt',
          fileSizeKB: 4,
          fileType: 'text' as const,
          mode: 'vector_text' as const,
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: emptyCache,
        },
      ],
    },
    {
      id: secId++,
      title: 'Обращение по регулированию СИМ',
      printTitleInBanner: false,
      headerMode: 'top_banner' as const,
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [
        {
          id: srcId++,
          kind: 'file' as const,
          file: null,
          fileHandle: null,
          fileName: 'Обращение по регулированию СИМ.docx',
          fileSizeKB: 32,
          fileType: 'docx' as const,
          mode: 'vector_text' as const,
          bwScan: false,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: emptyCache,
        },
      ],
    },
  ];
  assert.equal(deriveAutoProjectTitle(mixed), 'Обращение по регулированию СИМ');

  // If only image section exists (no text document yet), fall back to first non-signature document
  assert.equal(deriveAutoProjectTitle(mixed.slice(0, 2)), 'Фото_перекрёстка');

  // Placeholder titles are skipped
  const placeholderSec = [
    {
      ...mixed[3],
      id: secId++,
      title: 'Текст обращения / Пояснительная записка',
    },
  ];
  assert.equal(deriveAutoProjectTitle(placeholderSec), null);

  // Serialization round-trip preserves projectTitleLocked
  const exportedLocked = JSON.stringify(
    serializeProjectConfig(DEFAULT_SETTINGS, mixed, 'Зафиксированное имя', '', true),
  );
  const importedLocked = mergeImportedProjectConfig(
    exportedLocked,
    [],
    () => secId++,
    () => srcId++,
  );
  assert.equal(importedLocked.projectTitle, 'Зафиксированное имя');
  assert.equal(importedLocked.projectTitleLocked, true);
});

test('clampNavWidth enforces min, max, and viewport-proportional bounds cleanly', () => {
  assert.equal(clampNavWidth(120, 1440), MIN_NAV_WIDTH);
  assert.equal(clampNavWidth(340, 1440), 340);
  assert.equal(clampNavWidth(700, 1440), MAX_NAV_WIDTH);
  // Narrow desktop viewport (1024px) caps at 42% (~430px)
  assert.equal(clampNavWidth(460, 1024), 430);
  assert.equal(clampNavWidth(Number.NaN, 1440), DEFAULT_NAV_WIDTH);
});

test('folder project JSON detection validates format, compares Unix timestamps to pick newest, and finds unreferenced folder files', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
  );

  // Unrelated JSONs must be rejected
  assert.equal(
    parseAppealProjectJsonCandidate('{"name":"my-app","version":"1.0.0"}', 'package.json'),
    null,
  );
  assert.equal(parseAppealProjectJsonCandidate('not-json', 'broken.json'), null);
  assert.equal(parseAppealProjectJsonCandidate('[1,2,3]', 'array.json'), null);

  const t1 = 1764800000000;
  const t2 = 1764803600000;
  const olderPayload = serializeProjectConfig(DEFAULT_SETTINGS, demo, 'Старая версия', 'Дело', false, {
    createdAtUnix: t1,
    savedAtUnix: t1,
  });
  const newerPayload = serializeProjectConfig(DEFAULT_SETTINGS, demo, 'Актуальная версия', 'Дело', true, {
    createdAtUnix: t1,
    savedAtUnix: t2,
  });

  assert.equal(newerPayload.format, PROJECT_CONFIG_FORMAT);
  assert.equal(newerPayload.createdAtUnix, t1);
  assert.equal(newerPayload.savedAtUnix, t2);
  assert.equal(newerPayload.savedAtIso, new Date(t2).toISOString());

  const candOlder = parseAppealProjectJsonCandidate(
    JSON.stringify(olderPayload),
    'appeal-project.json',
    'appeal-project.json',
  );
  const candNewer = parseAppealProjectJsonCandidate(
    JSON.stringify(newerPayload),
    'Обращение_проект.json',
    'Обращение_проект.json',
  );
  // Legacy v5 file without `format` field should still be accepted via structural check
  const legacyRaw = JSON.stringify({
    version: 5,
    projectTitle: 'Старый формат v5',
    settings: DEFAULT_SETTINGS,
    sections: [],
  });
  const candLegacy = parseAppealProjectJsonCandidate(legacyRaw, 'legacy.json', 'legacy.json', t1 - 5000);

  assert.ok(candOlder && candNewer && candLegacy);
  const winner = selectLatestProjectJsonCandidate([candLegacy, candOlder, candNewer]);
  assert.equal(winner?.fileName, 'Обращение_проект.json');
  assert.equal(winner?.savedAtUnix, t2);

  // Tie-break prefers root canonical filename
  const candTieCanon = parseAppealProjectJsonCandidate(
    JSON.stringify(newerPayload),
    DEFAULT_FOLDER_PROJECT_FILENAME,
    DEFAULT_FOLDER_PROJECT_FILENAME,
  );
  assert.ok(candTieCanon);
  assert.equal(
    selectLatestProjectJsonCandidate([candNewer, candTieCanon])?.fileName,
    DEFAULT_FOLDER_PROJECT_FILENAME,
  );

  // mergeImportedProjectConfig restores createdAtUnix and savedAtUnix
  const restored = mergeImportedProjectConfig(
    JSON.stringify(newerPayload),
    [],
    () => secId++,
    () => srcId++,
  );
  assert.equal(restored.createdAtUnix, t1);
  assert.equal(restored.savedAtUnix, t2);

  // findUnreferencedFolderFiles detects only files not yet attached to sections
  const sectionsWithOneFile = [
    {
      ...demo[0],
      sources: [
        {
          ...demo[0].sources[0],
          kind: 'file' as const,
          fileName: 'Обращение.pdf',
          relativePath: '01_Основное/Обращение.pdf',
        },
      ],
    },
  ];
  const f1 = new File(['a'], 'Обращение.pdf', { type: 'application/pdf' });
  const f2 = new File(['b'], 'Новый_ответ.pdf', { type: 'application/pdf' });
  const unref = findUnreferencedFolderFiles(sectionsWithOneFile, [
    { file: f1, relativePath: 'Дело/01_Основное/Обращение.pdf' },
    { file: f2, relativePath: 'Дело/02_Ответы/Новый_ответ.pdf' },
  ]);
  assert.equal(unref.length, 1);
  assert.equal(unref[0].file.name, 'Новый_ответ.pdf');
});

test('parseAppendixOrderKey and insertSectionsWithAppendixOrder place numbered and lettered appendices in exact ordinal order', () => {
  // Numeric parsing
  assert.deepEqual(parseAppendixOrderKey('Приложение 3'), {
    scheme: 'number',
    major: 3,
    subNumber: 0,
    subLetter: '',
  });
  assert.deepEqual(parseAppendixOrderKey('05. Приложение № 12 — Ответ ведомства'), {
    scheme: 'number',
    major: 12,
    subNumber: 0,
    subLetter: '',
  });
  assert.deepEqual(parseAppendixOrderKey('Приложение 2.1 — Таблица'), {
    scheme: 'number',
    major: 2,
    subNumber: 1,
    subLetter: '',
  });
  assert.deepEqual(parseAppendixOrderKey('Приложение 2а'), {
    scheme: 'number',
    major: 2,
    subNumber: 0,
    subLetter: 'а',
  });

  // Cyrillic alphabet order including Ё between Е and Ж
  const keyE = parseAppendixOrderKey('Приложение Е');
  const keyYo = parseAppendixOrderKey('Приложение Ё');
  const keyZh = parseAppendixOrderKey('Приложение Ж — Фотофиксация');
  const keyZhLower = parseAppendixOrderKey('приложение ж');
  const keyQuoted = parseAppendixOrderKey('Приложение «Ж» — Скан');
  assert.ok(keyE && keyYo && keyZh && keyZhLower && keyQuoted);
  assert.equal(keyE.scheme, 'cyrillic');
  assert.equal(keyZh.major, keyZhLower.major);
  assert.equal(keyZh.major, keyQuoted.major);
  assert.ok(compareAppendixOrderKeys(keyE, keyYo)! < 0);
  assert.ok(compareAppendixOrderKeys(keyYo, keyZh)! < 0);

  // Latin letter appendices (English prefix)
  const keyA = parseAppendixOrderKey('Appendix A');
  const keyC = parseAppendixOrderKey('Appendix C — Report');
  assert.ok(keyA && keyC);
  assert.equal(keyA.scheme, 'latin');
  assert.ok(compareAppendixOrderKeys(keyA, keyC)! < 0);
  // Different schemes aren't cross-compared
  assert.equal(compareAppendixOrderKeys(keyA, keyE), null);

  // Russian prefix + accidentally typed Latin homoglyph (e.g. Latin 'E' or 'A') maps to Cyrillic
  const keyHomoglyphE = parseAppendixOrderKey('Приложение E — Оценка');
  const keyD = parseAppendixOrderKey('Приложение\u00a0Д(таблица)');
  const keyAbbrD = parseAppendixOrderKey('Прил. Д — Расчёт');
  assert.ok(keyHomoglyphE && keyD && keyAbbrD);
  assert.equal(keyHomoglyphE.scheme, 'cyrillic');
  assert.equal(keyD.scheme, 'cyrillic');
  assert.equal(keyD.major, keyAbbrD.major);
  assert.ok(compareAppendixOrderKeys(keyD, keyHomoglyphE)! < 0);

  // Guard against Russian prepositions / non-numbered phrases
  assert.equal(parseAppendixOrderKey('Приложение к обращению'), null);
  assert.equal(parseAppendixOrderKey('Приложение_к_обращению'), null);
  assert.equal(parseAppendixOrderKey('Приложение в Госдуму'), null);
  assert.equal(parseAppendixOrderKey('Приложение о нарушениях'), null);
  assert.equal(parseAppendixOrderKey('Приложение (составное из нескольких файлов)'), null);
  assert.equal(parseAppendixOrderKey('Обращение граждан'), null);

  // Uppercase "Приложение К — Ответ" IS recognized as Cyrillic letter К
  const keyK = parseAppendixOrderKey('Приложение К — Ответ');
  assert.ok(keyK);
  assert.equal(keyK.scheme, 'cyrillic');
  assert.ok(compareAppendixOrderKeys(keyZh, keyK)! < 0);

  // Insertion tests
  let nextId = 1;
  const makeSec = (title: string) => ({
    id: nextId++,
    title,
    printTitleInBanner: false,
    headerMode: 'top_banner' as const,
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [],
  });

  // Numeric: insert Приложение 3 between 2 and 4, Приложение 1 before 2, Приложение 10 after 4
  const baseNumeric = [
    makeSec('Обращение'),
    makeSec('Приложение 2 — Схема'),
    makeSec('Приложение 4 — Справка'),
    makeSec('Подписные листы'),
  ];
  const r1 = insertSectionsWithAppendixOrder(baseNumeric, [
    makeSec('Приложение 3 — Расчёт'),
    makeSec('Приложение 1 — Выписка'),
    makeSec('Приложение 10 — Архив'),
  ]);
  assert.deepEqual(
    r1.sections.map((s) => s.title),
    [
      'Обращение',
      'Приложение 1 — Выписка',
      'Приложение 2 — Схема',
      'Приложение 3 — Расчёт',
      'Приложение 4 — Справка',
      'Приложение 10 — Архив',
      'Подписные листы',
    ],
  );
  assert.equal(r1.autoOrderedCount, 3);

  // Cyrillic: insert Приложение Ж and Приложение Ё in exact Russian alphabetical order
  const baseCyrillic = [
    makeSec('Обращение'),
    makeSec('Приложение А — Договор'),
    makeSec('Приложение Е — Ответ'),
    makeSec('Приложение И — Таблица'),
    makeSec('Подписные листы'),
  ];
  const r2 = insertSectionsWithAppendixOrder(baseCyrillic, [
    makeSec('Приложение Ж — Фото'),
    makeSec('Приложение Ё — Карта'),
  ]);
  assert.deepEqual(
    r2.sections.map((s) => s.title),
    [
      'Обращение',
      'Приложение А — Договор',
      'Приложение Е — Ответ',
      'Приложение Ё — Карта',
      'Приложение Ж — Фото',
      'Приложение И — Таблица',
      'Подписные листы',
    ],
  );
  assert.equal(r2.autoOrderedCount, 2);

  // Non-appendix section appends at the end without disturbing existing order
  const r3 = insertSectionsWithAppendixOrder(r2.sections, [makeSec('Сопроводительное письмо')]);
  assert.equal(r3.sections[r3.sections.length - 1].title, 'Сопроводительное письмо');
  assert.equal(r3.autoOrderedCount, 0);
});

test('extractSourceToSection enables printTitleInBanner and top_banner by default when extracted source is a signature sheet', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
  );
  const parent = {
    ...demo[0],
    sources: [
      ...demo[0].sources,
      {
        ...demo[0].sources[0],
        id: srcId++,
        kind: 'file' as const,
        fileName: 'Подписной лист 1.jpg',
        fileType: 'image' as const,
      },
    ],
  };
  const extracted = extractSourceToSection([parent], 0, 1, () => secId++);
  assert.equal(extracted.next.length, 2);
  assert.equal(extracted.next[1].title, 'Подписной лист 1');
  assert.equal(extracted.next[1].printTitleInBanner, true);
  assert.equal(extracted.next[1].headerMode, 'top_banner');
  assert.equal(extracted.next[1].showCloudPanel, true);
});

test('orientation detection, resolution, A4 dimensions, and pageOrientation serialization round-trip cleanly', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
  );

  // Default inline text section detects portrait
  assert.equal(getSectionDetectedOrientation(demo[0]), 'portrait');

  // Single landscape source detects landscape
  const landscapeSec = {
    ...demo[0],
    id: secId++,
    pageOrientation: 'landscape' as const,
    sources: [{ ...demo[0].sources[0], detectedOrientation: 'landscape' as const }],
  };
  assert.equal(getSectionDetectedOrientation(landscapeSec), 'landscape');

  // Mixed portrait + landscape sources detect mixed
  const mixedSec = {
    ...demo[0],
    id: secId++,
    sources: [
      { ...demo[0].sources[0], id: srcId++, detectedOrientation: 'portrait' as const },
      { ...demo[0].sources[0], id: srcId++, detectedOrientation: 'landscape' as const },
    ],
  };
  assert.equal(getSectionDetectedOrientation(mixedSec), 'mixed');

  // Override resolution
  assert.equal(resolveOrientationForTextSource('auto', 'landscape'), 'landscape');
  assert.equal(resolveOrientationForTextSource('auto', 'portrait'), 'portrait');
  assert.equal(resolveOrientationForTextSource('portrait', 'landscape'), 'portrait');
  assert.equal(resolveOrientationForTextSource('landscape', 'portrait'), 'landscape');

  // Page dimensions match native in auto mode and switch cleanly when overridden
  assert.deepEqual(resolvePageDimensions('auto', A4_LANDSCAPE), A4_LANDSCAPE);
  assert.deepEqual(resolvePageDimensions('portrait', A4_LANDSCAPE), A4_PORTRAIT);
  assert.deepEqual(resolvePageDimensions('landscape', A4_PORTRAIT), A4_LANDSCAPE);
  assert.deepEqual(resolvePageDimensions('portrait', { width: 500, height: 700 }), {
    width: 500,
    height: 700,
  });
  assert.ok(A4_LANDSCAPE.width > A4_LANDSCAPE.height);
  assert.ok(A4_PORTRAIT.height > A4_PORTRAIT.width);

  // Serialization & import preserve pageOrientation
  demo[0].pageOrientation = 'portrait';
  demo[1].pageOrientation = 'landscape';
  const exported = JSON.stringify(serializeProjectConfig(DEFAULT_SETTINGS, demo, 'Ориентация'));
  const imported = mergeImportedProjectConfig(
    exported,
    [],
    () => secId++,
    () => srcId++,
  );
  assert.equal(imported.sections[0].pageOrientation, 'portrait');
  assert.equal(imported.sections[1].pageOrientation, 'landscape');
});

test('backwards compatibility recovers maximum structure and fills safe defaults for v1 array, v2 HTML prototype, partial/BOM, and aliased JSONs', () => {
  let secId = 1;
  let srcId = 1;

  // 1. Real v2 HTML prototype JSON (from original standalone version: version: 2, no format/projectTitle/embedTemplateInPdf/fileType/relativePath/pageOrientation)
  const v2Json = `\uFEFF${JSON.stringify({
    version: 2,
    settings: {
      preset: '4850',
      targetLimitKB: '4850',
      resPx: '1500',
      jpegQual: '0.62',
      pageNumberPos: 'top_right',
    },
    sections: [
      {
        title: 'Обращение в Правительство РФ',
        printTitleInBanner: false,
        headerMode: 'top_banner',
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        sourcesMeta: [
          {
            kind: 'file',
            fileName: 'Обращение.docx',
            mode: 'vector_text',
            bwScan: false,
            pageRange: '',
            inlineHeading: '',
            inlineText: '',
          },
        ],
      },
      {
        title: 'Подписные листы',
        sourcesMeta: [
          { kind: 'file', fileName: 'Лист_1.jpg' },
          { kind: 'inline_text', inlineHeading: 'Пояснение', inlineText: 'Собрано 120 подписей.' },
        ],
      },
    ],
  })}`;

  // Folder auto-discovery MUST accept v2 JSON now
  const v2Candidate = parseAppealProjectJsonCandidate(v2Json, 'appeal_compiler_project.json', 'appeal_compiler_project.json', 1750000000000);
  assert.ok(v2Candidate);
  assert.equal(v2Candidate.sourceVersion, 2);
  assert.equal(v2Candidate.sectionsCount, 2);
  assert.equal(v2Candidate.savedAtUnix, 1750000000000);

  const importedV2 = mergeImportedProjectConfig(
    v2Json,
    [],
    () => secId++,
    () => srcId++,
  );
  assert.equal(importedV2.sourceVersion, 2);
  assert.equal(importedV2.upgradedFromLegacy, true);
  assert.equal(importedV2.settings.preset, '4850');
  assert.equal(importedV2.settings.targetLimitKB, 4850);
  assert.equal(importedV2.settings.resPx, 1500);
  assert.equal(importedV2.settings.jpegQual, 0.62);
  assert.equal(importedV2.settings.pageNumberPos, 'top_right');
  assert.equal(importedV2.settings.embedTemplateInPdf, DEFAULT_SETTINGS.embedTemplateInPdf);
  assert.equal(importedV2.sections.length, 2);
  assert.equal(importedV2.sections[0].sources[0].kind, 'missing_file');
  assert.equal(importedV2.sections[0].sources[0].fileType, 'docx');
  assert.equal(importedV2.sections[0].sources[0].relativePath, 'Обращение.docx');
  // Signature sheet with omitted printTitleInBanner/headerMode gets smart defaults!
  assert.equal(importedV2.sections[1].printTitleInBanner, true);
  assert.equal(importedV2.sections[1].headerMode, 'top_banner');
  assert.equal(importedV2.sections[1].showCloudPanel, true);
  assert.equal(importedV2.sections[1].sources.length, 2);
  assert.equal(importedV2.sections[1].sources[0].fileType, 'image');
  assert.equal(importedV2.sections[1].sources[0].mode, 'compress_all');
  assert.equal(importedV2.sections[1].sources[1].kind, 'inline_text');
  assert.equal(importedV2.sections[1].sources[1].inlineText, 'Собрано 120 подписей.');

  // 2. Legacy v1 raw top-level array of sections (no version, no settings)
  const v1ArrayJson = JSON.stringify([
    {
      title: 'Приложение А — Таблица',
      headerMode: 'bottom',
      orientation: 'horizontal',
      cloudLinks: ['https://disk.yandex.ru/d/legacy-v1'],
      sources: [
        '01_Таблицы/Таблица.html',
        { url: 'https://docs.google.com/document/d/abc123/edit', name: 'ГДок' },
        null,
      ],
    },
    null,
  ]);
  const v1Candidate = parseAppealProjectJsonCandidate(v1ArrayJson, 'old_v1.json');
  assert.ok(v1Candidate);
  assert.equal(v1Candidate.sourceVersion, 1);

  const importedV1 = mergeImportedProjectConfig(
    v1ArrayJson,
    [],
    () => secId++,
    () => srcId++,
  );
  assert.equal(importedV1.sourceVersion, 1);
  assert.equal(importedV1.upgradedFromLegacy, true);
  assert.deepEqual(importedV1.settings, DEFAULT_SETTINGS);
  assert.equal(importedV1.sections.length, 1);
  assert.equal(importedV1.skippedEntriesCount, 2); // 1 null section + 1 null source
  assert.equal(importedV1.sections[0].headerMode, 'bottom_banner');
  assert.equal(importedV1.sections[0].pageOrientation, 'landscape');
  assert.equal(importedV1.sections[0].showCloudPanel, true);
  assert.equal(importedV1.sections[0].cloudLinks[0].url, 'https://disk.yandex.ru/d/legacy-v1');
  assert.equal(importedV1.sections[0].sources.length, 2);
  assert.equal(importedV1.sections[0].sources[0].kind, 'missing_file');
  assert.equal(importedV1.sections[0].sources[0].fileName, 'Таблица.html');
  assert.equal(importedV1.sections[0].sources[0].relativePath, '01_Таблицы/Таблица.html');
  assert.equal(importedV1.sections[0].sources[0].fileType, 'text');
  assert.equal(importedV1.sections[0].sources[0].mode, 'vector_text');
  assert.equal(importedV1.sections[0].sources[1].kind, 'web_doc');
  assert.equal(importedV1.sections[0].sources[1].sourceUrl, 'https://docs.google.com/document/d/abc123/edit');

  // 3. Partial/quirky JSON with percentage jpegQual, unknown preset, Unix seconds timestamp, and wrapped project
  const quirkyJson = JSON.stringify({
    project: {
      version: 3,
      name: 'Проект из v3',
      updatedAt: 1764000000, // Unix seconds (10 digits)
      settings: {
        preset: 'obsolete_preset',
        targetLimitKB: 3200,
        jpegQual: 55, // percentage -> 0.55
        pageNumberPos: 'invalid_pos',
      },
      sections: [
        {
          type: 'chapter',
          heading: 'Раздел I. Доказательства',
          subtitle: 'Официальные ответы',
        },
        {
          fileName: 'Скан_ответа.pdf',
          mode: 'hybrid',
          bw: 'true',
          pages: '1-3',
          size: 2500000,
        },
      ],
    },
  });
  const quirkyCand = parseAppealProjectJsonCandidate(quirkyJson, 'v3_export.json');
  assert.ok(quirkyCand);
  assert.equal(quirkyCand.savedAtUnix, 1764000000 * 1000);

  const importedQuirky = mergeImportedProjectConfig(
    quirkyJson,
    [],
    () => secId++,
    () => srcId++,
  );
  assert.equal(importedQuirky.projectTitle, 'Проект из v3');
  assert.equal(importedQuirky.savedAtUnix, 1764000000 * 1000);
  assert.equal(importedQuirky.settings.preset, 'custom');
  assert.equal(importedQuirky.settings.targetLimitKB, 3200);
  assert.equal(importedQuirky.settings.jpegQual, 0.55);
  assert.equal(importedQuirky.settings.resPx, DEFAULT_SETTINGS.resPx);
  assert.equal(importedQuirky.settings.pageNumberPos, DEFAULT_SETTINGS.pageNumberPos);
  assert.equal(importedQuirky.sections.length, 2);
  assert.equal(importedQuirky.sections[0].sectionKind, 'chapter_divider');
  assert.equal(importedQuirky.sections[0].title, 'Раздел I. Доказательства');
  assert.equal(importedQuirky.sections[0].chapterSubtitle, 'Официальные ответы');
  assert.equal(importedQuirky.sections[0].includeChapterToc, true);
  assert.equal(importedQuirky.sections[1].title, 'Скан_ответа');
  assert.equal(importedQuirky.sections[1].sources[0].mode, 'hybrid_p1_vector');
  assert.equal(importedQuirky.sections[1].sources[0].bwScan, true);
  assert.equal(importedQuirky.sections[1].sources[0].pageRange, '1-3');
  assert.equal(importedQuirky.sections[1].sources[0].fileSizeBytes, 2500000);

  // 4. Unrelated JSONs are still cleanly rejected
  assert.equal(parseAppealProjectJsonCandidate('{"sections":[{"id":1,"foo":"bar"}]}', 'other.json'), null);
  assert.throws(() =>
    mergeImportedProjectConfig('{"foo":"bar"}', [], () => secId++, () => srcId++),
  );
});

test('English locale support: Appendix/Exhibit/Annex ordering, Signature Sheets grouping, summary text, filenames, and privacy scanner', () => {
  // English appendix/exhibit/annex ordering
  const keyA = parseAppendixOrderKey('Appendix A — Traffic Study');
  const keyB = parseAppendixOrderKey('Exhibit B — Photos');
  const keyC = parseAppendixOrderKey('Annex C — Municipal Response');
  assert.ok(keyA && keyB && keyC);
  assert.equal(keyA.scheme, 'latin');
  assert.ok(compareAppendixOrderKeys(keyA, keyB)! < 0);
  assert.ok(compareAppendixOrderKeys(keyB, keyC)! < 0);

  const key2 = parseAppendixOrderKey('Appendix 2 — Map');
  const key10 = parseAppendixOrderKey('Exhibit No. 10 — Cost Analysis');
  assert.ok(key2 && key10);
  assert.equal(key2.scheme, 'number');
  assert.ok(compareAppendixOrderKeys(key2, key10)! < 0);

  // English folder & signature sheet auto-grouping
  const enEntries = [
    {
      file: new File(['petition'], 'Main_Petition.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
      handle: null,
      relativePath: 'PetitionFolder/Main_Petition.docx',
    },
    {
      file: new File(['img1'], 'photo_1.jpg', { type: 'image/jpeg' }),
      handle: null,
      relativePath: 'PetitionFolder/Appendix 1 — Evidence/photo_1.jpg',
    },
    {
      file: new File(['img2'], 'photo_2.jpg', { type: 'image/jpeg' }),
      handle: null,
      relativePath: 'PetitionFolder/Appendix 1 — Evidence/photo_2.jpg',
    },
    {
      file: new File(['s1'], 'Signature Sheet 1.jpg', { type: 'image/jpeg' }),
      handle: null,
      relativePath: 'PetitionFolder/Signature Sheet 1.jpg',
    },
    {
      file: new File(['s2'], 'Signature Sheet 2.jpg', { type: 'image/jpeg' }),
      handle: null,
      relativePath: 'PetitionFolder/Signature Sheet 2.jpg',
    },
  ];
  const groups = groupIncomingFileEntries(enEntries, 'PetitionFolder');
  assert.equal(groups.length, 3);
  assert.equal(groups[1].isSignatureSheetGroup, true);
  assert.equal(groups[1].entries.length, 2);
  assert.equal(groups[2].isAppendixGroup, true);
  assert.equal(groups[2].entries.length, 2);

  // English demo package, summary text, filenames, and privacy scanner
  let secId = 1;
  let srcId = 1;
  const enDemo = createDemoSections(() => secId++, () => srcId++, 'en');
  assert.equal(enDemo.length, 2);
  assert.match(enDemo[0].title, /Petition/i);

  const enSummary = buildSummaryText({
    sections: enDemo,
    totalPages: 4,
    totalKB: 640,
    sha256Hex: 'a'.repeat(64),
    locale: 'en',
  });
  assert.match(enSummary, /Petition Attachment/i);
  assert.match(enSummary, /4 pp\./i);
  assert.match(enSummary, /SHA-256 checksum:/);

  const fixedTs = new Date(2026, 11, 4, 15, 30, 45).getTime();
  assert.equal(
    buildProjectFileName('Transit Petition', 'project_json', undefined, fixedTs, 'en'),
    'Transit_Petition_project_2026-12-04_15-30-45.json',
  );
  assert.equal(
    buildProjectFileName('Transit Petition', 'compressed_pdf', '640KB', undefined, 'en'),
    'Transit_Petition_640KB.pdf',
  );

  // English privacy scanner catches signature sheets, email, phone, and Apt/Suite
  const riskyEn = [
    {
      ...enDemo[0],
      id: 99,
      title: 'Signature Sheets — District 4',
      sources: [
        {
          ...enDemo[0].sources[0],
          inlineText: 'Contact jane.doe@example.org or +1 415 555 0199, Apt. 42.',
        },
      ],
    },
  ];
  const keyN = parseAppendixOrderKey('Appendix N — Notes');
  assert.ok(keyN);
  assert.equal(keyN.scheme, 'latin');
  assert.ok(compareAppendixOrderKeys(keyC, keyN)! < 0);

  const risks = scanPrivacyRisks(riskyEn, 'en');
  const codes = new Set(risks.map((r) => r.code));
  assert.equal(codes.has('signature_sheet'), true);
  assert.equal(codes.has('email'), true);
  assert.equal(codes.has('phone'), true);
  assert.equal(codes.has('address'), true);
});

test('classifySectionVisualCategory assigns semantic color categories with precedence and RU/EN labels', () => {
  const baseSection = (id: number, overrides: Partial<SectionItem> = {}): SectionItem => ({
    id,
    title: 'Документ',
    printTitleInBanner: false,
    headerMode: 'top_banner',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [],
    ...overrides,
  });

  const ruPackage: SectionItem[] = [
    baseSection(1, { sectionKind: 'chapter_divider', title: 'Глава I. Основное обращение' }),
    baseSection(2, { title: 'Коллективное обращение граждан по транспортной безопасности' }),
    baseSection(3, { title: 'Приложение 1 — Расчёт рисков' }),
    baseSection(4, { title: 'Приложение 2 — Подписные листы жителей' }),
    baseSection(5, { title: 'Фотофиксация перекрёстка' }),
    baseSection(6, {
      title: 'Скан-архив',
      sources: [
        {
          id: 101,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'Signature_Sheet_01.jpg',
          fileSizeKB: 120,
          fileType: 'image',
          mode: 'compress_all',
          bwScan: true,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: {
            rawBuffer: null,
            pdfJsDoc: null,
            extractedText: null,
            renderedWidth: 0,
            renderedBw: null,
            canvases: {},
            viewports: {},
          },
        },
      ],
    }),
  ];

  assert.equal(classifySectionVisualCategory(ruPackage[0], ruPackage, 0), 'chapter_divider');
  assert.equal(classifySectionVisualCategory(ruPackage[1], ruPackage, 1), 'main_appeal');
  assert.equal(classifySectionVisualCategory(ruPackage[2], ruPackage, 2), 'appendix');
  // Signature sheet takes precedence over appendix for PII visibility
  assert.equal(classifySectionVisualCategory(ruPackage[3], ruPackage, 3), 'signature_sheet');
  assert.equal(classifySectionVisualCategory(ruPackage[4], ruPackage, 4), 'document');
  // Source filename detection also triggers signature_sheet
  assert.equal(classifySectionVisualCategory(ruPackage[5], ruPackage, 5), 'signature_sheet');

  // Positional fallback: first non-placeholder primary document gets main_appeal when no title uses keywords
  const topicOnlyPackage: SectionItem[] = [
    baseSection(10, { sectionKind: 'chapter_divider', title: 'Part I' }),
    baseSection(11, { title: 'Street Lighting Safety Proposal' }),
    baseSection(12, { title: 'Exhibit A — Field Measurements' }),
    baseSection(13, { title: 'Site Photos' }),
    baseSection(14, { title: 'New section' }),
  ];
  assert.equal(classifySectionVisualCategory(topicOnlyPackage[0], topicOnlyPackage, 0), 'chapter_divider');
  assert.equal(classifySectionVisualCategory(topicOnlyPackage[1], topicOnlyPackage, 1), 'main_appeal');
  assert.equal(classifySectionVisualCategory(topicOnlyPackage[2], topicOnlyPackage, 2), 'appendix');
  assert.equal(classifySectionVisualCategory(topicOnlyPackage[3], topicOnlyPackage, 3), 'document');
  assert.equal(classifySectionVisualCategory(topicOnlyPackage[4], topicOnlyPackage, 4), 'document');

  // Explicit appeal appearing later prevents earlier cover/photo from stealing main_appeal
  const explicitLaterPackage: SectionItem[] = [
    baseSection(20, { title: 'Cover Map' }),
    baseSection(21, { title: 'Main Petition to City Council' }),
  ];
  assert.equal(classifySectionVisualCategory(explicitLaterPackage[0], explicitLaterPackage, 0), 'document');
  assert.equal(classifySectionVisualCategory(explicitLaterPackage[1], explicitLaterPackage, 1), 'main_appeal');

  // Bilingual labels
  assert.equal(getSectionCategoryLabel('main_appeal', 'ru'), 'Обращение');
  assert.equal(getSectionCategoryLabel('main_appeal', 'en'), 'Main Appeal');
  assert.equal(getSectionCategoryLabel('signature_sheet', 'ru'), 'Подписной лист');
  assert.equal(getSectionCategoryLabel('signature_sheet', 'en'), 'Signature Sheet');
  assert.equal(getSectionCategoryLabel('appendix', 'ru'), 'Приложение');
  assert.equal(getSectionCategoryLabel('appendix', 'en'), 'Appendix');
  assert.equal(getSectionCategoryLabel('chapter_divider', 'ru'), 'Глава');
  assert.equal(getSectionCategoryLabel('chapter_divider', 'en'), 'Chapter Divider');
  assert.equal(getSectionCategoryLabel('document', 'ru'), 'Документ');
  assert.equal(getSectionCategoryLabel('document', 'en'), 'Document');
});

test('mixed drop of an Appendix folder alongside loose Appendix files and Signature Sheets keeps each standalone file separate', () => {
  const folderName = 'Приложение З. Официальные ответы Департамента транспорта';
  const mixedDrop = [
    { file: { name: 'img_2026_11_18_16_10_11.PDF' }, relativePath: `${folderName}/img_2026_11_18_16_10_11.PDF` },
    { file: { name: 'ВУШ.pdf' }, relativePath: `${folderName}/ВУШ.pdf` },
    { file: { name: 'Юрент, Яндекс.pdf' }, relativePath: `${folderName}/Юрент, Яндекс.pdf` },
    { file: { name: 'Подписной лист - 01.jpg' }, relativePath: 'Подписной лист - 01.jpg' },
    { file: { name: 'Подписной лист - 02.jpg' }, relativePath: 'Подписной лист - 02.jpg' },
    { file: { name: 'Приложение А. Опросы.html' }, relativePath: 'Приложение А. Опросы.html' },
    { file: { name: 'Приложение Б. Меры.html' }, relativePath: 'Приложение Б. Меры.html' },
    { file: { name: 'Приложение В. Опыт.html' }, relativePath: 'Приложение В. Опыт.html' },
    { file: { name: 'Приложение Г. Подсчёт..pdf' }, relativePath: 'Приложение Г. Подсчёт..pdf' },
    { file: { name: 'Приложение Е. Оценка.html' }, relativePath: 'Приложение Е. Оценка.html' },
    { file: { name: 'Приложение Ж. Реестр.html' }, relativePath: 'Приложение Ж. Реестр.html' },
  ];

  // Both without rootFolderName (fixed handleDrop) and even if sibling folderName is mistakenly passed
  for (const passedRoot of [undefined, folderName]) {
    const groups = groupIncomingFileEntries(mixedDrop, passedRoot);
    // 1 composite Signature Sheets + 6 standalone Appendices (А, Б, В, Г, Е, Ж) + 1 composite folder Appendix З = 8 sections
    assert.equal(groups.length, 8);

    const sigGroup = groups.find((g) => g.isSignatureSheetGroup);
    assert.ok(sigGroup);
    assert.equal(sigGroup.title, 'Подписные листы');
    assert.equal(sigGroup.entries.length, 2);

    const folderGroups = groups.filter((g) => g.isAppendixGroup);
    assert.equal(folderGroups.length, 1);
    assert.equal(folderGroups[0].title, folderName);
    assert.equal(folderGroups[0].entries.length, 3);

    const standaloneTitles = groups
      .filter((g) => !g.isAppendixGroup && !g.isSignatureSheetGroup)
      .map((g) => g.title);
    assert.equal(standaloneTitles.length, 6);
    assert.deepEqual(
      standaloneTitles.map((t) => t.slice(0, 12)),
      [
        'Приложение А',
        'Приложение Б',
        'Приложение В',
        'Приложение Г',
        'Приложение Е',
        'Приложение Ж',
      ],
    );
  }
});

test('sortAppendixSectionsInPlace reorders out-of-order appendices (including Приложение Д after З) while preserving non-appendix positions and chapter boundaries', () => {
  let id = 1;
  const makeSec = (title: string, sectionKind?: 'chapter_divider'): SectionItem => ({
    id: id++,
    sectionKind,
    title,
    printTitleInBanner: false,
    headerMode: 'top_banner',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [],
  });

  const sections: SectionItem[] = [
    makeSec('Основное обращение граждан'),
    makeSec('Подписные листы'),
    makeSec('Приложение А. Опросы'),
    makeSec('Приложение Б. Сравнение мер'),
    makeSec('Приложение В. Иные меры'),
    makeSec('Приложение Г. Подсчёт'),
    makeSec('Приложение E. Сравнительная оценка'), // Latin homoglyph E
    makeSec('Приложение Ж. Сводный реестр'),
    makeSec('Приложение З. Официальные ответы'),
    makeSec('Приложение Д. Дополнение'),
    makeSec('Раздел II. Отдельная глава', 'chapter_divider'),
    makeSec('Приложение 3. Смета'),
    makeSec('Приложение 1. Акт'),
    makeSec('Приложение 2. Протокол'),
  ];

  const sorted = sortAppendixSectionsInPlace(sections);
  assert.ok(sorted.movedCount > 0);
  assert.deepEqual(
    sorted.sections.map((s) => s.title),
    [
      'Основное обращение граждан',
      'Подписные листы',
      'Приложение А. Опросы',
      'Приложение Б. Сравнение мер',
      'Приложение В. Иные меры',
      'Приложение Г. Подсчёт',
      'Приложение Д. Дополнение',
      'Приложение E. Сравнительная оценка',
      'Приложение Ж. Сводный реестр',
      'Приложение З. Официальные ответы',
      'Раздел II. Отдельная глава',
      'Приложение 1. Акт',
      'Приложение 2. Протокол',
      'Приложение 3. Смета',
    ],
  );

  const secondPass = sortAppendixSectionsInPlace(sorted.sections);
  assert.equal(secondPass.movedCount, 0);
});

test('getCloudMirrorUrlPlaceholder returns provider-specific example URLs matching the mirror label', () => {
  assert.equal(
    getCloudMirrorUrlPlaceholder('Яндекс.Диск (основной для госорганов РФ)', 'ru'),
    'https://disk.yandex.ru/d/...',
  );
  assert.equal(
    getCloudMirrorUrlPlaceholder('Google Диск (резерв)', 'ru'),
    'https://drive.google.com/drive/folders/...',
  );
  assert.equal(
    getCloudMirrorUrlPlaceholder('Google Drive (primary)', 'en'),
    'https://drive.google.com/drive/folders/...',
  );
  assert.equal(
    getCloudMirrorUrlPlaceholder('Облако Mail.ru', 'ru'),
    'https://cloud.mail.ru/public/...',
  );
  assert.equal(
    getCloudMirrorUrlPlaceholder('GitHub Release', 'en'),
    'https://github.com/org/repo/releases',
  );
  assert.equal(
    getCloudMirrorUrlPlaceholder('GitVerse зеркало', 'ru'),
    'https://gitverse.ru/org/repo/releases',
  );
  assert.equal(
    getCloudMirrorUrlPlaceholder('Internet Archive (backup)', 'en'),
    'https://archive.org/details/...',
  );
  assert.equal(
    getCloudMirrorUrlPlaceholder('Собственное зеркало', 'ru'),
    'https://.../ссылка-на-архив',
  );
  assert.equal(
    getCloudMirrorUrlPlaceholder('Custom mirror', 'en'),
    'https://example.org/archive/...',
  );
});

test('defaultModeForFile routes heavy non-scan PDFs to smart_images and preserves smart_images on import', () => {
  // Heavy phototable / illustrated PDF defaults to smart_images (vector text + compressed photos)
  assert.deepEqual(
    defaultModeForFile('pdf', 'Приложение Г. Подсчёт номеров с фототаблицами.pdf', 8500 * 1024),
    { mode: 'smart_images', bwScan: false },
  );
  // Heavy scan-like PDF stays on hybrid_p1_vector + bwScan
  assert.deepEqual(
    defaultModeForFile('pdf', 'Ответ_Департамента_скан.pdf', 3200 * 1024),
    { mode: 'hybrid_p1_vector', bwScan: true },
  );

  // Import normalization accepts smart_images and friendly aliases
  let secId = 1;
  let srcId = 1;
  const imported = mergeImportedProjectConfig(
    JSON.stringify({
      schemaVersion: 5,
      sections: [
        {
          title: 'Приложение Г',
          sources: [
            { kind: 'file', fileName: 'phototable.pdf', fileType: 'pdf', mode: 'smart_images' },
            { kind: 'file', fileName: 'alias.pdf', fileType: 'pdf', mode: 'smart-compress' },
          ],
        },
      ],
    }),
    [],
    () => secId++,
    () => srcId++,
  );

  assert.equal(imported.sections[0].sources[0].mode, 'smart_images');
  assert.equal(imported.sections[0].sources[1].mode, 'smart_images');
});

test('computeNextAutoTuneResolution takes large jumps far from limit and progressively smaller 25-75px steps near limit', () => {
  // Far from limit (5000 KB raster vs 1700 KB budget) -> big drop from 1400
  const bigJump = computeNextAutoTuneResolution(1400, 5200, 200, 5000, 1945);
  assert.ok(bigJump <= 950 && bigJump >= 750, `Expected large drop, got ${bigJump}`);

  // Close to limit (user scenario: 2150 KB total, 250 vector, 1900 raster vs 1945 limit at 1025 px)
  const smallStep = computeNextAutoTuneResolution(1025, 2150, 250, 1900, 1945);
  assert.ok(smallStep < 1025 && smallStep >= 900, `Expected gentle step near limit, got ${smallStep}`);

  // Very close (1960 KB vs 1945 KB) -> still strictly decreases by at least 25px (no stall!)
  const tinyStep = computeNextAutoTuneResolution(900, 1960, 250, 1710, 1945);
  assert.ok(tinyStep <= 875 && tinyStep >= 825, `Expected strict >=25px decrease, got ${tinyStep}`);

  // Respects 600px floor
  assert.equal(computeNextAutoTuneResolution(600, 3000, 200, 2800, 1945), 600);
});

test('runAdaptiveAutoTune crosses 1945 KB threshold via adaptive resolution + narrowing quality search, and respects hard floor & iteration cap', async () => {
  // Scenario 1: Heavy phototable similar to user case (at 1025px / 0.24 it's ~2150 KB, fits around 875-925px)
  const res1 = await runAdaptiveAutoTune({
    initialResPx: 1375,
    limitKB: 1945,
    evaluate: async (resPx, jpegQual) => {
      const vectorKB = 260;
      // Realistic area * quality curve
      const rasterKB = Math.round(1890 * Math.pow(resPx / 1025, 2) * (0.62 + jpegQual * 1.58));
      return { totalKB: vectorKB + rasterKB, vectorKB, rasterKB };
    },
  });
  assert.equal(res1.reachedLimit, true);
  assert.ok(res1.totalKB <= 1945, `Expected <= 1945 KB, got ${res1.totalKB}`);
  assert.ok(res1.totalKB >= 1750, `Expected tight utilization close to 1945 KB, got ${res1.totalKB}`);
  assert.ok(res1.resPx < 1025 && res1.resPx >= 800, `Expected resolution in 800..1000, got ${res1.resPx}`);
  assert.ok(res1.iterations <= 14);

  // Scenario 2: Very dense package that only fits below comfort quality (between 0.15 and 0.23 at 600px)
  const res2 = await runAdaptiveAutoTune({
    initialResPx: 1200,
    limitKB: 1945,
    evaluate: async (resPx, jpegQual) => {
      const vectorKB = 400;
      const rasterKB = Math.round(1650 * Math.pow(resPx / 600, 2) * (0.6 + jpegQual * 2.2));
      return { totalKB: vectorKB + rasterKB, vectorKB, rasterKB };
    },
  });
  assert.equal(res2.reachedLimit, true);
  assert.equal(res2.resPx, 600);
  assert.ok(res2.jpegQual >= 0.15 && res2.jpegQual <= 0.23, `Expected floor-range quality, got ${res2.jpegQual}`);
  assert.ok(res2.totalKB <= 1945);
  assert.ok(res2.iterations <= 14);

  // Scenario 3: Impossible package (vector alone exceeds limit) -> terminates cleanly at (600, 0.15) with reachedLimit=false
  const res3 = await runAdaptiveAutoTune({
    initialResPx: 1375,
    limitKB: 1945,
    evaluate: async (resPx, jpegQual) => {
      const vectorKB = 2100;
      const rasterKB = Math.round(500 * Math.pow(resPx / 1000, 2) * (0.5 + jpegQual));
      return { totalKB: vectorKB + rasterKB, vectorKB, rasterKB };
    },
  });
  assert.equal(res3.reachedLimit, false);
  assert.equal(res3.resPx, 600);
  assert.equal(res3.jpegQual, 0.15);
  assert.ok(res3.iterations <= 14);
});

test('v6 serializeProjectConfig & mergeImportedProjectConfig round-trip all new properties and locale', () => {
  const emptyCache = () => ({
    rawBuffer: null,
    pdfJsDoc: null,
    extractedText: null,
    rawHtml: null,
    renderedWidth: 0,
    renderedBw: null,
    canvases: {},
    viewports: {},
  });

  const sections: SectionItem[] = [
    {
      id: 10,
      sectionKind: 'chapter_divider',
      title: 'Part I — Evidence',
      chapterSubtitle: 'Photographic & inspection dossier',
      includeChapterToc: true,
      printTitleInBanner: false,
      headerMode: 'top_banner',
      pageOrientation: 'auto',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
    {
      id: 11,
      sectionKind: 'document',
      title: 'Appendix 7 — Inspection Photos',
      printTitleInBanner: true,
      headerMode: 'top_banner',
      pageOrientation: 'landscape',
      showCloudPanel: true,
      cloudIntro: 'Original files in cloud:',
      cloudLinks: [{ label: 'Google Drive', url: 'https://drive.google.com/drive/folders/abc' }],
      lastSectionKB: null,
      sources: [
        {
          id: 101,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'Appendix_7.pdf',
          relativePath: '07_Photos/Appendix_7.pdf',
          fileSizeKB: 1850,
          fileSizeBytes: 1894400,
          fileType: 'pdf',
          mode: 'smart_images',
          modeUserModified: true,
          bwScan: false,
          bwScanUserModified: true,
          detectedOrientation: 'landscape',
          pdfDiagnostics: {
            kind: 'vector_with_photos',
            pageCount: 6,
            hasSelectableText: true,
            imageCount: 12,
            recompressibleImageCount: 10,
            imageBytesKB: 1620,
          },
          pageRange: '1-6',
          inlineHeading: '',
          inlineText: '',
          cache: emptyCache(),
        },
        {
          id: 102,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'Signed_Letter_Scan.pdf',
          fileSizeKB: 980,
          fileSizeBytes: 1003520,
          fileType: 'pdf',
          mode: 'compress_all',
          modeUserModified: true,
          bwScan: true,
          bwScanUserModified: true,
          detectedOrientation: 'portrait',
          pdfDiagnostics: {
            kind: 'scanned_image',
            pageCount: 2,
            hasSelectableText: false,
            imageCount: 2,
            recompressibleImageCount: 2,
            imageBytesKB: 940,
          },
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: emptyCache(),
        },
        {
          id: 103,
          kind: 'web_doc',
          file: null,
          fileHandle: null,
          fileName: 'Petition_Main.html',
          fileSizeKB: 48,
          fileType: 'text',
          mode: 'vector_text',
          modeUserModified: false,
          bwScan: false,
          bwScanUserModified: false,
          sourceUrl: 'https://docs.google.com/document/d/1AbCdEfGh/edit',
          webExportFormat: 'html',
          webResolvedKind: 'html',
          detectedOrientation: 'portrait',
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          cache: emptyCache(),
        },
      ],
    },
  ];

  const payload = serializeProjectConfig(
    {
      ...DEFAULT_SETTINGS,
      resPx: 600,
      jpegQual: 0.15,
      targetLimitKB: 1945,
      embedTemplateInPdf: true,
    },
    sections,
    'Civic Infrastructure Petition',
    'Petition_2026',
    true,
    { createdAtUnix: 1733400000000, savedAtUnix: 1733400050000 },
    'en',
  );

  assert.equal(payload.version, 6);
  assert.equal(payload.locale, 'en');
  assert.equal(payload.settings.resPx, 600);
  assert.equal(payload.settings.jpegQual, 0.15);

  let nextSec = 1;
  let nextSrc = 1;
  const imported = mergeImportedProjectConfig(
    JSON.stringify(payload),
    [],
    () => nextSec++,
    () => nextSrc++,
    'en',
  );

  assert.equal(imported.sourceVersion, 6);
  assert.equal(imported.upgradedFromLegacy, false);
  assert.equal(imported.settings.resPx, 600);
  assert.equal(imported.settings.jpegQual, 0.15);
  assert.equal(imported.sections.length, 2);
  assert.equal(imported.sections[0].chapterSubtitle, 'Photographic & inspection dossier');
  assert.equal(imported.sections[0].includeChapterToc, true);

  const restoredSmart = imported.sections[1].sources[0];
  assert.equal(restoredSmart.kind, 'missing_file');
  assert.equal(restoredSmart.mode, 'smart_images');
  assert.equal(restoredSmart.modeUserModified, true);
  assert.equal(restoredSmart.bwScan, false);
  assert.equal(restoredSmart.bwScanUserModified, true);
  assert.equal(restoredSmart.detectedOrientation, 'landscape');
  assert.deepEqual(restoredSmart.pdfDiagnostics, {
    kind: 'vector_with_photos',
    pageCount: 6,
    hasSelectableText: true,
    imageCount: 12,
    recompressibleImageCount: 10,
    imageBytesKB: 1620,
  });

  const restoredBw = imported.sections[1].sources[1];
  assert.equal(restoredBw.mode, 'compress_all');
  assert.equal(restoredBw.bwScan, true);
  assert.equal(restoredBw.bwScanUserModified, true);
  assert.equal(restoredBw.pdfDiagnostics?.kind, 'scanned_image');

  const restoredWeb = imported.sections[1].sources[2];
  assert.equal(restoredWeb.kind, 'web_doc');
  assert.equal(restoredWeb.webExportFormat, 'html');
  assert.equal(restoredWeb.webResolvedKind, 'html');
  assert.equal(restoredWeb.fileType, 'text');
  assert.equal(restoredWeb.mode, 'vector_text');
  assert.equal(restoredWeb.modeUserModified, false);
});

test('mergeImportedProjectConfig infers user-modified guards from legacy v5/v2 JSON and merges chapter metadata', () => {
  const legacyV5 = {
    version: 5,
    settings: { resPx: 1100, jpegQual: 0.42 },
    sections: [
      {
        sectionKind: 'chapter_divider',
        title: 'Chapter 1',
        chapterSubtitle: 'Updated subtitle',
        includeChapterToc: false,
        sourcesMeta: [],
      },
      {
        title: 'Exhibit A',
        sourcesMeta: [
          {
            kind: 'file',
            fileName: 'Scan_A.pdf',
            mode: 'compress_all',
            bwScan: true,
          },
          {
            kind: 'file',
            fileName: 'Unconfigured.pdf',
          },
        ],
      },
    ],
  };

  const existing: SectionItem[] = [
    {
      id: 1,
      sectionKind: 'chapter_divider',
      title: 'Chapter 1',
      chapterSubtitle: 'Old subtitle',
      includeChapterToc: true,
      printTitleInBanner: false,
      headerMode: 'top_banner',
      pageOrientation: 'auto',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
  ];

  let nextSec = 2;
  let nextSrc = 10;
  const merged = mergeImportedProjectConfig(
    JSON.stringify(legacyV5),
    existing,
    () => nextSec++,
    () => nextSrc++,
    'en',
  );

  assert.equal(merged.upgradedFromLegacy, true);
  assert.equal(merged.sections[0].chapterSubtitle, 'Updated subtitle');
  assert.equal(merged.sections[0].includeChapterToc, false);

  // Explicit mode/bwScan in legacy v5 should be protected from async relink overwrite
  const explicitSrc = merged.sections[1].sources[0];
  assert.equal(explicitSrc.mode, 'compress_all');
  assert.equal(explicitSrc.modeUserModified, true);
  assert.equal(explicitSrc.bwScan, true);
  assert.equal(explicitSrc.bwScanUserModified, true);

  // Missing mode/bwScan in legacy v5 remains auto-detectable
  const autoSrc = merged.sections[1].sources[1];
  assert.equal(autoSrc.modeUserModified, false);
  assert.equal(autoSrc.bwScanUserModified, false);
});

test('EN locale produces English defaults and error messages in compilerLogic helpers', () => {
  const emptyCache = () => ({
    rawBuffer: null,
    pdfJsDoc: null,
    extractedText: null,
    rawHtml: null,
    renderedWidth: 0,
    renderedBw: null,
    canvases: {},
    viewports: {},
  });

  assert.throws(
    () => mergeImportedProjectConfig('not-json', [], () => 1, () => 1, 'en'),
    /File is not valid JSON/,
  );

  let secId = 1;
  let srcId = 1;
  const imported = mergeImportedProjectConfig(
    JSON.stringify({
      sections: [
        {
          title: '',
          cloudLinks: ['https://drive.google.com/drive/folders/xyz'],
          sourcesMeta: [],
        },
      ],
    }),
    [],
    () => secId++,
    () => srcId++,
    'en',
  );
  assert.equal(imported.sections[0].title, 'Section 1');
  assert.equal(
    imported.sections[0].cloudIntro,
    'Full uncompressed originals for this section are hosted in redundant cloud mirrors:',
  );
  assert.equal(imported.sections[0].cloudLinks[0].label, 'Mirror #1');

  const childTitles = getChapterChildTitles(
    [
      {
        id: 1,
        sectionKind: 'chapter_divider',
        title: 'Part I',
        printTitleInBanner: false,
        headerMode: 'top_banner',
        pageOrientation: 'auto',
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        lastSectionKB: null,
        sources: [],
      },
      {
        id: 2,
        sectionKind: 'document',
        title: '',
        printTitleInBanner: false,
        headerMode: 'top_banner',
        pageOrientation: 'auto',
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        lastSectionKB: null,
        sources: [
          {
            id: 9,
            kind: 'inline_text',
            file: null,
            fileHandle: null,
            fileName: 'Note',
            fileSizeKB: 1,
            fileType: 'inline_text',
            mode: 'vector_text',
            bwScan: false,
            pageRange: '',
            inlineHeading: '',
            inlineText: 'Content',
            cache: emptyCache(),
          },
        ],
      },
    ],
    0,
    'en',
  );
  assert.deepEqual(childTitles, ['Section 2']);

  const extracted = extractSourceToSection(
    [
      {
        id: 10,
        sectionKind: 'document',
        title: 'Bundle',
        printTitleInBanner: false,
        headerMode: 'top_banner',
        pageOrientation: 'auto',
        showCloudPanel: false,
        cloudIntro: '',
        cloudLinks: [],
        lastSectionKB: null,
        sources: [
          {
            id: 1,
            kind: 'inline_text',
            file: null,
            fileHandle: null,
            fileName: '',
            fileSizeKB: 1,
            fileType: 'inline_text',
            mode: 'vector_text',
            bwScan: false,
            pageRange: '',
            inlineHeading: '',
            inlineText: 'First',
            cache: emptyCache(),
          },
          {
            id: 2,
            kind: 'inline_text',
            file: null,
            fileHandle: null,
            fileName: '',
            fileSizeKB: 1,
            fileType: 'inline_text',
            mode: 'vector_text',
            bwScan: false,
            pageRange: '',
            inlineHeading: '',
            inlineText: 'Second',
            cache: emptyCache(),
          },
        ],
      },
    ],
    0,
    1,
    () => 20,
    'en',
  );
  assert.equal(extracted.createdSectionId, 20);
  assert.equal(extracted.next[1].title, 'Text Section');
});

test('normalizePageRotation, nextRotationClockwise, resolveEffectiveOrientationSetting, and applyRotationToDims work cleanly', () => {
  assert.equal(normalizePageRotation(undefined), 0);
  assert.equal(normalizePageRotation(0), 0);
  assert.equal(normalizePageRotation(90), 90);
  assert.equal(normalizePageRotation(180), 180);
  assert.equal(normalizePageRotation(270), 270);
  assert.equal(normalizePageRotation(360), 0);
  assert.equal(normalizePageRotation(-90), 270);
  assert.equal(normalizePageRotation(450), 90);
  assert.equal(normalizePageRotation('90°'), 90);
  assert.equal(normalizePageRotation(30), 0);
  assert.equal(normalizePageRotation(45), 90);
  assert.equal(normalizePageRotation('invalid'), 0);

  assert.equal(nextRotationClockwise(0), 90);
  assert.equal(nextRotationClockwise(90), 180);
  assert.equal(nextRotationClockwise(180), 270);
  assert.equal(nextRotationClockwise(270), 0);

  assert.equal(resolveEffectiveOrientationSetting('landscape', undefined), 'landscape');
  assert.equal(resolveEffectiveOrientationSetting('landscape', 'inherit'), 'landscape');
  assert.equal(resolveEffectiveOrientationSetting('landscape', 'portrait'), 'portrait');
  assert.equal(resolveEffectiveOrientationSetting('portrait', 'landscape'), 'landscape');
  assert.equal(resolveEffectiveOrientationSetting('portrait', 'auto'), 'auto');

  assert.deepEqual(applyRotationToDims({ width: 600, height: 800 }, 0), { width: 600, height: 800 });
  assert.deepEqual(applyRotationToDims({ width: 600, height: 800 }, 90), { width: 800, height: 600 });
  assert.deepEqual(applyRotationToDims({ width: 600, height: 800 }, 180), { width: 600, height: 800 });
  assert.deepEqual(applyRotationToDims({ width: 600, height: 800 }, 270), { width: 800, height: 600 });
});

test('computeRotatedEmbedPlacement keeps all 4 rotated corners centered inside target box for 0/90/180/270 deg', () => {
  const boxX = 20;
  const boxY = 30;
  const boxW = 555;
  const boxH = 740;
  const origW = 400;
  const origH = 800;

  for (const rotCw of [0, 90, 180, 270] as const) {
    const p = computeRotatedEmbedPlacement(origW, origH, boxX, boxY, boxW, boxH, rotCw);
    const rad = (p.pdfRotateDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // pdf-lib rotates rectangle [0..width] x [0..height] around (0,0) then translates by (x, y)
    const localCorners = [
      [0, 0],
      [p.width, 0],
      [0, p.height],
      [p.width, p.height],
    ];
    const worldCorners = localCorners.map(([lx, ly]) => [
      p.x + lx * cos - ly * sin,
      p.y + lx * sin + ly * cos,
    ]);
    const xs = worldCorners.map(([wx]) => wx);
    const ys = worldCorners.map(([, wy]) => wy);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    // Must fit strictly within target box (within floating-point epsilon)
    assert.ok(minX >= boxX - 1e-6 && maxX <= boxX + boxW + 1e-6, `rot=${rotCw} X out of bounds`);
    assert.ok(minY >= boxY - 1e-6 && maxY <= boxY + boxH + 1e-6, `rot=${rotCw} Y out of bounds`);

    // Must be centered in target box
    assert.ok(Math.abs((minX + maxX) / 2 - (boxX + boxW / 2)) < 1e-6, `rot=${rotCw} not centered X`);
    assert.ok(Math.abs((minY + maxY) / 2 - (boxY + boxH / 2)) < 1e-6, `rot=${rotCw} not centered Y`);

    // At least one dimension touches box edge (optimal fit)
    const spanW = maxX - minX;
    const spanH = maxY - minY;
    assert.ok(
      Math.abs(spanW - boxW) < 1e-6 || Math.abs(spanH - boxH) < 1e-6,
      `rot=${rotCw} did not maximize fit`,
    );
  }
});

test('serializeProjectConfig and mergeImportedProjectConfig round-trip compileMode, autoFit, per-source pageOrientation and rotation while preserving legacy defaults', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    compileMode: 'uncompressed' as const,
    autoFit: false,
  };
  const sections: SectionItem[] = [
    {
      id: 1,
      sectionKind: 'document',
      title: 'Appendix A',
      printTitleInBanner: true,
      headerMode: 'top_banner',
      pageOrientation: 'portrait',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [
        {
          id: 101,
          kind: 'inline_text',
          file: null,
          fileHandle: null,
          fileName: 'Wide_Table.html',
          fileSizeKB: 3,
          fileType: 'inline_text',
          mode: 'vector_text',
          bwScan: false,
          pageOrientation: 'landscape',
          rotation: 90,
          pageRange: '',
          inlineHeading: 'Wide table',
          inlineText: 'Row 1',
          cache: {
            rawBuffer: null,
            pdfJsDoc: null,
            extractedText: null,
            rawHtml: null,
            renderedWidth: 0,
            renderedBw: null,
            renderedRotation: 0,
            canvases: {},
            viewports: {},
          },
        },
      ],
    },
  ];

  const serialized = serializeProjectConfig(settings, sections, 'Test Case', '', false, undefined, 'en');
  assert.equal(serialized.settings.compileMode, 'uncompressed');
  assert.equal(serialized.settings.autoFit, false);
  assert.equal(serialized.sections[0].sourcesMeta[0].pageOrientation, 'landscape');
  assert.equal(serialized.sections[0].sourcesMeta[0].rotation, 90);

  let secId = 1;
  let srcId = 1;
  const restored = mergeImportedProjectConfig(
    JSON.stringify(serialized),
    [],
    () => secId++,
    () => srcId++,
    'en',
  );
  assert.equal(restored.settings.compileMode, 'uncompressed');
  assert.equal(restored.settings.autoFit, false);
  assert.equal(restored.sections[0].sources[0].pageOrientation, 'landscape');
  assert.equal(restored.sections[0].sources[0].rotation, 90);

  // Legacy v5 config without compileMode/autoFit/pageOrientation/rotation gets safe defaults
  const legacyV5 = {
    format: PROJECT_CONFIG_FORMAT,
    version: 5,
    savedAt: '2026-10-01T00:00:00Z',
    projectTitle: 'Legacy',
    settings: {
      targetLimitKB: 1945,
      resPx: 1400,
      jpegQual: 0.65,
      pageNumMode: 'global',
      includeSummary: true,
    },
    sections: [
      {
        title: 'Doc 1',
        sourcesMeta: [
          { kind: 'inline_text', fileName: 'Note', inlineText: 'Legacy text' },
        ],
      },
    ],
  };
  const legacyRestored = mergeImportedProjectConfig(
    JSON.stringify(legacyV5),
    [],
    () => secId++,
    () => srcId++,
    'en',
  );
  assert.equal(legacyRestored.settings.compileMode, 'compressed');
  assert.equal(legacyRestored.settings.autoFit, true);
  assert.equal(legacyRestored.sections[0].sources[0].pageOrientation ?? 'inherit', 'inherit');
  assert.equal(normalizePageRotation(legacyRestored.sections[0].sources[0].rotation), 0);
});

test('buildDossierHeaderFromSections adapts to portal preset, detects signature sheet pages & appendix ranges in RU/EN, and bannerNote persists & scans for PII', () => {
  const mkCache = () => ({
    rawBuffer: null,
    pdfJsDoc: null,
    extractedText: null,
    rawHtml: null,
    renderedWidth: 0,
    renderedBw: null,
    renderedRotation: 0 as const,
    canvases: {},
    viewports: {},
  });

  const ruSections: SectionItem[] = [
    {
      id: 1,
      title: 'Коллективное обращение по безопасности СИМ',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
    {
      id: 2,
      title: 'Подписные листы граждан',
      printTitleInBanner: true,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [
        {
          id: 21,
          kind: 'file',
          file: null,
          fileHandle: null,
          fileName: 'signatures.pdf',
          fileSizeKB: 120,
          fileType: 'pdf',
          mode: 'compress_all',
          bwScan: true,
          pageRange: '',
          inlineHeading: '',
          inlineText: '',
          pdfDiagnostics: {
            kind: 'scanned_image',
            pageCount: 2,
            hasSelectableText: false,
            imageCount: 2,
            recompressibleImageCount: 2,
            imageBytesKB: 110,
          },
          cache: mkCache(),
        },
      ],
    },
    {
      id: 3,
      title: 'Приложение З — Публикации СМИ',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
    {
      id: 4,
      title: 'Приложение А — Сводный реестр',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
  ];

  // State Duma preset (1945)
  const dumaText = buildDossierHeaderFromSections(ruSections, 1, '1945', 'ru');
  assert.ok(dumaText.startsWith('ДОКУМЕНТАЛЬНО-АНАЛИТИЧЕСКОЕ ДОСЬЕ К ОБРАЩЕНИЮ (в порядке ч. 2 ст. 7 ФЗ № 59-ФЗ):\n'));
  assert.ok(dumaText.includes('Коллективного обращения'));
  assert.ok(dumaText.includes('для работы профильных комитетов ГД РФ'));
  assert.ok(dumaText.includes('2) Удостоверенные подписные листы граждан (на 2 л., [N] подписей)'));
  assert.ok(dumaText.includes('3) Аналитические и доказательственные Приложения А–З.'));

  // FOIV / Ministry preset (4850) without signature sheets & numeric appendices
  const foivSections: SectionItem[] = [
    {
      id: 10,
      title: 'Заявление о проверке соблюдения регламента',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
    {
      id: 11,
      title: 'Приложение 1 — Фототаблица',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
    {
      id: 12,
      title: 'Приложение 3 — Официальный ответ',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
  ];
  const foivText = buildDossierHeaderFromSections(foivSections, 10, '4850', 'ru');
  assert.ok(foivText.includes('обращения «Заявление о проверке соблюдения регламента»'));
  assert.ok(foivText.includes('для работы профильных ведомств и комиссий'));
  assert.equal(foivText.includes('подписные листы'), false);
  assert.ok(foivText.includes('2) Аналитические и доказательственные Приложения 1–3.'));

  // Single appendix Russian singular agreement
  const singleAppendixText = buildDossierHeaderFromSections(
    [ruSections[0], ruSections[3]],
    1,
    '1945',
    'ru',
  );
  assert.ok(singleAppendixText.includes('2) Аналитическое и доказательственное Приложение А.'));

  // English locale
  const enSections: SectionItem[] = [
    {
      id: 30,
      title: 'Collective Petition on Micromobility Safety',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
    {
      id: 31,
      title: 'Appendix A — Evidence',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
    {
      id: 32,
      title: 'Appendix C — Replies',
      printTitleInBanner: false,
      headerMode: 'top_banner',
      showCloudPanel: false,
      cloudIntro: '',
      cloudLinks: [],
      lastSectionKB: null,
      sources: [],
    },
  ];
  const enText = buildDossierHeaderFromSections(enSections, 30, '1945', 'en');
  assert.ok(enText.startsWith('DOCUMENTARY & ANALYTICAL DOSSIER SUPPORTING THE PETITION:\n'));
  assert.ok(enText.includes('the Collective Petition'));
  assert.ok(enText.includes('for parliamentary committee review'));
  assert.ok(enText.includes('2) Analytical and evidentiary Appendices A–C.'));

  // Round-trip persistence in v6 JSON
  const withNote = [{ ...ruSections[0], bannerNote: dumaText }];
  const exported = serializeProjectConfig(DEFAULT_SETTINGS, withNote, 'Dossier Test', '', false, undefined, 'ru');
  assert.equal(exported.sections[0].bannerNote, dumaText);
  let sid = 1;
  let srcId = 1;
  const imported = mergeImportedProjectConfig(JSON.stringify(exported), [], () => sid++, () => srcId++, 'ru');
  assert.equal(imported.sections[0].bannerNote, dumaText);

  // Privacy scanner checks bannerNote for accidental PII
  const piiRisks = scanPrivacyRisks(
    [{ ...ruSections[0], bannerNote: 'Досье, контакт: +7 (999) 123-45-67' }],
    'ru',
  );
  assert.equal(piiRisks.some((r) => r.code === 'phone'), true);
});

test('per-section and per-source exclusion helpers, compilation guards, summary/dossier/TOC/privacy skipping, and JSON persistence', () => {
  let secId = 1;
  let srcId = 1;
  const demo = createDemoSections(
    () => secId++,
    () => srcId++,
    'ru',
  );

  // Add a second inline text item to section 0 and a chapter divider before section 1
  const secondItem = {
    ...demo[0].sources[0],
    id: srcId++,
    inlineHeading: 'Секретный черновик',
    inlineText: 'Контакт для проверки: +7 (999) 555-44-33',
    excluded: true,
  };
  const sec0: SectionItem = {
    ...demo[0],
    sources: [demo[0].sources[0], secondItem],
  };
  const chapter: SectionItem = {
    id: secId++,
    sectionKind: 'chapter_divider',
    title: 'Раздел II. Приложения',
    printTitleInBanner: false,
    headerMode: 'none',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [],
  };
  const sec1Excluded: SectionItem = {
    ...demo[1],
    title: 'Приложение А — Временно скрыто',
    excluded: true,
    cloudLinks: [{ label: 'Зеркало', url: 'https://disk.yandex.ru/d/hidden-mirror' }],
  };
  const sec2Active: SectionItem = {
    ...demo[1],
    id: secId++,
    title: 'Приложение Б — Активное',
    excluded: false,
    sources: [{ ...demo[1].sources[0], id: srcId++ }],
    cloudLinks: [{ label: 'Зеркало Б', url: 'https://disk.yandex.ru/d/active-mirror' }],
  };
  const list: SectionItem[] = [sec0, chapter, sec1Excluded, sec2Active];

  // Compilability checks
  assert.equal(isSourceExcluded(secondItem), true);
  assert.equal(isSourceCompilable(secondItem), false);
  assert.equal(isSourceCompilable(demo[0].sources[0]), true);
  assert.equal(isSectionExcluded(sec1Excluded), true);
  assert.equal(isSectionCompilable(sec1Excluded), false);
  assert.equal(isSectionCompilable(sec0), true);
  assert.equal(isSectionCompilable(chapter), true);
  assert.equal(isSectionCompilable({ ...chapter, excluded: true }), false);

  // Section whose all sources are excluded is NOT compilable
  const allSourcesOffSec: SectionItem = {
    ...sec2Active,
    sources: sec2Active.sources.map((s) => ({ ...s, excluded: true })),
  };
  assert.equal(isSectionCompilable(allSourcesOffSec), false);

  // Count excluded items: counts excluded sections + excluded sources inside NON-excluded sections
  assert.deepEqual(countExcludedItems(list), {
    excludedSections: 1,
    excludedSources: 1,
    includedSections: 3,
  });

  // Chapter child titles skip excluded sections
  assert.deepEqual(getChapterChildTitles(list, 1, 'ru'), ['Приложение Б — Активное']);

  // Summary text skips excluded sections and their cloud links
  const summary = buildSummaryText({
    sections: list,
    totalPages: 4,
    totalKB: 320,
    sha256Hex: 'abc123',
    locale: 'ru',
  });
  assert.equal(summary.includes('Приложение А — Временно скрыто'), false);
  assert.equal(summary.includes('hidden-mirror'), false);
  assert.equal(summary.includes('Приложение Б — Активное'), true);
  assert.equal(summary.includes('active-mirror'), true);

  // Privacy scanner skips excluded sources/sections
  const risks = scanPrivacyRisks(list, 'ru');
  assert.equal(risks.some((r) => r.code === 'phone'), false);

  // Dossier header skips excluded appendices
  const dossier = buildDossierHeaderFromSections(list, sec0.id, '1945', 'ru');
  assert.equal(dossier.includes('Приложения А'), false);
  assert.ok(dossier.includes('Приложение Б'));

  // deriveAutoProjectTitle skips excluded first section
  const derivedWhenFirstExcluded = deriveAutoProjectTitle([
    { ...sec0, excluded: true },
    sec2Active,
  ]);
  assert.equal(derivedWhenFirstExcluded, 'Приложение Б — Активное');

  // Round-trip JSON persistence of excluded flags
  const exported = serializeProjectConfig(DEFAULT_SETTINGS, list, 'Exclude Test', '', false, undefined, 'ru');
  assert.equal(exported.sections[0].excluded, undefined);
  assert.equal(exported.sections[0].sourcesMeta[0].excluded, undefined);
  assert.equal(exported.sections[0].sourcesMeta[1].excluded, true);
  assert.equal(exported.sections[2].excluded, true);

  let impSecId = 100;
  let impSrcId = 100;
  const imported = mergeImportedProjectConfig(
    JSON.stringify(exported),
    [],
    () => impSecId++,
    () => impSrcId++,
    'ru',
  );
  assert.equal(Boolean(imported.sections[0].excluded), false);
  assert.equal(Boolean(imported.sections[0].sources[0].excluded), false);
  assert.equal(imported.sections[0].sources[1].excluded, true);
  assert.equal(imported.sections[2].excluded, true);

  // Backwards compatibility & alias handling (included: false, disabled: true, omitted -> included)
  const aliasedJson = JSON.stringify({
    version: 6,
    sections: [
      {
        title: 'Aliased Sec',
        included: false,
        sourcesMeta: [
          { kind: 'inline_text', inlineText: 'A', disabled: true },
          { kind: 'inline_text', inlineText: 'B' },
        ],
      },
    ],
  });
  const importedAliased = mergeImportedProjectConfig(
    aliasedJson,
    [],
    () => impSecId++,
    () => impSrcId++,
    'ru',
  );
  assert.equal(importedAliased.sections[0].excluded, true);
  assert.equal(importedAliased.sections[0].sources[0].excluded, true);
  assert.equal(Boolean(importedAliased.sections[0].sources[1].excluded), false);
});

test('Public (No-PII) build mode auto-detects signature sheets, respects manual containsPii overrides, appends _PUBLIC_NO_PII, and strips PII/local paths from embedded metadata', () => {
  const emptyCache = (): SourceItem['cache'] => ({
    rawBuffer: null,
    pdfJsDoc: null,
    extractedText: null,
    renderedWidth: 0,
    renderedBw: null,
    canvases: {},
    viewports: {},
  });
  const baseSrcFields = {
    file: null,
    fileHandle: null,
    fileSizeKB: 0,
    pageRange: '',
    inlineHeading: '',
    inlineText: '',
  };
  const baseSecFields = {
    printTitleInBanner: false,
    headerMode: 'none' as const,
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [] as Array<{ label: string; url: string }>,
    lastSectionKB: null,
  };
  const secPetition: SectionItem = {
    ...baseSecFields,
    id: 1,
    title: 'Текст обращения',
    sources: [
      {
        ...baseSrcFields,
        id: 11,
        kind: 'inline_text',
        fileName: 'Обращение',
        fileType: 'inline_text',
        mode: 'vector_text',
        bwScan: false,
        inlineHeading: 'Обращение',
        inlineText: 'Просим принять меры.',
        cache: emptyCache(),
      },
    ],
  };
  const secSignatures: SectionItem = {
    ...baseSecFields,
    id: 2,
    title: 'Приложение Г — Подписные листы',
    cloudLinks: [{ label: 'Облако', url: 'https://disk.yandex.ru/d/private-signatures' }],
    sources: [
      {
        ...baseSrcFields,
        id: 21,
        kind: 'missing_file',
        fileName: 'Подписи_Иванова.pdf',
        fileType: 'pdf',
        relativePath: 'Подписи/Подписи_Иванова.pdf',
        mode: 'compress_all',
        bwScan: true,
        cache: emptyCache(),
      },
    ],
  };
  const secPersonalId: SectionItem = {
    ...baseSecFields,
    id: 3,
    title: 'Приложение Д — Справка жильца',
    containsPii: true,
    cloudLinks: [{ label: 'Облако', url: 'https://disk.yandex.ru/d/private-id' }],
    sources: [
      {
        ...baseSrcFields,
        id: 31,
        kind: 'missing_file',
        fileName: 'Справка_ПДн.pdf',
        fileType: 'pdf',
        mode: 'vector',
        bwScan: false,
        cache: emptyCache(),
      },
    ],
  };
  const secExplicitSafeSignatureTemplate: SectionItem = {
    ...baseSecFields,
    id: 4,
    title: 'Приложение Е — Подписной лист (пустой бланк)',
    containsPii: false,
    sources: [
      {
        ...baseSrcFields,
        id: 41,
        kind: 'inline_text',
        fileName: 'Пустой бланк',
        fileType: 'inline_text',
        mode: 'vector_text',
        bwScan: false,
        inlineHeading: 'Пустой бланк',
        inlineText: 'Образец без заполненных данных.',
        cache: emptyCache(),
      },
    ],
  };

  const all = [secPetition, secSignatures, secPersonalId, secExplicitSafeSignatureTemplate];

  // Auto-detection & explicit overrides
  assert.equal(isSectionAutoDetectedPii(secSignatures), true);
  assert.equal(isSectionMarkedPii(secSignatures), true);
  assert.equal(isSectionMarkedPii(secPersonalId), true);
  assert.equal(isSectionAutoDetectedPii(secExplicitSafeSignatureTemplate), false);
  assert.equal(isSectionMarkedPii(secExplicitSafeSignatureTemplate), false);
  assert.equal(isSectionMarkedPii(secPetition), false);

  // Audience hiding
  assert.equal(isSectionHiddenByAudience(secSignatures, 'official'), false);
  assert.equal(isSectionHiddenByAudience(secSignatures, 'public_no_pii'), true);
  assert.equal(isSectionHiddenByAudience(secPersonalId, 'public_no_pii'), true);
  assert.equal(isSectionHiddenByAudience(secExplicitSafeSignatureTemplate, 'public_no_pii'), false);

  // Visual redaction override on PII sections (all-or-nothing safety)
  assert.equal(getSectionPublicRedactionState(secPetition).state, 'not_pii');
  assert.equal(getSectionPublicRedactionState(secSignatures).state, 'placeholder');

  const sigPartialRedacted: SectionItem = {
    ...secSignatures,
    sources: [
      {
        ...baseSrcFields,
        id: 501,
        kind: 'file',
        fileName: 'Подписной_лист_1.jpg',
        fileType: 'image',
        mode: 'compress_all',
        bwScan: true,
        redactions: [{ id: 'r1', page: 1, x: 0.1, y: 0.2, w: 0.5, h: 0.15 }],
        cache: emptyCache(),
      },
      {
        ...baseSrcFields,
        id: 502,
        kind: 'file',
        fileName: 'Подписной_лист_2.jpg',
        fileType: 'image',
        mode: 'compress_all',
        bwScan: true,
        redactions: [],
        cache: emptyCache(),
      },
    ],
  };
  assert.deepEqual(getSectionPublicRedactionState(sigPartialRedacted), {
    state: 'partial_redactions',
    activeCount: 2,
    redactedSourceCount: 1,
    totalBoxes: 1,
  });
  // Partial redactions MUST STILL stay behind placeholder so unredacted sheet #2 never leaks!
  assert.equal(isSectionHiddenByAudience(sigPartialRedacted, 'public_no_pii'), true);

  const sigFullyRedacted: SectionItem = {
    ...sigPartialRedacted,
    sources: sigPartialRedacted.sources.map((s, idx) =>
      idx === 1
        ? { ...s, redactions: [{ id: 'r2', page: 1, x: 0.1, y: 0.3, w: 0.5, h: 0.2 }] }
        : s,
    ),
  };
  assert.deepEqual(getSectionPublicRedactionState(sigFullyRedacted), {
    state: 'visually_redacted',
    activeCount: 2,
    redactedSourceCount: 2,
    totalBoxes: 2,
  });
  // Once EVERY active source carries visual redaction boxes, public build renders the burned-in redacted scans!
  assert.equal(isSectionHiddenByAudience(sigFullyRedacted, 'public_no_pii'), false);
  assert.equal(isSectionHiddenByAudience(sigFullyRedacted, 'official'), false);

  assert.deepEqual(countPiiSections(all), { totalPii: 2, activePii: 2 });

  // Filename suffix
  const officialName = buildProjectFileName('Коллективное обращение', 'compressed_pdf', undefined, undefined, 'ru', 'official');
  const publicName = buildProjectFileName('Коллективное обращение', 'compressed_pdf', undefined, undefined, 'ru', 'public_no_pii');
  assert.equal(officialName.includes('_PUBLIC_NO_PII'), false);
  assert.equal(publicName.endsWith('_PUBLIC_NO_PII.pdf'), true);

  // Placeholder notice info in RU and EN
  const infoRu = buildPublicPiiPlaceholderInfo(secSignatures, 'ru');
  assert.ok(infoRu.badge.includes('ПЕРСОНАЛЬНЫЕ ДАННЫЕ'));
  assert.ok(infoRu.legalNotice.includes('152-ФЗ'));
  assert.ok(infoRu.legalNotice.includes('группы поддержки'));

  const infoEn = buildPublicPiiPlaceholderInfo(secSignatures, 'en');
  assert.ok(infoEn.badge.includes('PERSONAL DATA'));
  assert.ok(infoEn.legalNotice.includes('GDPR'));
  assert.ok(infoEn.legalNotice.includes('supporters'));

  // Summary omits private cloud links of PII-redacted sections in public mode
  const summaryPublic = buildSummaryText({
    totalPages: 4,
    totalKB: 420,
    sections: all,
    sha256Hex: 'deadbeef',
    locale: 'ru',
    buildAudience: 'public_no_pii',
    redactedPiiSectionsCount: 2,
  });
  assert.ok(summaryPublic.includes('Публичная копия'));
  assert.ok(summaryPublic.includes('Защита ПДн'));
  assert.equal(summaryPublic.includes('private-signatures'), false);
  assert.equal(summaryPublic.includes('private-id'), false);

  // Sanitized embedded PDF template must strip projectBaseDir, webDocProxyUrl, projectFolderName, PII filenames & private URLs
  const exported = serializeProjectConfig(
    {
      ...DEFAULT_SETTINGS,
      buildAudience: 'public_no_pii',
      projectBaseDir: 'D:\\Secret\\Appeals',
      webDocProxyUrl: 'http://127.0.0.1:3000/api/fetch-web-doc',
    },
    all,
    'Обращение',
    'Appeals',
    false,
    undefined,
    'ru',
  );
  assert.equal(exported.projectBaseDir, 'D:\\Secret\\Appeals');
  assert.equal(exported.settings.webDocProxyUrl, 'http://127.0.0.1:3000/api/fetch-web-doc');
  assert.equal(exported.sections[2].containsPii, true);
  assert.equal(exported.sections[3].containsPii, false);

  const sanitized = sanitizeProjectTemplateForPublicPdf(exported, 'ru');
  const serializedSanitized = JSON.stringify(sanitized);
  assert.equal(sanitized.projectBaseDir, undefined);
  assert.equal(sanitized.settings.webDocProxyUrl, undefined);
  assert.equal(sanitized.projectFolderName, undefined);
  assert.equal(serializedSanitized.includes('D:\\\\Secret'), false);
  assert.equal(serializedSanitized.includes('127.0.0.1:3000'), false);
  assert.equal(serializedSanitized.includes('Подписи_Иванова'), false);
  assert.equal(serializedSanitized.includes('Справка_ПДн'), false);
  assert.equal(serializedSanitized.includes('private-signatures'), false);
  assert.equal(sanitized.sections[1].sourcesMeta.length, 1);
  assert.ok(sanitized.sections[1].sourcesMeta[0].fileName?.includes('ПДн'));
  assert.equal(sanitized.sections[2].sourcesMeta.length, 1);

  // Round-trip import preserves containsPii (both true & false), buildAudience, projectBaseDir, and webDocProxyUrl
  let nextSec = 500;
  let nextSrc = 500;
  const imported = mergeImportedProjectConfig(
    JSON.stringify(exported),
    [],
    () => nextSec++,
    () => nextSrc++,
    'ru',
  );
  assert.equal(imported.settings.buildAudience, 'public_no_pii');
  assert.equal(imported.settings.projectBaseDir, 'D:\\Secret\\Appeals');
  assert.equal(imported.settings.webDocProxyUrl, 'http://127.0.0.1:3000/api/fetch-web-doc');
  assert.equal(imported.sections[2].containsPii, true);
  assert.equal(imported.sections[3].containsPii, false);
});

test('resolveSourceDisplayPath joins base disk path with relativePath cleanly across Windows & POSIX and deduplicates folder names', () => {
  const fileSrc: SourceItem = {
    id: 1,
    kind: 'missing_file',
    file: null,
    fileHandle: null,
    fileName: 'Скан_01.pdf',
    fileSizeKB: 0,
    fileType: 'pdf',
    relativePath: 'Обращение_2026/Приложение_А/Скан_01.pdf',
    mode: 'vector',
    bwScan: false,
    pageRange: '',
    inlineHeading: '',
    inlineText: '',
    cache: {
      rawBuffer: null,
      pdfJsDoc: null,
      extractedText: null,
      renderedWidth: 0,
      renderedBw: null,
      canvases: {},
      viewports: {},
    },
  };

  // Windows base dir ending in project folder name (should not duplicate)
  const winDedupe = resolveSourceDisplayPath(fileSrc, 'Обращение_2026', 'D:\\Docs\\Обращение_2026\\');
  assert.equal(winDedupe.isAbsolute, true);
  assert.equal(winDedupe.displayPath, 'D:\\Docs\\Обращение_2026\\Приложение_А\\Скан_01.pdf');

  // Windows parent base dir (should preserve relative folder)
  const winParent = resolveSourceDisplayPath(fileSrc, 'Обращение_2026', 'D:\\Docs');
  assert.equal(winParent.isAbsolute, true);
  assert.equal(winParent.displayPath, 'D:\\Docs\\Обращение_2026\\Приложение_А\\Скан_01.pdf');

  // POSIX base dir
  const posixRes = resolveSourceDisplayPath(fileSrc, 'Обращение_2026', '/Users/citizen/Appeals');
  assert.equal(posixRes.isAbsolute, true);
  assert.equal(posixRes.displayPath, '/Users/citizen/Appeals/Обращение_2026/Приложение_А/Скан_01.pdf');

  // Without base dir -> relative path
  const relOnly = resolveSourceDisplayPath(fileSrc, 'Обращение_2026', '');
  assert.equal(relOnly.isAbsolute, false);
  assert.equal(relOnly.displayPath, 'Обращение_2026/Приложение_А/Скан_01.pdf');

  // Explicit absolutePath takes precedence
  const explicitAbs = resolveSourceDisplayPath(
    { ...fileSrc, absolutePath: 'E:\\Archive\\Exact.pdf' },
    'Обращение_2026',
    'D:\\Docs',
  );
  assert.equal(explicitAbs.isAbsolute, true);
  assert.equal(explicitAbs.displayPath, 'E:\\Archive\\Exact.pdf');
});

test('getAutoFitCeilingForLimitKB lifts resolution & quality for 5 MB / 10 MB limits so switching up from 2 MB uses the full budget instead of staying stuck at ~1.85 MB', async () => {
  const ceil2mb = getAutoFitCeilingForLimitKB(1945);
  const ceil5mb = getAutoFitCeilingForLimitKB(4850);
  const ceil10mb = getAutoFitCeilingForLimitKB(9800);

  assert.ok(ceil5mb.resPx > ceil2mb.resPx);
  assert.ok(ceil5mb.jpegQual > ceil2mb.jpegQual);
  assert.ok(ceil10mb.resPx >= ceil5mb.resPx);
  assert.ok(ceil10mb.jpegQual >= ceil5mb.jpegQual);

  // Synthetic photo-heavy PDF whose size scales linearly with pixel area * JPEG quality:
  // At 2050px / 0.85 -> ~6400 KB (exceeds 4850 KB, so auto-tune steps down cleanly to ~4.4-4.85 MB)
  // Previously, if started from a leftover 2 MB setting (800px / 0.24 -> ~1100 KB), it never scaled up!
  const fakeEvaluate = async (resPx: number, jpegQual: number) => {
    const areaFactor = (resPx / 2050) * (resPx / 2050);
    const qualFactor = jpegQual / 0.85;
    const vectorKB = 350;
    const rasterKB = Math.round(6050 * areaFactor * qualFactor);
    return { totalKB: vectorKB + rasterKB, vectorKB, rasterKB };
  };

  const tuned5mb = await runAdaptiveAutoTune({
    limitKB: 4850,
    initialResPx: ceil5mb.resPx,
    maxQuality: ceil5mb.jpegQual,
    evaluate: fakeEvaluate,
  });

  assert.equal(tuned5mb.reachedLimit, true);
  assert.ok(tuned5mb.totalKB <= 4850, `Expected <= 4850 KB, got ${tuned5mb.totalKB}`);
  assert.ok(
    tuned5mb.totalKB >= 3500,
    `Expected 5 MB auto-fit to use generous quality (>= 3500 KB), not collapse to ~1.85 MB; got ${tuned5mb.totalKB} KB`,
  );
});

test('outlineTitle round-trips through JSON serialization, survives folder auto-relink, transfers on extractSourceToSection, and is scanned for PII', () => {
  const sec: SectionItem = {
    id: 1,
    title: 'Приложение Б — Переписка',
    printTitleInBanner: false,
    headerMode: 'top_banner',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [
      {
        id: 11,
        kind: 'file',
        file: null,
        fileHandle: null,
        fileName: '01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf',
        outlineTitle: 'Ответ мэрии от 18.11.2026 № 27.1-18-3927',
        relativePath: 'Приложение Б/01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf',
        fileSizeKB: 120,
        fileType: 'pdf',
        mode: 'vector',
        bwScan: false,
        pageRange: '',
        inlineHeading: '',
        inlineText: '',
        cache: createEmptyCache(),
      },
      {
        id: 12,
        kind: 'file',
        file: null,
        fileHandle: null,
        fileName: '02_Письмо_Whoosh.pdf',
        outlineTitle: 'Письмо Whoosh (тел. +7 999 123-45-67)',
        relativePath: 'Приложение Б/02_Письмо_Whoosh.pdf',
        fileSizeKB: 80,
        fileType: 'pdf',
        mode: 'vector',
        bwScan: false,
        pageRange: '',
        inlineHeading: '',
        inlineText: '',
        cache: createEmptyCache(),
      },
    ],
  };

  // 1. Privacy scan inspects outlineTitle as well
  const risks = scanPrivacyRisks([sec], 'ru');
  assert.ok(
    risks.some((r) => r.code === 'phone'),
    'Expected phone number inside outlineTitle to be flagged by scanPrivacyRisks',
  );

  // 2. Round-trip through JSON export + import preserves outlineTitle without mutating fileName/relativePath
  const exported = serializeProjectConfig(DEFAULT_SETTINGS, [sec], 'Test Project', '', false, {}, 'ru');
  assert.equal(
    exported.sections[0].sourcesMeta[0].outlineTitle,
    'Ответ мэрии от 18.11.2026 № 27.1-18-3927',
  );
  assert.equal(
    exported.sections[0].sourcesMeta[0].fileName,
    '01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf',
  );

  let nextSecId = 100;
  let nextSrcId = 200;
  const imported = mergeImportedProjectConfig(
    JSON.stringify(exported),
    [],
    () => nextSecId++,
    () => nextSrcId++,
    'ru',
  );
  assert.equal(
    imported.sections[0].sources[0].outlineTitle,
    'Ответ мэрии от 18.11.2026 № 27.1-18-3927',
  );
  assert.equal(imported.sections[0].sources[0].kind, 'missing_file');

  // 3. Auto-relink from disk folder matches by relativePath/fileName and preserves outlineTitle
  const fakePdf = new File([new Uint8Array([1, 2, 3, 4])], '01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf', {
    type: 'application/pdf',
  });
  const relinked = matchFilesToMissingSlots(imported.sections, [
    {
      file: fakePdf,
      handle: null,
      relativePath: 'Приложение Б/01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf',
    },
  ]);
  assert.equal(relinked.matchedCount, 1);
  assert.equal(relinked.sections[0].sources[0].kind, 'file');
  assert.equal(
    relinked.sections[0].sources[0].outlineTitle,
    'Ответ мэрии от 18.11.2026 № 27.1-18-3927',
  );

  // 4. Extracting source to its own section inherits outlineTitle as the new section title
  const extracted = extractSourceToSection(relinked.sections, 0, 0, () => nextSecId++, 'ru');
  assert.equal(extracted.next[1].title, 'Ответ мэрии от 18.11.2026 № 27.1-18-3927');
});

test('redaction scope ("all_builds" vs legacy omitted "public_only") round-trips through JSON export and import', () => {
  const sec: SectionItem = {
    id: 1,
    title: 'Приложение 1 — Ответ ведомства',
    printTitleInBanner: true,
    headerMode: 'top_banner',
    showCloudPanel: false,
    cloudIntro: '',
    cloudLinks: [],
    lastSectionKB: null,
    sources: [
      {
        id: 10,
        kind: 'file',
        file: null,
        fileHandle: null,
        fileName: 'reply_with_address.pdf',
        fileSizeKB: 120,
        fileType: 'pdf',
        mode: 'vector',
        bwScan: false,
        pageRange: '',
        inlineHeading: '',
        inlineText: '',
        redactions: [
          { id: 'addr', page: 1, x: 0.1, y: 0.15, w: 0.35, h: 0.08, scope: 'all_builds' },
          { id: 'sig', page: 2, x: 0.5, y: 0.75, w: 0.25, h: 0.1 },
        ],
        cache: {
          rawBuffer: null,
          pdfJsDoc: null,
          extractedText: null,
          renderedWidth: 0,
          renderedBw: null,
          canvases: {},
          viewports: {},
        },
      },
    ],
  };

  const exported = serializeProjectConfig(DEFAULT_SETTINGS, [sec], 'Redaction Scope Test', '', false, {}, 'ru');
  const exportedRedactions = exported.sections[0].sourcesMeta[0].redactions;
  assert.ok(exportedRedactions);
  assert.equal(exportedRedactions.length, 2);
  assert.equal(exportedRedactions[0].scope, 'all_builds');
  assert.equal(exportedRedactions[1].scope, undefined);

  let nextSecId = 50;
  let nextSrcId = 60;
  const imported = mergeImportedProjectConfig(
    JSON.stringify(exported),
    [],
    () => nextSecId++,
    () => nextSrcId++,
    'ru',
  );
  const importedRedactions = imported.sections[0].sources[0].redactions;
  assert.ok(importedRedactions);
  assert.equal(importedRedactions.length, 2);
  assert.equal(importedRedactions[0].scope, 'all_builds');
  assert.equal('scope' in importedRedactions[1], false);
});

test('serializeProjectConfig and mergeImportedProjectConfig persist redactionStyle with graphite_pii legacy fallback', () => {
  const exported = serializeProjectConfig(
    { ...DEFAULT_SETTINGS, redactionStyle: 'light_framed_pii' },
    [],
    'Style Test',
    '',
    false,
    {},
    'ru',
  );
  assert.equal(exported.settings.redactionStyle, 'light_framed_pii');

  let nextSecId = 1;
  let nextSrcId = 1;
  const imported = mergeImportedProjectConfig(
    JSON.stringify(exported),
    [],
    () => nextSecId++,
    () => nextSrcId++,
    'ru',
  );
  assert.equal(imported.settings.redactionStyle, 'light_framed_pii');

  // Legacy project JSON without redactionStyle defaults cleanly to graphite_pii
  const legacyRaw = JSON.parse(JSON.stringify(exported)) as {
    settings: Record<string, unknown>;
  };
  delete legacyRaw.settings.redactionStyle;
  const legacyImported = mergeImportedProjectConfig(
    JSON.stringify(legacyRaw),
    [],
    () => nextSecId++,
    () => nextSrcId++,
    'ru',
  );
  assert.equal(legacyImported.settings.redactionStyle, 'graphite_pii');
});

test('piiMaskPhrases round-trips in local JSON and is stripped while masking inline text in Public PDF templates', () => {
  let nextSecId = 1;
  let nextSrcId = 1;
  const demo = createDemoSections(
    () => nextSecId++,
    () => nextSrcId++,
    'ru',
  );
  demo[0].sources[0].inlineHeading = 'Обращение (citizen@example.ru)';
  demo[0].sources[0].inlineText = 'Мой адрес: г. Москва, ул. Примерная, д. 12, кв. 34. Email: citizen@example.ru.';

  const phrases = ['г. Москва, ул. Примерная, д. 12, кв. 34', 'citizen@example.ru'];
  const exported = serializeProjectConfig(
    { ...DEFAULT_SETTINGS, piiMaskPhrases: phrases },
    demo,
    'Тест маскировки',
    '',
    false,
    {},
    'ru',
  );
  assert.deepEqual(exported.settings.piiMaskPhrases, phrases);

  const imported = mergeImportedProjectConfig(
    JSON.stringify(exported),
    [],
    () => nextSecId++,
    () => nextSrcId++,
    'ru',
  );
  assert.deepEqual(imported.settings.piiMaskPhrases, phrases);

  // Public PDF template must strip piiMaskPhrases completely AND mask matching strings in inlineText/inlineHeading
  const sanitized = sanitizeProjectTemplateForPublicPdf(exported, 'ru');
  assert.equal(sanitized.settings.piiMaskPhrases, undefined);
  const serializedPublic = JSON.stringify(sanitized);
  assert.ok(!serializedPublic.includes('ул. Примерная'));
  assert.ok(!serializedPublic.includes('citizen@example.ru'));
  assert.ok(sanitized.sections[0].sourcesMeta[0].inlineText.includes('[ПДн скрыты]'));
});







