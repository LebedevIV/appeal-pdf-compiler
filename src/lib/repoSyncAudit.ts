/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { SUPPORTED_LOCALES, type AppLocale } from '../i18n/locale';

export type ScreenshotTheme = 'light' | 'dark';

export const SUPPORTED_SCREENSHOT_THEMES: readonly ScreenshotTheme[] = ['light', 'dark'] as const;

export const MIN_VALID_SCREENSHOT_BYTES = 20_000;

export interface ScreenshotTarget {
  locale: AppLocale;
  theme: ScreenshotTheme;
  fileName: string;
  relPath: string;
}

export function getExpectedScreenshotTargets(
  locales: readonly AppLocale[] = SUPPORTED_LOCALES,
  themes: readonly ScreenshotTheme[] = SUPPORTED_SCREENSHOT_THEMES,
): ScreenshotTarget[] {
  const targets: ScreenshotTarget[] = [];
  for (const locale of locales) {
    for (const theme of themes) {
      const fileName = `workspace-${locale}-${theme}.png`;
      targets.push({
        locale,
        theme,
        fileName,
        relPath: `docs/screenshots/${fileName}`,
      });
    }
  }
  return targets;
}

export interface ConnectorTruth {
  packageVersion: string;
  agentApiVersion: string;
  agentApiMethodCount: number;
  webMcpToolCount: number;
  mcpServerVersion: string;
  mcpToolCount: number;
}

export interface RepoSyncSnapshot {
  truth: ConnectorTruth;
  /** File contents keyed by repo-relative path (POSIX slashes). */
  docs: {
    agentsMd: string;
    claudeMd: string | null;
    copilotInstructionsMd: string | null;
    aiAgentGuideMd: string;
    llmsTxt: string;
    helpGuideTsx: string;
    readmeEnMd: string;
    readmeRuMd: string;
  };
  /** Basenames of markdown chapters in methodology/ (RU) and methodology/en/ (EN). */
  methodologyRuFiles: string[];
  methodologyEnFiles: string[];
  /** Basenames of standalone HTML templates in templates/ (RU) and templates/en/ (EN). */
  templateRuFiles: string[];
  templateEnFiles: string[];
  /** Sizes in bytes (or null if missing) for every expected screenshot relPath. */
  screenshotSizes: Record<string, number | null>;
  /** All repo-relative `src/**\/*.test.ts` files discovered on disk. */
  discoveredTestFiles: string[];
  /** Exact `scripts.test` string from package.json. */
  packageTestScript: string;
  /** Directory names under `.agents/skills/`. */
  skillFolderNames: string[];
  /** Any stray files discovered under `public/assets/aistudio/`. */
  straySandboxFiles: string[];
  /** Optional method names declared in `buildAgentCapabilityManifest().methods` for 100% WebMCP parity verification. */
  agentApiMethodNames?: string[];
  /** Optional raw source text of `src/lib/webMcpBridge.ts` to verify every Browser API method is wired to WebMCP. */
  webMcpBridgeSource?: string;
  /** Optional IDs of browser-embedded playbooks (`src/lib/agentPlaybooks.ts`) checked against `.agents/skills/`. */
  embeddedPlaybookIds?: string[];
  /** Optional schema property keys of WebMCP `appeal_set_settings` verified to be documented in `AI_AGENT_GUIDE.md`. */
  webMcpSetSettingsKeys?: string[];
}

export interface RepoSyncIssue {
  code:
    | 'connector_version_drift'
    | 'connector_count_drift'
    | 'bilingual_methodology_mismatch'
    | 'bilingual_templates_mismatch'
    | 'screenshot_missing_or_small'
    | 'screenshot_unreferenced'
    | 'unregistered_test_file'
    | 'agent_router_missing_or_broken'
    | 'skill_not_routed'
    | 'sandbox_stray_files'
    | 'api_webmcp_parity_gap'
    | 'embedded_playbook_drift'
    | 'undocumented_setting_key';
  file: string;
  message: string;
}

export interface RepoSyncAuditResult {
  ok: boolean;
  issues: RepoSyncIssue[];
  checkedCount: number;
}

function extractChapterPrefixes(files: readonly string[]): string[] {
  return files
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const m = /^(\d+)-/.exec(f);
      return m ? m[1] : f;
    })
    .sort();
}

