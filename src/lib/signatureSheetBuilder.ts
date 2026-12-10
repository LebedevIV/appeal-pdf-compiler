/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';

export type SignaturePrintTarget = 'both' | 'only-sheet' | 'only-registry';

export interface SignatureSheetRowData {
  fullName: string;
  contact: string;
  date?: string;
}

export interface RegistryRowData {
  datePeriod: string;
  countText: string;
  note: string;
}

export interface SignatureTemplateParams {
  addressees: string;
  initiator: string;
  initiatorShort: string;
  subject: string;
  sheetNumber: string; // empty = universal blank line "_______"
  rowCount: number; // 10 | 12 | 14 | 15
  registryRowCount: number; // 10 | 15 | 20
  blankMode: boolean;
  showZRuleFromRow: number; // 0 = no Z-rule preview
  year: string;
  signingMonth?: string; // '' (handwritten __) or '01'..'12'
  signingDay?: string; // '' (handwritten __) or '01'..'31'
  prefilledRows?: SignatureSheetRowData[];
  prefilledRegistryRows?: RegistryRowData[];
}

export interface SignatureBuildOptions {
  hideEmbeddedToolbar?: boolean;
}

const HEADER_FIRST_COL_RE = /^(?:№|#|n[o°]?\.?|п\/п|фио|фамилия|full\s*name|name|signatory)$/i;
const HEADER_SECOND_COL_RE = /^(?:фио|фамилия|full\s*name|насел[её]нн|контакт|адрес|город|city|contact|email|phone)/i;
const LEADING_INDEX_RE = /^\d{1,3}\.?$/;

/**
 * Pure parser for bulk pasting signatory lists (Excel/Google Sheets TSV, semicolon, or pipe-separated).
 * Supports 1, 2, or 3 columns: Full Name ; City & Contact ; Date (optional).
 * Automatically skips a leading ordinal column (# / 1 / 2) and an optional header row.
 */
export function parseBulkSignatoriesInput(rawText: string): SignatureSheetRowData[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rows: SignatureSheetRowData[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let parts: string[];
    if (line.includes('\t')) {
      parts = line.split('\t').map((p) => p.trim());
    } else if (line.includes(';')) {
      parts = line.split(';').map((p) => p.trim());
    } else if (line.includes('|')) {
      parts = line.split('|').map((p) => p.trim());
    } else {
      parts = [line];
    }

    // Skip obvious column header row on first line
    if (
      i === 0 &&
      parts.length >= 2 &&
      HEADER_FIRST_COL_RE.test(parts[0]) &&
      HEADER_SECOND_COL_RE.test(parts[1])
    ) {
      continue;
    }

    // If pasted from a numbered spreadsheet (e.g. "1 \t Ivanov I.I. \t City..."), drop the leading index column
    if (parts.length >= 2 && LEADING_INDEX_RE.test(parts[0]) && parts[1].length > 0) {
      parts = parts.slice(1);
    }

    const fullName = (parts[0] || '').trim();
    const contact = (parts[1] || '').trim();
    const date = (parts[2] || '').trim();
    if (!fullName && !contact && !date) continue;

    rows.push({
      fullName,
      contact,
      ...(date ? { date } : {}),
    });
  }

  return rows;
}

export function countFilledSignatureRows(rows?: SignatureSheetRowData[]): number {
  if (!Array.isArray(rows)) return 0;
  return rows.filter(
    (r) =>
      Boolean(r?.fullName?.trim()) ||
      Boolean(r?.contact?.trim()) ||
      Boolean(r?.date?.trim()),
  ).length;
}

/**
 * Shared default signature sheet template parameters (used by TemplatesStudio, Browser AI API, and local MCP).
 */
export function getDefaultSignatureSheetParams(locale: AppLocale = 'ru'): SignatureTemplateParams {
  if (locale === 'en') {
    return {
      addressees: 'Parliamentary Committee, Ministry of Transport, Public Safety Authority',
      initiator: 'Jane Doe, City, appeal-contact@example.org',
      initiatorShort: 'Jane Doe',
      subject:
        'Enactment of national safety legislation (mandatory identification, verifiable telemetry, operator liability, and municipal enforcement authority)',
      sheetNumber: '',
      rowCount: 14,
      registryRowCount: 10,
      blankMode: false,
      showZRuleFromRow: 0,
      year: '2026',
      signingMonth: '',
      signingDay: '',
    };
  }
  return {
    addressees: 'Государственную Думу ФС РФ, Правительство РФ, профильное министерство',
    initiator: 'Иванов Иван Иванович, г. Екатеринбург, appeal-contact@example.ru',
    initiatorShort: 'Иванов И.И.',
    subject:
      'О принятии федерального закона о государственном регулировании (обязательная верификация, объективный контроль, ответственность операторов и полномочия муниципалитетов)',
    sheetNumber: '',
    rowCount: 14,
    registryRowCount: 10,
    blankMode: false,
    showZRuleFromRow: 0,
    year: '2026',
    signingMonth: '',
    signingDay: '',
  };
}

/**
 * Auto-expands signature sheet rowCount (10 -> 12 -> 14 -> 15) when pre-filled signatory rows exceed requested rowCount.
 */
export function resolveExpandedSignatureRowCount(
  requestedRowCount: number,
  prefilledLength: number,
): number {
  const base = Number.isFinite(requestedRowCount) ? Math.min(15, Math.max(10, Math.round(requestedRowCount))) : 14;
  if (prefilledLength <= base) return base;
  if (prefilledLength <= 12) return 12;
  if (prefilledLength <= 14) return 14;
  return 15;
}

const RU_MONTHS_GENITIVE: Record<string, string> = {
  '01': 'января',
  '02': 'февраля',
  '03': 'марта',
  '04': 'апреля',
  '05': 'мая',
  '06': 'июня',
  '07': 'июля',
  '08': 'августа',
  '09': 'сентября',
  '10': 'октября',
  '11': 'ноября',
  '12': 'декабря',
};

const RU_MONTHS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: '— (от руки)' },
  { value: '01', label: '01 — январь' },
  { value: '02', label: '02 — февраль' },
  { value: '03', label: '03 — март' },
  { value: '04', label: '04 — апрель' },
  { value: '05', label: '05 — май' },
  { value: '06', label: '06 — июнь' },
  { value: '07', label: '07 — июль' },
  { value: '08', label: '08 — август' },
  { value: '09', label: '09 — сентябрь' },
  { value: '10', label: '10 — октябрь' },
  { value: '11', label: '11 — ноябрь' },
  { value: '12', label: '12 — декабрь' },
];

