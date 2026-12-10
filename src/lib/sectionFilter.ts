/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { BuildAudience, SectionItem } from '../types/compiler';
import {
  isSectionExcluded,
  isSectionMarkedPii,
  resolveSourceDisplayPath,
} from './compilerLogic';

export type SectionQuickFilter = 'all' | 'active' | 'pii' | 'missing' | 'excluded';

export interface SectionFilterCounts {
  all: number;
  active: number;
  pii: number;
  missing: number;
  excluded: number;
}

export function sectionHasMissingFiles(sec: SectionItem): boolean {
  return sec.sources.some((src) => src.kind === 'missing_file');
}

export function computeSectionFilterCounts(sections: SectionItem[]): SectionFilterCounts {
  let active = 0;
  let pii = 0;
  let missing = 0;
  let excluded = 0;

  for (const sec of sections) {
    const excl = isSectionExcluded(sec);
    if (excl) {
      excluded += 1;
    } else {
      active += 1;
    }
    if (isSectionMarkedPii(sec)) {
      pii += 1;
    }
    if (sectionHasMissingFiles(sec)) {
      missing += 1;
    }
  }

  return {
    all: sections.length,
    active,
    pii,
    missing,
    excluded,
  };
}

export function matchesSectionFilter(
  sec: SectionItem,
  options: {
    query: string;
    filter: SectionQuickFilter;
    projectFolderName?: string;
    projectBaseDir?: string;
    buildAudience?: BuildAudience;
  },
): boolean {
  const { query, filter, projectFolderName, projectBaseDir } = options;

  if (filter === 'active' && isSectionExcluded(sec)) return false;
  if (filter === 'excluded' && !isSectionExcluded(sec)) return false;
  if (filter === 'pii' && !isSectionMarkedPii(sec)) return false;
  if (filter === 'missing' && !sectionHasMissingFiles(sec)) return false;

  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const haystackParts: string[] = [
    sec.title || '',
    sec.chapterSubtitle || '',
    sec.bannerNote || '',
    sec.cloudIntro || '',
  ];

  for (const link of sec.cloudLinks || []) {
    if (link.label) haystackParts.push(link.label);
    if (link.url) haystackParts.push(link.url);
  }

  for (const src of sec.sources) {
    if (src.fileName) haystackParts.push(src.fileName);
    if (src.outlineTitle) haystackParts.push(src.outlineTitle);
    if (src.relativePath) haystackParts.push(src.relativePath);
    if (src.absolutePath) haystackParts.push(src.absolutePath);
    if (src.sourceUrl) haystackParts.push(src.sourceUrl);
    if (src.inlineHeading) haystackParts.push(src.inlineHeading);
    if (src.inlineText) haystackParts.push(src.inlineText.slice(0, 600));
    if (src.kind === 'file' || src.kind === 'missing_file') {
      const resolved = resolveSourceDisplayPath(src, projectFolderName, projectBaseDir);
      if (resolved.displayPath) haystackParts.push(resolved.displayPath);
    }
  }

  const haystack = haystackParts.join('\n').toLowerCase();
  return tokens.every((tok) => haystack.includes(tok));
}

export function filterSectionIndices(
  sections: SectionItem[],
  options: {
    query: string;
    filter: SectionQuickFilter;
    projectFolderName?: string;
    projectBaseDir?: string;
    buildAudience?: BuildAudience;
  },
): number[] {
  const matched: number[] = [];
  for (let i = 0; i < sections.length; i += 1) {
    if (matchesSectionFilter(sections[i], options)) {
      matched.push(i);
    }
  }
  return matched;
}
