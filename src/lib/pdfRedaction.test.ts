/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRedactionRectTransform,
  applyScopeToRedactionList,
  clampRedactionZoom,
  computeRedactedPageQualityFloor,
  computeRedactedPagesSignature,
  computeRedactionDisplayDimensions,
  computeRedactionVisualSpec,
  computeRedactionsSignature,
  countRedactionsByScope,
  countTotalRedactions,
  formatRedactedStandaloneFileName,
  getRedactedPagesForAudience,
  getRedactionsForPage,
  getUniformRedactionScope,
  hitTestRedactionBoxes,
  isRedactionActiveForAudience,
  mapNormalizedRectToCanvasPixels,
  normalizeRedactionList,
  normalizeRedactionRect,
  normalizeRedactionScope,
  normalizeRedactionStyle,
  sanitizeRedactionsForPublicTemplate,
  stepRedactionZoom,
} from './pdfRedaction';

test('normalizeRedactionRect normalizes reverse drag coordinates, scope, and rejects tiny clicks', () => {
  const rect = normalizeRedactionRect({
    id: 'r1',
    page: 2,
    x1: 0.85,
    y1: 0.4,
    x2: 0.55,
    y2: 0.15,
    scope: 'all_builds',
    label: '  ФИО и адрес  ',
  });
  assert.ok(rect);
  assert.equal(rect.page, 2);
  assert.equal(rect.x, 0.55);
  assert.equal(rect.y, 0.15);
  assert.equal(rect.w, 0.3);
  assert.equal(rect.h, 0.25);
  assert.equal(rect.scope, 'all_builds');
  assert.equal(rect.label, 'ФИО и адрес');

  // Default scope omits explicit property for compact backwards-compatible JSON
  const defaultScopeRect = normalizeRedactionRect({
    id: 'r2',
    page: 1,
    x1: 0.1,
    y1: 0.1,
    x2: 0.3,
    y2: 0.2,
  });
  assert.ok(defaultScopeRect);
  assert.equal('scope' in defaultScopeRect, false);
  assert.equal(normalizeRedactionScope(defaultScopeRect.scope), 'public_only');

  const tooSmall = normalizeRedactionRect({
    page: 1,
    x1: 0.5,
    y1: 0.5,
    x2: 0.502,
    y2: 0.502,
  });
  assert.equal(tooSmall, null);
});

test('mapNormalizedRectToCanvasPixels clamps bleed safely within canvas dimensions', () => {
  const px = mapNormalizedRectToCanvasPixels(
    { x: 0.1, y: 0.2, w: 0.3, h: 0.25 },
    1000,
    2000,
    2,
  );
  assert.deepEqual(px, { x: 98, y: 398, w: 304, h: 504 });

  const edge = mapNormalizedRectToCanvasPixels(
    { x: 0, y: 0, w: 1, h: 1 },
    800,
    600,
    4,
  );
  assert.deepEqual(edge, { x: 0, y: 0, w: 800, h: 600 });
});

test('sanitizeRedactionsForPublicTemplate strips labels while preserving coordinates and all_builds scope', () => {
  const input = normalizeRedactionList([
    { id: 'a', page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.1, label: 'Иванов И.И.', scope: 'all_builds' },
    { id: 'b', page: 2, x: 0.2, y: 0.2, w: 0.2, h: 0.1, label: 'Телефон' },
    { invalid: true },
  ]);
  assert.equal(input.length, 2);
  const sanitized = sanitizeRedactionsForPublicTemplate(input);
  assert.ok(sanitized);
  assert.equal(sanitized.length, 2);
  assert.equal('label' in sanitized[0], false);
  assert.equal(sanitized[0].scope, 'all_builds');
  assert.equal(sanitized[0].x, 0.1);
  assert.equal('label' in sanitized[1], false);
  assert.equal('scope' in sanitized[1], false);
});