const EN_MONTHS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: '— (handwritten)' },
  { value: '01', label: '01 — Jan' },
  { value: '02', label: '02 — Feb' },
  { value: '03', label: '03 — Mar' },
  { value: '04', label: '04 — Apr' },
  { value: '05', label: '05 — May' },
  { value: '06', label: '06 — Jun' },
  { value: '07', label: '07 — Jul' },
  { value: '08', label: '08 — Aug' },
  { value: '09', label: '09 — Sep' },
  { value: '10', label: '10 — Oct' },
  { value: '11', label: '11 — Nov' },
  { value: '12', label: '12 — Dec' },
];

export function normalizeDateDigitPart(raw: string | undefined, min: number, max: number): string {
  const cleaned = String(raw || '').replace(/\D+/g, '');
  if (!cleaned) return '';
  const num = parseInt(cleaned, 10);
  if (!Number.isFinite(num) || num < min || num > max) return '';
  return String(num).padStart(2, '0');
}

export function formatSignatureDateParts(
  params: Pick<SignatureTemplateParams, 'year' | 'signingMonth' | 'signingDay'>,
  locale: AppLocale = 'ru',
): {
  yearText: string;
  monthCode: string;
  dayCode: string;
  rowDatePlaceholder: string;
  footerDateText: string;
} {
  const isEn = locale === 'en';
  const rawYear = String(params.year || '').trim();
  const yearText = rawYear || (isEn ? '____' : '202_');
  const monthCode = normalizeDateDigitPart(params.signingMonth, 1, 12);
  const dayCode = normalizeDateDigitPart(params.signingDay, 1, 31);

  const dayPart = dayCode || '__';
  const monthPart = monthCode || '__';

  const rowDatePlaceholder = isEn
    ? `${yearText}-${monthPart}-${dayPart}`
    : `${dayPart}.${monthPart}.${yearText}`;

  const footerDateText = isEn
    ? `Date: ${yearText}-${monthCode || '_____'}-${dayCode || '_____'}`
    : `«${dayCode || '_____'}» ${monthCode ? RU_MONTHS_GENITIVE[monthCode] : '___________________'} ${yearText} г.`;

  return {
    yearText,
    monthCode,
    dayCode,
    rowDatePlaceholder,
    footerDateText,
  };
}

export function escapeTemplateHtmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function getSheetRowHeightMm(rowCount: number, blankMode = false): string {
  if (blankMode) {
    if (rowCount <= 10) return '16mm';
    if (rowCount <= 12) return '13.6mm';
    if (rowCount <= 14) return '11.8mm';
    return '11mm';
  }
  if (rowCount <= 10) return '17mm';
  if (rowCount <= 12) return '15mm';
  if (rowCount <= 14) return '13.5mm';
  return '12.2mm';
}

function getRegistryRowHeightMm(rowCount: number, blankMode = false): string {
  if (blankMode) {
    if (rowCount <= 10) return '13.5mm';
    if (rowCount <= 15) return '10.2mm';
    return '7.8mm';
  }
  if (rowCount <= 10) return '15mm';
  if (rowCount <= 15) return '11.4mm';
  return '8.6mm';
}

