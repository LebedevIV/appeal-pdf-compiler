/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

export type AppLocale = 'ru' | 'en';

export const SUPPORTED_LOCALES: readonly AppLocale[] = ['en', 'ru'] as const;

export const LOCALE_STORAGE_KEY = 'appeal_compiler_locale';

export function normalizeLocale(raw: string | null | undefined): AppLocale | null {
  if (!raw) return null;
  const low = raw.trim().toLowerCase();
  if (low === 'ru' || low.startsWith('ru-') || low.startsWith('ru_')) return 'ru';
  if (low === 'en' || low.startsWith('en-') || low.startsWith('en_')) return 'en';
  return null;
}

export function detectInitialLocale(opts?: {
  search?: string;
  stored?: string | null;
  navigatorLanguages?: readonly string[];
  navigatorLanguage?: string;
}): AppLocale {
  const searchStr =
    opts?.search !== undefined
      ? opts.search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';

  if (searchStr) {
    try {
      const params = new URLSearchParams(searchStr);
      const fromUrl = normalizeLocale(params.get('lang') || params.get('locale'));
      if (fromUrl) return fromUrl;
    } catch {
      // Ignore malformed search query
    }
  }

  let storedVal = opts?.stored;
  if (storedVal === undefined && typeof window !== 'undefined') {
    try {
      storedVal = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      storedVal = null;
    }
  }
  const fromStorage = normalizeLocale(storedVal);
  if (fromStorage) return fromStorage;

  const langs =
    opts?.navigatorLanguages ??
    (typeof navigator !== 'undefined' && Array.isArray(navigator.languages)
      ? navigator.languages
      : []);
  for (const candidate of langs) {
    const matched = normalizeLocale(candidate);
    if (matched) return matched;
  }

  const singleLang =
    opts?.navigatorLanguage ?? (typeof navigator !== 'undefined' ? navigator.language : '');
  const matchedSingle = normalizeLocale(singleLang);
  if (matchedSingle) return matchedSingle;

  return 'en';
}

export function persistLocale(locale: AppLocale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage failures in sandboxed/file:// contexts
  }
}

export function pickLocale<T>(locale: AppLocale, ru: T, en: T): T {
  return locale === 'ru' ? ru : en;
}

export function getDefaultProjectTitle(locale: AppLocale): string {
  return locale === 'en' ? 'Appeal Project' : 'Проект обращения';
}

export function isDefaultProjectTitle(title: string): boolean {
  const normalized = String(title || '').trim().toLowerCase();
  return (
    normalized === '' ||
    normalized === 'проект обращения' ||
    normalized === 'appeal project'
  );
}

export function getDocumentTitle(locale: AppLocale): string {
  return locale === 'en'
    ? 'Appeal PDF Compiler — Civic Petition & Evidence Package Studio'
    : 'Appeal PDF Compiler — Мастер компиляции обращений граждан';
}

export function getIntlLocaleTag(locale: AppLocale): string {
  return locale === 'en' ? 'en-US' : 'ru-RU';
}