test('audience filtering separates public_only vs all_builds boxes accurately', () => {
  const pubOnly = normalizeRedactionRect({
    id: 'pub',
    page: 1,
    x1: 0.1,
    y1: 0.1,
    x2: 0.3,
    y2: 0.2,
    scope: 'public_only',
  })!;
  const allBuilds = normalizeRedactionRect({
    id: 'all',
    page: 1,
    x1: 0.4,
    y1: 0.4,
    x2: 0.6,
    y2: 0.5,
    scope: 'all_builds',
  })!;
  const page3All = normalizeRedactionRect({
    id: 'p3',
    page: 3,
    x1: 0.2,
    y1: 0.2,
    x2: 0.4,
    y2: 0.3,
    scope: 'all_builds',
  })!;

  assert.equal(isRedactionActiveForAudience(pubOnly, 'official'), false);
  assert.equal(isRedactionActiveForAudience(pubOnly, 'public_no_pii'), true);
  assert.equal(isRedactionActiveForAudience(allBuilds, 'official'), true);
  assert.equal(isRedactionActiveForAudience(allBuilds, 'public_no_pii'), true);

  const list = [pubOnly, allBuilds, page3All];
  // Editor view (no audience arg) returns all boxes on page 1
  assert.equal(getRedactionsForPage(list, 1).length, 2);
  // Official build gets ONLY all_builds boxes
  assert.deepEqual(
    getRedactionsForPage(list, 1, 'official').map((r) => r.id),
    ['all'],
  );
  // Public build gets ALL boxes on page 1
  assert.deepEqual(
    getRedactionsForPage(list, 1, 'public_no_pii').map((r) => r.id),
    ['pub', 'all'],
  );

  assert.deepEqual(Array.from(getRedactedPagesForAudience(list, 'official')).sort(), [1, 3]);
  assert.deepEqual(Array.from(getRedactedPagesForAudience([pubOnly], 'official')), []);
  assert.deepEqual(Array.from(getRedactedPagesForAudience([pubOnly], 'public_no_pii')), [1]);

  assert.deepEqual(countRedactionsByScope(list), {
    total: 3,
    publicOnly: 1,
    allBuilds: 2,
  });
});

test('countTotalRedactions and computeRedactionsSignature account for scope deterministically', () => {
  const r1 = normalizeRedactionRect({ id: '1', page: 1, x1: 0.1, y1: 0.1, x2: 0.3, y2: 0.2 })!;
  const r2 = normalizeRedactionRect({
    id: '2',
    page: 3,
    x1: 0.2,
    y1: 0.2,
    x2: 0.4,
    y2: 0.3,
    scope: 'all_builds',
  })!;
  assert.equal(getRedactionsForPage([r1, r2], 1).length, 1);
  assert.equal(getRedactionsForPage([r1, r2], 2).length, 0);

  const sections = [
    {
      excluded: false,
      sources: [
        { excluded: false, redactions: [r1, r2] } as never,
        { excluded: true, redactions: [r1] } as never,
      ],
    },
  ];
  assert.deepEqual(countTotalRedactions(sections), {
    totalBoxes: 2,
    allBuildsBoxes: 1,
    publicOnlyBoxes: 1,
    redactedSources: 1,
    redactedPages: 2,
  });
  assert.deepEqual(countTotalRedactions(sections, 'official'), {
    totalBoxes: 1,
    allBuildsBoxes: 1,
    publicOnlyBoxes: 0,
    redactedSources: 1,
    redactedPages: 1,
  });

  assert.equal(
    computeRedactionsSignature([r1, r2]),
    computeRedactionsSignature([r2, r1]),
  );
  const r1All = normalizeRedactionRect({
    id: '1',
    page: 1,
    x1: 0.1,
    y1: 0.1,
    x2: 0.3,
    y2: 0.2,
    scope: 'all_builds',
  })!;
  assert.notEqual(computeRedactionsSignature([r1]), computeRedactionsSignature([r1All]));
});

test('formatRedactedStandaloneFileName produces clean portable PDF filenames', () => {
  assert.equal(
    formatRedactedStandaloneFileName('02_Ответ_ведомства.pdf', 'ru'),
    '02_Ответ_ведомства_BEZ_PDN.pdf',
  );
  assert.equal(
    formatRedactedStandaloneFileName('Exhibit 04 Home Address.jpg', 'en'),
    'Exhibit_04_Home_Address_REDACTED.pdf',
  );
  assert.equal(
    formatRedactedStandaloneFileName('folder/scan_REDACTED.pdf', 'en'),
    'scan_REDACTED.pdf',
  );
  assert.equal(formatRedactedStandaloneFileName('', 'en'), 'document_REDACTED.pdf');
});

