<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Changelog

All notable changes to **Appeal PDF Compiler** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [7.0.0] - 2026-12-14

### Added
- **Universal Text PII Phrase Masking & Visual Redaction Across Every Source Type (`src/lib/piiTextMasking.ts`, `src/components/PiiMaskPhrasesModal.tsx`, `src/lib/pdfEngine.ts`, `src/lib/portalWebForm.ts`)**:
  - Added **Mask my contacts / strings (Public)** (`Скрыть мои контакты / строки (Публичная)`) to automatically detect and replace personal addresses, emails, phones, and custom strings with `[PII redacted]` / `[ПДн скрыты]` across Google Docs, DOCX, HTML, TXT, inline text, PDF text layers, and Portal Web-Form text **without losing vector searchability** — while keeping raw phrases 100% browser-local and stripped from public `APC1:` PDF templates and `#appeal-agent-live-state`.
  - Enabled **Visual Redaction (`Redact PII`) on arbitrary Google Docs, DOCX, HTML, and TXT sources** by rendering an on-the-fly vector PDF preview inside the Visual Redaction Editor (`RedactionModal`), so users can also draw visual redaction boxes on any non-PDF element (public-only or all builds).
- **Blind Zero-Leak Local Text PII Auto-Masking for External AI Agents (`src/lib/piiTextMasking.ts`, `src/lib/agentApi.ts`, `src/lib/webMcpBridge.ts`)**:
  - Added **`api.scanAndMaskTextPii({ autoApply?, fetchWebDocs? })`** (WebMCP **`appeal_scan_and_mask_text_pii`**) alongside **`api.setPiiMaskPhrases(phrases)`** (`appeal_set_pii_mask_phrases`): runs 100% browser-local PII text scanning across all active sources, optionally applies newly discovered strings directly into local settings, and returns **only PII-free category counts** (`foundCount`, `addedCount`, `totalConfiguredCount`, `byCategory`, `privacyGuarantee`) so external AI agents never see raw citizen contacts.
- **Future-Proof Two-Tier Advisory Skills Contract & New Civic Drafting Skill (`appeal-drafting-from-evidence`) (`src/lib/agentPlaybooks.ts`, `.agents/skills/appeal-drafting-from-evidence/SKILL.md`, `.agents/skills/*/SKILL.md`)**:
  - Upgraded all 5 civic skills and browser-embedded offline playbooks to an explicit **Two-Tier Advisory Contract** (`guidanceMode: 'advisory'`, `optional: true`, `precedence: 'model-judgment-within-invariants'`, `reviewedAt: '2026-12'`) separating non-negotiable **`hardInvariants`** (local-first privacy, zero PII leaks, exact portal limits, factual grounding) from optional, adaptable baseline **`steps`** and **`outcomeCriteria`** — ensuring stronger future AI models treat playbooks as flexible guidance rather than rigid scripts.
  - Added new portable civic skill **`appeal-drafting-from-evidence`** (both in `.agents/skills/` and embedded bilingual `EN`/`RU` inside the browser & standalone offline `Appeal_Compiler_Local.html`) guiding AI assistants to transform raw user photos, documents, official replies, and timelines into a structured, legally grounded petition mapped to the 4-level evidence pyramid with verifiable exhibit cross-references.
- **100% AI-Connector Parity: Browser API `v1.10.0` (52 methods), WebMCP `45` Tools & Local `stdio` MCP `v7.0.0` Resources + Prompts (`src/lib/agentApi.ts`, `src/lib/webMcpBridge.ts`, `src/mcp/mcpHandlers.ts`)**:
  - Upgraded **`window.__APPEAL_COMPILER_API__` to `v1.10.0` (52 methods)** with `playbookPolicy` in `getManifest()`, 5 advisory embedded playbooks, `setPiiMaskPhrases`, and `scanAndMaskTextPii`.
  - Expanded progressive **WebMCP (`navigator.modelContext`) to 45 structured tools** maintaining **100% (52/52) Browser API coverage** (enforced automatically by `npm run verify:sync`).
  - Upgraded portless local **`stdio` MCP (`npm run mcp`, v7.0.0)** to expose all 5 civic skills through both **MCP Resources** (`8` total resources including `appeal://skills/<id>`) and standard **MCP Prompts** (`prompts/list`, `prompts/get` with `prompts: { listChanged: false }` advertised during `initialize`).
- **Verified Real-World Case Study & Compiled `_PUBLIC_NO_PII.pdf` Links on GitHub & GitVerse (`README.md`, `README.ru.md`, `examples/case-study-sim-regulation/`, `src/components/HelpGuideView.tsx`, `methodology/`)**:
  - Linked the live civic petition campaign repository (`sim-regulation-russia`) and its ready-to-inspect compiled `_PUBLIC_NO_PII.pdf` dossier across both **GitHub** and **GitVerse** mirrors throughout bilingual documentation, examples, and in-app Help.
- **Refreshed Multi-Locale Light & Dark README Screenshots (`docs/screenshots/`)**:
  - Regenerated all four `1440×900` Light/Dark English and Russian workspace screenshots (`workspace-{en,ru}-{light,dark}.png`) reflecting the new PII masking controls and source badges.

## [6.8.0] - 2026-12-12

### Added
- **100% Human–Agent Feature Parity Across Browser API (`v1.7.0`, 45 methods) & WebMCP (38 tools)**:
  - Upgraded **`window.__APPEAL_COMPILER_API__` to `v1.7.0` (45 methods)** by closing the last remaining UI ↔ Agent parity gaps:
    - `getPlaybook(id?)` — read localized (`en`/`ru`) civic playbooks embedded inside the browser bundle.
    - `extractSource(sectionId, sourceId)` — split a file out of a composite multi-file section into its own standalone section.
    - `setSectionCloudLinks(sectionId, { showCloudPanel?, cloudIntro?, cloudLinks? })` — configure clickable Cloud Mirror links on any section banner.
    - `compileSingleSection(sectionId, { download? })` — compile a single section into a standalone PDF locally and return `sizeKB` + `sha256Hex`.
  - Expanded progressive **WebMCP (`navigator.modelContext`) from 25 to 38 structured tools**, achieving **45/45 (100%) coverage** of `AppealCompilerAgentApi` by adding `appeal_get_playbook`, `appeal_set_locale_and_view`, `appeal_add_web_doc_section`, `appeal_add_chapter_divider`, `appeal_extract_source`, `appeal_set_section_cloud_links`, `appeal_remove_section`, `appeal_sort_and_enable_sections`, `appeal_workspace_lifecycle`, `appeal_export_project_json`, `appeal_compile_single_section`, `appeal_download_pdf`, `appeal_undo_redo`, plus `projectTitle` support in `appeal_set_settings` and `sourceId` exclusion in `appeal_toggle_section`.
- **Browser-Embedded Offline Civic Playbooks (`src/lib/agentPlaybooks.ts`)**:
  - Mirrored all 4 civic `.agents/skills/` workflows (`appeal-dossier-assembly`, `privacy-public-release`, `rebuttal-second-wave`, `signature-sheets-campaign`) in bilingual `en`/`ru` directly inside the browser bundle and standalone offline `Appeal_Compiler_Local.html`, exposed via `getManifest().playbooks`, `api.getPlaybook(id?)`, and WebMCP `appeal_get_playbook` so browser AI chats have the exact same playbook guidance offline without disk access.
- **Automated CI Parity & Playbook Drift Enforcement (`src/lib/repoSyncAudit.ts`, `scripts/verify-repo-sync.ts`)**:
  - Extended `npm run verify:sync` with two deterministic static guards: `api_webmcp_parity_gap` (fails CI if any method in `buildAgentCapabilityManifest().methods` is not wired to a WebMCP tool in `src/lib/webMcpBridge.ts`) and `embedded_playbook_drift` (fails CI if any embedded browser playbook ID in `src/lib/agentPlaybooks.ts` lacks a matching `.agents/skills/<id>/SKILL.md` folder).
- **Precision Zoom, Pan & Calm Labeled Burn-In Styles in Visual Redaction Studio (`src/components/RedactionModal.tsx`, `src/lib/pdfRedaction.ts`, `src/lib/pdf/pdfRasterUtils.ts`, `src/lib/pdfEngine.ts`)**:
  - Added full zoom (`Fit`, `200%`, `300%`, `− / +` steps from `50%` to `400%`, cursor-anchored `Ctrl+Wheel`, keyboard `+`/`-`/`0`) and pan (`Hand` tool, `Space+drag`, middle-mouse drag) with automatic high-DPI backing re-render (`2400px` at `>= 200%`) so users can aim accurately at small addresses, signatures, and phone numbers.
  - Added 3 100%-opaque visual redaction burn-in styles persisted in `settings.redactionStyle` (also exposed in Browser API `setSettings` & WebMCP `appeal_set_settings`) with exact WYSIWYG canvas-to-PDF parity: **Graphite + PII** (`graphite_pii`, default — calm slate `#475569` fill + adaptive white `PII REDACTED` / `ПДн скрыты` or `REDACTED` / `СКРЫТО` stamp), **Light + PII** (`light_framed_pii` — print-friendly `#e2e8f0` fill with crisp border and dark stamp), and classic **Black** (`solid_black`), with automatic high-contrast 1-bit B&W Flate adaptation.
  - Simplified scope switching into a single 2-button file-level toggle (**Public PDF only** / **All PDFs (incl. Official)**) with hover tooltips and a `?` inline explanation panel so clicking immediately updates all boxes on the file and prevents accidental Official-PDF omissions.
