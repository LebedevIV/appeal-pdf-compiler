/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isInstalledPwaRuntime,
  isIosDeviceUserAgent,
  isStandaloneOfflineHtmlRuntime,
  resolvePwaInstallUiMode,
  shouldRegisterPwaServiceWorker,
} from './pwaUtils';

test('isStandaloneOfflineHtmlRuntime detects file:// protocol and embedded standalone HTML', () => {
  assert.equal(isStandaloneOfflineHtmlRuntime({ protocol: 'file:' }), true);
  assert.equal(
    isStandaloneOfflineHtmlRuntime({ protocol: 'https:', isStandaloneHtml: true }),
    true,
  );
  assert.equal(
    isStandaloneOfflineHtmlRuntime({ protocol: 'https:', isStandaloneHtml: false }),
    false,
  );
});

test('shouldRegisterPwaServiceWorker enables SW on http/https web builds and disables on standalone HTML', () => {
  assert.equal(
    shouldRegisterPwaServiceWorker({ protocol: 'https:', isStandaloneHtml: false }),
    true,
  );
  assert.equal(
    shouldRegisterPwaServiceWorker({ protocol: 'http:', isStandaloneHtml: false }),
    true,
  );
  assert.equal(
    shouldRegisterPwaServiceWorker({ protocol: 'file:', isStandaloneHtml: false }),
    false,
  );
  assert.equal(
    shouldRegisterPwaServiceWorker({ protocol: 'https:', isStandaloneHtml: true }),
    false,
  );
});

test('resolvePwaInstallUiMode prioritizes suppression for standalone/installed and picks native vs iOS', () => {
  assert.equal(
    resolvePwaInstallUiMode({
      protocol: 'https:',
      displayModeStandalone: true,
      hasBeforeInstallPrompt: true,
    }),
    'hidden',
  );
  assert.equal(
    resolvePwaInstallUiMode({
      protocol: 'file:',
      hasBeforeInstallPrompt: true,
    }),
    'hidden',
  );
  assert.equal(
    resolvePwaInstallUiMode({
      protocol: 'https:',
      hasBeforeInstallPrompt: true,
      userAgent: 'Mozilla/5.0 Chrome/130.0',
    }),
    'native_prompt',
  );
  assert.equal(
    resolvePwaInstallUiMode({
      protocol: 'https:',
      hasBeforeInstallPrompt: false,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    }),
    'ios_guide',
  );
  assert.equal(
    resolvePwaInstallUiMode({
      protocol: 'https:',
      hasBeforeInstallPrompt: false,
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0',
    }),
    'hidden',
  );
});

test('isInstalledPwaRuntime and isIosDeviceUserAgent detect standalone display and iOS user agents', () => {
  assert.equal(isInstalledPwaRuntime({ displayModeStandalone: true }), true);
  assert.equal(isInstalledPwaRuntime({ navigatorStandalone: true }), true);
  assert.equal(isInstalledPwaRuntime({}), false);
  assert.equal(isIosDeviceUserAgent('iPad; CPU OS 17_4'), true);
  assert.equal(isIosDeviceUserAgent('Android 14 Mobile'), false);
});
