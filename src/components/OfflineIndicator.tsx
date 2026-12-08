/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React from 'react';
import { WifiOff } from 'lucide-react';
import { useLocale } from '../i18n/LocaleContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { isStandaloneOfflineHtmlRuntime } from '../lib/pwaUtils';

export const OfflineIndicator: React.FC = () => {
  const { t } = useLocale();
  const isOnline = useOnlineStatus();

  const isStandaloneHtml =
    typeof window !== 'undefined' &&
    isStandaloneOfflineHtmlRuntime({
      protocol: window.location.protocol,
      isStandaloneHtml: Boolean(window.__APPEAL_EMBEDDED_ASSETS__?.isStandaloneHtml),
    });

  if (isOnline || isStandaloneHtml) return null;

  return (
    <div
      role="status"
      data-testid="offline-indicator"
      className="fixed bottom-3 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-lg border border-amber-300 bg-amber-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {t(
          'Офлайн-режим — локальная компиляция PDF работает из кэша PWA',
          'Offline mode — local PDF compilation works from PWA cache',
        )}
      </span>
    </div>
  );
};
