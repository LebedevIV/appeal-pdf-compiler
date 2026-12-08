/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { useEffect, useState } from 'react';
import {
  isInstalledPwaRuntime,
  isIosDeviceUserAgent,
  isStandaloneOfflineHtmlRuntime,
  resolvePwaInstallUiMode,
} from '../lib/pwaUtils';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandaloneHtml, setIsStandaloneHtml] = useState(false);

  useEffect(() => {
    const standaloneHtml = isStandaloneOfflineHtmlRuntime({
      protocol: window.location.protocol,
      isStandaloneHtml: Boolean(window.__APPEAL_EMBEDDED_ASSETS__?.isStandaloneHtml),
    });
    setIsStandaloneHtml(standaloneHtml);
    if (standaloneHtml) return;

    const installed = isInstalledPwaRuntime({
      displayModeStandalone: window.matchMedia?.('(display-mode: standalone)').matches,
      navigatorStandalone:
        (window.navigator as unknown as { standalone?: boolean }).standalone === true,
    });
    setIsInstalled(installed);
    setIsIOS(isIosDeviceUserAgent(window.navigator.userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  const uiMode = resolvePwaInstallUiMode({
    protocol: typeof window !== 'undefined' ? window.location.protocol : 'https:',
    isStandaloneHtml,
    displayModeStandalone: isInstalled,
    hasBeforeInstallPrompt: Boolean(deferredPrompt),
    userAgent: isIOS ? 'iphone' : '',
  });

  return {
    uiMode,
    isInstallable: uiMode === 'native_prompt',
    isInstalled,
    isIOS,
    isStandaloneHtml,
    install,
  };
}
