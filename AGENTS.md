<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# AGENTS.md

This repository follows the open [AGENTS.md](https://agents.md/) specification (stewarded by the Agentic AI Foundation under the Linux Foundation). It provides universal, vendor-neutral operating instructions for any AI coding agent or human contributor working on **Appeal PDF Compiler**.

## Project Overview

**Appeal PDF Compiler** is a 100% browser-local, bilingual (`EN` / `RU`), open-source studio for assembling civic petitions, formal appeals, and evidence packages into compact, verifiable PDFs that satisfy strict government portal upload limits (2 MB / 5 MB / 10 MB) without sacrificing vector text searchability or visual legibility.

- **License**: `MIT`
- **Authors**: `Lebedev Igor Viktorovich + Gemini`
- **Stack**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Express (`server.ts`) + `pdf-lib` + `@pdf-lib/fontkit` + `pdfjs-dist` + `mammoth`
- **Architecture reference**: see [`ARCHITECTURE.md`](ARCHITECTURE.md)

## Setup & Verification Commands

Run these exact commands from the repository root:

```bash
# Install dependencies
npm install

# Run local development server (Express + Vite middlewares on http://localhost:3000)
npm run dev

# Type-check without emitting build artifacts
npm run lint

# Run all pure-logic and builder unit tests (Node built-in test runner + tsx)
npm test

# Verify MIT SPDX header & author attribution on every repository file
npm run verify:headers

# Production build (outputs to dist/)
npm run build

# Run local stdio-only MCP server (zero open network ports)
npm run mcp

# Full pre-commit / pre-PR gate (MUST pass before finishing any change)
npm run check
```

## Agent Skills Router (`.agents/skills/`, `agentskills.io` Standard)

This repository follows the single-agent + progressive-disclosure **Agent Skills** pattern alongside the local `stdio` MCP server (`npm run mcp`). Keep the 8 invariants below always in mind, and load the matching `SKILL.md` on demand when a task triggers a specialized workflow:

| Workflow / Trigger | Skill Path |
| :--- | :--- |
| Assemble a civic petition dossier under 2/5/10 MB caps, pick compression modes, build `appeal-project.json`, or verify SHA-256 | `.agents/skills/appeal-dossier-assembly/SKILL.md` |
| Analyze an agency brush-off reply ("отписка") and build a Second-Wave A4 Landscape Rebuttal Matrix HTML | `.agents/skills/rebuttal-second-wave/SKILL.md` |
| Audit & sanitize a project/PDF for Public (No-PII) release under FZ-152 / GDPR, apply visual redaction, or verify PDF metadata | `.agents/skills/privacy-public-release/SKILL.md` |
| Organize collective signature collection (Two-Tier Signature Sheets + Summary Registry, Z-rule, 1-bit B&W scan) | `.agents/skills/signature-sheets-campaign/SKILL.md` |
| Prepare a repository PR or version release (i18n parity, offline HTML, MIT headers, sandbox cleanup, `npm run check`) | `.agents/skills/repo-release-workflow/SKILL.md` |

## Directory Map

| Path | Responsibility |
| :--- | :--- |
| `src/App.tsx` | Top-level application state, folder/JSON/PDF project lifecycle, compilation orchestration, lazy-loaded secondary views (`React.lazy`), keyboard shortcuts (`Ctrl+Enter`). |
| `src/components/` | React UI components (`TopNav`, `PWAInstallButton`, `OfflineIndicator`, `CompilerWorkspace`, `CompileControlRail`, `PagePreviewLightbox`, `RedactionModal`, `PdfInspectorPanel`, `ClipboardPasteModal`, `PortalWebFormHelper`, `SectionNavDrawer`, `SectionCard`, `section/SectionDossierPanel`, `section/SectionMirrorsPanel`, lazy `TemplatesStudio`, `MethodologyReader`, `PrivacyReleaseChecklist`, `HelpGuideView`). |
| `src/hooks/` | Browser lifecycle & workspace hooks (`usePWAInstall.ts`, `useOnlineStatus.ts`, `useUiMode.ts`, `useProjectHistory.ts`). |
| `src/i18n/` | Locale detection (`?lang=en\|ru` → `localStorage` → `navigator.languages` → `'en'`), `LocaleProvider`, `useLocale()`. |
| `src/lib/compilerLogic.ts` | Pure, DOM-free domain logic: appendix ordinal sorting (RU/EN), folder auto-grouping, signature sheet detection, JSON project serialization & backwards-compatible legacy migration (v1–v6), privacy scanner, auto-tune math, SHA-256 inventory builder. |
| `src/lib/pdfRedaction.ts` | Pure normalized `[0..1]` visual PII redaction rectangle utilities, canvas pixel mapping with safety bleed, and public-template label sanitization. |
| `src/lib/releaseZipBuilder.ts` | Pure offline `JSZip` release packager & `MANIFEST.json` builder combining Official/Public PDFs, SHA-256 inventory, web-form text, and sanitized project template. |
| `src/lib/pdfInspector.ts` | Pure browser/Node PDF `SHA-256` verifier, `/Outlines` & `APC1:` template inspector, and FЗ-152 metadata leak auditor. |
| `src/lib/clipboardHtml.ts` | Pure HTML clipboard sanitizer and Google Docs / Word wrapper normalizer producing vector-ready `.html` documents. |
| `src/lib/portalWebForm.ts` | Pure HTML-to-plain-text converter, portal web-form character limit report builder (`55,000` / `5,000` chars), and dual-audience filename formatter. |
| `src/lib/pdfVolumeSplitter.ts` | Pure multi-volume PDF dossier section planner, localized volume filename/footer badge formatter, and combined multi-volume SHA-256 inventory builder. |
| `src/lib/pwaUtils.ts` | Pure, DOM-free PWA installability, standalone offline HTML suppression, and iOS detection logic. |
| `src/lib/uiMode.ts` | Pure Simple vs. Pro UI mode state & feature visibility map (`simple` / `advanced`). |
| `src/lib/historyStack.ts` | Pure zero-copy 40-step structural Undo/Redo stack preserving live `File` and `FileSystemFileHandle` references. |
| `src/lib/sectionFilter.ts` | Pure multi-token search and quick status filter (`all` / `missing` / `pii` / `excluded`) over project sections. |
| `src/lib/limitInput.ts` | Pure free-form KB/MB portal limit parser, validator, and blur/Enter clamper (`150 KB–102,400 KB`). |
| `src/lib/preflightCheck.ts` | Pure pre-flight portal readiness diagnostics (`missing_files`, `web_doc_errors`, `empty_sections`, `over_limit`, `stale_build`, `public_no_pii_unmarked`). |
| `src/lib/portalPresets.ts` | Pure loader and regional grouper (`RU/EU/US/UK/KZ/GLOBAL`) for the open community catalog in `src/data/portalPresets.json`. |
| `src/lib/sizeBudget.ts` | Pure per-section KB breakdown calculator & 1-click optimization hints (`enable_bw_1bit`, `enable_smart_images`). |
| `src/lib/scanHeuristic.ts` | Pure pixel classifier detecting paper document scans and blue rubber stamps for 1-click 1-bit B&W recommendations. |
| `src/lib/rebuttalTemplateBuilder.ts` | Pure A4 Landscape Second-Wave Anti-Brushoff Rebuttal Matrix HTML generator (`en`/`ru`). |
| `src/lib/agentApi.ts` | Pure, DOM-free capability manifest, privacy-safe `#appeal-agent-live-state` builder, & state snapshot types for `window.__APPEAL_COMPILER_API__` (`v1.2.0`). |
| `src/lib/webMcpBridge.ts` | Progressive **WebMCP** (`navigator.modelContext`) adapter registering 11 browser AI-agent tools on top of `window.__APPEAL_COMPILER_API__` (no-op when unsupported). |
| `src/lib/bw1BitEncoder.ts` | Pure 1-bit bi-level `/FlateDecode` image encoder with adaptive local thresholding tuned for blue stamps and wet-ink signatures. |
| `src/lib/pdfSmartImageRecompress.ts` | Selective embedded-photo recompression inside vector PDFs (`smart_images`) preserving 100% of selectable text, tables, and links. |
| `src/lib/pdfOutlines.ts` | ISO 32000 UTF-16BE multi-level PDF `/Outlines` bookmark tree builder and internal heading extractor. |
| `src/lib/htmlPdfLayout.ts` | Pure, DOM-free HTML `@page` orientation detector and structured block/table parser for vector PDF rendering. |
| `src/lib/pdfTemplateCodec.ts` | Invisible PDF Info-dict project template codec (`APC1:`) and legacy compiled-PDF structure/bookmarks/cloud-link recovery. |
| `src/lib/pdfEngine.ts` & `src/lib/pdf/` | Modular browser PDF compiler (`pdfFonts.ts`, `pdfBanners.ts`, `pdfRasterUtils.ts`, `pdfPlainText.ts`, orchestrator `pdfEngine.ts`) using `pdf-lib`, `pdfjs-dist`, `mammoth`, and embedded DejaVu Sans fonts. |
| `src/lib/handleVault.ts` | IndexedDB storage for Chromium File System Access API file & directory handles, plus folder auto-save helpers. |
| `src/lib/webDocUtils.ts` | URL normalizer for Google Docs/Sheets/Slides/Drive/GitHub, custom CORS proxy builder, and SSRF private-IP / blocked-host validator. |
| `src/data/` | International portal presets JSON (`portalPresets.json`), raw bundled methodology chapters (`methodologyDocs.ts`), and customizable HTML template generators (`templatesData.ts`). |
| `src/mcp/` | Zero-dependency `stdio`-only MCP server (`appealMcpServer.ts`) & JSON-RPC 2.0 handlers (`mcpHandlers.ts`) exposing 8 tools (incl. async `inspect_pdf_file`) and 3 resources without opening any network port. |
| `src/server/standaloneHtmlBuilder.ts` | Single-file offline HTML exporter (`Appeal_Compiler_Local.html`, `codeSplitting: false`) embedding production JS/CSS, JSON-LD passport, DejaVu Sans TTF fonts, and `pdf.worker.min.mjs`. |
| `server.ts` | Express server serving Vite dev/static assets, SSRF-hardened `/api/fetch-web-doc` proxy, and `/api/export-standalone-html`. Never add mutating HTTP control endpoints. |
| `AI_AGENT_GUIDE.md` & `public/llms.txt` | Universal AI-assistant handbook (compression matrix, browser side-panel AI / WebMCP / `#appeal-agent-live-state`, `window.__APPEAL_COMPILER_API__` v1.2.0, local `stdio` MCP) and `llmstxt.org` discovery index. |
| `.agents/skills/` | 5 portable `agentskills.io` workflows (`appeal-dossier-assembly`, `rebuttal-second-wave`, `privacy-public-release`, `signature-sheets-campaign`, `repo-release-workflow`) using progressive disclosure with `npm run mcp`. |
| `methodology/` | Markdown methodology guides (`methodology/*.md` for Russian, `methodology/en/*.md` for English). |
| `templates/` | Printable standalone A4 HTML templates (`templates/*.html` for Russian, `templates/en/*.html` for English). |
| `scripts/verify-license-headers.ts` & `scripts/e2e-smoke.ts` | Automated SPDX MIT header & `SKILL.md` frontmatter verifier and HTTP/PWA/SSRF/Offline/Chromium E2E smoke script (`npm run test:e2e`). |

## Non-Negotiable Architectural Invariants

Agents **MUST NOT** violate any of the following invariants:

1. **100% Local-First Document Processing (Zero User File Uploads)**
   - Local files (PDF, scans, photos, DOCX, HTML, TXT) and compiled PDFs **must never** be uploaded to any server or third-party API.
   - The server (`server.ts`) is strictly limited to:
     1. Serving the SPA and static assets.
     2. Proxying *explicitly requested public URLs* via `/api/fetch-web-doc` (with full DNS + private-IP SSRF protection).
     3. Generating the self-contained offline HTML bundle via `/api/export-standalone-html`.

2. **SSRF Protection on `/api/fetch-web-doc`**
   - Never bypass `isBlockedHostname`, `isPrivateOrBlockedIp`, or DNS resolution checks on both the initial URL and every HTTP redirect hop (`redirect: 'manual'`).
   - Enforce `MAX_REDIRECTS`, `FETCH_TIMEOUT_MS`, and `MAX_DOC_BYTES`.

3. **Pure Logic Decoupling & Unit Tests**
   - Keep parsing, sorting, serialization, migration, orientation detection, privacy scanning, and SSRF validation in pure TypeScript modules under `src/lib/` or `src/i18n/` with **zero** React or DOM dependencies.
   - Every behavioral change in pure logic must include or update a deterministic `node:test` case.

4. **Backwards Compatibility for Saved Projects (JSON & PDF)**
   - Never break loading of older project JSON schemas (`v1` arrays, `v2` HTML prototype exports, `v3`–`v5` configs) or legacy compiled PDFs without embedded `APC1:` metadata.
   - Missing fields must always receive safe defaults via `mergeImportedProjectConfig`.

5. **Bilingual Parity (`RU` & `EN`)**
   - Every new user-facing string, tab, template, warning, or methodology update **must** be implemented in both English and Russian using `useLocale()` (`t(ru, en)`) or explicit `locale: AppLocale` parameters.
   - Never hardcode single-language UI copy in components.

6. **MIT License Headers on Every File**
   - Every new or modified source, style, HTML, Markdown, or YAML file **must** begin with the standard SPDX header and copyright line:
     - Code / CSS:
       ```ts
       /*
        * SPDX-License-Identifier: MIT
        * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
        */
       ```
     - Markdown / HTML:
       ```html
       <!--
         SPDX-License-Identifier: MIT
         Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
       -->
       ```
     - YAML:
       ```yaml
       # SPDX-License-Identifier: MIT
       # Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
       ```
   - For `.agents/skills/<name>/SKILL.md`, start on line 1 with valid `agentskills.io` YAML frontmatter (`name` matching folder, `description`, `license: MIT`) followed immediately by the HTML SPDX comment block above.
   - Verify with `npm run verify:headers`.

7. **Standalone Offline HTML Compatibility**
   - Avoid introducing runtime fetches to external CDNs or server-only APIs required for core compilation.
   - Fonts (`DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`) and `pdf.worker.min.mjs` must remain loadable both via `/fonts/...` and from `window.__APPEAL_EMBEDDED_ASSETS__`.

8. **Privacy / PII Hygiene & IDE/Sandbox Service-Folder Audit**
   - Never commit real personal data (names, residential addresses, phone numbers, email addresses, IDs, or scanned signatures) into fixtures, tests, templates, or documentation.
   - **Beware of AI IDE / cloud-sandbox service folders:** Platforms such as Google AI Studio (`public/assets/aistudio/`, `.aistudio/`), browser-test runners (`.playwright-cli/`), and other AI coding sandboxes/IDEs often auto-save user-attached chat files, PDFs, HTML drafts, or screenshots directly into the workspace. Before committing, opening a PR, or syncing to Git, agents **must** inspect the workspace for any unreferenced environment/attachment folders, ensure they are listed in `.gitignore`, and delete stray chat attachments so user documents never leak into public Git history or `dist/`.

## Code Style & Testing Conventions

- **TypeScript**: Strict typing (`tsc --noEmit` must pass with zero errors). Top-level imports only.
- **Styling**: Tailwind CSS utility classes only; no inline `style` attributes except dynamic numeric layout values (e.g., sidebar width, progress bar width).
- **Accessibility & Testability**: Keep semantic landmarks, explicit `aria-label`s on icon-only controls, and preserve existing `data-testid` attributes used by automated UI verification.
- **Version bumps**: Update `package.json` version and `CHANGELOG.md` when shipping user-facing releases.

## Agent Pre-PR Checklist

Before concluding any task or opening a pull request:
- [ ] All new/modified files include the `MIT` SPDX header with `Lebedev Igor Viktorovich + Gemini`.
- [ ] Both `EN` and `RU` UI copy are updated and checked for visual overflow.
- [ ] Unit tests cover new or modified pure logic.
- [ ] Workspace audited for stray AI IDE / sandbox attachment folders (e.g., `public/assets/aistudio/`, `.aistudio/`, `.playwright-cli/`) — unreferenced attachments deleted and paths ignored in `.gitignore`.
- [ ] `npm run check` (`lint` + `test` + `verify:headers` + `build`) passes with exit code `0`.
- [ ] `ARCHITECTURE.md` and `AGENTS.md` are updated if module boundaries or invariants changed.
