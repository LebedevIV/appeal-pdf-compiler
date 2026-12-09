/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { useCallback, useEffect, useState } from 'react';
import {
  UI_MODE_STORAGE_KEY,
  getUiModeFeatures,
  normalizeUiMode,
  type UiMode,
  type UiModeFeatureFlags,
} from '../lib/uiMode';

export interface UseUiModeResult {
  uiMode: UiMode;
  uiFeatures: UiModeFeatureFlags;
  setUiMode: (mode: UiMode) => void;
}

/**
 * Manages persisted Simple vs. Professional UI mode state (`?mode=simple|pro` -> localStorage -> 'advanced').
 */
export function useUiMode(): UseUiModeResult {
  const [uiMode, setUiModeState] = useState<UiMode>(() => {
    if (typeof window === 'undefined') return 'advanced';
    try {
      const params = new URLSearchParams(window.location.search);
      const queryMode = params.get('mode') || params.get('ui');
      if (queryMode) {
        return normalizeUiMode(queryMode);
      }
      return normalizeUiMode(window.localStorage.getItem(UI_MODE_STORAGE_KEY));
    } catch {
      return 'advanced';
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(UI_MODE_STORAGE_KEY, uiMode);
    } catch {
      // Ignore private-mode storage restrictions
    }
  }, [uiMode]);

  const setUiMode = useCallback((next: UiMode) => {
    setUiModeState(normalizeUiMode(next));
  }, []);

  return {
    uiMode,
    uiFeatures: getUiModeFeatures(uiMode),
    setUiMode,
  };
}