test('clampRedactionZoom and stepRedactionZoom clamp and step predictably across [0.5 .. 4.0]', () => {
  assert.equal(clampRedactionZoom(Number.NaN), 1);
  assert.equal(clampRedactionZoom(0), 1);
  assert.equal(clampRedactionZoom(0.1), 0.5);
  assert.equal(clampRedactionZoom(9.5), 4);
  assert.equal(clampRedactionZoom(1.756), 1.76);

  assert.equal(stepRedactionZoom(1, 'in'), 1.25);
  assert.equal(stepRedactionZoom(1.25, 'in'), 1.5);
  assert.equal(stepRedactionZoom(1.5, 'in'), 2);
  assert.equal(stepRedactionZoom(4, 'in'), 4);

  assert.equal(stepRedactionZoom(1, 'out'), 0.75);
  assert.equal(stepRedactionZoom(0.75, 'out'), 0.5);
  assert.equal(stepRedactionZoom(0.5, 'out'), 0.5);
  // Stepping from an intermediate wheel zoom snaps cleanly to the next/prev preset
  assert.equal(stepRedactionZoom(1.6, 'in'), 2);
  assert.equal(stepRedactionZoom(1.6, 'out'), 1.5);
});

test('computeRedactionDisplayDimensions fits page cleanly and scales proportionally on zoom', () => {
  const fit = computeRedactionDisplayDimensions({
    naturalWidth: 1800,
    naturalHeight: 2545,
    viewportWidth: 900,
    viewportHeight: 680,
    zoomMode: 'fit',
    zoomScale: 2.5, // ignored in fit mode
  });
  assert.equal(fit.percent, 100);
  assert.equal(fit.displayWidth, fit.fitWidth);
  assert.equal(fit.displayHeight, fit.fitHeight);
  assert.ok(fit.displayHeight <= 680 - 32 + 1);
  assert.ok(fit.displayWidth <= 900 - 32 + 1);

  const zoomed = computeRedactionDisplayDimensions({
    naturalWidth: 1800,
    naturalHeight: 2545,
    viewportWidth: 900,
    viewportHeight: 680,
    zoomMode: 'custom',
    zoomScale: 2.5,
  });
  assert.equal(zoomed.percent, 250);
  assert.equal(zoomed.displayWidth, Math.round(fit.fitWidth * 2.5));
  assert.equal(zoomed.displayHeight, Math.round(fit.fitHeight * 2.5));

  // Landscape scan fits by width cleanly
  const landscapeFit = computeRedactionDisplayDimensions({
    naturalWidth: 2400,
    naturalHeight: 1600,
    viewportWidth: 632,
    viewportHeight: 700,
    zoomMode: 'fit',
    zoomScale: 1,
  });
  assert.equal(landscapeFit.displayWidth, 600);
  assert.equal(landscapeFit.displayHeight, 400);
});

test('applyScopeToRedactionList and getUniformRedactionScope keep file-wide scope unified and detect mixed mode', () => {
  const pub1 = normalizeRedactionRect({ id: 'a', page: 1, x1: 0.1, y1: 0.1, x2: 0.3, y2: 0.2 })!;
  const pub2 = normalizeRedactionRect({ id: 'b', page: 2, x1: 0.2, y1: 0.2, x2: 0.4, y2: 0.3 })!;

  assert.equal(getUniformRedactionScope([], 'public_only'), 'public_only');
  assert.equal(getUniformRedactionScope([], 'all_builds'), 'all_builds');

  assert.equal(getUniformRedactionScope([pub1, pub2], 'all_builds'), 'public_only');
  const allBuilds = applyScopeToRedactionList([pub1, pub2], 'all_builds');
  assert.equal(getUniformRedactionScope(allBuilds, 'public_only'), 'all_builds');
  assert.equal(allBuilds.every((r) => isRedactionActiveForAudience(r, 'official')), true);

  assert.equal(getUniformRedactionScope([pub1, allBuilds[1]], 'all_builds'), 'mixed');

  const backToPub = applyScopeToRedactionList(allBuilds, 'public_only');
  assert.equal(getUniformRedactionScope(backToPub, 'all_builds'), 'public_only');
  assert.equal(backToPub.every((r) => r.scope === undefined), true);
  assert.equal(backToPub.every((r) => !isRedactionActiveForAudience(r, 'official')), true);
});

