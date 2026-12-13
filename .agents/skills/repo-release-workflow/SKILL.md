---
name: repo-release-workflow
description: Execute the engineering verification, bilingual RU/EN i18n parity check, standalone offline HTML validation, sandbox attachment audit, version release workflow, and GitHub/GitVerse Release Notes formatting for contributors and coding agents working on the Appeal PDF Compiler repository. Use when preparing a pull request, adding new modules or portal presets, bumping package.json / CHANGELOG.md, drafting release title/notes, or verifying a release before commit. Triggers - "release workflow", "prepare release", "release notes", "pre-PR check", "bump version", "выпуск релиза", "релиз-ноты", "проверка перед PR", "подготовить релиз".
license: MIT
metadata:
  author: Lebedev Igor Viktorovich + Gemini
  standard: agentskills.io
---

<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Repository Release & Pre-PR Verification Workflow

Follow this checklist before finishing any user-facing release, structural refactor, or pull request in **Appeal PDF Compiler**.

## Change-Impact Synchronization Matrix

Before finalizing any PR or release, match what changed and update **every** linked artifact in the same commit:

| Change Category | Must Also Update / Verify |
| :--- | :--- |
| **Any New or Changed User-Facing Feature (Human–Agent Parity — Invariant #9)** | Expose equivalent programmatic commands/parameters in `agentApi.ts` (`window.__APPEAL_COMPILER_API__`, bump `AGENT_API_VERSION`), `webMcpBridge.ts` (WebMCP), and `mcpHandlers.ts` (local `stdio` MCP for any DOM-free workflow); add tests (`webMcpBridge.test.ts`, `mcpHandlers.test.ts`); sync `AI_AGENT_GUIDE.md`, `public/llms.txt`, `.agents/skills/*/SKILL.md`, `HelpGuideView.tsx`, and `standaloneHtmlBuilder.ts` JSON-LD `featureList`. |
| **UI Layout / Visual Controls / Themes / Simple vs. Pro** | Bilingual `EN` & `RU` copy, Light & Dark visual check, **regenerate `docs/screenshots/workspace-{en,ru}-{light,dark}.png`** (`1440×900`, Pro mode, Demo loaded & compiled), `src/components/HelpGuideView.tsx`, `README.md` & `README.ru.md`. |
| **Project Schema / Section or Source Fields** | `src/types/compiler.ts`, `serializeProjectConfig`, `mergeImportedProjectConfig` (`v1`–`v6`), `APC1:` PDF round-trip (`pdfTemplateCodec.ts`), folder relink, `extractSourceToSection`, `sectionFilter.ts`, `scanPrivacyRisks`, `node:test` unit tests. |
| **PDF Engine / Compression / Redaction / Export** | `preflightCheck.ts`, `sizeBudget.ts`, `standaloneHtmlBuilder.test.ts` (zero CDN/server regressions), `HelpGuideView.tsx`, `AI_AGENT_GUIDE.md`, `methodology/` (`RU` + `en/`). |
| **Portal Presets / Web-Form Caps / Templates / Methodology** | `src/data/portalPresets.json`, `portalWebForm.ts`, bilingual `templates/` + `methodology/`, AI connectors (Browser API / WebMCP / `stdio` MCP), `README.md` & `README.ru.md`. |
| **Agent API / WebMCP / `stdio` MCP / Skills** | `agentApi.ts` (`AGENT_API_VERSION`), `webMcpBridge.ts`, `mcpHandlers.ts` (`MCP_SERVER_VERSION`), unit tests, `AI_AGENT_GUIDE.md`, `public/llms.txt`, `.agents/skills/*/SKILL.md`, `HelpGuideView.tsx`, `standaloneHtmlBuilder.ts`, `AGENTS.md` Directory Map. |
| **New Modules / Server Routes / Security Boundaries** | Register new `*.test.ts` in `package.json` → `scripts.test`, verify SSRF invariants on `server.ts`, update `ARCHITECTURE.md`, `AGENTS.md`, `SECURITY.md`. |

## Step-by-Step Checklist

1. **Enforce Core Architecture, Pure-Logic Decoupling & Human–Agent Parity**
   - Keep pure parsing, sorting, serialization, privacy scanning, redaction math, and SSRF validation in DOM-free modules under `src/lib/` or `src/i18n/`.
   - Register every new `*.test.ts` file inside `package.json` → `scripts.test` so `npm test` runs it automatically.
   - Never break backwards compatibility for `v1`–`v6` project JSON imports (`mergeImportedProjectConfig`) or legacy compiled PDFs without `APC1:` metadata.
   - **Human–Agent Feature Parity (`AGENTS.md` Invariant #9):** Confirm every new or modified user-facing capability is also callable via `window.__APPEAL_COMPILER_API__`, WebMCP (`navigator.modelContext`), and local `stdio` MCP (`npm run mcp`, when DOM-free), with matching Skills & AI docs updated in the same commit.

2. **Verify Bilingual Parity (`RU` & `EN`), Screenshots & Documentation Sync**
   - Ensure every user-facing UI label, tooltip, warning, template, and Help section uses `useLocale()` (`t(ru, en)`) or an explicit `locale: AppLocale` parameter.
   - **README Screenshot Regeneration Protocol (mandatory after UI/layout changes):**
     - Run **`npm run screenshots`** (automatically iterates over all `SUPPORTED_LOCALES × ['light', 'dark']` at `1440×900` in headless Chromium, switches to **Pro** mode, loads & compiles the Demo package, saves `docs/screenshots/workspace-{en,ru}-{light,dark}.png`, verifies `0` console errors, and cleans `.playwright-cli/`).
     - Visually inspect all generated screenshots for clipping or overflow.
   - Sync `HelpGuideView.tsx`, `README.md`, `README.ru.md`, `ARCHITECTURE.md`, `AGENTS.md`, `AI_AGENT_GUIDE.md`, and `public/llms.txt` per `.agents/skills/change-sync-autopilot/SKILL.md` and the matrix above.

3. **Verify Standalone Offline HTML & PWA Compatibility**
   - Avoid runtime fetches to external CDNs or server-only APIs required for core compilation.
   - Ensure fonts (`DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`) and `pdf.worker.min.mjs` remain loadable from both `/fonts/...` and `window.__APPEAL_EMBEDDED_ASSETS__`.
   - Confirm `src/server/standaloneHtmlBuilder.test.ts` passes (production JSX without `jsxDEV`, escaped inline scripts, embedded JSON-LD passport).

4. **Check License Headers, `SKILL.md` Frontmatter & Automated Sync Drift**
   - Every code, style, HTML, Markdown, and YAML file must carry `SPDX-License-Identifier: MIT` and `Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini`.
   - Every `SKILL.md` under `.agents/skills/<name>/` must begin on line 1 with valid YAML frontmatter (`name` matching folder, `description`, `license: MIT`) followed immediately by the HTML SPDX comment block.
   - Run `npm run verify:headers` and `npm run verify:sync -- --diff`.

5. **Audit AI IDE / Sandbox Service Folders (Zero PII Leaks)**
   - Inspect and remove stray unreferenced files in `public/assets/aistudio/`, `.aistudio/`, and `.playwright-cli/` before running the final build so user attachments never leak into `dist/` or Git history (`npm run verify:sync` enforces this automatically).

6. **Bump Version, Draft Release Notes & Run Full Verification Gate**
   - For user-facing releases, bump `"version"` in `package.json` (via targeted edit) and add a `## [x.y.z] - YYYY-MM-DD` entry to `CHANGELOG.md`.
   - Draft the GitHub / GitVerse Release Tag, Title, and Release Notes strictly following the **GitHub & GitVerse Release Notes Standard** below.
   - Run `npm run check` (`lint` + `test` + `verify:headers` + `verify:sync` + `build`) and confirm exit code `0`.
   - Optionally run `npm run test:e2e` for live HTTP, PWA manifest, SSRF, and offline HTML smoke coverage.

## GitHub & GitVerse Release Notes Standard

Whenever drafting or updating Release Notes for a new version tag (`vX.Y.Z`):

1. **Tag & Title**:
   - Tag must match `package.json` `"version"` prefixed with `v` (e.g., `v6.8.0`).
   - Title format: `vX.Y.Z — Concise English Feature Summary` (optionally provide a Russian title variant for GitVerse).
2. **Bilingual Structure (SEO + UX Best Practice)**:
   - Place the **Russian** translation **first, at the very top** inside a collapsed `<details>` block, followed immediately by the **expanded English** release notes below it.
   - **Keyword-rich `<summary>`**: Never use a bare `"Click to expand"` label — put the key Russian release highlights right inside `<summary><strong>🇷🇺 Описание релиза на русском — … (нажмите, чтобы развернуть)</strong></summary>` so search snippets, RSS/Atom feeds, and social previews remain informative while Google/Yandex still fully index all DOM text inside `<details>`.
   - **Strict Markdown spacing**: Always leave a **blank line** immediately after `</summary>` and before `</details>` so GitHub and GitVerse Markdown parsers render inner headings, lists, and inline code reliably. Never place Markdown `#` headings inside `<summary>`.
   - **No `#`-anchor links**: Never use in-page `#section` anchor links inside GitHub/GitVerse Release bodies (they break on release list pages); link to repository files like ``[`CHANGELOG.md`](./CHANGELOG.md)`` instead.
3. **Standalone Offline HTML Asset Reminder**:
   - Remind the maintainer to attach a freshly exported **`Appeal_Compiler_Local.html`** (via the header **Local HTML** / **Локальный HTML** button) to the release assets so users can run the new version immediately offline without cloning the repo.

### Reference Skeleton

```markdown
<details>
<summary><strong>🇷🇺 Описание релиза на русском — &lt;ключевые фичи релиза&gt; (нажмите, чтобы развернуть)</strong></summary>

### Главное в релизе `vX.Y.Z`
- **...**: ...

</details>

### Highlights
- **...**: ...

### Full Changelog
See [`CHANGELOG.md`](./CHANGELOG.md) for the complete version history.
```

## References

- `AGENTS.md` — Non-negotiable architectural invariants, Change-Impact Synchronization Matrix, and repository map.
- `ARCHITECTURE.md` — System diagram, data flows, and security boundaries.
- `CONTRIBUTING.md` — Human and AI contributor guidelines.
