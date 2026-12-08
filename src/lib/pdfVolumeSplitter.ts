/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { BuildAudience, SectionItem, VolumeBuildItem } from '../types/compiler';
import {
  buildProjectFileName,
  isChapterDivider,
  isSectionHiddenByAudience,
  isSourceCompilable,
} from './compilerLogic';

/**
 * Conservative per-volume PDF overhead reserve (font subset + catalog + outlines + trailer).
 * Prevents planned volumes from accidentally overflowing targetLimitKB by 15–35 KB after save().
 */
export const DEFAULT_VOLUME_OVERHEAD_KB = 32;

export interface PlannedVolumeGroup {
  /** 1-based planned volume index before any physical page-range sub-splits */
  index: number;
  /** Sections belonging to this volume in exact original order */
  sections: SectionItem[];
  /** Estimated payload size in KB (sum of section sizes + overhead reserve) */
  estimatedKB: number;
  /** True when a single atomic unit already exceeds the effective target budget */
  requiresPageSplit: boolean;
}

/**
 * Computes the effective section payload budget for a single volume after reserving
 * space for embedded fonts, outlines, and PDF trailer structures.
 */
export function computeVolumePayloadBudgetKB(
  targetLimitKB: number,
  overheadKB: number = DEFAULT_VOLUME_OVERHEAD_KB,
): number {
  const safeLimit = Math.max(150, Math.floor(targetLimitKB || 1945));
  const safeOverhead = Math.min(Math.max(0, overheadKB), Math.floor(safeLimit * 0.2));
  return Math.max(80, safeLimit - safeOverhead);
}

/**
 * Estimates a section's compiled KB using measured compilation sizes first,
 * falling back to lastSectionKB or a conservative source-size estimate.
 */
export function estimateSectionKB(
  section: SectionItem,
  measuredSizes: Record<number, number> | undefined,
): number {
  const measured = measuredSizes?.[section.id];
  if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) {
    return Math.ceil(measured);
  }
  if (
    typeof section.lastSectionKB === 'number' &&
    Number.isFinite(section.lastSectionKB) &&
    section.lastSectionKB > 0
  ) {
    return Math.ceil(section.lastSectionKB);
  }
  if (isChapterDivider(section)) return 6;
  const activeSources = section.sources.filter((s) => isSourceCompilable(s));
  if (activeSources.length === 0) return 0;
  const sum = activeSources.reduce((acc, s) => {
    if (s.kind === 'inline_text') {
      return acc + Math.max(8, Math.ceil((s.inlineText.length + s.inlineHeading.length) / 350));
    }
    return acc + Math.max(12, Math.ceil(s.fileSizeKB || 40));
  }, 0);
  return Math.max(8, sum);
}

/**
 * Plans semantic multi-volume section groups strictly respecting reading order,
 * audience PII filtering, and keeping chapter dividers glued to their following document section.
 */
