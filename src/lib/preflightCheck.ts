/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { CompilationResult, CompilerSettings, SectionItem } from '../types/compiler';
import {
  countPiiSections,
  getSectionPublicRedactionState,
  isChapterDivider,
  isSectionCompilable,
  isSectionExcluded,
  isSectionHiddenByAudience,
  isSourceExcluded,
} from './compilerLogic';

export type PreflightSeverity = 'blocker' | 'warn' | 'info';

export type PreflightIssueCode =
  | 'missing_files'
  | 'web_doc_errors'
  | 'empty_sections'
  | 'over_limit'
  | 'stale_build'
  | 'not_compiled'
  | 'public_no_pii_unmarked'
  | 'partial_pii_redactions';

export interface PreflightIssue {
  code: PreflightIssueCode;
  severity: PreflightSeverity;
  title: string;
  detail: string;
  sectionId?: number;
  count?: number;
}

export interface PreflightReport {
  status: 'empty' | 'ready' | 'warn' | 'blocker';
  blockerCount: number;
  warnCount: number;
  infoCount: number;
  issues: PreflightIssue[];
}

export function buildPreflightReport(params: {
  sections: SectionItem[];
  settings: CompilerSettings;
  compilation: CompilationResult | null;
  isCompilationStale: boolean;
  locale: AppLocale;
}): PreflightReport {
  const { sections, settings, compilation, isCompilationStale, locale } = params;
  const isEn = locale === 'en';
  const audience = settings.buildAudience ?? 'official';
  const compileMode = settings.compileMode ?? 'compressed';
  const limitKB = settings.targetLimitKB || 1945;

  const hasCompilable = sections.some((s) => isSectionCompilable(s));
  if (sections.length === 0) {
    return {
      status: 'empty',
      blockerCount: 0,
      warnCount: 0,
      infoCount: 0,
      issues: [],
    };
  }

  const issues: PreflightIssue[] = [];

  // 1. Unattached missing local files in active (non-excluded, non-redacted) sections
  let missingCount = 0;
  let firstMissingSectionId: number | undefined;
  for (const sec of sections) {
    if (isSectionExcluded(sec) || isSectionHiddenByAudience(sec, audience)) continue;
    for (const src of sec.sources) {
      if (isSourceExcluded(src)) continue;
      if (src.kind === 'missing_file') {
        missingCount += 1;
        if (firstMissingSectionId === undefined) firstMissingSectionId = sec.id;
      }
    }
  }
  if (missingCount > 0) {
    issues.push({
      code: 'missing_files',
      severity: 'blocker',
      sectionId: firstMissingSectionId,
      count: missingCount,
      title: isEn
        ? `Unattached local files (${missingCount})`
        : `Не привязаны локальные файлы (${missingCount})`,
      detail: isEn
        ? 'Re-link the project folder or attach missing files so they are included in the PDF.'
        : 'Подключите папку проекта или выберите файлы вручную, иначе они не попадут в PDF.',
    });
  }

  // 2. Active web_doc items with missing URL or fetch error
  let brokenWebCount = 0;
  let firstBrokenWebSectionId: number | undefined;
  for (const sec of sections) {
    if (isSectionExcluded(sec) || isSectionHiddenByAudience(sec, audience)) continue;
    for (const src of sec.sources) {
      if (isSourceExcluded(src) || src.kind !== 'web_doc') continue;
      const urlMissing = !(src.sourceUrl || '').trim();
      const failed = src.webFetchStatus === 'error';
      if (urlMissing || failed) {
        brokenWebCount += 1;
        if (firstBrokenWebSectionId === undefined) firstBrokenWebSectionId = sec.id;
      }
    }
  }
  if (brokenWebCount > 0) {
    issues.push({
      code: 'web_doc_errors',
      severity: 'blocker',
      sectionId: firstBrokenWebSectionId,
      count: brokenWebCount,
      title: isEn
        ? `Web documents need attention (${brokenWebCount})`
        : `Проблема с веб-документами (${brokenWebCount})`,
      detail: isEn
        ? 'Check public sharing access or paste a valid Google Doc / web URL.'
        : 'Проверьте доступ по ссылке или вставьте корректный URL документа.',
    });
  }

  // 3. Active non-chapter sections with 0 enabled sources
  let emptyActiveCount = 0;
  let firstEmptySectionId: number | undefined;
  for (const sec of sections) {
    if (isSectionExcluded(sec) || isChapterDivider(sec) || isSectionHiddenByAudience(sec, audience)) {
      continue;
    }
    const enabledCount = sec.sources.filter((src) => !isSourceExcluded(src)).length;
    if (enabledCount === 0) {
      emptyActiveCount += 1;
      if (firstEmptySectionId === undefined) firstEmptySectionId = sec.id;
    }
  }
  if (emptyActiveCount > 0) {
    issues.push({
      code: 'empty_sections',
      severity: 'warn',
      sectionId: firstEmptySectionId,
      count: emptyActiveCount,
      title: isEn
        ? `Empty active sections (${emptyActiveCount})`
        : `Пустые активные разделы (${emptyActiveCount})`,
      detail: isEn
        ? 'Add files/text or toggle the section off so empty slots do not clutter the package.'
        : 'Добавьте файлы/текст или выключите пустой раздел тумблером слева.',
    });
  }

  // 4. Compiled PDF over portal size limit (when in compressed mode)
  if (
    compilation &&
    !compilation.isUncompressed &&
    compileMode === 'compressed' &&
    compilation.totalKB > limitKB
  ) {
    const overBy = compilation.totalKB - limitKB;
    issues.push({
      code: 'over_limit',
      severity: 'blocker',
      count: overBy,
      title: isEn
        ? `Exceeds portal cap by ${overBy} KB`
        : `Превышен лимит приёмной на ${overBy} КБ`,
      detail: isEn
        ? `Current PDF is ${compilation.totalKB} KB vs ${limitKB} KB limit. Enable Auto-fit or switch scans to 1-bit B&W.`
        : `Сейчас ${compilation.totalKB} КБ при лимите ${limitKB} КБ. Включите автоподгон или режим «1-бит Ч/Б» для сканов.`,
    });
  }

  // 5. Stale build after recent edits
  if (compilation && isCompilationStale) {
    issues.push({
      code: 'stale_build',
      severity: 'warn',
      title: isEn ? 'Recompile needed after edits' : 'Нужна перекомпиляция после правок',
      detail: isEn
        ? 'Sections or settings changed since the last build — click Compile PDF before downloading.'
        : 'Состав или параметры изменились — нажмите «Скомпилировать PDF» перед скачиванием.',
    });
  }

  // 6. Public (No PII) mode checks: unmarked PII or partially redacted PII sections
  let partialRedactedCount = 0;
  let firstPartialSectionId: number | undefined;
  for (const sec of sections) {
    if (isSectionExcluded(sec) || isChapterDivider(sec)) continue;
    if (getSectionPublicRedactionState(sec).state === 'partial_redactions') {
      partialRedactedCount += 1;
      if (firstPartialSectionId === undefined) firstPartialSectionId = sec.id;
    }
  }
  if (partialRedactedCount > 0) {
    issues.push({
      code: 'partial_pii_redactions',
      severity: 'warn',
      sectionId: firstPartialSectionId,
      count: partialRedactedCount,
      title: isEn
        ? `Partial visual redaction in PII section (${partialRedactedCount})`
        : `Частичная замазка в разделе ПДн (${partialRedactedCount})`,
      detail: isEn
        ? 'Some active files in a PII section lack redaction boxes, so Public builds will still use a 1-page legal notice until all active files are redacted.'
        : 'Не на всех активных файлах раздела ПДн есть блоки замазки — в публичном PDF пока будет вставлена заглушка ФЗ-152, пока вы не замажете каждый файл.',
    });
  }

  if (audience === 'public_no_pii') {
    const { activePii } = countPiiSections(sections);
    if (activePii === 0) {
      issues.push({
        code: 'public_no_pii_unmarked',
        severity: 'info',
        title: isEn ? 'No sections marked as PII' : 'Нет разделов с пометкой ПДн',
        detail: isEn
          ? 'Public mode is on, but 0 sections are marked PII. Click "Mark PII" on any sensitive exhibit to redact it.'
          : 'Включён публичный режим, но ни один раздел не помечен как ПДн. Отметьте чувствительные разделы кнопкой «Пометить ПДн».',
      });
    }
  }

  // 7. Not compiled yet (only when package actually has compilable content)
  if (!compilation && hasCompilable) {
    issues.push({
      code: 'not_compiled',
      severity: 'info',
      title: isEn ? 'PDF not compiled yet' : 'PDF ещё не скомпилирован',
      detail: isEn
        ? 'Press Compile PDF (Ctrl+Enter) to build and verify final file size and SHA-256.'
        : 'Нажмите «Скомпилировать PDF» (Ctrl+Enter), чтобы проверить итоговый вес и SHA-256.',
    });
  }

  if (!hasCompilable && issues.length === 0) {
    return {
      status: 'empty',
      blockerCount: 0,
      warnCount: 0,
      infoCount: 0,
      issues: [],
    };
  }

  const blockerCount = issues.filter((i) => i.severity === 'blocker').length;
  const warnCount = issues.filter((i) => i.severity === 'warn').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;

  const status: PreflightReport['status'] =
    blockerCount > 0 ? 'blocker' : warnCount > 0 ? 'warn' : 'ready';

  return {
    status,
    blockerCount,
    warnCount,
    infoCount,
    issues,
  };
}