function normalizePosix(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Deterministic, pure audit checking that documentation, Help guide, AI connectors,
 * bilingual templates/methodology, multi-locale screenshots, test registration,
 * cross-agent router files, and sandbox hygiene are all strictly synchronized.
 */
export function auditRepoSync(snapshot: RepoSyncSnapshot): RepoSyncAuditResult {
  const issues: RepoSyncIssue[] = [];
  let checkedCount = 0;
  const { truth, docs } = snapshot;

  // 1. Connector version & count parity across key AI discovery docs + HelpGuideView
  const versionTargets: Array<{ file: string; content: string; checkCounts?: boolean }> = [
    { file: 'AGENTS.md', content: docs.agentsMd, checkCounts: true },
    { file: 'AI_AGENT_GUIDE.md', content: docs.aiAgentGuideMd, checkCounts: true },
    { file: 'public/llms.txt', content: docs.llmsTxt, checkCounts: true },
    { file: 'src/components/HelpGuideView.tsx', content: docs.helpGuideTsx, checkCounts: false },
  ];

  const apiVerToken = `v${truth.agentApiVersion}`;
  for (const target of versionTargets) {
    checkedCount += 1;
    if (!target.content.includes(apiVerToken) && !target.content.includes(truth.agentApiVersion)) {
      issues.push({
        code: 'connector_version_drift',
        file: target.file,
        message: `Expected Browser Agent API version "${apiVerToken}" (from src/lib/agentApi.ts) to be referenced.`,
      });
    }
    if (target.checkCounts) {
      checkedCount += 1;
      const webMcpRegex = new RegExp(`\\b${truth.webMcpToolCount}\\b[^\\n]{0,40}WebMCP|WebMCP[^\\n]{0,120}\\b${truth.webMcpToolCount}\\b`, 'i');
      if (!webMcpRegex.test(target.content)) {
        issues.push({
          code: 'connector_count_drift',
          file: target.file,
          message: `Expected current WebMCP tool count (${truth.webMcpToolCount}) to be documented.`,
        });
      }
      checkedCount += 1;
      const mcpToolRegex = new RegExp(`\\b${truth.mcpToolCount}\\b[^\\n]{0,30}(?:tools|инструмент)|mcp[^\\n]{0,160}\\b${truth.mcpToolCount}\\b`, 'i');
      if (!mcpToolRegex.test(target.content)) {
        issues.push({
          code: 'connector_count_drift',
          file: target.file,
          message: `Expected current local stdio MCP tool count (${truth.mcpToolCount}) to be documented.`,
        });
      }
    }
  }

  // 2. Bilingual methodology parity (RU vs EN chapter prefixes)
  checkedCount += 1;
  const ruChapters = extractChapterPrefixes(snapshot.methodologyRuFiles);
  const enChapters = extractChapterPrefixes(snapshot.methodologyEnFiles);
  if (ruChapters.join(',') !== enChapters.join(',')) {
    issues.push({
      code: 'bilingual_methodology_mismatch',
      file: 'methodology/',
      message: `Methodology chapters out of sync: RU=[${ruChapters.join(', ')}] vs EN=[${enChapters.join(', ')}].`,
    });
  }

  // 3. Bilingual standalone HTML template parity (RU vs EN exact basenames)
  checkedCount += 1;
  const ruTemplates = snapshot.templateRuFiles.filter((f) => f.endsWith('.html')).sort();
  const enTemplates = snapshot.templateEnFiles.filter((f) => f.endsWith('.html')).sort();
  if (ruTemplates.join(',') !== enTemplates.join(',')) {
    issues.push({
      code: 'bilingual_templates_mismatch',
      file: 'templates/',
      message: `Templates out of sync: RU=[${ruTemplates.join(', ')}] vs EN=[${enTemplates.join(', ')}].`,
    });
  }

  // 4. Multi-locale README screenshots exist, non-empty, and referenced
  const expectedShots = getExpectedScreenshotTargets();
  for (const shot of expectedShots) {
    checkedCount += 1;
    const size = snapshot.screenshotSizes[shot.relPath];
    if (typeof size !== 'number' || size < MIN_VALID_SCREENSHOT_BYTES) {
      issues.push({
        code: 'screenshot_missing_or_small',
        file: shot.relPath,
        message:
          typeof size !== 'number'
            ? `Missing screenshot ${shot.relPath}. Run "npm run screenshots".`
            : `Screenshot ${shot.relPath} is unexpectedly small (${size} bytes < ${MIN_VALID_SCREENSHOT_BYTES}). Run "npm run screenshots".`,
      });
    }
    const readmeFile = shot.locale === 'ru' ? 'README.ru.md' : 'README.md';
    const readmeContent = shot.locale === 'ru' ? docs.readmeRuMd : docs.readmeEnMd;
    checkedCount += 1;
    if (!readmeContent.includes(shot.relPath)) {
      issues.push({
        code: 'screenshot_unreferenced',
        file: readmeFile,
        message: `${readmeFile} does not reference "${shot.relPath}".`,
      });
    }
  }

  // 5. Every discovered *.test.ts file is registered in package.json -> scripts.test
  const normalizedScript = normalizePosix(snapshot.packageTestScript);
  for (const rawTestPath of snapshot.discoveredTestFiles) {
    checkedCount += 1;
    const testPath = normalizePosix(rawTestPath);
    if (!normalizedScript.includes(testPath)) {
      issues.push({
        code: 'unregistered_test_file',
        file: 'package.json',
        message: `Test file "${testPath}" is not registered in package.json -> scripts.test.`,
      });
    }
  }

  // 6. Cross-agent thin-shim routers (CLAUDE.md, .github/copilot-instructions.md) & skill routing
  const routerChecks: Array<{
    file: string;
    content: string | null;
    requireAtImport: boolean;
  }> = [
    { file: 'CLAUDE.md', content: docs.claudeMd, requireAtImport: true },
    {
      file: '.github/copilot-instructions.md',
      content: docs.copilotInstructionsMd,
      requireAtImport: false,
    },
  ];
  for (const router of routerChecks) {
    checkedCount += 1;
    if (!router.content || !router.content.includes('AGENTS.md')) {
      issues.push({
        code: 'agent_router_missing_or_broken',
        file: router.file,
        message: `${router.file} must exist and delegate to AGENTS.md.`,
      });
      continue;
    }
    if (router.content.includes('@skills/') || /\bhardware rules\b/i.test(router.content)) {
      issues.push({
        code: 'agent_router_missing_or_broken',
        file: router.file,
        message: `${router.file} contains stale template text ("@skills/" or "hardware rules"); delegate cleanly to AGENTS.md.`,
      });
    }
    if (router.requireAtImport && !router.content.includes('@AGENTS.md')) {
      issues.push({
        code: 'agent_router_missing_or_broken',
        file: router.file,
        message: `${router.file} should use native "@AGENTS.md" import for zero-duplication delegation.`,
      });
    }
    const nonEmptyLines = router.content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (nonEmptyLines.length > 15) {
      issues.push({
        code: 'agent_router_missing_or_broken',
        file: router.file,
        message: `${router.file} has ${nonEmptyLines.length} non-empty lines; keep it a minimal thin shim pointing to AGENTS.md (single source of truth).`,
      });
    }
  }

  for (const skillName of snapshot.skillFolderNames) {
    checkedCount += 1;
    const skillPath = `.agents/skills/${skillName}/SKILL.md`;
    if (!docs.agentsMd.includes(skillPath)) {
      issues.push({
        code: 'skill_not_routed',
        file: 'AGENTS.md',
        message: `Skill "${skillPath}" is not listed in AGENTS.md Agent Skills Router.`,
      });
    }
  }

  // 7. Sandbox hygiene guard (zero stray AI IDE attachments under public/assets/aistudio/)
  checkedCount += 1;
  if (snapshot.straySandboxFiles.length > 0) {
    issues.push({
      code: 'sandbox_stray_files',
      file: 'public/assets/aistudio/',
      message: `Found ${snapshot.straySandboxFiles.length} stray sandbox attachment file(s) (${snapshot.straySandboxFiles.slice(0, 3).join(', ')}). Remove them so user attachments never leak into dist/ or Git.`,
    });
  }

  // 8. 100% Browser API <-> WebMCP parity guard (every declared API method must be wired in webMcpBridge.ts)
  if (
    Array.isArray(snapshot.agentApiMethodNames) &&
    snapshot.agentApiMethodNames.length > 0 &&
    typeof snapshot.webMcpBridgeSource === 'string'
  ) {
    for (const rawMethod of snapshot.agentApiMethodNames) {
      const methodName = rawMethod.split('(')[0].trim();
      if (!methodName) continue;
      checkedCount += 1;
      const callPattern = new RegExp(`\\bapi\\.${methodName}\\s*\\(`);
      if (!callPattern.test(snapshot.webMcpBridgeSource)) {
        issues.push({
          code: 'api_webmcp_parity_gap',
          file: 'src/lib/webMcpBridge.ts',
          message: `Browser API method "${methodName}()" is not exposed via any WebMCP tool in src/lib/webMcpBridge.ts (Human-Agent Parity invariant).`,
        });
      }
    }
  }

  // 9. Embedded browser playbooks <-> `.agents/skills/` parity guard
  if (Array.isArray(snapshot.embeddedPlaybookIds) && snapshot.embeddedPlaybookIds.length > 0) {
    const skillSet = new Set(snapshot.skillFolderNames);
    for (const playbookId of snapshot.embeddedPlaybookIds) {
      checkedCount += 1;
      if (!skillSet.has(playbookId)) {
        issues.push({
          code: 'embedded_playbook_drift',
          file: 'src/lib/agentPlaybooks.ts',
          message: `Embedded browser playbook "${playbookId}" has no matching skill folder ".agents/skills/${playbookId}/SKILL.md".`,
        });
      }
    }
  }

  // 10. Every WebMCP `appeal_set_settings` schema property key must be documented in AI_AGENT_GUIDE.md
  if (Array.isArray(snapshot.webMcpSetSettingsKeys) && snapshot.webMcpSetSettingsKeys.length > 0) {
    for (const key of snapshot.webMcpSetSettingsKeys) {
      const trimmed = key.trim();
      if (!trimmed) continue;
      checkedCount += 1;
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const keyPattern = new RegExp(`\\b${escaped}\\b`);
      if (!keyPattern.test(docs.aiAgentGuideMd)) {
        issues.push({
          code: 'undocumented_setting_key',
          file: 'AI_AGENT_GUIDE.md',
          message: `WebMCP appeal_set_settings key "${trimmed}" is not documented in AI_AGENT_GUIDE.md.`,
        });
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    checkedCount,
  };
}

export type ChangeImpactCategory =
  | 'ui_visual'
  | 'ai_connectors'
  | 'project_schema'
  | 'pdf_engine'
  | 'templates_methodology'
  | 'portal_presets'
  | 'server_security'
  | 'skills_instructions';

export interface ChangeImpactAction {
  category: ChangeImpactCategory;
  triggeredBy: string[];
  requiredCommands: string[];
  requiredArtifacts: string[];
}

export interface ChangeImpactPlan {
  changedFiles: string[];
  needsScreenshots: boolean;
  needsConnectorSync: boolean;
  needsBilingualHelpSync: boolean;
  actions: ChangeImpactAction[];
}

/**
 * Classifies a list of modified repo paths (e.g. from `git diff --name-only`)
 * into a concrete post-change synchronization plan for AI agents & contributors.
 */
export function buildChangeImpactPlan(rawChangedPaths: readonly string[]): ChangeImpactPlan {
  const changedFiles = Array.from(
    new Set(rawChangedPaths.map((p) => normalizePosix(p.trim())).filter(Boolean)),
  ).sort();

  const buckets = new Map<ChangeImpactCategory, string[]>();
  const addHit = (cat: ChangeImpactCategory, file: string) => {
    const arr = buckets.get(cat) ?? [];
    arr.push(file);
    buckets.set(cat, arr);
  };

  for (const file of changedFiles) {
    if (
      file.startsWith('src/components/') ||
      file === 'src/App.tsx' ||
      file === 'src/index.css' ||
      file === 'src/lib/uiMode.ts' ||
      file.startsWith('src/theme/')
    ) {
      addHit('ui_visual', file);
    }
    if (
      file === 'src/lib/agentApi.ts' ||
      file === 'src/lib/agentPlaybooks.ts' ||
      file === 'src/lib/webMcpBridge.ts' ||
      file.startsWith('src/mcp/') ||
      file === 'src/App.tsx' ||
      file.startsWith('src/components/')
    ) {
      addHit('ai_connectors', file);
    }
    if (
      file === 'src/types/compiler.ts' ||
      file === 'src/lib/compilerLogic.ts' ||
      file === 'src/lib/pdfTemplateCodec.ts'
    ) {
      addHit('project_schema', file);
    }
    if (
      file === 'src/lib/pdfEngine.ts' ||
      file.startsWith('src/lib/pdf/') ||
      file === 'src/lib/pdfRedaction.ts' ||
      file === 'src/lib/pdfRedactionTextLayer.ts' ||
      file === 'src/lib/pdfVolumeSplitter.ts' ||
      file === 'src/lib/pdfOutlines.ts' ||
      file === 'src/lib/bw1BitEncoder.ts' ||
      file === 'src/lib/pdfSmartImageRecompress.ts'
    ) {
      addHit('pdf_engine', file);
    }
    if (
      file.startsWith('templates/') ||
      file.startsWith('methodology/') ||
      file === 'src/data/templatesData.ts' ||
      file === 'src/lib/signatureSheetBuilder.ts' ||
      file === 'src/lib/rebuttalTemplateBuilder.ts'
    ) {
      addHit('templates_methodology', file);
    }
    if (file === 'src/data/portalPresets.json' || file === 'src/lib/portalWebForm.ts') {
      addHit('portal_presets', file);
    }
    if (file === 'server.ts' || file.startsWith('src/server/') || file === 'src/lib/webDocUtils.ts') {
      addHit('server_security', file);
    }
    if (
      file.startsWith('.agents/skills/') ||
      file === 'AGENTS.md' ||
      file === 'CLAUDE.md' ||
      file === '.github/copilot-instructions.md'
    ) {
      addHit('skills_instructions', file);
    }
  }

  const actions: ChangeImpactAction[] = [];

  if (buckets.has('ui_visual')) {
    actions.push({
      category: 'ui_visual',
      triggeredBy: buckets.get('ui_visual')!,
      requiredCommands: ['npm run screenshots', 'npm run check'],
      requiredArtifacts: [
        'docs/screenshots/workspace-{en,ru}-{light,dark}.png',
        'src/components/HelpGuideView.tsx (EN + RU)',
        'README.md & README.ru.md',
      ],
    });
  }

  if (buckets.has('ai_connectors')) {
    actions.push({
      category: 'ai_connectors',
      triggeredBy: buckets.get('ai_connectors')!,
      requiredCommands: ['npm run verify:sync', 'npm test'],
      requiredArtifacts: [
        'src/lib/agentApi.ts (bump AGENT_API_VERSION if methods changed)',
        'src/lib/webMcpBridge.ts + src/lib/webMcpBridge.test.ts',
        'src/mcp/mcpHandlers.ts + src/mcp/mcpHandlers.test.ts (for DOM-free features)',
        'AI_AGENT_GUIDE.md, public/llms.txt, AGENTS.md, .agents/skills/*/SKILL.md',
        'src/server/standaloneHtmlBuilder.ts (JSON-LD featureList)',
      ],
    });
  }

  if (buckets.has('project_schema')) {
    actions.push({
      category: 'project_schema',
      triggeredBy: buckets.get('project_schema')!,
      requiredCommands: ['npm test'],
      requiredArtifacts: [
        'mergeImportedProjectConfig() backwards compatibility (v1-v6)',
        'src/lib/pdfTemplateCodec.ts (APC1 round-trip)',
        'src/lib/compilerLogic.test.ts',
      ],
    });
  }

  if (buckets.has('pdf_engine')) {
    actions.push({
      category: 'pdf_engine',
      triggeredBy: buckets.get('pdf_engine')!,
      requiredCommands: ['npm test', 'npm run check'],
      requiredArtifacts: [
        'src/components/HelpGuideView.tsx (EN + RU)',
        'AI_AGENT_GUIDE.md & public/llms.txt',
        'src/server/standaloneHtmlBuilder.test.ts (offline HTML parity)',
      ],
    });
  }

  if (buckets.has('templates_methodology')) {
    actions.push({
      category: 'templates_methodology',
      triggeredBy: buckets.get('templates_methodology')!,
      requiredCommands: ['npm run verify:sync', 'npm test'],
      requiredArtifacts: [
        'templates/*.html <-> templates/en/*.html parity',
        'methodology/*.md <-> methodology/en/*.md parity',
        'README.md & README.ru.md',
      ],
    });
  }

  if (buckets.has('portal_presets')) {
    actions.push({
      category: 'portal_presets',
      triggeredBy: buckets.get('portal_presets')!,
      requiredCommands: ['npm test', 'npm run verify:sync'],
      requiredArtifacts: [
        'src/lib/portalPresets.test.ts & src/lib/portalWebForm.test.ts',
        'AI_AGENT_GUIDE.md & public/llms.txt',
      ],
    });
  }

  if (buckets.has('server_security')) {
    actions.push({
      category: 'server_security',
      triggeredBy: buckets.get('server_security')!,
      requiredCommands: ['npm test', 'npm run check'],
      requiredArtifacts: [
        'ARCHITECTURE.md & SECURITY.md (if routes/boundaries changed)',
        'SSRF checks on server.ts / webDocUtils.ts',
      ],
    });
  }

  if (buckets.has('skills_instructions')) {
    actions.push({
      category: 'skills_instructions',
      triggeredBy: buckets.get('skills_instructions')!,
      requiredCommands: ['npm run verify:headers', 'npm run verify:sync'],
      requiredArtifacts: [
        'AGENTS.md Agent Skills Router',
        'CLAUDE.md & .github/copilot-instructions.md',
      ],
    });
  }

  return {
    changedFiles,
    needsScreenshots: buckets.has('ui_visual'),
    needsConnectorSync: buckets.has('ai_connectors') || buckets.has('templates_methodology'),
    needsBilingualHelpSync:
      buckets.has('ui_visual') ||
      buckets.has('pdf_engine') ||
      buckets.has('templates_methodology') ||
      buckets.has('portal_presets'),
    actions,
  };
}