- **High-DPI Redacted & 1-Bit B&W Clarity + Leak-Proof Searchable Text Layer (`src/lib/bw1BitEncoder.ts`, `src/lib/pdfRedaction.ts`, `src/lib/pdfRedactionTextLayer.ts`, `src/lib/pdfEngine.ts`)**:
  - Upgraded 1-bit B&W Flate scans to keep a high-DPI floor (`~2100 px` / `~255 DPI` normally, smoothly scaling only under extreme Auto-Fit) and auto-detect clean white-paper scans/PDFs to preserve thin anti-aliased serif strokes while despeckling isolated 1px scanner dust.
  - Added protected resolution and JPEG quality floors (`>= 1850 px` / `q >= 0.74` for document PDFs) on pages rasterized for visual PII redaction so fine print stays sharp under 2 MB / 5 MB portal limits.
  - Added a leak-proof invisible Unicode (`3 Tr`) text layer over redacted PDF pages (both in compiled packages and standalone redacted exports): surrounding text remains searchable (`Ctrl+F`) and copyable, while every text run overlapping or bordering any redaction box (+ safety bleed) is permanently omitted from the PDF stream.

### Fixed
- **Blank White Pages, Scope Mismatch & Close Crash in Visual Redaction Modal (`src/lib/pdf/pdfFonts.ts`, `src/components/RedactionModal.tsx`, `server.ts`, `vite.config.ts`, `src/server/standaloneHtmlBuilder.ts`)**:
  - Fixed two root causes of blank white pages when redacting PDFs: (1) served PDF.js v6 WASM/font/CMap assets (`/pdfjs/*`, including `jbig2.wasm` and `openjpeg.wasm` for scanned government/MFC PDFs) in dev, production, PWA cache, and embedded inside the 100%-offline `Appeal_Compiler_Local.html` via a custom `BinaryDataFactory`; (2) decoupled overlay redraws from PDF page rendering and properly cancelled superseded render tasks so switching scope or dragging boxes never cancels page rasterization.
  - Fixed a PDF.js v6 cleanup crash on modal close (`loadingTask.destroy()` instead of the removed `PDFDocumentProxy.destroy()`).
  - Fixed Official PDF compilation skipping boxes drawn before clicking the **All PDFs (incl. Official)** toggle by unifying the toggle to apply immediately to existing and new boxes on the file.

## [6.7.0] - 2026-12-12

### Added
- **End-to-End Autonomous AI-Agent Dossier Assembly (`src/lib/dossierAutoAssembler.ts`, Browser API `v1.6.0` / 41 methods, WebMCP 25 tools)**:
  - Added pure, unit-tested **`src/lib/dossierAutoAssembler.ts`** (`decodeAgentFileUpload` supporting base64, data URLs, and UTF-8 HTML/text with a 50 MB per-file safety cap, plus `buildAutoAssembledDossier` for 1-step deterministic dossier organization).
  - Upgraded **`window.__APPEAL_COMPILER_API__` to `v1.6.0` (41 methods)** with 4 new orchestration methods + `recommendedWorkflows` in `getManifest()`:
    - `addFiles(files)` — inject documents/photos directly from a browser AI chat into live studio sections (preserving real `File` objects and automatic metadata/scan probing).
    - `updateSource(sectionId, sourceId, patch)` — configure per-source compression mode (`smart_images`/`vector`/`compress_all`/`hybrid_p1_vector`), 1-bit B&W Flate, rotation, page range, orientation, or bookmark subtitle.
    - `mergeSections(targetSectionId, sourceSectionIds)` — combine separately dropped photos/files into a single composite appendix section.
    - `autoAssembleDossier(options?)` — apply portal preset/limit & Auto-Fit, sort petition-first + numbered/lettered appendices + signature sheets, mark signature sheets PII + 1-bit B&W Flate, switch heavy PDFs (`>= 400 KB`) to Smart Compress, auto-populate the Page-1 Dossier Header Frame, and run Pre-Flight + Privacy checks — leaving only final review and clicking **Compile PDF** for the user.
  - Expanded progressive **WebMCP (`navigator.modelContext`) from 18 to 25 structured tools** by adding `appeal_add_files`, `appeal_update_section`, `appeal_update_source`, `appeal_reorder_section`, `appeal_merge_sections`, `appeal_import_project_json`, and `appeal_auto_assemble_dossier`.
- **Prominent Offline Local HTML + Browser AI Chat Callout in Bilingual Help (`src/components/HelpGuideView.tsx`)**:
  - Added a dedicated highlighted callout (`data-testid="help-offline-ai-callout"`) in both **Russian** and **English** emphasizing that even when users double-click the standalone offline **`Appeal_Compiler_Local.html`** (zero internet, zero server, zero Node.js), it still runs inside their browser where built-in browser AI chats/side-panels can control the local compiler directly.
  - Documented all **3 autonomous assembly workflows** (drop files in Studio dropzone, drop files into Browser AI chat, or point a desktop/IDE agent at a local folder via portless `stdio` MCP) so users only need final review and 1 click on **Compile PDF**.

## [6.6.1] - 2026-12-12

### Added
- **Reactive Repository Synchronization Autopilot (`.agents/skills/change-sync-autopilot/SKILL.md`, `src/lib/repoSyncAudit.ts`, `scripts/verify-repo-sync.ts`, `scripts/generate-screenshots.ts`)**:
  - Added dedicated `agentskills.io` post-change skill **`.agents/skills/change-sync-autopilot/SKILL.md`** routed from `AGENTS.md`, `CLAUDE.md`, and `.github/copilot-instructions.md` so any AI coding agent automatically synchronizes bilingual Help & READMEs, AI connectors, multi-locale screenshots, and tests after every change.
  - Built pure, unit-tested drift verifier **`src/lib/repoSyncAudit.ts`** + CLI **`npm run verify:sync`** (with `-- --diff` git change-impact planner), wired directly into **`npm run check`** and **`.github/workflows/ci.yml`** to deterministically fail on:
    - AI connector version/count drift (`AGENT_API_VERSION`, WebMCP tool count, local `stdio` MCP tool count across `AGENTS.md`, `AI_AGENT_GUIDE.md`, `public/llms.txt`, `HelpGuideView.tsx`).
    - Bilingual `EN` ↔ `RU` parity gaps in `methodology/` and `templates/`.
    - Missing, tiny, or unreferenced multi-locale Light/Dark screenshots in `docs/screenshots/` (driven from single source of truth `SUPPORTED_LOCALES` in `src/i18n/locale.ts`).
    - Unregistered `src/**/*.test.ts` files omitted from `package.json` → `scripts.test`.
    - Broken cross-agent routers (`CLAUDE.md`, `.github/copilot-instructions.md`) or unrouted `.agents/skills/*` folders.
    - Stray sandbox attachments inside `public/assets/aistudio/`.
  - Added 1-command multi-locale screenshot generator **`npm run screenshots`** (`scripts/generate-screenshots.ts`) automatically capturing `1440×900` Light & Dark Pro+Demo compiled workspace screenshots for every locale in `SUPPORTED_LOCALES` with 0 console errors and automatic `.playwright-cli/` cleanup.

### Fixed
- Simplified `CLAUDE.md` (`@AGENTS.md`) and `.github/copilot-instructions.md` (`AGENTS.md`) into minimal MIT-headed thin-shim pointers so `AGENTS.md` remains the single source of truth with zero duplicated rules (enforced automatically by `npm run verify:sync`).
- Fixed stale `AGENTS.md` Browser API / WebMCP version references (`v1.5.0`, 37 methods, 18 WebMCP tools).

## [6.6.0] - 2026-12-12

### Added
- **Scoped Visual Redaction (`Public only` vs. `All builds incl. Official`) & Standalone Redacted PDF Export (`src/types/compiler.ts`, `src/lib/pdfRedaction.ts`, `src/lib/pdfEngine.ts`, `src/components/RedactionModal.tsx`, `src/components/SectionCard.tsx`)**:
  - Added per-box `scope?: 'public_only' | 'all_builds'` on `RedactionRect` (100% backwards-compatible: omitted `scope` defaults to `'public_only'`, round-trips cleanly via JSON and sanitized `APC1:` PDF templates).
  - Updated `pdfEngine.ts` (`ensureSourcePrepared` and `appendSectionToPdfDoc`, compressed and Master/uncompressed paths) so `all_builds` boxes irreversibly burn into pixels in **both Official agency PDFs and Public PDFs** (e.g., to redact a home address everywhere), while `public_only` boxes burn exclusively in **Public (No PII)** builds and unredacted PDF pages remain lossless vector.
  - Upgraded **Visual Redaction Editor** (`RedactionModal`) with a **Scope for new boxes** toggle (`Public only` amber vs. `All builds incl. Official` red), 1-click **Apply scope to all boxes**, per-box scope toggle pills in the sidebar, distinct amber/red canvas borders & badges, and a scope-aware button badge (`Redact (N · all)` / `Замазка (N · все)`) on source cards.
  - Added **`compileStandaloneRedactedSourcePdf()`** and a 1-click **Download Redacted PDF of this file** (`Скачать замазанный PDF этого файла`) button in `RedactionModal` that locally burns all drawn boxes into a clean standalone single-file PDF (zero appeal banners, zero `APC1:` project metadata, lossless vector on unredacted pages, with SHA-256 confirmation) — safe for cloud mirror uploads without exposing the unredacted original.