export function planVolumeSectionGroups(params: {
  sections: SectionItem[];
  sectionSizes?: Record<number, number>;
  targetLimitKB: number;
  buildAudience?: BuildAudience;
  insertPiiPlaceholders?: boolean;
  overheadKB?: number;
}): PlannedVolumeGroup[] {
  const {
    sections,
    sectionSizes,
    targetLimitKB,
    buildAudience = 'official',
    insertPiiPlaceholders = true,
    overheadKB = DEFAULT_VOLUME_OVERHEAD_KB,
  } = params;

  const payloadBudgetKB = computeVolumePayloadBudgetKB(targetLimitKB, overheadKB);

  // Filter sections that actually emit pages in this audience build
  const activeSections = sections.filter((s) => {
    if (s.excluded) return false;
    if (isChapterDivider(s)) return true;
    const isHiddenPii = isSectionHiddenByAudience(s, buildAudience);
    if (isHiddenPii) {
      // Keep PII placeholder notice page when enabled, skip otherwise
      return insertPiiPlaceholders && s.sources.some((src) => isSourceCompilable(src));
    }
    return s.sources.some((src) => isSourceCompilable(src));
  });

  if (activeSections.length === 0) return [];

  // Group leading chapter dividers with the immediately following document section
  // so no volume ends with a dangling chapter cover page.
  type AtomicUnit = { sections: SectionItem[]; sizeKB: number };
  const units: AtomicUnit[] = [];
  let pendingDividers: SectionItem[] = [];
  let pendingDividersKB = 0;

  for (const sec of activeSections) {
    const isHiddenPii = !isChapterDivider(sec) && isSectionHiddenByAudience(sec, buildAudience);
    const secKB = isHiddenPii ? 12 : estimateSectionKB(sec, sectionSizes);

    if (isChapterDivider(sec)) {
      pendingDividers.push(sec);
      pendingDividersKB += secKB;
      continue;
    }

    units.push({
      sections: [...pendingDividers, sec],
      sizeKB: pendingDividersKB + secKB,
    });
    pendingDividers = [];
    pendingDividersKB = 0;
  }

  // If the entire project has only chapter dividers (edge case), emit them as one unit
  if (pendingDividers.length > 0) {
    if (units.length > 0) {
      // Trailing divider with no following doc doesn't start a broken empty volume
      const last = units[units.length - 1];
      last.sections.push(...pendingDividers);
      last.sizeKB += pendingDividersKB;
    } else {
      units.push({ sections: pendingDividers, sizeKB: pendingDividersKB });
    }
  }

  const groups: PlannedVolumeGroup[] = [];
  let currentSections: SectionItem[] = [];
  let currentPayloadKB = 0;

  const flushGroup = () => {
    if (currentSections.length === 0) return;
    groups.push({
      index: groups.length + 1,
      sections: currentSections,
      estimatedKB: currentPayloadKB + overheadKB,
      requiresPageSplit: currentPayloadKB > payloadBudgetKB,
    });
    currentSections = [];
    currentPayloadKB = 0;
  };

  for (const unit of units) {
    if (currentSections.length > 0 && currentPayloadKB + unit.sizeKB > payloadBudgetKB) {
      flushGroup();
    }
    currentSections.push(...unit.sections);
    currentPayloadKB += unit.sizeKB;
    // If this single unit alone already exceeds the payload budget, close its volume immediately
    // so subsequent sections start cleanly in the next volume.
    if (currentPayloadKB > payloadBudgetKB) {
      flushGroup();
    }
  }
  flushGroup();

  return groups;
}

/**
 * Formats a localized filename for an individual PDF volume.
 * Example (RU): Проект_обращения_Том_1_из_3.pdf
 * Example (EN): Appeal_Project_Vol_1_of_3.pdf
 */
export function buildVolumeFileName(params: {
  projectTitle: string;
  volumeIndex: number;
  totalVolumes: number;
  locale?: AppLocale;
  buildAudience?: BuildAudience;
  isUncompressed?: boolean;
}): string {
  const {
    projectTitle,
    volumeIndex,
    totalVolumes,
    locale = 'ru',
    buildAudience = 'official',
    isUncompressed = false,
  } = params;
  const tag =
    locale === 'en'
      ? `Vol_${volumeIndex}_of_${totalVolumes}`
      : `Том_${volumeIndex}_из_${totalVolumes}`;

  return buildProjectFileName(
    projectTitle,
    isUncompressed ? 'uncompressed_pdf' : 'compressed_pdf',
    tag,
    undefined,
    locale,
    buildAudience,
  );
}

/**
 * Builds a bilingual volume badge prefix for PDF page footers, e.g.:
 * RU: "Том 1/3"
 * EN: "Vol. 1/3"
 */
export function formatVolumeFooterBadge(
  volumeIndex: number,
  totalVolumes: number,
  locale: AppLocale = 'ru',
): string {
  return locale === 'en'
    ? `Vol. ${volumeIndex}/${totalVolumes}`
    : `Том ${volumeIndex}/${totalVolumes}`;
}

/**
 * Builds a ready-to-paste combined SHA-256 inventory covering every compiled PDF volume,
 * including per-volume filenames, page counts, KB, SHA-256 digests, included sections,
 * privacy notices (if Public No-PII), and all cloud mirror links.
 */
