---
name: repo-release-workflow
description: Execute the engineering verification, bilingual RU/EN i18n parity check, standalone offline HTML validation, sandbox attachment audit, and version release workflow for contributors and coding agents working on the Appeal PDF Compiler repository. Use when preparing a pull request, adding new modules or portal presets, bumping package.json / CHANGELOG.md, or verifying a release before commit. Triggers - "release workflow", "prepare release", "pre-PR check", "bump version", "выпуск релиза", "проверка перед PR", "подготовить релиз".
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

## Step-by-Step Checklist

1. **Enforce Core Architecture & Pure-Logic Decoupling**
   - Keep pure parsing, sorting, serialization, privacy scanning, redaction math, and SSRF validation in DOM-free modules under `src/lib/` or `src/i18n/`.
   - Register every new `*.test.ts` file inside `package.json` → `scripts.test` so `npm test` runs it automatically.
   - Never break backwards compatibility for `v1`–`v6` project JSON imports (`mergeImportedProjectConfig`) or legacy compiled PDFs without `APC1:` metadata.

2. **Verify Bilingual Parity (`RU` & `EN`) & Documentation Sync**
   - Ensure every user-facing UI label, tooltip, warning, template, and Help section uses `useLocale()` (`t(ru, en)`) or an explicit `locale: AppLocale` parameter.
   - When adding or modifying user-facing features, modes, MCP tools, or browser APIs, update:
     - `src/components/HelpGuideView.tsx`
     - `README.md` and `README.ru.md`
     - `ARCHITECTURE.md` and `AGENTS.md` (if module boundaries or invariants changed)
     - `AI_AGENT_GUIDE.md` and `public/llms.txt` (if agent APIs, WebMCP, MCP tools, or skills changed)

3. **Verify Standalone Offline HTML & PWA Compatibility**
   - Avoid runtime fetches to external CDNs or server-only APIs required for core compilation.
   - Ensure fonts (`DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`) and `pdf.worker.min.mjs` remain loadable from both `/fonts/...` and `window.__APPEAL_EMBEDDED_ASSETS__`.
   - Confirm `src/server/standaloneHtmlBuilder.test.ts` passes (production JSX without `jsxDEV`, escaped inline scripts, embedded JSON-LD passport).

4. **Check License Headers & `SKILL.md` Frontmatter**
   - Every code, style, HTML, Markdown, and YAML file must carry `SPDX-License-Identifier: MIT` and `Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini`.
   - Every `SKILL.md` under `.agents/skills/<name>/` must begin on line 1 with valid YAML frontmatter (`name` matching folder, `description`, `license: MIT`) followed immediately by the HTML SPDX comment block.
   - Run `npm run verify:headers`.

5. **Audit AI IDE / Sandbox Service Folders (Zero PII Leaks)**
   - Inspect and remove stray unreferenced files in `public/assets/aistudio/`, `.aistudio/`, and `.playwright-cli/` before running the final build so user attachments never leak into `dist/` or Git history.

6. **Bump Version & Run Full Verification Gate**
   - For user-facing releases, bump `"version"` in `package.json` (via targeted edit) and add a `## [x.y.z] - YYYY-MM-DD` entry to `CHANGELOG.md`.
   - Run `npm run check` (`lint` + `test` + `verify:headers` + `build`) and confirm exit code `0`.
   - Optionally run `npm run test:e2e` for live HTTP, PWA manifest, SSRF, and offline HTML smoke coverage.

## References

- `AGENTS.md` — Non-negotiable architectural invariants and repository map.
- `ARCHITECTURE.md` — System diagram, data flows, and security boundaries.
- `CONTRIBUTING.md` — Human and AI contributor guidelines.