- **Full Human–Agent Feature Parity (`src/lib/agentApi.ts` `v1.5.0`, `src/lib/webMcpBridge.ts` 18 tools)**:
  - Upgraded `window.__APPEAL_COMPILER_API__` to **`v1.5.0`** (37 methods): added `exportRedactedSourcePdf(sectionId, sourceId, { download?, bwScan? })`, exposed `redactionsAllBuildsCount` / `redactionsAllBuildsTotal` in live state snapshots, and added redaction modal controls to `keyTestIds`.
  - Expanded progressive **WebMCP** (`navigator.modelContext`) from 16 to **18 structured tools** with `appeal_set_source_redactions` (supporting `scope: 'public_only' | 'all_builds'`) and `appeal_export_redacted_source_pdf`.
  - Synchronized `AI_AGENT_GUIDE.md`, `public/llms.txt`, `HelpGuideView.tsx`, `standaloneHtmlBuilder.ts`, `ARCHITECTURE.md`, `README.md`, and `README.ru.md`.
- **Community Standards Compliance (`CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`)**:
  - Added bilingual English/Russian `CODE_OF_CONDUCT.md` (Contributor Covenant v2.1 + civic privacy/PII safeguards) linked from `CONTRIBUTING.md` for full 5/5 repository standards compliance.

## [6.5.3] - 2026-12-10

### Added
- **Directly Editable Signature Sheet & Summary Registry Table Cells + Bulk Excel/List Pre-Fill (`src/lib/signatureSheetBuilder.ts`, `src/components/TemplatesStudio.tsx`, `templates/universal_signature_sheets.html`, `templates/en/universal_signature_sheets.html`, `src/mcp/mcpHandlers.ts`)**:
  - Made **Full Name**, **City & Contact**, and **Date Signed** cells on Signature Sheets (and all **Summary Registry** cells on Page 2) directly editable on click (`contenteditable="true"`) in both **Templates Studio** and standalone offline HTML templates, while keeping **Personal Signature** strictly blank and non-editable for wet-ink signatures.
  - Added plain-text-only clipboard paste sanitization (preventing messy Word/chat styles), `Tab` / `Shift+Tab` keyboard cell navigation, fixed A4 table layout with clean word-wrap (`overflow-wrap: anywhere`), crisp B&W `@media print` styling, **Clear Table Rows** action, and full preservation of manually typed rows/dates across row-count changes, date-picker updates, and **Download Customized Interactive HTML** exports.
  - Added a collapsible **Pre-fill Signatory Rows (Excel / list)** drawer in **Templates Studio** backed by pure `parseBulkSignatoriesInput()` (supporting Excel/Google Sheets TSV, `;`, and `|` delimiters, automatic header/index-column skipping, and an automatic FZ-152 / GDPR local-print privacy warning when rows contain citizen data).
  - **Full Human–Agent Parity Across Browser API (`v1.4.0`), WebMCP (`16` tools) & Local `stdio` MCP (`9` tools)**:
    - Upgraded `window.__APPEAL_COMPILER_API__` to **`v1.4.0`** (36 methods): added `fillSignatureSheet({ bulkText?, rows?, registryRows?, ... })`, `clearSignatureSheetRows()`, `generateRebuttalMatrix(...)`, and `getPortalWebFormText({ sectionId?, includeSummary?, charLimit? })` wired straight into the live `TemplatesStudio` preview.
    - Expanded progressive **WebMCP** (`navigator.modelContext`) from 12 to **16 structured tools** (`appeal_fill_signature_sheet`, `appeal_clear_signature_sheet`, `appeal_generate_rebuttal_matrix`, `appeal_get_portal_web_form_text`).
    - Upgraded local `stdio` MCP (`v6.5.3`) to **9 tools**: enhanced `generate_signature_sheets_html` with raw chat/Excel `bulkSignatoriesText`, `prefilledRows[]`, `prefilledRegistryRows[]`, `sheetNumber`, auto-expanded `rowCount`, and `filledRowCount` / `containsPii` metadata; added `format_portal_web_form_text` for checking `4,000` / `5,000` / `55,000`-char government web-form limits offline.
    - Synchronized `AI_AGENT_GUIDE.md`, `public/llms.txt`, `.agents/skills/signature-sheets-campaign/SKILL.md`, `HelpGuideView.tsx`, `standaloneHtmlBuilder.ts` (JSON-LD `featureList`), `ARCHITECTURE.md`, `README.md`, and `README.ru.md`.
