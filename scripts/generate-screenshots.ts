/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {
  MIN_VALID_SCREENSHOT_BYTES,
  getExpectedScreenshotTargets,
} from '../src/lib/repoSyncAudit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const TARGET_PORT = Number(process.env.SCREENSHOTS_PORT || 3098);
const EXPLICIT_URL = process.env.SCREENSHOTS_URL?.trim() || '';

async function isReachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForServer(url: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isReachable(url)) return;
    await delay(250);
  }
  throw new Error(`Timed out waiting for server at ${url}`);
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
      // Already exited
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

function runCli(args: string[]): string {
  const res = spawnSync('playwright-cli', args, {
    cwd: ROOT_DIR,
    encoding: 'utf-8',
  });
  if (res.status !== 0) {
    throw new Error(`playwright-cli ${args.join(' ')} failed:\n${res.stdout}\n${res.stderr}`);
  }
  return res.stdout;
}

async function main(): Promise<void> {
  const whichRes = spawnSync('which', ['playwright-cli'], { encoding: 'utf-8' });
  if (whichRes.status !== 0) {
    throw new Error(
      'playwright-cli is required on PATH to regenerate README screenshots. Install @playwright/cli or run inside a Playwright-enabled container.',
    );
  }

  const targets = getExpectedScreenshotTargets();
  await fs.mkdir(path.join(ROOT_DIR, 'docs', 'screenshots'), { recursive: true });

  let baseUrl = EXPLICIT_URL;
  let serverProc: ReturnType<typeof spawn> | null = null;
  let serverStderr = '';

  try {
    if (!baseUrl) {
      if (await isReachable('http://127.0.0.1:3000/')) {
        baseUrl = 'http://127.0.0.1:3000';
        console.log(`[screenshots] Reusing running local server at ${baseUrl}`);
      } else {
        baseUrl = `http://127.0.0.1:${TARGET_PORT}`;
        console.log(`[screenshots] Starting temporary production server at ${baseUrl}...`);
        serverProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
          cwd: ROOT_DIR,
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
        await waitForServer(`${baseUrl}/`);
      }
    }

    const firstTarget = targets[0];
    const firstUrl = `${baseUrl}/?lang=${firstTarget.locale}&theme=${firstTarget.theme}`;
    console.log(`[screenshots] Launching headless Chromium (${targets.length} targets)...`);
    runCli(['open', '--browser=chromium', firstUrl]);
    runCli(['resize', '1440', '900']);

    try {
      for (const target of targets) {
        const targetUrl = `${baseUrl}/?lang=${target.locale}&theme=${target.theme}`;
        console.log(`[screenshots] Capturing ${target.relPath} (${target.locale}/${target.theme})...`);
        const code = `async (page) => {
          const consoleErrors = [];
          page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
          });
          page.on('pageerror', (err) => consoleErrors.push(err.message));

          await page.goto(${JSON.stringify(targetUrl)}, { waitUntil: 'networkidle' });
          await page.waitForFunction(() => Boolean(window.__APPEAL_COMPILER_API__), { timeout: 15000 });

          await page.evaluate(() => {
            window.__APPEAL_COMPILER_API__.setUiMode('advanced');
          });
          await page.waitForSelector('[data-testid="load-demo-btn"]', { timeout: 10000 });
          await page.click('[data-testid="load-demo-btn"]');
          await page.waitForSelector('[data-testid="compile-pdf-btn"]:not([disabled])', { timeout: 10000 });
          await page.click('[data-testid="compile-pdf-btn"]');
          await page.waitForSelector('[data-testid="download-pdf-btn"]:not([disabled])', { timeout: 30000 });
          await page.waitForTimeout(350);

          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(150);
          await page.screenshot({ path: ${JSON.stringify(target.relPath)} });
          if (consoleErrors.length > 0) {
            throw new Error('Console errors during capture: ' + consoleErrors.join(' | '));
          }
          return 'OK';
        }`;
        runCli(['run-code', code]);

        const stat = await fs.stat(path.join(ROOT_DIR, target.relPath));
        if (stat.size < MIN_VALID_SCREENSHOT_BYTES) {
          throw new Error(
            `Captured ${target.relPath} is unexpectedly small (${stat.size} bytes).`,
          );
        }
        console.log(`  ✓ ${target.relPath} (${Math.round(stat.size / 1024)} KB)`);
      }
    } finally {
      spawnSync('playwright-cli', ['close'], { cwd: ROOT_DIR, stdio: 'ignore' });
      await fs.rm(path.join(ROOT_DIR, '.playwright-cli'), { recursive: true, force: true });
    }

    console.log(
      `[screenshots] Successfully regenerated all ${targets.length} multi-locale README screenshots.`,
    );
  } catch (err) {
    if (serverStderr.trim()) {
      console.error(`[screenshots] Server stderr:\n${serverStderr.trim()}`);
    }
    throw err;
  } finally {
    await stopServerProcess(serverProc);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
