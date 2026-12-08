/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

export interface PwaRuntimeContext {
  protocol?: string;
  isStandaloneHtml?: boolean;
  displayModeStandalone?: boolean;
  navigatorStandalone?: boolean;
  userAgent?: string;
  hasBeforeInstallPrompt?: boolean;
}

/**
 * Determines whether the app is running inside the single-file offline HTML export
 * (`Appeal_Compiler_Local.html`) or directly from `file://` disk, where Service Workers
 * and PWA install prompts must be suppressed.
 */
export function isStandaloneOfflineHtmlRuntime(ctx: PwaRuntimeContext): boolean {
  return Boolean(ctx.isStandaloneHtml) || ctx.protocol === 'file:';
}

/**
 * Determines whether the app is already launched as an installed PWA (`display-mode: standalone`).
 */
export function isInstalledPwaRuntime(ctx: PwaRuntimeContext): boolean {
  return Boolean(ctx.displayModeStandalone) || Boolean(ctx.navigatorStandalone);
}

/**
 * Detects iOS Safari / iPadOS devices where `beforeinstallprompt` is unsupported by WebKit
 * and guided "Share -> Add to Home Screen" instructions should be shown instead.
 */
export function isIosDeviceUserAgent(userAgent: string): boolean {
  const ua = String(userAgent || '').toLowerCase();
  return /iphone|ipad|ipod/.test(ua);
}

/**
 * Decides which install CTA mode should be rendered in the top navigation bar.
 * - `'hidden'`: already installed as PWA, running as single-file offline HTML, or neither native prompt nor iOS.
 * - `'native_prompt'`: Chromium/Edge/Android `beforeinstallprompt` available.
 * - `'ios_guide'`: iOS Safari manual Add-to-Home-Screen guide.
 */
export function resolvePwaInstallUiMode(
  ctx: PwaRuntimeContext,
): 'hidden' | 'native_prompt' | 'ios_guide' {
  if (isStandaloneOfflineHtmlRuntime(ctx) || isInstalledPwaRuntime(ctx)) {
    return 'hidden';
  }
  if (ctx.hasBeforeInstallPrompt) {
    return 'native_prompt';
  }
  if (isIosDeviceUserAgent(ctx.userAgent || '')) {
    return 'ios_guide';
  }
  return 'hidden';
}

/**
 * Determines whether the browser should register the PWA service worker.
 * Strictly disabled in single-file offline HTML (`file://` or embedded bundle).
 */
export function shouldRegisterPwaServiceWorker(ctx: PwaRuntimeContext): boolean {
  if (isStandaloneOfflineHtmlRuntime(ctx)) return false;
  return ctx.protocol === 'https:' || ctx.protocol === 'http:';
}
