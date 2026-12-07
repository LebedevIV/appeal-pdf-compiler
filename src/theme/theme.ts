/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

export type AppTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'appeal-compiler-theme';

export function normalizeTheme(raw: string | null | undefined): AppTheme | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase();
  if (val === 'dark' || val === 'night') return 'dark';
  if (val === 'light' || val === 'day') return 'light';
  return null;
}

/**
 * Resolves the initial UI theme with priority:
 * 1. Explicit URL query override (`?theme=dark|light`)
 * 2. Stored preference in localStorage
 * 3. System `prefers-color-scheme: dark` media query
 * 4. Default `'light'`
 */
export function resolveInitialTheme(opts: {
  search?: string;
  stored?: string | null;
  prefersDark?: boolean;
}): AppTheme {
  if (opts.search) {
    try {
      const params = new URLSearchParams(opts.search);
      const fromQuery = normalizeTheme(params.get('theme'));
      if (fromQuery) return fromQuery;
    } catch {
      // Ignore malformed query strings
    }
  }
  const fromStorage = normalizeTheme(opts.stored);
  if (fromStorage) return fromStorage;
  return opts.prefersDark ? 'dark' : 'light';
}
