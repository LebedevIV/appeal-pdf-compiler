/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import signatureSheetTemplateRaw from '../../templates/universal_signature_sheets.html?raw';
import appendixLandscapeTemplateRaw from '../../templates/appendix-table-landscape.html?raw';
import rebuttalMatrixTemplateRaw from '../../templates/rebuttal_brushoff_matrix.html?raw';
import signatureSheetTemplateEnRaw from '../../templates/en/universal_signature_sheets.html?raw';
import appendixLandscapeTemplateEnRaw from '../../templates/en/appendix-table-landscape.html?raw';
import rebuttalMatrixTemplateEnRaw from '../../templates/en/rebuttal_brushoff_matrix.html?raw';
import type { AppLocale } from '../i18n/locale';
import {
  buildCustomizedSignatureSheetHtml,
  countFilledSignatureRows,
  escapeTemplateHtmlText,
  getDefaultSignatureSheetParams,
  parseBulkSignatoriesInput,
  resolveExpandedSignatureRowCount,
  type RegistryRowData,
  type SignatureBuildOptions,
  type SignaturePrintTarget,
  type SignatureSheetRowData,
  type SignatureTemplateParams,
} from '../lib/signatureSheetBuilder';
import {
  buildCustomizedRebuttalHtml,
  getDefaultRebuttalParams,
  type RebuttalBuildOptions,
  type RebuttalQuestionItem,
  type RebuttalRowItem,
  type RebuttalTemplateParams,
} from '../lib/rebuttalTemplateBuilder';

export {
  buildCustomizedSignatureSheetHtml,
  countFilledSignatureRows,
  getDefaultSignatureSheetParams,
  parseBulkSignatoriesInput,
  resolveExpandedSignatureRowCount,
  buildCustomizedRebuttalHtml,
  getDefaultRebuttalParams,
  type RegistryRowData,
  type SignatureBuildOptions,
  type SignaturePrintTarget,
  type SignatureSheetRowData,
  type SignatureTemplateParams,
  type RebuttalBuildOptions,
  type RebuttalQuestionItem,
  type RebuttalRowItem,
  type RebuttalTemplateParams,
};

export const SIGNATURE_SHEET_RAW = signatureSheetTemplateRaw;
export const APPENDIX_LANDSCAPE_RAW = appendixLandscapeTemplateRaw;
export const REBUTTAL_MATRIX_RAW = rebuttalMatrixTemplateRaw;
export const SIGNATURE_SHEET_EN_RAW = signatureSheetTemplateEnRaw;
export const APPENDIX_LANDSCAPE_EN_RAW = appendixLandscapeTemplateEnRaw;
export const REBUTTAL_MATRIX_EN_RAW = rebuttalMatrixTemplateEnRaw;

export interface AppendixTemplateParams {
  title: string;
  dateLabel: string;
  leadText: string;
  conclusionText: string;
}

export function getRawTemplateHtml(
  kind: 'signature' | 'appendix' | 'rebuttal',
  locale: AppLocale = 'ru',
): string {
  if (locale === 'en') {
    if (kind === 'signature') return SIGNATURE_SHEET_EN_RAW;
    if (kind === 'rebuttal') return REBUTTAL_MATRIX_EN_RAW;
    return APPENDIX_LANDSCAPE_EN_RAW;
  }
  if (kind === 'signature') return SIGNATURE_SHEET_RAW;
  if (kind === 'rebuttal') return REBUTTAL_MATRIX_RAW;
  return APPENDIX_LANDSCAPE_RAW;
}

export function buildCustomizedAppendixHtml(
  p: AppendixTemplateParams,
  locale: AppLocale = 'ru',
): string {
  if (locale === 'en') {
    return appendixLandscapeTemplateEnRaw
      .replace('Appendix [A / B / 1]. Title of Analytical Appendix', escapeTemplateHtmlText(p.title))
      .replace(/\[YYYY-MM-DD\]/g, escapeTemplateHtmlText(p.dateLabel))
      .replace(
        /<p class="lead">[\s\S]*?<\/p>/,
        `<p class="lead">As of ${escapeTemplateHtmlText(p.dateLabel)}. ${escapeTemplateHtmlText(p.leadText)}</p>`,
      )
      .replace(
        /<div class="conclusion">[\s\S]*?<\/div>/,
        `<div class="conclusion">${escapeTemplateHtmlText(p.conclusionText)}</div>`,
      );
  }
  return appendixLandscapeTemplateRaw
    .replace(
      'Приложение [А / Б / Ж]. Наименование аналитического приложения',
      escapeTemplateHtmlText(p.title),
    )
    .replace('[ДД.ММ.ГГГГ]', escapeTemplateHtmlText(p.dateLabel))
    .replace(
      /Состояние на [\s\S]*?<\/p>/,
      `Состояние на ${escapeTemplateHtmlText(p.dateLabel)}. ${escapeTemplateHtmlText(p.leadText)}</p>`,
    )
    .replace(
      /Краткий проверяемый вывод[\s\S]*?<\/div>/,
      `${escapeTemplateHtmlText(p.conclusionText)}</div>`,
    );
}