test('normalizeRedactionStyle and computeRedactionVisualSpec adapt colors, labels, box sizes, and 1-bit B&W cleanly', () => {
  assert.equal(normalizeRedactionStyle(undefined), 'graphite_pii');
  assert.equal(normalizeRedactionStyle('graphite_pii'), 'graphite_pii');
  assert.equal(normalizeRedactionStyle('light_framed_pii'), 'light_framed_pii');
  assert.equal(normalizeRedactionStyle('solid_black'), 'solid_black');
  assert.equal(normalizeRedactionStyle('unknown_legacy'), 'graphite_pii');

  // Default graphite style: large RU public box shows full "ПДн скрыты"
  const graphiteRu = computeRedactionVisualSpec({
    style: 'graphite_pii',
    scope: 'public_only',
    widthPx: 320,
    heightPx: 48,
    locale: 'ru',
  });
  assert.equal(graphiteRu.fillColor, '#475569');
  assert.equal(graphiteRu.textColor, '#f8fafc');
  assert.equal(graphiteRu.stampText, 'ПДн скрыты');

  // All-builds scope in EN shows "REDACTED"
  const graphiteEnAll = computeRedactionVisualSpec({
    style: 'graphite_pii',
    scope: 'all_builds',
    widthPx: 300,
    heightPx: 44,
    locale: 'en',
  });
  assert.equal(graphiteEnAll.stampText, 'REDACTED');

  // Narrow box adapts to short "ПДн" stamp; tiny box omits text to prevent clipping
  const narrowRu = computeRedactionVisualSpec({
    style: 'graphite_pii',
    scope: 'public_only',
    widthPx: 64,
    heightPx: 28,
    locale: 'ru',
  });
  assert.equal(narrowRu.stampText, 'ПДн');

  const tinyBox = computeRedactionVisualSpec({
    style: 'graphite_pii',
    scope: 'public_only',
    widthPx: 18,
    heightPx: 10,
    locale: 'ru',
  });
  assert.equal(tinyBox.stampText, null);

  // Light framed style adapts safely for 1-bit B&W (white fill + black border + black text)
  const lightNormal = computeRedactionVisualSpec({
    style: 'light_framed_pii',
    scope: 'public_only',
    widthPx: 240,
    heightPx: 40,
    locale: 'ru',
    bw1BitMode: false,
  });
  assert.equal(lightNormal.fillColor, '#e2e8f0');
  assert.equal(lightNormal.borderColor, '#64748b');

  const lightBw = computeRedactionVisualSpec({
    style: 'light_framed_pii',
    scope: 'public_only',
    widthPx: 240,
    heightPx: 40,
    locale: 'ru',
    bw1BitMode: true,
  });
  assert.equal(lightBw.fillColor, '#ffffff');
  assert.equal(lightBw.borderColor, '#000000');
  assert.equal(lightBw.textColor, '#000000');

  // Graphite in 1-bit B&W switches to pure black fill + white knockout text
  const graphiteBw = computeRedactionVisualSpec({
    style: 'graphite_pii',
    scope: 'public_only',
    widthPx: 240,
    heightPx: 40,
    locale: 'ru',
    bw1BitMode: true,
  });
  assert.equal(graphiteBw.fillColor, '#000000');
  assert.equal(graphiteBw.textColor, '#ffffff');

  // Solid black has pure #000000 fill and zero text
  const solidBlack = computeRedactionVisualSpec({
    style: 'solid_black',
    scope: 'public_only',
    widthPx: 240,
    heightPx: 40,
    locale: 'ru',
  });
  assert.equal(solidBlack.fillColor, '#000000');
  assert.equal(solidBlack.stampText, null);
});

