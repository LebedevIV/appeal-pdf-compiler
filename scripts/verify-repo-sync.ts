/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  AGENT_API_VERSION,
  buildAgentCapabilityManifest,
  type AppealCompilerAgentApi,
} from '../src/lib/agentApi';
import { getEmbeddedAgentPlaybooks } from '../src/lib/agentPlaybooks';
import { buildWebMcpToolDefinitions } from '../src/lib/webMcpBridge';
import { MCP_SERVER_VERSION, MCP_TOOL_DEFINITIONS } from '../src/mcp/mcpHandlers';
import {
  auditRepoSync,
  buildChangeImpactPlan,
  getExpectedScreenshotTargets,
  type RepoSyncSnapshot,
} from '../src/lib/repoSyncAudit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

async function readTextIfExists(relPath: string): Promise<string | null> {
  try {
    return await fs.readFile(path.join(ROOT_DIR, relPath), 'utf-8');
  } catch {
    return null;
  }
}

async function listFileNames(relDir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(path.join(ROOT_DIR, relDir), { withFileTypes: true });
    return entries
      .filter((e) => e.isFile())
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

async function listSubdirNames(relDir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(path.join(ROOT_DIR, relDir), { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

async function collectFilesRecursive(relDir: string, predicate: (relPath: string) => boolean): Promise<string[]> {
  const results: string[] = [];
  const startAbs = path.join(ROOT_DIR, relDir);
  try {
    await fs.access(startAbs);
  } catch {
    return results;
  }

  async function walk(curAbs: string): Promise<void> {
    const entries = await fs.readdir(curAbs, { withFileTypes: true });
    for (const entry of entries) {
      const nextAbs = path.join(curAbs, entry.name);
      if (entry.isDirectory()) {
        await walk(nextAbs);
      } else if (entry.isFile()) {
        const rel = path.relative(ROOT_DIR, nextAbs).replace(/\\/g, '/');
        if (predicate(rel)) {
          results.push(rel);
        }
      }
    }
  }

  await walk(startAbs);
  return results.sort();
}

function getGitChangedFiles(): string[] {
  const status = spawnSync('git', ['status', '--porcelain'], {
    cwd: ROOT_DIR,
    encoding: 'utf-8',
  });
  if (status.status !== 0 || !status.stdout) return [];
  return status.stdout
    .split(/\r?\n/)
    .map((line) => line.slice(3).trim())
    .map((entry) => (entry.includes(' -> ') ? entry.split(' -> ').pop()!.trim() : entry))
    .filter(Boolean);
}

async function main() {
  const showDiffPlan = process.argv.includes('--diff') || process.env.SYNC_SHOW_DIFF === '1';

  const pkgRaw = await fs.readFile(path.join(ROOT_DIR, 'package.json'), 'utf-8');
  const pkg = JSON.parse(pkgRaw) as { version?: string; scripts?: Record<string, string> };

  const manifest = buildAgentCapabilityManifest('en');
  const stubApi = {} as AppealCompilerAgentApi;
  const webMcpTools = buildWebMcpToolDefinitions(stubApi);
  const mcpToolList = MCP_TOOL_DEFINITIONS;

  const expectedShots = getExpectedScreenshotTargets();
  const screenshotSizes: Record<string, number | null> = {};
  for (const target of expectedShots) {
    try {
      const stat = await fs.stat(path.join(ROOT_DIR, target.relPath));
      screenshotSizes[target.relPath] = stat.size;
    } catch {
      screenshotSizes[target.relPath] = null;
    }
  }

  const setSettingsTool = webMcpTools.find((tool) => tool.name === 'appeal_set_settings');
  const setSettingsProps = (
    setSettingsTool?.inputSchema as { properties?: Record<string, unknown> } | undefined
  )?.properties;
  const webMcpSetSettingsKeys = setSettingsProps ? Object.keys(setSettingsProps).sort() : [];

  const snapshot: RepoSyncSnapshot = {
    truth: {
      packageVersion: pkg.version ?? '0.0.0',
      agentApiVersion: AGENT_API_VERSION,
      agentApiMethodCount: manifest.methods.length,
      webMcpToolCount: webMcpTools.length,
      mcpServerVersion: MCP_SERVER_VERSION,
      mcpToolCount: mcpToolList.length,
    },
    docs: {
      agentsMd: (await readTextIfExists('AGENTS.md')) ?? '',
      claudeMd: await readTextIfExists('CLAUDE.md'),
      copilotInstructionsMd: await readTextIfExists('.github/copilot-instructions.md'),
      aiAgentGuideMd: (await readTextIfExists('AI_AGENT_GUIDE.md')) ?? '',
      llmsTxt: (await readTextIfExists('public/llms.txt')) ?? '',
      helpGuideTsx: (await readTextIfExists('src/components/HelpGuideView.tsx')) ?? '',
      readmeEnMd: (await readTextIfExists('README.md')) ?? '',
      readmeRuMd: (await readTextIfExists('README.ru.md')) ?? '',
    },
    methodologyRuFiles: await listFileNames('methodology'),
    methodologyEnFiles: await listFileNames('methodology/en'),
    templateRuFiles: await listFileNames('templates'),
    templateEnFiles: await listFileNames('templates/en'),
    screenshotSizes,
    discoveredTestFiles: await collectFilesRecursive('src', (p) => p.endsWith('.test.ts')),
    packageTestScript: pkg.scripts?.test ?? '',
    skillFolderNames: await listSubdirNames('.agents/skills'),
    straySandboxFiles: await collectFilesRecursive('public/assets/aistudio', () => true),
    agentApiMethodNames: manifest.methods.map((sig) => sig.split('(')[0].trim()),
    webMcpBridgeSource: (await readTextIfExists('src/lib/webMcpBridge.ts')) ?? '',
    embeddedPlaybookIds: getEmbeddedAgentPlaybooks('en').map((p) => p.id),
    webMcpSetSettingsKeys,
  };

  if (showDiffPlan) {
    const changed = getGitChangedFiles();
    const plan = buildChangeImpactPlan(changed);
    console.log(
      `[verify:sync] Change-Impact Plan (${plan.changedFiles.length} modified path(s)):`,
    );
    if (plan.actions.length === 0) {
      console.log('  No tracked subsystem changes detected via git status.');
    } else {
      console.log(
        `  Flags: screenshots=${plan.needsScreenshots ? 'YES' : 'no'}, connectors=${plan.needsConnectorSync ? 'YES' : 'no'}, bilingualHelp=${plan.needsBilingualHelpSync ? 'YES' : 'no'}`,
      );
      for (const action of plan.actions) {
        console.log(`  - [${action.category}] triggered by ${action.triggeredBy.slice(0, 4).join(', ')}`);
        console.log(`      Commands : ${action.requiredCommands.join(' && ')}`);
        console.log(`      Artifacts: ${action.requiredArtifacts.join(' | ')}`);
      }
    }
  }

  const audit = auditRepoSync(snapshot);
  if (!audit.ok) {
    console.error(
      `Repository sync audit FAILED (${audit.issues.length} issue(s) across ${audit.checkedCount} checks):`,
    );
    for (const issue of audit.issues) {
      console.error(`  - [${issue.code}] ${issue.file}: ${issue.message}`);
    }
    console.error(
      '\nFollow .agents/skills/change-sync-autopilot/SKILL.md to resolve all drift items.',
    );
    process.exit(1);
  }

  console.log(
    `Repository sync audit PASSED: ${audit.checkedCount} checks clean (API v${snapshot.truth.agentApiVersion} · ${snapshot.truth.agentApiMethodCount} methods, WebMCP ${snapshot.truth.webMcpToolCount} tools, stdio MCP ${snapshot.truth.mcpToolCount} tools, ${expectedShots.length} screenshots, ${snapshot.discoveredTestFiles.length} test suites, ${snapshot.skillFolderNames.length} skills).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
