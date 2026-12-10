/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const TARGET_PORT = Number(process.env.E2E_PORT || 3099);
const EXPLICIT_URL = process.env.E2E_URL?.trim() || '';
const BASE_URL = EXPLICIT_URL || `http://127.0.0.1:${TARGET_PORT}`;
const REQUIRE_BROWSER = process.env.E2E_REQUIRE_BROWSER === 'true';

async function waitForServer(url: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await delay(250);
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`E2E assertion failed: ${message}`);
  }
}

async function runHttpChecks(baseUrl: string): Promise<void> {
  console.log(`[e2e] Checking SPA root at ${baseUrl}/ ...`);
  const rootRes = await fetch(`${baseUrl}/`);
  assert(rootRes.status === 200, `GET / returned ${rootRes.status}`);
  const rootHtml = await rootRes.text();
  assert(rootHtml.includes('id="root"'), 'Root HTML missing #root container');
  assert(rootHtml.includes('Appeal PDF Compiler'), 'Root HTML missing application title');

  console.log('[e2e] Checking PWA Web App Manifest...');
  const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
  assert(manifestRes.status === 200, `GET /manifest.webmanifest returned ${manifestRes.status}`);
  const manifest = (await manifestRes.json()) as { name?: string; icons?: unknown[] };
  assert(Boolean(manifest.name), 'Manifest missing name');
  assert(Array.isArray(manifest.icons) && manifest.icons.length > 0, 'Manifest missing icons');

  console.log('[e2e] Checking SSRF protection on POST /api/fetch-web-doc...');
  const ssrfRes = await fetch(`${baseUrl}/api/fetch-web-doc`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'http://127.0.0.1:80/secret' }),
  });
  assert(
    ssrfRes.status === 400 || ssrfRes.status === 403,
    `SSRF check expected 400/403, got ${ssrfRes.status}`,
  );

  console.log('[e2e] Checking self-contained offline HTML export...');
  const offlineRes = await fetch(`${baseUrl}/api/export-standalone-html`);
  assert(offlineRes.status === 200, `GET /api/export-standalone-html returned ${offlineRes.status}`);
  const offlineHtml = await offlineRes.text();
  assert(
    offlineHtml.includes('__APPEAL_EMBEDDED_ASSETS__'),
    'Standalone offline HTML missing embedded asset payload',
  );
  assert(offlineHtml.length > 200_000, `Standalone offline HTML unexpectedly small (${offlineHtml.length} bytes)`);

  console.log(
    `[e2e] HTTP/PWA/SSRF/Offline checks passed (offline bundle: ${Math.round(offlineHtml.length / 1024)} KB).`,
  );
}

function runBrowserSmokeIfAvailable(baseUrl: string): void {
  const whichRes = spawnSync('which', ['playwright-cli'], { encoding: 'utf-8' });
  if (whichRes.status !== 0) {
    if (REQUIRE_BROWSER) {
      throw new Error('playwright-cli is required (E2E_REQUIRE_BROWSER=true) but not found on PATH.');
    }
    console.log('[e2e] playwright-cli not installed in this environment; skipping headless browser step.');
    return;
  }

  console.log('[e2e] Running headless Chromium smoke test via playwright-cli...');
  const runCli = (args: string[]) => {
    const res = spawnSync('playwright-cli', args, { encoding: 'utf-8' });
    if (res.status !== 0) {
      throw new Error(`playwright-cli ${args.join(' ')} failed:\n${res.stdout}\n${res.stderr}`);
    }
    return res.stdout;
  };

  try {
    runCli(['open', `${baseUrl}/?lang=ru`, '--browser=chromium']);
    runCli(['resize', '1440', '900']);
    const smokeOut = runCli([
      'run-code',
      `async page => {
        await page.waitForSelector('[data-testid="ui-mode-simple-btn"]', { timeout: 10000 });
        await page.click('[data-testid="ui-mode-simple-btn"]');
        await page.waitForSelector('[data-testid="simple-mode-pro-hint"]', { timeout: 5000 });
        await page.click('[data-testid="ui-mode-advanced-btn"]');
        await page.waitForSelector('[data-testid="verify-pdf-shortcut-btn"]', { timeout: 5000 });
        await page.click('[data-testid="load-demo-btn"]');
        await page.waitForSelector('[data-testid="compile-pdf-btn"]:not([disabled])', { timeout: 8000 });
        await page.click('[data-testid="compile-pdf-btn"]');
        await page.waitForSelector('[data-testid="download-pdf-btn"]:not([disabled])', { timeout: 30000 });
        return 'BROWSER_SMOKE_OK';
      }`,
    ]);
    assert(smokeOut.includes('BROWSER_SMOKE_OK'), `Unexpected browser smoke output: ${smokeOut}`);

    const consoleErrors = runCli(['console', 'error']).trim();
    assert(
      consoleErrors.includes('Errors: 0') || consoleErrors.includes('Returning 0 messages'),
      `Console errors detected during browser smoke:\n${consoleErrors}`,
    );
    console.log('[e2e] Headless Chromium smoke test passed with 0 console errors.');
  } finally {
    spawnSync('playwright-cli', ['close'], { stdio: 'ignore' });
  }
}

async function stopServerProcess(proc: ReturnType<typeof spawn> | null): Promise<void> {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) {
    proc?.stdout?.destroy();
    proc?.stderr?.destroy();
    return;
  }

  const killGroup = (signal: NodeJS.Signals) => {
    try {
      if (process.platform !== 'win32' && typeof proc.pid === 'number') {
        process.kill(-proc.pid, signal);
      } else {
        proc.kill(signal);
      }
    } catch {
      // Process already exited
    }
  };

  const exited = new Promise<void>((resolve) => {
    proc.once('exit', () => resolve());
    proc.once('close', () => resolve());
  });

  killGroup('SIGTERM');
  await Promise.race([exited, delay(3_000)]);

  if (proc.exitCode === null && proc.signalCode === null) {
    killGroup('SIGKILL');
    await Promise.race([exited, delay(1_000)]);
  }

  proc.stdout?.destroy();
  proc.stderr?.destroy();
  proc.unref();
}

async function main(): Promise<void> {
  let serverProc: ReturnType<typeof spawn> | null = null;
  let serverStderr = '';
  try {
    if (!EXPLICIT_URL) {
      console.log(`[e2e] Starting production server on port ${TARGET_PORT}...`);
      serverProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(TARGET_PORT),
          DISABLE_HMR: 'true',
        },
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      serverProc.stderr?.on('data', (chunk: Buffer) => {
        serverStderr = (serverStderr + chunk.toString('utf-8')).slice(-4000);
      });
      await waitForServer(`${BASE_URL}/`);
    }

    await runHttpChecks(BASE_URL);
    runBrowserSmokeIfAvailable(BASE_URL);
    console.log('[e2e] All smoke checks succeeded.');
  } catch (err) {
    if (serverStderr.trim()) {
      console.error(`[e2e] Server stderr:\n${serverStderr.trim()}`);
    }
    throw err;
  } finally {
    await stopServerProcess(serverProc);
  }
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
