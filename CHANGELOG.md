<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Changelog

All notable changes to **Appeal PDF Compiler** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