test('computeRedactedPageQualityFloor protects crisp text legibility across document PDFs, 1-bit B&W, and Auto-Fit', () => {
  // Vector/document PDF forced to raster by visual redaction under 2 MB portal settings (1200px, q=0.45)
  const docNormal = computeRedactedPageQualityFloor({
    targetWidth: 1200,
    jpegQuality: 0.45,
    bw1BitMode: false,
    uncompressedMode: false,
    isDocumentPdf: true,
  });
  assert.equal(docNormal.renderWidth, 1850);
  assert.equal(docNormal.jpegQuality, 0.74);

  // Under extreme Auto-Fit (< 1000 px), still stays legible (1350..1800 px, q>=0.62)
  const docAutoFit = computeRedactedPageQualityFloor({
    targetWidth: 740,
    jpegQuality: 0.35,
    bw1BitMode: false,
    uncompressedMode: false,
    isDocumentPdf: true,
  });
  assert.ok(docAutoFit.renderWidth >= 1500 && docAutoFit.renderWidth <= 1650);
  assert.equal(docAutoFit.jpegQuality, 0.62);

  // 1-bit B&W Flate gets ~2100 px (~255 DPI) for razor-sharp serif rendering
  const bwNormal = computeRedactedPageQualityFloor({
    targetWidth: 1200,
    jpegQuality: 0.45,
    bw1BitMode: true,
    uncompressedMode: false,
    isDocumentPdf: true,
  });
  assert.equal(bwNormal.renderWidth, 2100);

  // Color/grayscale scan or photo gets >= 1550 px and >= 0.64 normally
  const scanNormal = computeRedactedPageQualityFloor({
    targetWidth: 1100,
    jpegQuality: 0.42,
    bw1BitMode: false,
    uncompressedMode: false,
    isDocumentPdf: false,
  });
  assert.equal(scanNormal.renderWidth, 1550);
  assert.equal(scanNormal.jpegQuality, 0.64);

  // Uncompressed archive mode enforces >= 2100 px & >= 0.92
  const archive = computeRedactedPageQualityFloor({
    targetWidth: 1600,
    jpegQuality: 0.5,
    bw1BitMode: false,
    uncompressedMode: true,
    isDocumentPdf: true,
  });
  assert.equal(archive.renderWidth, 2100);
  assert.equal(archive.jpegQuality, 0.92);
});

test('computeRedactedPagesSignature produces deterministic sorted cache keys', () => {
  assert.equal(computeRedactedPagesSignature(new Set()), '');
  assert.equal(computeRedactedPagesSignature(new Set([5, 1, 3])), '1,3,5');
});

test('hitTestRedactionBoxes and applyRedactionRectTransform move and resize boxes safely within [0..1]', () => {
  const rect = normalizeRedactionRect({
    id: 'ai-1',
    page: 1,
    x1: 0.2,
    y1: 0.3,
    x2: 0.5,
    y2: 0.4,
    origin: 'ai_suggested',
    reviewStatus: 'pending',
    category: 'address',
    reason: 'Residential address (PII)',
  })!;

  assert.equal(rect.origin, 'ai_suggested');
  assert.equal(rect.reviewStatus, 'pending');
  assert.equal(rect.category, 'address');

  // Public template sanitization strips review/origin/reason metadata
  const sanitized = sanitizeRedactionsForPublicTemplate([rect])!;
  assert.equal(sanitized[0].origin, undefined);
  assert.equal(sanitized[0].reviewStatus, undefined);
  assert.equal(sanitized[0].reason, undefined);

  // Hit-testing corners and interior
  assert.deepEqual(hitTestRedactionBoxes({ x: 0.2, y: 0.3 }, [rect], 'ai-1'), {
    rectId: 'ai-1',
    handle: 'nw',
  });
  assert.deepEqual(hitTestRedactionBoxes({ x: 0.5, y: 0.4 }, [rect], 'ai-1'), {
    rectId: 'ai-1',
    handle: 'se',
  });
  assert.deepEqual(hitTestRedactionBoxes({ x: 0.35, y: 0.35 }, [rect], 'ai-1'), {
    rectId: 'ai-1',
    handle: 'move',
  });
  assert.equal(hitTestRedactionBoxes({ x: 0.05, y: 0.05 }, [rect], 'ai-1'), null);

  // Move clamps cleanly to [0..1]
  const moved = applyRedactionRectTransform(rect, 'move', 0.8, 0.8);
  assert.equal(moved.x, 0.7);
  assert.equal(moved.y, 0.9);
  assert.equal(moved.w, 0.3);
  assert.equal(moved.h, 0.1);

  // Resize enforces minimum width/height and stays clamped
  const resized = applyRedactionRectTransform(rect, 'se', 0.1, 0.05);
  assert.equal(resized.x, 0.2);
  assert.equal(resized.w, 0.4);
  assert.equal(resized.h, 0.15);

  const shrunk = applyRedactionRectTransform(rect, 'nw', 0.5, 0.5);
  assert.ok(shrunk.w >= 0.005);
  assert.ok(shrunk.h >= 0.005);
});





