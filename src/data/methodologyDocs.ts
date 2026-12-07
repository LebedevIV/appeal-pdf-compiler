/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import doc01Ru from '../../methodology/01-evidence-levels.md?raw';
import doc02Ru from '../../methodology/02-gosduma-routing-secrets.md?raw';
import doc03Ru from '../../methodology/03-supporters-wave-guide.md?raw';
import doc04Ru from '../../methodology/04-cloud-mirrors-sha256.md?raw';
import doc01En from '../../methodology/en/01-evidence-levels.md?raw';
import doc02En from '../../methodology/en/02-routing-and-procedure.md?raw';
import doc03En from '../../methodology/en/03-supporters-wave-privacy.md?raw';
import doc04En from '../../methodology/en/04-cloud-mirrors-sha256.md?raw';
import type { AppLocale } from '../i18n/locale';

export interface MethodologyChapter {
  id: string;
  fileName: string;
  repoPath: string;
  number: string;
  title: string;
  summary: string;
  content: string;
}

function stripLeadingHtmlComment(md: string): string {
  return md.replace(/^<!--[\s\S]*?-->\s*/, '');
}

export const METHODOLOGY_CHAPTERS_RU: MethodologyChapter[] = [
  {
    id: 'evidence',
    fileName: '01-evidence-levels.md',
    repoPath: 'methodology/01-evidence-levels.md',
    number: '01',
    title: 'Четыре уровня доказательств',
    summary:
      'Норма → Применение → Результат → Причинный эффект, фиксация отписок и сквозной реестр источников.',
    content: stripLeadingHtmlComment(doc01Ru),
  },
  {
    id: 'routing',
    fileName: '02-gosduma-routing-secrets.md',
    repoPath: 'methodology/02-gosduma-routing-secrets.md',
    number: '02',
    title: 'Маршрутизация в Госдуме и ФЗ-59',
    summary:
      'Почему «Предложение» вместо «Жалобы», запрет пересылки по ч. 6 ст. 8 ФЗ-59, привязка к СОЗД ГД и лимит 55 000 знаков.',
    content: stripLeadingHtmlComment(doc02Ru),
  },
  {
    id: 'wave',
    fileName: '03-supporters-wave-guide.md',
    repoPath: 'methodology/03-supporters-wave-guide.md',
    number: '03',
    title: 'Волна сторонников, Реестр подписей и ФЗ-152',
    summary:
      'Поддержка по базовому номеру вх2.8-..., независимые подписные листы + Сводный реестр, правило «Z» и обезличивание.',
    content: stripLeadingHtmlComment(doc03Ru),
  },
  {
    id: 'mirrors',
    fileName: '04-cloud-mirrors-sha256.md',
    repoPath: 'methodology/04-cloud-mirrors-sha256.md',
    number: '04',
    title: 'Облачные зеркала, Releases и SHA-256',
    summary:
      'Двухслойный пакет до 2 МБ, Яндекс.Диск + Google Диск, фиксация хэша SHA-256 и хранение тяжёлых PDF.',
    content: stripLeadingHtmlComment(doc04Ru),
  },
];

export const METHODOLOGY_CHAPTERS_EN: MethodologyChapter[] = [
  {
    id: 'evidence',
    fileName: '01-evidence-levels.md',
    repoPath: 'methodology/en/01-evidence-levels.md',
    number: '01',
    title: 'Four Levels of Evidence',
    summary:
      'Norm -> Enforcement -> Outcome -> Causal Effect, preserving agency non-answers as proof, and unified source registries.',
    content: stripLeadingHtmlComment(doc01En),
  },
  {
    id: 'routing',
    fileName: '02-routing-and-procedure.md',
    repoPath: 'methodology/en/02-routing-and-procedure.md',
    number: '02',
    title: 'Institutional Routing & Portal Limits',
    summary:
      'Framing legislative proposals vs. complaints, anti-bounce clauses, and portal caps (2 MB / 55,000-char text limit).',
    content: stripLeadingHtmlComment(doc02En),
  },
  {
    id: 'wave',
    fileName: '03-supporters-wave-privacy.md',
    repoPath: 'methodology/en/03-supporters-wave-privacy.md',
    number: '03',
    title: 'Supporter Waves, Summary Registry & Privacy',
    summary:
      'Docket-anchored collective waves, two-tier independent signature sheets + Summary Registry, Z-rule, and GDPR/FZ-152 anonymization.',
    content: stripLeadingHtmlComment(doc03En),
  },
  {
    id: 'mirrors',
    fileName: '04-cloud-mirrors-sha256.md',
    repoPath: 'methodology/en/04-cloud-mirrors-sha256.md',
    number: '04',
    title: 'Cloud Mirrors, Releases & SHA-256',
    summary:
      'Two-layer 2 MB / 5 MB hybrid PDF architecture, redundant cloud mirrors, Releases archival, and SHA-256 verification.',
    content: stripLeadingHtmlComment(doc04En),
  },
];

// Keep backwards-compatible export
export const METHODOLOGY_CHAPTERS = METHODOLOGY_CHAPTERS_RU;

export function getMethodologyChapters(locale: AppLocale): MethodologyChapter[] {
  return locale === 'en' ? METHODOLOGY_CHAPTERS_EN : METHODOLOGY_CHAPTERS_RU;
}
