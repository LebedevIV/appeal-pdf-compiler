<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Changelog

All notable changes to **Appeal PDF Compiler** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