export function buildCustomizedSignatureSheetHtml(
  p: SignatureTemplateParams,
  locale: AppLocale = 'ru',
  options: SignatureBuildOptions = {},
): string {
  const isEn = locale === 'en';
  const safeRows = Math.max(4, Math.min(25, Math.round(p.rowCount) || 14));
  const safeRegRows = Math.max(5, Math.min(30, Math.round(p.registryRowCount) || 10));
  const dateParts = formatSignatureDateParts(p, locale);
  const safeYearInput = escapeTemplateHtmlText(String(p.year || '').trim());
  const safeDayInput = escapeTemplateHtmlText(dateParts.dayCode);
  const datePlaceholder = escapeTemplateHtmlText(dateParts.rowDatePlaceholder);
  const footerDateDisplay = escapeTemplateHtmlText(dateParts.footerDateText);

  const trimmedSheetNum = (p.sheetNumber || '').trim();
  const sheetNumDisplay = trimmedSheetNum ? escapeTemplateHtmlText(trimmedSheetNum) : '_______';
  const sheetNumFooterDisplay = trimmedSheetNum ? escapeTemplateHtmlText(trimmedSheetNum) : '_____';

  // Full-width CSS ruled handwriting lines (~6.5mm tall, ~1.8x comfortable handwriting height, never wraps unevenly)
  const fullLine1 = '<span class="blank-full-line" aria-hidden="true"></span>';
  const fullLine2 = `${fullLine1}${fullLine1}`;
  const fullLine3 = `${fullLine1}${fullLine1}${fullLine1}`;
  const midLine = '<span class="blank-mid-line" aria-hidden="true"></span>';
  const certLine = '<span class="blank-cert-line" aria-hidden="true"></span>';

  const sampleAddressees = escapeTemplateHtmlText(p.addressees);
  const sampleInitiator = escapeTemplateHtmlText(p.initiator);
  const sampleSubject = escapeTemplateHtmlText(p.subject);
  const sampleInitiatorShort = escapeTemplateHtmlText(p.initiatorShort);

  const addresseesHtml = p.blankMode ? fullLine1 : sampleAddressees;
  const initiatorHtml = p.blankMode ? fullLine1 : sampleInitiator;
  const subjectHtml = p.blankMode ? fullLine3 : sampleSubject;
  const regSubjectHtml = p.blankMode ? fullLine2 : sampleSubject;
  const initiatorShortHtml = p.blankMode ? midLine : sampleInitiatorShort;
  const certifierHtml = p.blankMode ? certLine : sampleInitiatorShort;

  const zStartIdx = p.showZRuleFromRow > 0 ? p.showZRuleFromRow - 1 : -1;
  const hasZOverlay = zStartIdx >= 0 && zStartIdx < safeRows;
  const zTopPercent = hasZOverlay ? (zStartIdx / safeRows) * 100 : 0;
  const zHeightPercent = hasZOverlay ? ((safeRows - zStartIdx) / safeRows) * 100 : 0;

  const sheetRowsHtml: string[] = [];
  for (let i = 1; i <= safeRows; i++) {
    const pre = p.prefilledRows?.[i - 1];
    const fioHtml = escapeTemplateHtmlText(pre?.fullName || '');
    const contactHtml = escapeTemplateHtmlText(pre?.contact || '');
    const customDate = String(pre?.date || '').trim();
    const cellDateHtml = customDate ? escapeTemplateHtmlText(customDate) : datePlaceholder;
    const customDateAttr = customDate ? ' data-custom-date="true"' : '';
    sheetRowsHtml.push(
      `<tr><td class="num-col">${i}</td><td class="fio-col editable-cell" contenteditable="true" data-col="fio" data-row="${i}">${fioHtml}</td><td class="contact-col editable-cell" contenteditable="true" data-col="contact" data-row="${i}">${contactHtml}</td><td class="date-col editable-cell" contenteditable="true" data-col="date" data-row="${i}"${customDateAttr}>${cellDateHtml}</td><td class="sign-col"></td></tr>`,
    );
  }

  const regRowsHtml: string[] = [];
  for (let i = 1; i <= safeRegRows; i++) {
    const label = isEn ? `Sheet #${i}` : `Лист № ${i}`;
    const preReg = p.prefilledRegistryRows?.[i - 1];
    const regDateHtml = escapeTemplateHtmlText(preReg?.datePeriod || '');
    const regCountHtml = escapeTemplateHtmlText(preReg?.countText || '');
    const regNoteHtml = escapeTemplateHtmlText(preReg?.note || '');
    regRowsHtml.push(
      `<tr><td class="num-col">${label}</td><td class="editable-cell" style="text-align: center;" contenteditable="true" data-reg-col="datePeriod" data-row="${i}">${regDateHtml}</td><td class="editable-cell" contenteditable="true" data-reg-col="countText" data-row="${i}">${regCountHtml}</td><td class="editable-cell" contenteditable="true" data-reg-col="note" data-row="${i}">${regNoteHtml}</td></tr>`,
    );
  }

  const monthOptionsHtml = (isEn ? EN_MONTHS_OPTIONS : RU_MONTHS_OPTIONS)
    .map(
      (opt) =>
        `<option value="${opt.value}"${dateParts.monthCode === opt.value ? ' selected' : ''}>${escapeTemplateHtmlText(opt.label)}</option>`,
    )
    .join('');

  const sheetRowHeight = getSheetRowHeightMm(safeRows, p.blankMode);
  const regRowHeight = getRegistryRowHeightMm(safeRegRows, p.blankMode);
  const bodyClasses: string[] = [];
  if (options.hideEmbeddedToolbar) bodyClasses.push('studio-embed');
  if (p.blankMode) bodyClasses.push('blank-mode');
  const bodyClassAttr = bodyClasses.length > 0 ? ` class="${bodyClasses.join(' ')}"` : '';

  return `<!DOCTYPE html>
<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->
<html lang="${isEn ? 'en' : 'ru'}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${
    isEn
      ? 'Universal Template: Signature Sheet &amp; Summary Registry for Collective Civic Petitions'
      : 'Универсальный шаблон: Подписной лист и Сводный реестр к коллективному обращению граждан (ФЗ № 59-ФЗ)'
  }</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm 12mm 10mm 12mm;
    }
    * {
      box-sizing: border-box;
      font-family: Arial, sans-serif !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      color: #000000;
      background-color: #ffffff;
      margin: 0;
      padding: 14px 20px;
      font-size: 11px;
      line-height: 1.28;
    }
    body.studio-embed .toolbar {
      display: none !important;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
      .page-break {
        page-break-before: always;
        break-before: page;
      }
      .editable-field {
        background-color: transparent !important;
        border-bottom: none !important;
        outline: none !important;
      }
      table.sig-table td.editable-cell {
        background-color: transparent !important;
        outline: none !important;
      }
      body.print-only-sheet #registrySection { display: none !important; }
      body.print-only-registry #sheetSection { display: none !important; }
      body.print-only-registry #registrySection {
        page-break-before: avoid !important;
        break-before: avoid !important;
      }
    }

    .toolbar {
      background: #eef3f9;
      border: 2px solid #142d4c;
      padding: 12px 16px;
      margin-bottom: 18px;
      border-radius: 6px;
      font-size: 12.5px;
    }
    .toolbar-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      margin-top: 8px;
    }
    .toolbar input,
    .toolbar select {
      font-size: 12px;
      padding: 3px 6px;
      border: 1px solid #94a3b8;
      border-radius: 4px;
      background: #ffffff;
      color: #0f172a;
    }
    .btn {
      background: #142d4c;
      color: #ffffff;
      border: none;
      padding: 7px 13px;
      border-radius: 4px;
      font-weight: 700;
      cursor: pointer;
      font-size: 12px;
    }
    .btn:hover { background: #1f4470; }
    .btn-outline {
      background: #ffffff;
      color: #142d4c;
      border: 1px solid #142d4c;
    }
    .btn-outline:hover { background: #dce6f4; }
    .btn-green { background: #1b6d2e; }
    .btn-green:hover { background: #23893b; }

    .editable-field {
      background-color: #eef6ff;
      border-bottom: 1px dashed #142d4c;
      padding: 0 3px;
      cursor: text;
    }
    .editable-field:focus {
      background-color: #fffde7;
      outline: 2px solid #142d4c;
    }

    /* Blank handwritten form ruled lines: full-width, crisp black, ~6.5mm tall for comfortable handwriting */
    body.blank-mode .editable-field {
      background-color: transparent;
      border-bottom: none;
      padding: 0;
    }
    body.blank-mode .sheet-header-box {
      text-align: left;
      line-height: 1.45;
    }
    body.blank-mode .blank-block-field {
      display: block;
      width: 100%;
    }
    .blank-full-line {
      display: block;
      width: 100%;
      height: 6.5mm;
      border-bottom: 1px solid #000000;
    }
    .blank-mid-line {
      display: inline-block;
      width: 58mm;
      height: 5.2mm;
      border-bottom: 1px solid #000000;
      vertical-align: bottom;
    }
    .blank-cert-line {
      display: inline-block;
      width: 44mm;
      height: 4.5mm;
      border-bottom: 1px solid #000000;
      vertical-align: bottom;
    }
    .title-addressee-line {
      margin-top: 2px;
    }
    body.blank-mode .title-addressee-line {
      display: flex;
      align-items: flex-end;
      gap: 6px;
      text-align: left;
      width: 100%;
    }
    body.blank-mode .title-addressee-line .editable-field {
      flex: 1 1 auto;
      display: block;
    }

    .sheet-title {
      font-size: 13px;
      font-weight: 700;
      text-align: center;
      margin-bottom: 6px;
      line-height: 1.3;
    }
    .sheet-header-box {
      font-size: 10.2px;
      text-align: justify;
      margin-bottom: 8px;
      line-height: 1.28;
      border: 1px solid #000000;
      padding: 6px 8px;
      background-color: #ffffff;
    }
    .table-wrap {
      position: relative;
    }
    table.sig-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin-bottom: 8px;
    }
    table.sig-table th {
      background-color: #ffffff;
      color: #000000;
      font-weight: 700;
      font-size: 10.5px;
      padding: 5px 6px;
      border: 1px solid #000000;
      text-align: center;
      vertical-align: middle;
    }
    table.sig-table td {
      border: 1px solid #000000;
      height: var(--row-height, 13.5mm);
      padding: 3px 6px;
      vertical-align: middle;
      font-size: 10.5px;
      line-height: 1.18;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    table.sig-table td.editable-cell {
      cursor: text;
      transition: background-color 0.12s ease;
    }
    table.sig-table td.editable-cell:hover {
      background-color: #f3f8ff;
    }
    table.sig-table td.editable-cell:focus {
      background-color: #fffde7;
      outline: 2px solid #142d4c;
      outline-offset: -2px;
    }
    table.sig-table td.num-col {
      text-align: center;
      font-weight: 700;
      width: 6%;
    }
    table.sig-table td.fio-col { width: 34%; }
    table.sig-table td.contact-col { width: 32%; }
    table.sig-table td.date-col {
      width: 13%;
      text-align: center;
      color: #222222;
      font-size: 10.2px;
    }
    table.sig-table td.sign-col {
      width: 15%;
      user-select: none;
    }
    .z-overlay {
      position: absolute;
      left: 6%;
      right: 0;
      pointer-events: none;
    }

    .footer-box {
      border: 1px solid #000000;
      padding: 7px 10px;
      font-size: 10.5px;
      line-height: 1.45;
      background-color: #ffffff;
    }
    .hint {
      font-size: 9px;
      color: #444444;
      font-style: italic;
    }
    .page-divider {
      margin: 20px 0;
      border-top: 2px dashed #94a3b8;
      padding-top: 6px;
      text-align: center;
      font-size: 10.5px;
      color: #475569;
      font-weight: 700;
    }
  </style>
</head>
<body${bodyClassAttr}>

  <div class="toolbar no-print">
    <div>
      ${
        isEn
          ? '<strong>Universal Signature Sheet &amp; Summary Registry Builder (Two-Tier Petition System):</strong><br>Click any <strong>blue-highlighted field</strong> OR any <strong>table cell (Full Name, City &amp; Contact, Date, Registry)</strong> below to type directly (use Tab to move across cells). The <strong>Personal Signature</strong> column stays blank for wet-ink signatures.'
          : '<strong>Универсальный конструктор подписных листов и Сводного реестра (ФЗ № 59-ФЗ):</strong><br>Кликните по любому <strong>синему полю</strong> или прямо в <strong>ячейку таблицы (ФИО, Населённый пункт и контакт, Дата, Сводный реестр)</strong>, чтобы впечатать данные перед печатью (переход — Tab). Графа <strong>«Личная подпись»</strong> всегда остаётся пустой для живой подписи ручкой.'
      }
    </div>
    <div class="toolbar-row">
      <button type="button" class="btn btn-outline" onclick="setBlankMode()">${
        isEn
          ? 'Blank Form Mode (handwritten lines)'
          : 'Режим пустого бланка (линии для ручного заполнения)'
      }</button>
      <button type="button" class="btn btn-outline" onclick="setSampleMode()">${
        isEn ? 'Restore Filled Text' : 'Вернуть заполненный текст'
      }</button>
      <button type="button" class="btn btn-outline" onclick="clearTableRows()">${
        isEn ? 'Clear Table Rows' : 'Очистить строки таблицы'
      }</button>
      <label>
        ${isEn ? 'Rows per Signature Sheet:' : 'Строк в подписном листе:'}
        <select id="sheetRowsSelect" onchange="renderSheetRows(this.value)">
          <option value="10"${safeRows === 10 ? ' selected' : ''}>${isEn ? '10 rows' : '10 строк'}</option>
          <option value="12"${safeRows === 12 ? ' selected' : ''}>${isEn ? '12 rows' : '12 строк'}</option>
          <option value="14"${safeRows === 14 ? ' selected' : ''}>${isEn ? '14 rows (A4 optimal)' : '14 строк (оптимум A4)'}</option>
          <option value="15"${safeRows === 15 ? ' selected' : ''}>${isEn ? '15 rows' : '15 строк'}</option>
        </select>
      </label>
      <label>
        ${isEn ? 'Rows in Summary Registry:' : 'Строк в Сводном реестре:'}
        <select id="regRowsSelect" onchange="renderRegistryRows(this.value)">
          <option value="10"${safeRegRows === 10 ? ' selected' : ''}>${isEn ? '10 sheets' : '10 листов'}</option>
          <option value="15"${safeRegRows === 15 ? ' selected' : ''}>${isEn ? '15 sheets' : '15 листов'}</option>
          <option value="20"${safeRegRows === 20 ? ' selected' : ''}>${isEn ? '20 sheets' : '20 листов'}</option>
        </select>
      </label>
    </div>
    <div class="toolbar-row">
      <label>
        ${isEn ? 'Date — Day (opt.):' : 'Дата — День (опц.):'}
        <input id="sigDayInput" type="text" maxlength="2" size="3" placeholder="__" value="${safeDayInput}" oninput="updateDatePlaceholders()" />
      </label>
      <label>
        ${isEn ? 'Month:' : 'Месяц:'}
        <select id="sigMonthSelect" onchange="updateDatePlaceholders()">
          ${monthOptionsHtml}
        </select>
      </label>
      <label>
        ${isEn ? 'Year:' : 'Год:'}
        <input id="sigYearInput" type="text" maxlength="4" size="5" placeholder="2026" value="${safeYearInput}" oninput="updateDatePlaceholders()" />
      </label>
      <span style="font-size: 11px; color: #334155;">${
        isEn
          ? 'Tip: set Month + Year and leave Day empty so signatories handwrite only the day.'
          : 'Совет: задайте месяц и год, оставив день пустым — подписанты впишут только число от руки.'
      }</span>
    </div>
    <div class="toolbar-row">
      <button type="button" class="btn btn-green" onclick="printMode('only-sheet')">${
        isEn
          ? 'Print: Signature Sheet ONLY (Page 1)'
          : 'Печать: ТОЛЬКО Подписной лист (Стр. 1)'
      }</button>
      <button type="button" class="btn btn-green" onclick="printMode('only-registry')">${
        isEn
          ? 'Print: Summary Registry ONLY (Page 2)'
          : 'Печать: ТОЛЬКО Сводный реестр (Стр. 2)'
      }</button>
      <button type="button" class="btn" onclick="printMode('both')">${
        isEn ? 'Print: Both Forms (Ctrl+P)' : 'Печать: Оба бланка (Ctrl+P)'
      }</button>
    </div>
  </div>

  <!-- FORM 1: SIGNATURE SHEET -->
  <div id="sheetSection">
    <div class="sheet-title">
      ${
        isEn
          ? `<div>SIGNATURE SHEET No. ${sheetNumDisplay} for Collective Civic Petition</div><div class="title-addressee-line"><span>Addressee(s):</span> <span class="editable-field" id="fieldAddressees" contenteditable="true">${addresseesHtml}</span></div>`
          : `<div>ПОДПИСНОЙ ЛИСТ № ${sheetNumDisplay} к Коллективному обращению граждан</div><div class="title-addressee-line"><span>Адресат(ы):</span> <span class="editable-field" id="fieldAddressees" contenteditable="true">${addresseesHtml}</span></div>`
      }
    </div>

    <div class="sheet-header-text sheet-header-box">
      ${
        isEn
          ? `We, the undersigned citizens/residents, endorse the Collective Civic Petition. Coordinator and authorized representative: <span class="editable-field blank-block-field" id="fieldInitiator1" contenteditable="true">${initiatorHtml}</span> <strong>Subject of petition:</strong> <span class="editable-field blank-block-field" id="fieldSubject" contenteditable="true">${subjectHtml}</span><div style="margin-top: 4px;">We authorize the petition coordinator <span class="editable-field" id="fieldInitiatorShort" contenteditable="true">${initiatorShortHtml}</span> to represent our collective submission and receive the reasoned written reply on our behalf for distribution to signatories. We consent to the processing of the personal data below solely by the named addressees (and authorized public bodies) strictly for reviewing this petition, and not for public disclosure.</div>`
          : `Мы, нижеподписавшиеся граждане Российской Федерации, поддерживаем Коллективное обращение. Инициатор и уполномоченный представитель: <span class="editable-field blank-block-field" id="fieldInitiator1" contenteditable="true">${initiatorHtml}</span> <strong>По вопросу:</strong> <span class="editable-field blank-block-field" id="fieldSubject" contenteditable="true">${subjectHtml}</span><div style="margin-top: 4px;">Уполномочиваем инициатора обращения <span class="editable-field" id="fieldInitiatorShort" contenteditable="true">${initiatorShortHtml}</span> представлять наши интересы при рассмотрении настоящего коллективного обращения и получить письменный ответ по существу для доведения его до сведения подписавшихся граждан в порядке Федерального закона от 02.05.2006 № 59-ФЗ «О порядке рассмотрения обращений граждан Российской Федерации». Даём согласие на обработку указанных ниже персональных данных адресатами обращения (и уполномоченными государственными органами) исключительно в целях рассмотрения настоящего обращения (Федеральный закон от 27.07.2006 № 152-ФЗ «О персональных данных»).</div>`
      }
    </div>

    <div class="table-wrap">
      <table class="sig-table" id="sheetTable" style="--row-height: ${sheetRowHeight};">
        <thead>
          <tr>
            ${
              isEn
                ? '<th style="width: 6%;">No.</th><th style="width: 34%;">Full Name<br>(printed legibly)</th><th style="width: 32%;">City &amp; Contact<br>(email, phone, or postal street)</th><th style="width: 13%;">Date<br>Signed</th><th style="width: 15%;">Personal<br>Signature</th>'
                : '<th style="width: 6%;">№<br>п/п</th><th style="width: 34%;">Фамилия, Имя, Отчество<br>(полностью, разборчиво)</th><th style="width: 32%;">Населённый пункт и контакт<br>(e-mail, или телефон, или улица/дом)</th><th style="width: 13%;">Дата<br>подписания</th><th style="width: 15%;">Личная<br>подпись</th>'
            }
          </tr>
        </thead>
        <tbody id="sheetTableBody">
          ${sheetRowsHtml.join('\n          ')}
        </tbody>
      </table>
      ${
        hasZOverlay
          ? `<div class="z-overlay" style="top: calc(34px + ${zTopPercent.toFixed(1)}% * (100% - 34px) / 100); height: calc(${zHeightPercent.toFixed(1)}% * (100% - 34px) / 100);">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" style="width:100%;height:100%;">
            <polyline points="2,4 98,4 2,96 98,96" fill="none" stroke="#142d4c" stroke-width="1.3" stroke-dasharray="4 2" />
          </svg>
        </div>`
          : ''
      }
    </div>

    <div class="footer-box">
      <div>
        ${
          isEn
            ? `<strong>Total signatures collected on this Signature Sheet No. ${sheetNumFooterDisplay}:</strong> ___________________________________________________ citizen signatures <span class="hint">(state count for this sheet only in digits and words; cross out all unused rows with a diagonal line or large &ldquo;Z&rdquo;; enter the grand total across all sheets in the Summary Registry)</span>.`
            : `<strong>Всего на настоящем Подписном листе № ${sheetNumFooterDisplay} собрано:</strong> ___________________________________________________ подписей граждан <span class="hint">(указать количество подписей только на данном листе цифрой и прописью; незаполненные строки таблицы погашаются диагональной чертой или знаком «Z»; общий итог по всем листам подводится в Сводном реестре подписных листов)</span>.`
        }
      </div>
      <div style="margin-top: 6px; display: flex; justify-content: space-between; align-items: flex-end; gap: 10px; flex-wrap: wrap;">
        <span>${
          isEn
            ? `Signature sheet certified by: _____________________ / <span class="editable-field" id="fieldCertifier1" contenteditable="true">${certifierHtml}</span> /`
            : `Подписной лист удостоверяю: _____________________ / <span class="editable-field" id="fieldCertifier1" contenteditable="true">${certifierHtml}</span> /`
        }</span>
        <span id="sheetFooterDate">${footerDateDisplay}</span>
      </div>
    </div>
  </div>

  <div class="page-divider no-print">${
    isEn
      ? '── Print Page Break · Form 2: Title Summary Registry (Inventory of Signature Sheets) ──'
      : '── Разрыв страницы при печати · Бланк 2: Титульный Сводный реестр (опись) ──'
  }</div>

  <!-- FORM 2: SUMMARY REGISTRY -->
  <div id="registrySection" class="page-break">
    <div class="sheet-title" style="font-size: 14px; margin-bottom: 8px;">
      ${
        isEn
          ? `<div>SUMMARY REGISTRY (INVENTORY) OF CITIZEN SIGNATURE SHEETS</div><div class="title-addressee-line"><span>for Collective Civic Petition to:</span> <span class="editable-field" id="fieldRegAddressees" contenteditable="true">${addresseesHtml}</span></div>`
          : `<div>СВОДНЫЙ РЕЕСТР (ОПИСЬ) ПОДПИСНЫХ ЛИСТОВ ГРАЖДАН</div><div class="title-addressee-line"><span>к Коллективному обращению в:</span> <span class="editable-field" id="fieldRegAddressees" contenteditable="true">${addresseesHtml}</span></div>`
      }
    </div>

    <div class="sheet-header-box" style="font-size: 10.8px; margin-bottom: 10px;">
      ${
        isEn
          ? `<div><strong>Subject of Collective Petition:</strong> <span class="editable-field blank-block-field" id="fieldRegSubject" contenteditable="true">${regSubjectHtml}</span></div><div style="margin-top: 3px;"><strong>Petition Coordinator &amp; Authorized Recipient of Reply:</strong> <span class="editable-field blank-block-field" id="fieldRegInitiator" contenteditable="true">${initiatorHtml}</span></div><div style="margin-top: 4px;">This Summary Registry certifies the inventory of attached independent signature sheets and the grand total of personal citizen signatures endorsing the above Collective Petition:</div>`
          : `<div><strong>Предмет коллективного обращения:</strong> <span class="editable-field blank-block-field" id="fieldRegSubject" contenteditable="true">${regSubjectHtml}</span></div><div style="margin-top: 3px;"><strong>Инициатор обращения и уполномоченный представитель для получения ответа (ФЗ № 59-ФЗ):</strong> <span class="editable-field blank-block-field" id="fieldRegInitiator" contenteditable="true">${initiatorHtml}</span></div><div style="margin-top: 4px;">Настоящий Сводный реестр удостоверяет перечень приложенных подписных листов и общее количество личных подписей граждан Российской Федерации, поддержавших указанное Коллективное обращение:</div>`
      }
    </div>

    <table class="sig-table" id="registryTable" style="--row-height: ${regRowHeight};">
      <thead>
        <tr>
          ${
            isEn
              ? '<th style="width: 14%;">Signature<br>Sheet No.</th><th style="width: 24%;">Collection Date<br>(or Period)</th><th style="width: 34%;">Signatures on Sheet<br>(in digits and words)</th><th style="width: 28%;">City / Collector Name /<br>Notes</th>'
              : '<th style="width: 14%;">Номер<br>подписного листа</th><th style="width: 24%;">Дата (период)<br>сбора подписей на листе</th><th style="width: 34%;">Количество подписей на листе<br>(цифрой и прописью)</th><th style="width: 28%;">Населённый пункт /<br>ФИО сборщика / Примечание</th>'
          }
        </tr>
      </thead>
      <tbody id="registryTableBody">
        ${regRowsHtml.join('\n        ')}
      </tbody>
    </table>

    <div class="footer-box" style="font-size: 11px; padding: 9px 12px;">
      <div style="margin-bottom: 6px;">
        ${
          isEn
            ? '<strong>1. TOTAL SIGNATURE SHEETS ATTACHED:</strong> ___________ (____________________________________________________) sheet(s) <span class="hint">(in digits and words)</span>'
            : '<strong>1. ИТОГО ПРИЛОЖЕНО ПОДПИСНЫХ ЛИСТОВ:</strong> ___________ (____________________________________________________) л. <span class="hint">(цифрой и прописью)</span>'
        }
      </div>
      <div style="margin-bottom: 10px;">
        ${
          isEn
            ? '<strong>2. GRAND TOTAL OF CITIZEN SIGNATURES ACROSS ALL SHEETS:</strong> ___________ (____________________________________________________) signatures. <span class="hint">(in digits and words)</span>'
            : '<strong>2. ОБЩЕЕ КОЛИЧЕСТВО СОБРАННЫХ ПОДПИСЕЙ ГРАЖДАН ПО ВСЕМ ЛИСТАМ:</strong> ___________ (____________________________________________________) подписей. <span class="hint">(цифрой и прописью)</span>'
        }
      </div>
      <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 10px; flex-wrap: wrap;">
        <span>${
          isEn
            ? `Summary Registry certified by (coordinator): _____________________ / <span class="editable-field" id="fieldCertifier2" contenteditable="true">${certifierHtml}</span> /`
            : `Сводный реестр удостоверяю (инициатор обращения): _____________________ / <span class="editable-field" id="fieldCertifier2" contenteditable="true">${certifierHtml}</span> /`
        }</span>
        <span id="registryFooterDate">${footerDateDisplay}</span>
      </div>
    </div>
  </div>

  <script>
    const IS_EN = ${safeInlineJson(isEn)};
    const RU_MONTHS_GENITIVE = ${safeInlineJson(RU_MONTHS_GENITIVE)};
    const SAMPLE_FIELDS = {
      fieldAddressees: ${safeInlineJson(p.addressees)},
      fieldInitiator1: ${safeInlineJson(p.initiator)},
      fieldSubject: ${safeInlineJson(p.subject)},
      fieldInitiatorShort: ${safeInlineJson(p.initiatorShort)},
      fieldCertifier1: ${safeInlineJson(p.initiatorShort)},
      fieldRegAddressees: ${safeInlineJson(p.addressees)},
      fieldRegSubject: ${safeInlineJson(p.subject)},
      fieldRegInitiator: ${safeInlineJson(p.initiator)},
      fieldCertifier2: ${safeInlineJson(p.initiatorShort)}
    };
    let currentDatePlaceholder = ${safeInlineJson(dateParts.rowDatePlaceholder)};
    let previousDatePlaceholder = currentDatePlaceholder;
    const SHEET_PREFIX = ${safeInlineJson(isEn ? 'Sheet #' : 'Лист № ')};
    let notifyTimer = null;

    function normalizeTwoDigit(raw, min, max) {
      const cleaned = String(raw || "").replace(/\\D+/g, "");
      if (!cleaned) return "";
      const num = parseInt(cleaned, 10);
      if (!isFinite(num) || num < min || num > max) return "";
      return String(num).padStart(2, "0");
    }

    function collectSheetRows() {
      const rows = [];
      document.querySelectorAll("#sheetTableBody tr").forEach(function (tr) {
        const fioEl = tr.querySelector("td.fio-col");
        const contactEl = tr.querySelector("td.contact-col");
        const dateEl = tr.querySelector("td.date-col");
        const fullName = fioEl ? fioEl.textContent.trim() : "";
        const contact = contactEl ? contactEl.textContent.trim() : "";
        const rawDate = dateEl ? dateEl.textContent.trim() : "";
        const isCustomDate =
          Boolean(dateEl && dateEl.getAttribute("data-custom-date") === "true") ||
          (rawDate.length > 0 && rawDate !== currentDatePlaceholder);
        rows.push({
          fullName: fullName,
          contact: contact,
          date: isCustomDate ? rawDate : ""
        });
      });
      return rows;
    }

    function collectRegistryRows() {
      const rows = [];
      document.querySelectorAll("#registryTableBody tr").forEach(function (tr) {
        const dateEl = tr.querySelector('td[data-reg-col="datePeriod"]');
        const countEl = tr.querySelector('td[data-reg-col="countText"]');
        const noteEl = tr.querySelector('td[data-reg-col="note"]');
        rows.push({
          datePeriod: dateEl ? dateEl.textContent.trim() : "",
          countText: countEl ? countEl.textContent.trim() : "",
          note: noteEl ? noteEl.textContent.trim() : ""
        });
      });
      return rows;
    }

    function notifyParentState() {
      if (!window.parent || window.parent === window) return;
      if (notifyTimer) clearTimeout(notifyTimer);
      notifyTimer = setTimeout(function () {
        try {
          window.parent.postMessage({
            type: "appeal-sig-sheet-edited",
            sheetRows: collectSheetRows(),
            registryRows: collectRegistryRows()
          }, "*");
        } catch (e) {}
      }, 120);
    }

    window.__getSignatureSheetEditedState = function () {
      return {
        sheetRows: collectSheetRows(),
        registryRows: collectRegistryRows()
      };
    };

    function updateDatePlaceholders() {
      const dayEl = document.getElementById("sigDayInput");
      const monthEl = document.getElementById("sigMonthSelect");
      const yearEl = document.getElementById("sigYearInput");
      const dayCode = normalizeTwoDigit(dayEl ? dayEl.value : "", 1, 31);
      const monthCode = normalizeTwoDigit(monthEl ? monthEl.value : "", 1, 12);
      const yearText = (yearEl && yearEl.value.trim()) ? yearEl.value.trim() : (IS_EN ? "____" : "202_");
      const dayPart = dayCode || "__";
      const monthPart = monthCode || "__";
      previousDatePlaceholder = currentDatePlaceholder;
      currentDatePlaceholder = IS_EN
        ? yearText + "-" + monthPart + "-" + dayPart
        : dayPart + "." + monthPart + "." + yearText;

      const footerText = IS_EN
        ? "Date: " + yearText + "-" + (monthCode || "_____") + "-" + (dayCode || "_____")
        : "«" + (dayCode || "_____") + "» " + (monthCode ? RU_MONTHS_GENITIVE[monthCode] : "___________________") + " " + yearText + " г.";

      document.querySelectorAll("#sheetTableBody td.date-col").forEach(function (td) {
        const text = td.textContent.trim();
        const isCustom = td.getAttribute("data-custom-date") === "true";
        if (!isCustom || text === "" || text === previousDatePlaceholder) {
          td.textContent = currentDatePlaceholder;
          td.removeAttribute("data-custom-date");
        }
      });
      const f1 = document.getElementById("sheetFooterDate");
      const f2 = document.getElementById("registryFooterDate");
      if (f1) f1.textContent = footerText;
      if (f2) f2.textContent = footerText;
      notifyParentState();
    }

    function getSheetRowHeight(count) {
      const isBlank = document.body.classList.contains("blank-mode");
      if (isBlank) {
        if (count <= 10) return "16mm";
        if (count <= 12) return "13.6mm";
        if (count <= 14) return "11.8mm";
        return "11mm";
      }
      if (count <= 10) return "17mm";
      if (count <= 12) return "15mm";
      if (count <= 14) return "13.5mm";
      return "12.2mm";
    }

    function getRegistryRowHeight(count) {
      const isBlank = document.body.classList.contains("blank-mode");
      if (isBlank) {
        if (count <= 10) return "13.5mm";
        if (count <= 15) return "10.2mm";
        return "7.8mm";
      }
      if (count <= 10) return "15mm";
      if (count <= 15) return "11.4mm";
      return "8.6mm";
    }

    function renderSheetRows(count) {
      const n = Math.max(4, Math.min(25, parseInt(count, 10) || 14));
      const existing = collectSheetRows();
      const table = document.getElementById("sheetTable");
      if (table) table.style.setProperty("--row-height", getSheetRowHeight(n));
      const tbody = document.getElementById("sheetTableBody");
      tbody.textContent = "";
      for (let i = 1; i <= n; i++) {
        const prev = existing[i - 1];
        const tr = document.createElement("tr");
        const tdNum = document.createElement("td");
        tdNum.className = "num-col";
        tdNum.textContent = String(i);
        const tdFio = document.createElement("td");
        tdFio.className = "fio-col editable-cell";
        tdFio.setAttribute("contenteditable", "true");
        tdFio.setAttribute("data-col", "fio");
        tdFio.setAttribute("data-row", String(i));
        if (prev && prev.fullName) tdFio.textContent = prev.fullName;
        const tdContact = document.createElement("td");
        tdContact.className = "contact-col editable-cell";
        tdContact.setAttribute("contenteditable", "true");
        tdContact.setAttribute("data-col", "contact");
        tdContact.setAttribute("data-row", String(i));
        if (prev && prev.contact) tdContact.textContent = prev.contact;
        const tdDate = document.createElement("td");
        tdDate.className = "date-col editable-cell";
        tdDate.setAttribute("contenteditable", "true");
        tdDate.setAttribute("data-col", "date");
        tdDate.setAttribute("data-row", String(i));
        if (prev && prev.date) {
          tdDate.textContent = prev.date;
          tdDate.setAttribute("data-custom-date", "true");
        } else {
          tdDate.textContent = currentDatePlaceholder;
        }
        const tdSign = document.createElement("td");
        tdSign.className = "sign-col";
        tr.append(tdNum, tdFio, tdContact, tdDate, tdSign);
        tbody.appendChild(tr);
      }
      notifyParentState();
    }

    function renderRegistryRows(count) {
      const n = Math.max(5, Math.min(30, parseInt(count, 10) || 10));
      const existing = collectRegistryRows();
      const table = document.getElementById("registryTable");
      if (table) table.style.setProperty("--row-height", getRegistryRowHeight(n));
      const tbody = document.getElementById("registryTableBody");
      tbody.textContent = "";
      for (let i = 1; i <= n; i++) {
        const prev = existing[i - 1];
        const tr = document.createElement("tr");
        const tdNum = document.createElement("td");
        tdNum.className = "num-col";
        tdNum.textContent = SHEET_PREFIX + i;
        const tdDate = document.createElement("td");
        tdDate.className = "editable-cell";
        tdDate.style.textAlign = "center";
        tdDate.setAttribute("contenteditable", "true");
        tdDate.setAttribute("data-reg-col", "datePeriod");
        tdDate.setAttribute("data-row", String(i));
        if (prev && prev.datePeriod) tdDate.textContent = prev.datePeriod;
        const tdCount = document.createElement("td");
        tdCount.className = "editable-cell";
        tdCount.setAttribute("contenteditable", "true");
        tdCount.setAttribute("data-reg-col", "countText");
        tdCount.setAttribute("data-row", String(i));
        if (prev && prev.countText) tdCount.textContent = prev.countText;
        const tdNote = document.createElement("td");
        tdNote.className = "editable-cell";
        tdNote.setAttribute("contenteditable", "true");
        tdNote.setAttribute("data-reg-col", "note");
        tdNote.setAttribute("data-row", String(i));
        if (prev && prev.note) tdNote.textContent = prev.note;
        tr.append(tdNum, tdDate, tdCount, tdNote);
        tbody.appendChild(tr);
      }
      notifyParentState();
    }

    function clearTableRows() {
      document.querySelectorAll("#sheetTableBody td.fio-col, #sheetTableBody td.contact-col").forEach(function (td) {
        td.textContent = "";
      });
      document.querySelectorAll("#sheetTableBody td.date-col").forEach(function (td) {
        td.textContent = currentDatePlaceholder;
        td.removeAttribute("data-custom-date");
      });
      document.querySelectorAll("#registryTableBody td.editable-cell").forEach(function (td) {
        td.textContent = "";
      });
      notifyParentState();
    }

    function setRuledLines(id, className, count) {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = "";
      for (let i = 0; i < count; i++) {
        const span = document.createElement("span");
        span.className = className;
        span.setAttribute("aria-hidden", "true");
        el.appendChild(span);
      }
    }

    function setBlankMode() {
      document.body.classList.add("blank-mode");
      setRuledLines("fieldAddressees", "blank-full-line", 1);
      setRuledLines("fieldInitiator1", "blank-full-line", 1);
      setRuledLines("fieldSubject", "blank-full-line", 3);
      setRuledLines("fieldInitiatorShort", "blank-mid-line", 1);
      setRuledLines("fieldCertifier1", "blank-cert-line", 1);
      setRuledLines("fieldRegAddressees", "blank-full-line", 1);
      setRuledLines("fieldRegSubject", "blank-full-line", 2);
      setRuledLines("fieldRegInitiator", "blank-full-line", 1);
      setRuledLines("fieldCertifier2", "blank-cert-line", 1);
      const sheetSel = document.getElementById("sheetRowsSelect");
      const regSel = document.getElementById("regRowsSelect");
      const sheetTable = document.getElementById("sheetTable");
      const regTable = document.getElementById("registryTable");
      if (sheetTable) sheetTable.style.setProperty("--row-height", getSheetRowHeight(parseInt(sheetSel ? sheetSel.value : "14", 10) || 14));
      if (regTable) regTable.style.setProperty("--row-height", getRegistryRowHeight(parseInt(regSel ? regSel.value : "10", 10) || 10));
    }

    function setSampleMode() {
      document.body.classList.remove("blank-mode");
      Object.keys(SAMPLE_FIELDS).forEach(function (id) {
        const el = document.getElementById(id);
        if (el) el.textContent = SAMPLE_FIELDS[id];
      });
      const sheetSel = document.getElementById("sheetRowsSelect");
      const regSel = document.getElementById("regRowsSelect");
      const sheetTable = document.getElementById("sheetTable");
      const regTable = document.getElementById("registryTable");
      if (sheetTable) sheetTable.style.setProperty("--row-height", getSheetRowHeight(parseInt(sheetSel ? sheetSel.value : "14", 10) || 14));
      if (regTable) regTable.style.setProperty("--row-height", getRegistryRowHeight(parseInt(regSel ? regSel.value : "10", 10) || 10));
    }

    function printMode(mode) {
      document.body.classList.remove("print-only-sheet", "print-only-registry");
      if (mode === "only-sheet") {
        document.body.classList.add("print-only-sheet");
      } else if (mode === "only-registry") {
        document.body.classList.add("print-only-registry");
      }
      window.print();
    }

    document.addEventListener("input", function (e) {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.matches("#sheetTableBody td.date-col")) {
        const val = target.textContent.trim();
        if (!val || val === currentDatePlaceholder) {
          target.removeAttribute("data-custom-date");
        } else {
          target.setAttribute("data-custom-date", "true");
        }
      }
      if (target.matches("td.editable-cell")) {
        notifyParentState();
      }
    });

    document.addEventListener("paste", function (e) {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.isContentEditable) return;
      e.preventDefault();
      const raw = (e.clipboardData || window.clipboardData).getData("text/plain") || "";
      const clean = target.matches("td.editable-cell")
        ? raw.replace(/[\\r\\n]+/g, " ").replace(/\\s{2,}/g, " ")
        : raw;
      if (document.queryCommandSupported && document.queryCommandSupported("insertText")) {
        document.execCommand("insertText", false, clean);
      } else {
        target.textContent = (target.textContent || "") + clean;
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      const target = e.target;
      if (!(target instanceof HTMLElement) || !target.matches("table.sig-table td.editable-cell")) return;
      const table = target.closest("table.sig-table");
      if (!table) return;
      const cells = Array.from(table.querySelectorAll("td.editable-cell"));
      const idx = cells.indexOf(target);
      if (idx === -1) return;
      const nextIdx = e.shiftKey ? idx - 1 : idx + 1;
      if (nextIdx >= 0 && nextIdx < cells.length) {
        e.preventDefault();
        const nextCell = cells[nextIdx];
        nextCell.focus();
        if (nextCell.classList.contains("date-col") && nextCell.textContent.trim() === currentDatePlaceholder) {
          const range = document.createRange();
          range.selectNodeContents(nextCell);
          const sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
      }
    });

    window.addEventListener("afterprint", function () {
      document.body.classList.remove("print-only-sheet", "print-only-registry");
    });
  </script>
</body>
</html>`;
}