export function buildMultiVolumeSummaryText(params: {
  volumes: Array<
    Pick<
      VolumeBuildItem,
      | 'volumeIndex'
      | 'totalVolumes'
      | 'fileName'
      | 'totalPages'
      | 'totalKB'
      | 'sha256Hex'
      | 'sectionTitles'
    >
  >;
  sections: SectionItem[];
  targetLimitKB: number;
  locale?: AppLocale;
  buildAudience?: BuildAudience;
  redactedPiiSectionsCount?: number;
}): string {
  const {
    volumes,
    sections,
    targetLimitKB,
    locale = 'ru',
    buildAudience = 'official',
    redactedPiiSectionsCount = 0,
  } = params;

  const isEn = locale === 'en';
  const totalVolumes = volumes.length;
  const totalPages = volumes.reduce((acc, v) => acc + v.totalPages, 0);
  const totalKB = volumes.reduce((acc, v) => acc + v.totalKB, 0);
  const lines: string[] = [];

  if (buildAudience === 'public_no_pii') {
    lines.push(
      isEn
        ? `Public Review Multi-Volume Package (Personal Data Redacted): ${totalVolumes} PDF volumes (${totalPages} pp. total, ${totalKB} KB combined, portal limit ≤ ${targetLimitKB} KB/file):`
        : `Публичный многотомный комплект для ознакомления (без ПДн): ${totalVolumes} PDF-тома(ов) (всего ${totalPages} л., суммарно ${totalKB} КБ, лимит приёмной ≤ ${targetLimitKB} КБ/файл):`,
    );
    if (redactedPiiSectionsCount > 0) {
      lines.push(
        isEn
          ? `Privacy notice: ${redactedPiiSectionsCount} PII-marked ${redactedPiiSectionsCount === 1 ? 'section' : 'sections'} were excluded from this public review bundle under GDPR / 152-FZ and remain only in the Official submission.`
          : `Защита ПДн: ${redactedPiiSectionsCount} ${
              redactedPiiSectionsCount === 1
                ? 'раздел с персональными данными'
                : 'раздела(ов) с персональными данными'
            } исключены из публичного комплекта (ФЗ-152 / GDPR) и включены только в официальную подачу ведомству.`,
      );
    }
  } else {
    lines.push(
      isEn
        ? `Petition Attachment (Multi-Volume PDF Dossier): ${totalVolumes} volumes (${totalPages} pp. total, ${totalKB} KB combined, split to satisfy ≤ ${targetLimitKB} KB/file portal limit):`
        : `Приложение к обращению (многотомный PDF-комплект): ${totalVolumes} тома(ов) (всего ${totalPages} л., суммарно ${totalKB} КБ, разбито под лимит приёмной ≤ ${targetLimitKB} КБ/файл):`,
    );
  }

  for (const vol of volumes) {
    const titlesJoined = vol.sectionTitles.filter(Boolean).join('; ');
    const heading = isEn
      ? `— Volume ${vol.volumeIndex} of ${vol.totalVolumes}: ${vol.fileName} (${vol.totalPages} pp., ${vol.totalKB} KB, SHA-256: ${vol.sha256Hex})`
      : `— Том ${vol.volumeIndex} из ${vol.totalVolumes}: ${vol.fileName} (${vol.totalPages} л., ${vol.totalKB} КБ, SHA-256: ${vol.sha256Hex})`;
    lines.push(titlesJoined ? `${heading} — ${titlesJoined}` : heading);
  }

  const secsWithLinks = sections.filter(
    (s) =>
      !s.excluded &&
      !isSectionHiddenByAudience(s, buildAudience) &&
      s.sources.some((src) => isSourceCompilable(src)) &&
      (s.cloudLinks || []).some((l) => l.url && l.url.trim().length > 0),
  );

  if (secsWithLinks.length > 0) {
    lines.push(
      isEn
        ? 'Full uncompressed source archives and high-resolution originals are mirrored in redundant cloud storage:'
        : 'Полные архивы документов и оригиналы материалов в несжатом разрешении размещены в резервируемых облачных хранилищах:',
    );
    secsWithLinks.forEach((s) => {
      const valid = s.cloudLinks.filter((l) => l.url && l.url.trim().length > 0);
      const linksStr = valid
        .map((l, idx) => `${l.label || (isEn ? `Mirror ${idx + 1}` : `Зеркало ${idx + 1}`)}: ${l.url.trim()}`)
        .join(' ; ');
      lines.push(`— ${s.title}: ${linksStr}`);
    });
  }

  return lines.join('\n');
}
