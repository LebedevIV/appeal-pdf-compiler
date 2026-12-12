---
name: change-sync-autopilot
description: Mandatory post-change repository synchronization autopilot for Appeal PDF Compiler. Automatically audits git diff and live code truth so every code, UI, schema, template, or connector edit triggers synchronized updates across bilingual EN/RU Help & READMEs, AI connectors (Browser API, WebMCP, stdio MCP, llms.txt, AI_AGENT_GUIDE.md, Skills, JSON-LD), multi-locale light/dark README screenshots, unit tests, and license headers. Use immediately after completing ANY feature, UI change, refactor, or bugfix before concluding a turn or opening a PR. Triggers - "sync repo", "after changes", "update docs and connectors", "regenerate screenshots", "синхронизировать репозиторий", "обновить справку и скрины", "обновить коннекторы".
license: MIT
metadata:
  author: Lebedev Igor Viktorovich + Gemini
  standard: agentskills.io
---

<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Post-Change Synchronization Autopilot (`change-sync-autopilot`)

Run this workflow **automatically after any non-trivial code, UI, schema, template, or documentation change** so the repository stays 100% cohesive across all supported languages (`SUPPORTED_LOCALES` in `src/i18n/locale.ts`), all AI-agent connectors, and all README screenshots — without waiting for the user to remind you.

## 6-Step Reactive Synchronization Protocol

### Step 1 — Detect Change Impact & Drift Automatically

Run the deterministic drift detector with `--diff`:

```bash
npm run verify:sync -- --diff
```

This inspects both live repository truth (API versions, WebMCP/MCP tool counts, bilingual file parity, test registration, screenshot presence, router integrity, sandbox cleanliness) and modified file paths, printing the exact follow-up actions required for your change.

### Step 2 — Synchronize All LLM / AI-Agent Connectors (`AGENTS.md` Invariant #9)

Whenever any user-facing workflow, setting, export action, template generator, or inspector changes:

1. **Browser Agent API (`src/lib/agentApi.ts` + `src/App.tsx`)**:
   - Add or update typed methods/fields and bump `AGENT_API_VERSION` when signatures or method counts change.
   - Keep `#appeal-agent-live-state` strictly PII-free (zero names, contacts, petition text, OS paths, or proxy URLs).
   - Update `src/lib/agentApi.test.ts`.
2. **Progressive WebMCP (`src/lib/webMcpBridge.ts`)**:
   - Register/update the matching `appeal_*` tool in `buildWebMcpToolDefinitions` and assert it in `src/lib/webMcpBridge.test.ts`.
3. **Local `stdio` MCP (`src/mcp/mcpHandlers.ts`)**:
   - For any workflow that can execute cleanly without a DOM (templates, project JSON, privacy audits, web-form plain text, PDF inspection), expose/update the corresponding tool and test it in `src/mcp/mcpHandlers.test.ts`.
4. **AI Discovery & Skill Surfaces**:
   - Sync exact API version, method/tool counts, and usage examples in:
     - `AI_AGENT_GUIDE.md`
     - `public/llms.txt`
     - `AGENTS.md` (Directory Map & Skills Router)
     - Matching `.agents/skills/*/SKILL.md`
     - `src/server/standaloneHtmlBuilder.ts` (JSON-LD `featureList`)

### Step 3 — Synchronize Bilingual Help & Documentation (All `SUPPORTED_LOCALES`)

Never update only one language. For every supported locale in `src/i18n/locale.ts` (currently `en` and `ru`):

1. **In-App Help (`src/components/HelpGuideView.tsx`)**: Update bilingual `t(ru, en)` sections, shortcuts, compression notes, and AI connector version references.
2. **READMEs**: Keep `README.md` (EN) and `README.ru.md` (RU) strictly aligned on features, screenshots, and commands.
3. **Methodology & Templates**: Maintain 1-to-1 parity between `methodology/*.md` ↔ `methodology/en/*.md` and `templates/*.html` ↔ `templates/en/*.html`.
4. **Architecture & Changelog**: Update `ARCHITECTURE.md` if modules/data flows changed; update `package.json` version and `CHANGELOG.md` for user-facing releases.

### Step 4 — Regenerate Multi-Locale UI Screenshots (When UI/Layout/Themes Changed)

If any file in `src/components/`, `src/App.tsx`, `src/index.css`, `src/theme/`, or `src/lib/uiMode.ts` changed visually:

```bash
npm run screenshots
```

This automatically iterates over `SUPPORTED_LOCALES × ['light', 'dark']`, launches headless Chromium at `1440×900`, switches to Pro mode, loads & compiles the Demo package, writes all `docs/screenshots/workspace-{locale}-{theme}.png` captures, verifies `0` console errors, and cleans `.playwright-cli/`. Visually inspect the generated PNGs for clipping or overflow.

### Step 5 — Enforce Workspace Privacy & Test Registration

1. Confirm every new `src/**/*.test.ts` file is listed in `package.json` → `scripts.test`.
2. Delete any stray AI IDE / sandbox attachment folders (`public/assets/aistudio/`, `.playwright-cli/`).
3. Verify MIT SPDX headers & YAML frontmatter on every new/modified file.

### Step 6 — Pass the Full Verification Gate

Run the single enforced pre-commit gate:

```bash
npm run check
```

(`tsc --noEmit` + `npm test` + `npm run verify:headers` + `npm run verify:sync` + `npm run build`). Do not finish a task until exit code is `0`.

## References

- `AGENTS.md` — Architectural invariants and Change-Impact Synchronization Matrix.
- `scripts/verify-repo-sync.ts` & `src/lib/repoSyncAudit.ts` — Automated drift detector & change-impact classifier.
- `scripts/generate-screenshots.ts` — Automated multi-locale/multi-theme README screenshot generator.
- `.agents/skills/repo-release-workflow/SKILL.md` — Full version release & GitHub/GitVerse publishing checklist.