- **Human–Agent Feature Parity Rule (Invariant #9), Change-Impact Synchronization Matrix (`AGENTS.md`, `CONTRIBUTING.md`, `.agents/skills/repo-release-workflow/SKILL.md`) & Refreshed README Screenshots (`docs/screenshots/`)**:
  - Codified permanent **Invariant #9 (Human–Agent Feature Parity)** requiring every future user-facing capability to ship with synced Browser API, WebMCP, `stdio` MCP, Skills, and AI docs in the same commit.
  - Added a trigger-based Change-Impact Synchronization Matrix linking UI, feature parity, schema, PDF engine, preset, and MCP/API edits to mandatory synced artifacts (including regenerating all four `1440×900` Light/Dark EN/RU workspace screenshots).
  - Updated all four README workspace screenshots (`workspace-en-light.png`, `workspace-en-dark.png`, `workspace-ru-light.png`, `workspace-ru-dark.png`) and switched `README.ru.md` dark preview to the dedicated Russian dark capture.

## [6.5.2] - 2026-12-10

### Added
- **Smart Auto-Cleaned & Editable PDF Bookmark Subtitles (`outlineTitle`) for Multi-File Sections (`src/lib/pdfOutlines.ts`, `src/types/compiler.ts`, `src/lib/compilerLogic.ts`, `src/components/SectionCard.tsx`, `src/components/SectionNavDrawer.tsx`, `src/lib/sectionFilter.ts`)**:
  - Added `humanizeFileNameForOutline()` so multi-file folder appendices automatically strip extensions, leading numeric sort prefixes (`01_`, `02_`, `001_`, `01. `, `01 - `, `01-` — while safely preserving 4-digit years like `2026_...`, statute codes like `59-ФЗ_...`, and reg numbers like `27.1-18-3927`), and replace underscores (`_`) with spaces in compiled PDF `/Outlines` bookmarks and the left **Sections** sidebar.
  - Added a non-destructive `outlineTitle?: string` field on `SourceItem` / `SerializedSourceMeta` with an inline **PDF bookmark** (`Подзаголовок в PDF:`) editor on every file/web slot inside composite sections (`≥ 2` sources, visible in both Simple and Pro modes) featuring auto-cleaned placeholder preview, 1-click prefill-to-edit (`Pencil`), and 1-click reset (`RotateCcw`), without ever mutating physical disk `fileName` or `relativePath` (keeping folder auto-relink and IndexedDB handle restoration 100% intact).
  - Full lifecycle integration: round-trips via JSON and invisible `APC1:` PDF templates, survives folder auto-relink, transfers as the new section title on **Extract to section**, is indexed by workspace search, and is audited by `scanPrivacyRisks` (`FZ-152` / GDPR).
- **External AI Agent, WebMCP & Local `stdio` MCP Support (`src/lib/agentApi.ts`, `src/lib/webMcpBridge.ts`, `src/mcp/mcpHandlers.ts`, `AI_AGENT_GUIDE.md`, `public/llms.txt`, `.agents/skills/appeal-dossier-assembly/SKILL.md`)**:
  - Upgraded `window.__APPEAL_COMPILER_API__` to **`v1.3.0`**: `getState()` now exposes both `outlineTitle` and `effectiveOutlineTitle` on every source, and added `setSourceOutlineTitle(sectionId, sourceId, outlineTitle)`.
  - Added the **12th progressive WebMCP tool** (`appeal_set_source_outline_title`).
  - Upgraded local `stdio` MCP (`v6.5.2`): `inspect_project_folder` now returns `suggestedOutlineTitle` per discovered file, and `build_project_json` now supports multi-file composite sections via `files[]` with per-file `relativePath` and custom `outlineTitle`.

## [6.5.1] - 2026-12-10

### Changed
- **Bottom-Docked Compile Footer & Clarified `Additional Export` Drawer (`src/components/CompileControlRail.tsx`, `src/lib/uiMode.ts`)**:
  - Moved the static Compile / Download / Open PDF + Live Size Budget dock to the **bottom** of the right column so users follow a natural top-to-bottom workflow: configure `2. Size Budget & Settings` at the top (aligned with `1. Package Structure`), then export at the bottom.
  - Renamed the Pro-only collapsible drawer to **Additional Export** (`Дополнительный экспорт`) and grouped all three specialized multi-file export actions inside it with unambiguous action verbs (**Compile 2 PDFs: Official + No PII**, **Split into Volumes**, **Export Release ZIP**); hidden completely in **Simple** mode for a distraction-free 1-PDF experience.
- **Visual PII Redaction Override Over Legal Notice Placeholder (`src/lib/compilerLogic.ts`, `src/lib/preflightCheck.ts`, `src/components/SectionCard.tsx`, `src/components/RedactionModal.tsx`)**:
  - Signature sheets and PII-marked sections continue to default safely to a 1-page statutory privacy placeholder (`ФЗ № 152-ФЗ / GDPR`) in `Public (No PII)` builds (zero accidental leak risk).
  - Once a user draws at least 1 burn-in **Redact PII** (`Замазка ПДн`) box on **every** active image/PDF source in a PII-marked section, Public builds automatically render those permanently burned-in redacted pages instead of the placeholder (with clear status badges and a `partial_pii_redactions` pre-flight safety guard if only some files are redacted).
  - Exposed the **Redact PII** button directly on PII-marked image/PDF sections even in Simple mode.
- **Linked Companion Campaign Repository**: Added direct links to [`github.com/LebedevIV/sim-regulation-russia`](https://github.com/LebedevIV/sim-regulation-russia) across the bilingual Reference Case Study, both READMEs, and `/llms.txt`.

### Fixed
- **Cross-Origin iFrame Folder Relink (`src/lib/handleVault.ts`, `src/App.tsx`)**: Detected cross-origin iframe environments (such as Google AI Studio Preview) where Chromium blocks `FileSystemHandle.requestPermission()` with `SecurityError`, hiding the non-functional *"Restore access (1 click)"* button in iframe sandboxes (leaving the working *"Auto-relink from folder"* `<input webkitdirectory>` flow) while preserving real 1-click handle restoration on `localhost`, HTTPS, PWA, and standalone offline HTML.

## [6.5.0] - 2026-12-09

### Added
- **4,000-Character POS Gosuslugi / Federation Council / Regional Portal Preset & Web-Form Cap Switcher (`src/data/portalPresets.json`, `src/lib/portalWebForm.ts`, `src/components/PortalWebFormHelper.tsx`)**:
  - Added the `ru_pos_5mb` portal preset (**POS Gosuslugi / Federation Council / Regional Portals — 5 MB, 4,000-char text box**) to the open community preset catalog (`src/data/portalPresets.json`, also served automatically via MCP `list_portal_presets`).
  - Added a 1-click **Field Cap** dropdown right inside the **Portal Web-Form Plain Text** tab (`Auto` / `4,000 chars — POS Gosuslugi & Federation Council` / `5,000 chars — Regulations.gov` / `55,000 chars — State Duma` / `No cap`), allowing users to prepare tailored 4,000-char or 5,000-char submissions for secondary portals without changing their 2 MB PDF compression target.
- **Verified Reference Case Study (`examples/case-study-sim-regulation/README.ru.md` & `README.md`)**:
  - Added a bilingual real-world showcase documenting the federal legislative initiative on e-scooter (kicksharing) regulation (`State Duma Reg. No. вх2.8-15-324522 of 07.12.2026`, routed same-day to the Transport Committee, `No. 2.8-15-41207`): `< 1.95 MB` vector + Smart Compress packaging of 127-scooter photo tables, 1-bit B&W signature sheets, `Page-1 Dossier Header Frame`, Dual Official/Public No-PII bundle, and 47,500 / 3,720-char web-form fitting for State Duma & POS Gosuslugi.

## [6.4.1] - 2026-12-09

### Added
- **Repository Discoverability Tags & Machine-Readable Keywords**:
  - Added 20 curated `keywords` in `package.json` (`local-first`, `offline-first`, `single-file-html`, `ai-native-web-app`, `webmcp`, `mcp`, `mcp-server`, `stdio-mcp`, `agent-skills`, `agents-md`, `llms-txt`, `browser-ai-agent`, `civic-tech`, `pdf-compiler`, `pdf-compression`, `pii-redaction`, `sha256`, `pwa`, `privacy-first`, `bilingual`).
  - Added `<meta name="keywords">` and JSON-LD `SoftwareApplication` `keywords` + `featureList` in both `index.html` and the standalone offline exporter (`src/server/standaloneHtmlBuilder.ts`), plus top-level architecture badges and copy-pasteable GitHub Topics in `README.md` and `README.ru.md`.

### Changed
- **AI-Native Local-First Reference Standard Documentation (`EN` & `RU`)**:
  - Documented the explicit runtime & security separation matrix across `README.md`, `README.ru.md`, `AI_AGENT_GUIDE.md`, `ARCHITECTURE.md`, `public/llms.txt`, and the bilingual in-app Help view (`HelpGuideView.tsx`):
    - **Standalone Offline `Appeal_Compiler_Local.html` & PWA** embed the full Browser-Native AI Layer (JSON-LD, privacy-safe `#appeal-agent-live-state`, ARIA/`data-testid`, progressive WebMCP `navigator.modelContext`, `window.__APPEAL_COMPILER_API__` v1.2.0) with zero Node.js and zero server.
    - **Web Server (`:3000`)** intentionally never starts MCP on a TCP port or exposes mutating HTTP control endpoints (preventing cross-site `localhost` CSRF).
    - **Desktop/IDE `stdio` MCP (`npm run mcp`)** runs independently over `stdin`/`stdout` (zero open ports, works even when port `3000` is stopped) alongside `.agents/skills/`.

### Fixed
- **GitHub Actions CI `npm install` `ERESOLVE` Conflict (`vite@8.4+` vs. `esbuild@^0.25.0`)**:
  - Removed the unused legacy `"esbuild": "^0.25.0"` devDependency from `package.json` (which conflicted with `vite@8.4+`'s `peerOptional esbuild@"^0.27.0 || ^0.28.0"`) and switched `src/server/standaloneHtmlBuilder.ts` from `minify: 'esbuild'` to Vite 8's native built-in minifier (`minify: true`).
- **GitHub Actions CI `npm run test:e2e` Hang After Passing (`scripts/e2e-smoke.ts`, `server.ts`, `.github/workflows/ci.yml`)**:
  - Replaced `npx tsx server.ts` (which left orphaned grandchild server processes holding pipes open after `SIGTERM`) with direct `node --import tsx server.ts` process-group spawning, bounded `SIGTERM`/`SIGKILL` teardown, graceful `httpServer.closeAllConnections()` shutdown in `server.ts`, and `timeout-minutes` CI workflow guards.

## [6.4.0] - 2026-12-09

### Added
- **Portable Agent Skills Architecture (`.agents/skills/`, `agentskills.io` Standard)**:
  - Added 5 self-contained, progressive-disclosure `SKILL.md` operational playbooks compatible with single-agent setups (Claude Code, Codex CLI, Cursor, Gemini CLI, OpenClaw):
    - `.agents/skills/appeal-dossier-assembly/SKILL.md` — end-to-end civic petition & evidence dossier assembly under 2 / 5 / 10 MB portal limits.
    - `.agents/skills/rebuttal-second-wave/SKILL.md` — structured Second-Wave Anti-Brushoff Rebuttal Matrix & supervisory escalation playbook.
    - `.agents/skills/privacy-public-release/SKILL.md` — zero-PII public release, baked-in visual redactions, Dual Bundle, and Release ZIP audit workflow.
    - `.agents/skills/signature-sheets-campaign/SKILL.md` — print-ready signature sheets, wet-ink scan 1-bit B&W compression, and GDPR/152-FZ public exclusion rules.
    - `.agents/skills/repo-release-workflow/SKILL.md` — contributor release gate, bilingual EN/RU parity, MIT SPDX verification, and sandbox attachment hygiene audit.
- **`SKILL.md` Frontmatter Validation (`scripts/verify-license-headers.ts`)**:
  - Extended `npm run verify:headers` to enforce line-1 YAML frontmatter (`name` matching parent directory, `description`, `license: MIT`) alongside the standard MIT SPDX copyright header on every `SKILL.md` file.

### Changed
- **Progressive-Disclosure `AGENTS.md` Router & Documentation Sync (`EN` & `RU`)**:
  - Added an **Agent Skills Router** table to `AGENTS.md` while keeping all 8 Non-Negotiable Architectural Invariants permanently loaded in the root constitution.
  - Synchronized `AI_AGENT_GUIDE.md`, `public/llms.txt`, `README.md`, `README.ru.md`, and the in-app Help guide (`HelpGuideView.tsx`) to index the 5 portable `.agents/skills/` workflows.

## [6.3.0] - 2026-12-09

### Added
- **Browser Side-Panel AI Chat Ergonomics (Online & Standalone Offline `Appeal_Compiler_Local.html`)**:
  - Embedded a JSON-LD `SoftwareApplication` passport in both `index.html` (paired with `<link rel="alternate" type="text/plain" href="/llms.txt">`) and the standalone offline HTML builder (`src/server/standaloneHtmlBuilder.ts`).
  - Added a live, privacy-safe DOM state JSON element (`<script id="appeal-agent-live-state" type="application/json">`, updated via `.textContent`) exposing preset, byte budget, section counts, pre-flight issue codes, and compiled SHA-256 while strictly omitting raw petition text, PII notes, local OS disk paths, and custom proxy URLs.
  - Added a progressive **WebMCP** (`navigator.modelContext`) bridge (`src/lib/webMcpBridge.ts`) registering 11 structured browser AI tools when supported by WebMCP-capable browsers (zero-overhead no-op elsewhere).
- **Programmatic Browser API `v1.2.0` (`src/lib/agentApi.ts`, `src/App.tsx`)**:
  - Added `setSourceRedactions(sectionId, sourceId, rects)`, `exportReleaseZip()`, `inspectCurrentPdf(expectedSha256?)`, and `redactionsCount` per source in `getState()`.
- **Local `stdio` MCP Server `v6.3.0` (`src/mcp/mcpHandlers.ts`, `src/mcp/appealMcpServer.ts`)**:
  - Added 8th MCP tool **`inspect_pdf_file`** (async local SHA-256 verification, 2/5/10 MB portal fit check, `/Outlines` count, `APC1:` template check, and metadata/path/PII leak audit) with ordered async JSON-RPC dispatch in `appealMcpServer.ts`.

### Changed
- **Full Documentation & In-App Help Synchronization (`EN` & `RU`)**:
  - Updated `HelpGuideView.tsx`, `README.md`, `README.ru.md`, `ARCHITECTURE.md` (including `POST /api/fetch-web-doc`), `AGENTS.md`, `AI_AGENT_GUIDE.md` (adding the 3-tier Browser Side-Panel AI Chat guide), and `public/llms.txt` to reflect every v6.0–v6.3 capability accurately.

## [6.2.1] - 2026-12-09

### Changed
- **Compact Collapsible Cloud Mirrors Bar (`SectionMirrorsPanel.tsx`, `SectionCard.tsx`)**:
  - Collapsed the "Banner & Cloud Mirrors" form inside section cards to a crisp single-row summary bar by default (showing banner placement and active mirror count chips) while keeping the header `Mirrors (N)` button as a 1-click toggle.
- **Split-Screen & Mobile Sticky Bottom Compile Bar (`CompilerWorkspace.tsx`)**:
  - Added a fixed bottom action bar on viewports `< 1024px` (`lg:hidden`) displaying live size/limit/stale status (clicking scrolls smoothly to settings) alongside `Compile PDF` / `Rebuild` and `Download` buttons for effortless half-screen side-by-side work.
- **Window-Level File Drag & Drop Miss Protection (`CompilerWorkspace.tsx`)**:
  - Added capture/bubble window-level external file drag-and-drop handling with a non-blocking (`pointer-events-none`) visual overlay so missing a dropzone never triggers browser tab navigation while still allowing direct per-section drops.

## [6.2.0] - 2026-12-09

### Changed
- **Header Simple / Pro Switcher Relocation (`TopNav.tsx`)**:
  - Moved the **Simple / Pro** (`Простой` / `Профессиональный`) mode toggle directly into the top header to the left of the `RU | EN` language switcher with fixed-width framing so toggling modes never causes toolbar layout shifts.
- **Streamlined Right Compile Dock & Collapsible Batch Export (`CompileControlRail.tsx`)**:
  - Replaced the tall right sticky dock with a lean action stack: active mode/audience summary strip (`Режим ↓`), primary Compile CTA, Download/Open buttons paired with a **1-click Copy SHA-256** (`SHA`) button, a collapsible **Batch Export (`2 PDF · Volumes · ZIP`)** drawer that auto-expands when a build exceeds the portal cap or runs ZIP packaging, and the live size-budget bar.
  - Moved Compression Mode (`Compressed / Master`) and Audience (`Official / Public No-PII`) controls to the top of Section 2 and collapsed Disk Path & CORS Proxy settings into a single optional spoiler (`Paths & CORS Proxy`) with an active status badge.
- **Tabbed Section 3 with Progressive Disclosure (`CompilerWorkspace.tsx`, `PortalWebFormHelper.tsx`)**:
  - Collapsed Section 3 into a calm single-row placeholder before the first build (with a manual `Expand` toggle), auto-expanding upon compilation into 3 focused tabs: **Preview**, **SHA-256 Inventory**, and **Portal Web-Form**.
- **Single-Row Dropzone Actions & Calmer Simple-Mode Empty State (`CompilerWorkspace.tsx`)**:
  - Kept the 3 most frequent quick-add buttons (`Paste Docs/Word`, `Google Doc / URL`, `Text Section`) on a single row in Pro mode and grouped rare structural items (`Composite Appendix`, `Signature Sheet (PII)`, `Chapter Divider`) under a **`+ More ▾`** dropdown menu.
  - Auto-hidden the left `Sections (0)` navigation sidebar in Simple mode when the workspace is empty (auto-opening on desktop as soon as sections are added while respecting manual toggles).
- **Dark Mode Surface & Contrast Polish (`src/index.css`)**:
  - Extended `.dark` styling overrides for all v6.1+ and v6.2 surfaces, semi-transparent accent tints, rose/red alerts, and ring borders while keeping `.paper-preview` pages crisp white.

## [6.1.0] - 2026-12-09

### Added
- **Visual PII Redaction Editor for Scans, Photos & PDF Pages (`src/lib/pdfRedaction.ts`, `src/components/RedactionModal.tsx`, `cloneCanvasWithRedactions`)**:
  - Added a click-and-drag visual redaction editor accessible directly from any image or PDF source card (`Redact PII` / `Замазка ПДн`) supporting multi-page PDF navigation, solid-black vs. translucent preview toggle, per-page undo/clear, and normalized `[0..1]` rectangle serialization in `appeal-project.json` and embedded `APC1:` PDF templates (with editor labels stripped in Public templates).
  - Enforces irreversible pixel-level burn-in (`#000000`) exclusively during **Public (No PII)** builds (automatically rasterizing only redacted PDF pages so zero underlying selectable text or pixels survive), while leaving **Official** agency PDFs 100% untouched and unmutated.
- **1-Click Offline Release ZIP Packager (`src/lib/releaseZipBuilder.ts`, `jszip`)**:
  - Added **Export Release ZIP** (`Собрать ZIP-релиз`) in the right control rail to build and download a complete, 100% browser-local archive (`<Project>_Release_Package.zip` / `_Release_Paket.zip`) containing both the Official PDF (and multi-volume PDFs if compiled) and Public No-PII PDF, combined SHA-256 exhibit inventory (`03_INVENTORY_SHA256.txt` / `03_OPIS_SHA256.txt`), cleaned portal web-form plain text (`04_WEB_FORM_TEXT.txt`), sanitized project template (`05_PROJECT_TEMPLATE.json`), and machine-readable `MANIFEST.json`.
- **Local PDF SHA-256 Verifier & Metadata Privacy Auditor (`src/lib/pdfInspector.ts`, `src/components/PdfInspectorPanel.tsx`)**:
  - Mounted a standalone browser-local verifier inside the **Privacy & Releases** tab (with a 1-click **Verify PDF** / **Проверить PDF** shortcut in Pro mode) supporting drag/upload of any disk PDF or instant inspection of the last compiled PDF.
  - Computes real `SHA-256` checksums with live expected-hash comparison (`match` / `mismatch`), reads PDF metadata, `/Outlines` bookmark counts, portal upload cap fit badges (2/5/10 MB), embedded `APC1:` template presence, and flags metadata/local-path/PII leaks before public publication.
- **Automated E2E Smoke Script & CI Gate (`scripts/e2e-smoke.ts`, `npm run test:e2e`)**:
  - Added an end-to-end smoke script verifying SPA health, PWA Web App Manifest, SSRF protection on `/api/fetch-web-doc`, self-contained offline HTML export, and optional headless Chromium compilation, wired directly into `.github/workflows/ci.yml`.

### Changed
- **Refined Simple vs. Professional (`Простой` / `Профессиональный` · `Simple` / `Pro`) UI Mode (`src/lib/uiMode.ts`, `src/hooks/useUiMode.ts`)**:
  - Renamed Advanced mode to **Pro** (`Профессиональный`) and gated power controls (Compressed/Master toggle, Official/Public audience toggle, Dual Bundle, Multi-Volume Split, Release ZIP, Visual PII Redaction, Verify PDF shortcut, Offline HTML export, Dossier/Mirrors, manual compression sliders) so **Simple** mode stays clean and beginner-friendly with a 1-click switch to Pro mode.
- **Extracted App Hooks (`src/hooks/useUiMode.ts`, `src/hooks/useProjectHistory.ts`)**:
  - Extracted UI mode persistence and the 40-step zero-copy Undo/Redo stack out of `src/App.tsx` into dedicated reusable hooks.

## [6.0.0] - 2026-12-08

### Added
- **Optional Offline-Capable PWA Support (`vite-plugin-pwa`, `src/lib/pwaUtils.ts`, `src/hooks/usePWAInstall.ts`, `src/components/PWAInstallButton.tsx`, `src/components/OfflineIndicator.tsx`)**:
  - Added full Web App Manifest (`Appeal PDF Compiler` / `AppealPDF`, `display: standalone`), high-DPI SVG + PNG icons (`icon.svg`, `apple-touch-icon.png` 180×180, `pwa-192x192.png`, `pwa-512x512.png`, and padded safe-zone `pwa-maskable-512x512.png`), and Workbox precaching for all app chunks, `DejaVuSans.ttf` / `DejaVuSans-Bold.ttf` fonts, and `pdf.worker.min.mjs` while excluding `/api/*` routes from navigation fallback.
  - Mounted a bilingual in-app **Install App / Установить** button in `TopNav` (supports Chromium native `beforeinstallprompt`, guided iOS Safari "Share → Add to Home Screen" modal, and auto-suppresses when already installed or inside standalone offline `Appeal_Compiler_Local.html`), plus a non-intrusive offline status badge confirming cached local PDF compilation.

### Changed
- **Modular Architecture (`src/lib/pdf/*`, `src/components/section/*`)**:
  - Decomposed `src/lib/pdfEngine.ts` into focused sub-modules (`pdfFonts.ts`, `pdfBanners.ts`, `pdfRasterUtils.ts`, `pdfPlainText.ts`) while preserving 100% backwards-compatible exports.
  - Extracted `SectionDossierPanel.tsx` and `SectionMirrorsPanel.tsx` from `SectionCard.tsx` for cleaner UI maintenance.
- **Online Code-Splitting with 100% Standalone Offline HTML Parity**:
  - Lazy-loaded secondary views (`TemplatesStudio`, `MethodologyReader`, `PrivacyReleaseChecklist`, `HelpGuideView`) via `React.lazy` + bilingual `<Suspense>` and configured Vite 8 Rolldown vendor chunk splitting (`vendor-react`, `vendor-pdf-lib`, `vendor-pdfjs`, `vendor-mammoth`, `vendor-icons`) for faster initial loads and long-term browser caching.
  - Explicitly disabled chunk splitting (`codeSplitting: false`) inside `src/server/standaloneHtmlBuilder.ts` so `Appeal_Compiler_Local.html` remains a 100% self-contained single-file offline HTML bundle with zero external chunk or service-worker dependencies.

## [5.10.0] - 2026-12-08

### Added
- **Auto Multi-Volume PDF Dossier Splitter (`src/lib/pdfVolumeSplitter.ts`, `compileMultiVolumePackage`)**:
  - Automatically splits oversized or high-resolution dossiers into sequential PDF volumes (`Том 1 из N`, `Том 2 из N` / `Vol. 1 of N`, `Vol. 2 of N`) strictly fitting under the chosen portal limit (`≤ targetLimitKB`).
  - Uses a two-stage strategy: first groups consecutive sections semantically (keeping chapter dividers glued to their following document section and respecting `excluded` / `public_no_pii` audience filters), then falls back to exact `pdf-lib` binary-search page-range splitting whenever an individual section alone exceeds the byte cap.
  - Stamps every volume with Cyrillic-safe localized footers (`[ Том 1/3 · 1 / 5 ]` / `[ Vol. 1/3 · 1 / 5 ]`), embeds the invisible `APC1:` project template into Volume 1 (when enabled), computes per-volume `SHA-256` digests, and loads a ready-to-paste **Combined Multi-Volume SHA-256 Inventory** into Section 3 and the Portal Web-Form Helper.
  - Added **Split ≤ {limitKB} KB** (`data-testid="split-volumes-btn"`, highlighted automatically when a single-file build exceeds the portal cap), a **Volumes Ready** download panel (`Download All` + per-volume buttons), and `window.__APPEAL_COMPILER_API__.compileMultiVolume(targetLimitKB?)`.

## [5.9.0] - 2026-12-08

### Added
- **Portal Web-Form Plain Text Helper & Character Limit Counter (`src/lib/portalWebForm.ts`, `src/components/PortalWebFormHelper.tsx`, `extractSectionPlainText`)**:
  - Automatically extracts clean, unformatted plain text from any selected petition section (`.docx`, `.html`, `.pdf`, `.txt`, `.md`, inline text, or cached Google Docs / web sources), preserves table columns (`|`), bullet points, and external link URLs, and optionally appends the compiled SHA-256 exhibit inventory with duplicate-append protection.
  - Tracks live character and word counts against the selected portal's web-form limit (e.g., `55,000 chars` for the State Duma portal, `5,000 chars` for US Regulations.gov), renders a live budget bar (`ok` / `near_limit` / `over_limit`), allows direct inline trimming before copying, and provides a 1-click **Copy for Portal Form** button.
- **1-Click Dual-Audience Bundle Compilation (`Official + Public No PII`)**:
  - Added **Build Both: Official + Public (No PII)** (`data-testid="compile-dual-bundle-btn"`) in the right control rail so citizens can generate both the full agency PDF and the sanitized `_PUBLIC_NO_PII.pdf` (with signature sheets / PII sections redacted and metadata stripped) in a single pass.
  - Renders a compact **Dual PDF Bundle Ready** download panel with sizes, page counts, and 1-click download actions (**Official**, **Public (No PII)**, and **Download Both**), and exposes `window.__APPEAL_COMPILER_API__.compileDualBundle()`.

## [5.8.0] - 2026-12-08

### Added
- **Rich Clipboard Paste from Google Docs / Word / LibreOffice (`src/lib/clipboardHtml.ts`, `src/components/ClipboardPasteModal.tsx`)**:
  - Added `+ Paste (Docs/Word)` in the pinned dock and per-section `Paste` buttons so users can paste formatted documents directly via `Ctrl+C → Paste` into crisp vector `.html` sources (preserving headings, tables, bold, colors, and clickable links, while unwrapping Google Docs `docs-internal-guid` wrappers and stripping unsafe scripts/handlers).
  - Works seamlessly even inside standalone offline `Appeal_Compiler_Local.html` (`file://`), automatically opening an accessible `Ctrl+V` capture dialog when browser async clipboard permissions are unavailable — bypassing CORS without downloading intermediate files.
- **Simple vs. Advanced UI Mode (`src/lib/uiMode.ts`)**:
  - Added a segmented **Simple | Advanced** mode switcher in the workspace toolbar (persisted in `localStorage` and exposed via `window.__APPEAL_COMPILER_API__.setUiMode('simple' | 'advanced')` and `getState().uiMode`).
  - Simple mode streamlines the UI to core citizen actions (folder/file/paste/text ingestion, PII & exclude switches, 1-bit B&W scan suggestions, portal preset + smart KB/MB limit, Public No-PII build, Pre-Flight Check, Page Zoom Lightbox, SHA-256 inventory), while Advanced mode exposes web URLs, chapter dividers, orientation/90° rotation, manual compression sliders, Dossier/Mirrors, disk base paths, Size Budget Breakdown, and custom CORS proxy settings.
- **Optional Custom CORS Proxy URL & 1-Click Direct Download Fallback (`src/lib/webDocUtils.ts`, `server.ts`)**:
  - Added `settings.webDocProxyUrl` (Advanced right rail, default empty = 100% browser-local, persisted in local `appeal-project.json`, strictly stripped from Public No-PII PDFs) supporting both a local Appeal PDF Compiler server (`http://127.0.0.1:3000/api/fetch-web-doc`, now returning strictly local-origin CORS headers for `file://` and loopback origins) and personal HTTPS Cloudflare Workers (`?url=`).
  - Added a direct clickable **Download directly (PDF / HTML)** link plus a 1-click **Paste from clipboard** button directly inside any `web_doc` CORS error banner.
- **Cloud Drive Sync & UI Mode Documentation**:
  - Updated bilingual Help Guide (`HelpGuideView.tsx`), `AI_AGENT_GUIDE.md`, `README.md`, `README.ru.md`, `ARCHITECTURE.md`, `AGENTS.md`, and `public/llms.txt` to document mounting **Google Drive / Yandex.Disk** desktop synced folders for zero-CORS local file access alongside the Simple vs. Advanced UI feature table.

## [5.7.0] - 2026-12-08

### Added
- **Smart Free-Form KB/MB Portal Limit Input (`src/lib/limitInput.ts`)**:
  - Switched the manual portal limit input (`#target-limit-kb`) to a free-form `type="text" inputMode="decimal"` field with local draft editing so users can clear the field or type digits freely (e.g. `3` → `3500`) without mid-keystroke clamping, and eliminates accidental mouse-wheel changes.
  - Supports both KB and MB units in Russian and English (`3500`, `4 850 кб`, `3.5 мб`, `2,5 MB`), updates live once valid (`≥ 150 KB`), shows a live `≈ X.XX MB` / `МБ` conversion hint and inline floor/ceiling guidance (`150 KB–102,400 KB`), commits/clamps cleanly on `blur`, `Enter`, or `Compile`, and reverts on `Escape`.
- **Pre-Flight Portal Readiness Check (`src/lib/preflightCheck.ts`)**:
  - Added a live Pre-Flight Readiness panel at the top of the right rail surfacing blockers (`missing_files`, `web_doc_errors`, `over_limit`), warnings (`empty_sections`, `stale_build`), and info (`not_compiled`, `public_no_pii_unmarked`) — automatically ignoring excluded sections and PII-redacted sections in Public mode — with 1-click **Jump** buttons that expand collapsed cards and clear active filters to reveal the offending section.
  - Exposed live `preflight` readiness diagnostics in `window.__APPEAL_COMPILER_API__.getState().preflight`.
- **Full-Screen Page Preview Lightbox (`src/components/PagePreviewLightbox.tsx`)**:
  - Clicking any rasterized page preview (or the explicit **Zoom** button) in Section 3 opens a full-screen inspection lightbox with `Fit / 100% / 150%` zoom cycling, `← / →` page navigation, and `Esc` close to verify compressed stamps and wet-ink signatures without downloading the PDF.

### Changed
- **Modularized Right Control Rail (`src/components/CompileControlRail.tsx`)**:
  - Extracted the ~840-line compile action dock, portal budget settings, size breakdown bar, pre-flight panel, and privacy advisory out of `CompilerWorkspace.tsx` into a dedicated `CompileControlRail.tsx` component while preserving 100% of `data-testid` contracts and layout geometry.

## [5.6.0] - 2026-12-08

### Added
- **Zero-Copy Undo / Redo History Engine (`src/lib/historyStack.ts`)**:
  - Added a 40-step in-memory undo/redo stack covering all structural edits (section/source deletions, reorders, moves, merges, extracts, appendix sorting, exclude & PII toggles, optimizations, clear-all, and section creation) while preserving live `File`, `FileSystemFileHandle`, and `SourceCache` references so local files never detach.
  - Added compact **Undo / Redo** buttons (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`) with action-label tooltips in the project toolbar; keyboard shortcuts automatically yield to native text undo when focused inside `<input>` / `<textarea>` controls.
  - Extended `window.__APPEAL_COMPILER_API__` with `undo()`, `redo()`, and `getState().history` (`canUndo`, `canRedo`, `undoDepth`, `redoDepth`).
- **Instant Section Search, Quick Status Filters & Collapsible Section Cards (`src/lib/sectionFilter.ts`)**:
  - Added a compact search & filter bar directly above the package list supporting multi-token search across section titles, subtitles, dossier notes, cloud links, filenames, resolved OS disk paths, URLs, and inline text, paired with instant status filter buttons (`All`, `Missing`, `PII`, `Excluded`) showing live counts.
  - Added a per-card collapse/expand chevron on every document section card plus a toolbar **Collapse all / Expand all** button; clicking any section in `SectionNavDrawer` automatically expands the card (and resets active filters if the target section was filtered out).

### Fixed
- **Relink & Notice Banner Narrow-Column Text Squishing**:
  - Fixed a CSS Flexbox wrapping defect on `missing-relink-banner`, `folder-write-permission-banner`, `folder-autosave-notice-banner`, `pending-folder-files-banner`, and `merge-undo-banner` where `min-w-0 flex-1` alongside wide action buttons crushed the banner explanation text into a narrow left column (~60 px) and allowed buttons to overlap text on 3-pane desktop layouts. Switching text blocks to `min-w-[min(100%,280px)] flex-1 basis-[280px]` ensures readable text width and clean automatic button wrapping onto a second row at any viewport width.

## [5.5.0] - 2026-12-07

### Added
- **1-Click Public Build Mode without PII (`buildAudience: 'public_no_pii'`)**:
  - Added a 2-mode Build Audience switch (**Official** vs **Public (No PII)**) in the compile action dock so citizens can safely share petitions and exhibits with supporter groups, chats, journalists, or open-source repositories without exposing personal data (signature sheets, phone numbers, home addresses — FZ-152 / GDPR).
  - Signature sheet sections are auto-detected as PII (`isSectionAutoDetectedPii`), and every section card includes a manual **`PII` / `ПДн`** shield toggle (`containsPii?: boolean`) with amber redacted styling in both `SectionCard` and `SectionNavDrawer` when Public mode is active.
  - Public builds automatically append `_PUBLIC_NO_PII` to the output PDF filename, optionally insert a crisp 1-page vector redaction notice (`insertPiiPlaceholders?: boolean`) per redacted section, omit private cloud mirror URLs of redacted sections from the SHA-256 inventory, and sanitize embedded `APC1:` PDF metadata (`sanitizeProjectTemplateForPublicPdf`) so PII filenames and local disk paths never leak.
  - Extended `window.__APPEAL_COMPILER_API__` (`setSectionContainsPii`, `piiCounts`, `hiddenByPublicMode`, `compilation.buildAudience`) and the local `stdio` MCP server (`build_project_json`, `audit_project_privacy`).
  - Documented the supporters-review privacy workflow in both Russian and English across Methodology Ch. 03, Help Guide, Privacy Checklist, `README.md`, `README.ru.md`, `AI_AGENT_GUIDE.md`, and `public/llms.txt`.
- **Full Source File Paths with 1-Click Copy & Optional Disk Base Path**:
  - Every `file` and `missing_file` item in `SectionCard` now displays its full source path (tagged `Abs.` / `Folder` / `Rel.`) with a 1-click copy button.
  - Added an optional **Base disk folder path** setting (`settings.projectBaseDir`, e.g. `D:\Appeals\2026` or `/Users/name/Appeals`) that cleanly joins with `relativePath` using native OS separators without duplicating the project folder name — persisted in local `appeal-project.json` while strictly stripped from Public PDFs.

### Fixed
- **Target Compression Ceiling When Raising Portal Limit (2 MB → 5 MB / 10 MB)**:
  - Previously, after an adaptive 2 MB auto-fit squeezed `resPx` / `jpegQual` down (e.g. `800 px / 0.24`), raising the portal limit to 5 MB (`4850 KB`) or 10 MB left the sliders stuck at low values, causing the compiled PDF to stay compressed around ~1.85 MB instead of using the larger 5 MB visual quality budget.
  - Added `getAutoFitCeilingForLimitKB(limitKB)` (`≤2500 KB → 1650 px / 0.72`, `≤6000 KB → 2050 px / 0.85`, `>6000 KB → 2400 px / 0.90`). When `Auto-fit` is enabled, changing the portal preset or custom KB limit immediately lifts `resPx` / `jpegQual` to the new ceiling, and compilation starts Pass 1 from that ceiling so 5 MB / 10 MB builds achieve full visual sharpness while strictly honoring manual sliders when `Auto-fit` is disabled.
- **Vite 8 Dev Server Compatibility**: Replaced deprecated `__dirname` in `vite.config.ts` with `fileURLToPath(import.meta.url)` and attached Vite HMR middleware cleanly to a shared `http.createServer(app)` instance in `server.ts`.

## [5.4.0] - 2026-12-07

### Added
- **Open Community International Portal Presets Catalog (`src/data/portalPresets.json`, `src/lib/portalPresets.ts`)**: Data-driven regional portal presets grouped via `<optgroup>` (`RU`, `EU`, `US`, `UK`, `KZ`, `GLOBAL`) including State Duma (2 MB / 55,000 chars), EU Parliament PETI (5 MB), US Regulations.gov (10 MB) & FOIA (5 MB), UK Parliament (5 MB), KZ eOtinish (10 MB), and Custom — preserving 100% backwards compatibility with all existing preset IDs (`1945`, `2035`, `4850`, `9700`, `custom`).
- **Size Budget Breakdown Bar & 1-Click Optimization Hints (`src/lib/sizeBudget.ts`)**: Post-compilation stacked bar chart in the right rail displaying per-section KB shares, clickable jump-to-section legend, and actionable 1-click optimization buttons (`enable_bw_1bit` / `enable_smart_images`) for heavy sections.
- **Document Scan & Blue Stamp Heuristic (`src/lib/scanHeuristic.ts`)**: Pure pixel-level classifier wired into image and scanned-PDF probing that detects high-white paper scans and blue rubber stamps/wet-ink signatures and surfaces a 1-click `1-bit B&W` suggestion badge on source rows without overriding manual choices.
- **Anti-Brushoff Methodology & Second-Wave Rebuttal Matrix (`src/lib/rebuttalTemplateBuilder.ts`, `templates/rebuttal_brushoff_matrix.html`, `templates/en/rebuttal_brushoff_matrix.html`)**: Added Section 5 ("Anti-Brushoff Protocol & Second-Wave Escalation") to both Russian and English routing methodology guides, plus a 3rd interactive tab in Templates Studio generating printable A4 Landscape 4-column claim-vs-fact rebuttal matrices with closed `Q1–QN` questions.
- **Local `stdio`-Only MCP Server (`npm run mcp`, `src/mcp/appealMcpServer.ts`, `src/mcp/mcpHandlers.ts`)**: Zero-dependency JSON-RPC 2.0 MCP server (`2024-11-05`, supporting both `Content-Length:` and NDJSON framing) strictly over `stdin`/`stdout` with zero open TCP ports and no mutating HTTP API, exposing 7 tools (`list_portal_presets`, `recommend_compression_strategy`, `inspect_project_folder`, `build_project_json`, `audit_project_privacy`, `generate_rebuttal_matrix_html`, `generate_signature_sheets_html`) and 3 resources (`appeal://guide/ai-agent`, `appeal://catalog/portal-presets`, `appeal://docs/llms-txt`).

### Changed
- **Signature Sheet Printer-Friendly White Headers & Configurable Signing Date**: Switched Signature Sheet & Summary Registry table headers (`table.sig-table th`) and header/footer boxes to crisp black text on pure white background (zero toner waste and cleaner 1-bit B&W scanning), and added configurable **Day (optional) / Month / Year** controls in both Templates Studio and standalone `universal_signature_sheets.html` (RU & EN) so organizers can pre-fill Month+Year (`__.12.2026` / `2026-12-__`) while signatories handwrite the day.
- **Repository Hygiene & GitHub Metadata**: Removed unused chat attachments from `public/assets/aistudio/`, added `public/assets/aistudio/` to `.gitignore`, and linked official GitHub repository metadata (`https://github.com/LebedevIV/appeal-pdf-compiler`).

## [5.3.0] - 2026-12-07

### Added
- **Per-Section & Per-Source Exclude Switches with Gray Visual Shading**: Every section card, chapter divider, and individual exhibit/source item now includes an instant toggle to exclude it from compilation without deleting files. Excluded cards, item rows, and sidebar navigation blocks are shaded distinctly gray (`.excluded-surface` / `.excluded-row-surface`) in both Light and Dark themes, persisted in `appeal-project.json` (v6) and embedded PDF `APC1:` templates, and skipped by compilation & privacy scans.
- **Browser AI-Agent Automation API (`window.__APPEAL_COMPILER_API__`)**: Added a typed, 100% browser-local programmatic API (`src/lib/agentApi.ts`, unit-tested in `src/lib/agentApi.test.ts`) allowing external browser agents to inspect capabilities (`getManifest`), read state (`getState`), switch locale/views, add/update/exclude/reorder sections, import/export `appeal-project.json`, compile PDFs, and trigger downloads (works both online and inside standalone offline `Appeal_Compiler_Local.html`).
- **AI-Agent Handbook & `llms.txt` Discovery Index**: Added `AI_AGENT_GUIDE.md` and `public/llms.txt` (`/llms.txt`) explaining the material-by-material compression matrix (1-bit B&W Flate, Smart Compress, Vector, Hybrid, Adaptive Auto-Fit), universal worldwide civic methodology, declarative JSON workflow, and `window.__APPEAL_COMPILER_API__` reference.
- **Expanded Bilingual Help & GitHub Documentation**: Updated `HelpGuideView`, `README.md`, `README.ru.md`, `ARCHITECTURE.md`, and `AGENTS.md` to highlight high-efficiency image/scan compression for packing maximum legible illustrations and signature sheets into strict 2–10 MB portal limits worldwide.

### Changed
- **MIT License Migration**: Relicensed the entire repository to the permissive **MIT License (`SPDX-License-Identifier: MIT`)** while preserving dual authorship (`Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini`) across `LICENSE`, `package.json`, `scripts/verify-license-headers.ts`, and all 68 tracked repository files.

## [5.2.0] - 2026-12-06

### Added
- **Smart Compress (`smart_images`)**: Keeps PDF vector text, tables, and captions untouched while recompressing only embedded raster photos (`src/lib/pdfSmartImageRecompress.ts`), with automatic PDF layer diagnostics (`pure_vector`, `mixed_text_and_images`, `scanned_image`).
- **1-bit B&W Scan Compression (`flate_1bit`)**: Lossless 1-bit bi-level `/FlateDecode` image streams with adaptive local thresholding tuned to preserve faint blue stamps and handwritten signatures (`src/lib/bw1BitEncoder.ts`), available for both local files and fetched web PDFs.
- **Adaptive Auto-Fit**: Two-phase narrowing resolution + JPEG quality search with hard floor down to `600 px` / `0.15` to cross tight portal upload limits (e.g. 1945 KB / 2 MB) without stalling.
- **Compact Vector HTML Export for Google Docs**: Third export option (`Compact vector HTML`) alongside PDF and plain text, rendering Google Docs tables and headings into crisp vector PDFs.
- **Multi-Level PDF Outlines (Bookmarks), Internal Document Headings & Clickable Chapter TOC**: Every compiled PDF automatically embeds an ISO 32000 UTF-16BE `/Outlines` navigation tree (`Chapters` → `Sections` → `Files` & internal `H1–H3` headings propagated from Google Docs PDF Named Destinations, local PDFs, Word `.docx` via `mammoth` vector HTML rendering, HTML, and Markdown) with exact `/XYZ` vertical scroll positions, auto-expanded Main Appeal level-1 headings, deduplication, `/PageMode /UseOutlines`, privacy-safe `/Title` & `/Lang` metadata, and clickable internal `/GoTo` links on chapter divider TOC rows (`src/lib/pdfOutlines.ts`).
- **Project Schema v6 (JSON & Embedded PDF `APC1:`)**: Persists `smart_images`, `bwScan`, `modeUserModified`, `bwScanUserModified`, `detectedOrientation`, `pdfDiagnostics`, `webExportFormat: 'html'`, `webResolvedKind`, `pageOrientation`, `rotation`, `compileMode`, `autoFit`, `locale`, and extended `resPx`/`jpegQual` ranges (`600 px` / `0.15`) while preserving full backwards compatibility with `v1`–`v5` JSON files and legacy PDFs.
- **Unified Compile Action Dock**: Consolidated compilation into a 2-mode switch (`Compress ≤ limit` with optional `Auto-fit to limit` checkbox vs `Uncompressed (Master)`) + single `Compile PDF` (`Ctrl+Enter`) button + equal `Download PDF` and `Open PDF` output actions (now supporting browser preview and `_MASTER` download for uncompressed Master builds too).
- **Per-Source Orientation & Clockwise Rotation (`0° / 90° / 180° / 270°`)**: Every file, web source, and text block can independently override its section's A4 orientation (`Inherit`, `Auto`, `Portrait`, `Landscape`) and rotate clockwise in 90° steps while keeping vector text searchable and banners/page numbers upright.
- **Page-1 Dossier Header Frame (`bannerNote`)**: Any section can enable a compact vector dossier framing box printed at the top of page 1 (with bold navy header line, left accent bar, and exact height-measured shift-down so opening headers are never overlapped), featuring 1-click auto-fill (`buildDossierHeaderFromSections`) that adapts to the selected portal preset, detected signature sheet pages, and appendix range, plus JSON/PDF `v6` persistence and FZ-152 privacy scanning.
- **Two-Tier Interactive Signature Sheets & Summary Registry (`universal_signature_sheets.html`) + 55,000-Character Portal Limit Guide**: Replaced legacy signature templates with standalone offline Arial HTML builders (`templates/universal_signature_sheets.html` & `templates/en/universal_signature_sheets.html`) featuring inline `contenteditable` fields, handwritten blank-form mode, adaptive single-page A4 row sizing (`10/12/14/15` sheet rows, `10/15/20` registry rows), selective printing (Sheet Only / Registry Only / Both), upgraded Templates Studio controls, and updated README / Methodology / Help / preset notes covering the two-tier signature methodology and the State Duma's 55,000-character web-form text limit.

### Fixed
- **Relink Protection**: Async PDF probing after folder or JSON reload no longer overwrites user-chosen `mode` or `bwScan` settings (including explicit modes recovered from legacy `v1`–`v5` project files).
- **Complete English (`EN`) Parity**: Localized all new and supporting strings across `HelpGuideView`, `SectionCard`, `compilerLogic`, `pdfEngine`, `pdfTemplateCodec`, `webDocUtils`, and `/api/fetch-web-doc` / `/api/export-standalone-html` server error responses.
- **HTML/DOCX Inline Formatting (`<strong>`/`<b>`, Colors, Links), Table `colspan` & Word Wrapping**: Inline bold (`DejaVuSans-Bold`), CSS/inline text colors, and clickable `<a href>` links are now preserved across paragraphs, callout boxes (`.summary-box`), list items, footnotes, and mixed-bold `<td>` cells. Merged cells (`colspan`, e.g. `.section-row` subheaders) render across their full span; minimum-word column balancing and delimiter-aware anti-orphan wrapping eliminate single-letter breaks; and distinct per-link PDF URI annotations prevent plain text or sibling links from merging.

## [5.1.0] - 2026-12-04

### Added
- **Full Bilingual Support (`EN` / `RU`)**:
  - Top-bar `RU / EN` language switcher with `?lang=en|ru` URL override, `localStorage` persistence, and automatic browser locale detection (`src/i18n/`).
  - Universal English methodology guide (`methodology/en/01..04*.md`) and standalone printable English HTML templates (`templates/en/`).
  - English portal presets, English demo package, English SHA-256 exhibit inventory, English filename formatting, and English `Appendix` / `Annex` / `Exhibit` & `Signature Sheet` auto-grouping/ordering.
- **GNU GPLv3 or later (`GPL-3.0-or-later`) Licensing**:
  - Full `LICENSE` text and per-file `SPDX-License-Identifier: GPL-3.0-or-later` headers attributed to `Lebedev Igor Viktorovich + Gemini`.
  - Automated `npm run verify:headers` verification script (`scripts/verify-license-headers.ts`) and GitHub Actions CI workflow (`.github/workflows/ci.yml`).
- **AI-Agent-Ready Open-Source Documentation**:
  - Linux Foundation / Agentic AI Foundation (AAIF) standard `AGENTS.md`.
  - Technical `ARCHITECTURE.md`, bilingual `README.md` / `README.ru.md`, `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md`.

### Changed
- Unified `npm run check` verification gate running `lint`, `test`, `verify:headers`, and `build`.
- Upgraded standalone offline HTML builder (`Appeal_Compiler_Local.html`) with bilingual metadata and SPDX GPL-3.0-or-later header.

## [5.0.0] - 2026-11-30

### Added
- **Vector HTML Table Renderer & Per-Section Orientation Control**:
  - Native CSS `@page` orientation detection (`src/lib/htmlPdfLayout.ts`) and vector PDF rendering for HTML headings, callouts, lists, and multi-column `<table>` layouts with repeating headers and clickable links.
  - Per-section A4 orientation selector (`Auto`, `Portrait`, `Landscape`) preserving source aspect ratios by default.
- **Backwards-Compatible Project Recovery (JSON & PDF)**:
  - Full backwards-compatible migration for legacy `v1`–`v5` JSON files (`mergeImportedProjectConfig`).
  - Legacy compiled-PDF structure recovery via PDF Outlines (bookmarks) and `/URI` cloud mirror links (`extractLegacyStructureFromPdf`).
  - Human-readable timestamps appended to manually saved project JSON filenames (`YYYY-MM-DD_HH-MM-SS`).
- **Project Folder Editor Mode & Smart Auto-Ordering**:
  - Automatic detection and loading of newest `appeal-project.json` in opened folders, debounced folder auto-save via Chromium File System Access API, and unreferenced-file discovery banner.
  - Ordinal insertion of numbered (`1, 2, 2.1, 10`) and lettered (`А–Я` incl. `Ё`, `A–Z`) appendices.
  - Automatic `top_banner` + `printTitleInBanner` defaults for signature sheets.
  - Resizable left section navigation drawer, active section border highlight, pinned Add-Section dock, lockable auto-derived project title, and dedicated `Help` tab.
