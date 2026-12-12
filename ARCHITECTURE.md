<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Architecture Overview — Appeal PDF Compiler

This document describes the technical architecture, data flows, key modules, and security boundaries of **Appeal PDF Compiler**.

## 1. High-Level Design Principles

1. **Local-First Browser Execution**: All PDF assembly, image/scan compression, DOCX/HTML/TXT vector typesetting, SHA-256 hashing, and privacy scanning execute entirely inside the user's browser.
2. **Two-Layer Evidence Architecture**:
   - **Layer 1 (Portal-Ready PDF)**: Vector text, vector HTML tables, selectable fonts (`DejaVu Sans`), clickable cloud mirror annotations, and iteratively compressed scans sized strictly below portal upload caps (e.g., 1,945 KB for 2 MB portals, 4,850 KB for 5 MB portals).
   - **Layer 2 (Uncompressed Master + Cloud Mirrors + SHA-256)**: Full-resolution master PDF + immutable SHA-256 inventory embedded directly in the petition and release notes.
3. **Pure-Core / Thin-Shell Separation**: Deterministic business logic lives in framework-free modules (`src/lib/*`, `src/i18n/locale.ts`) tested with `node:test`, while React components (`src/components/*`, `src/App.tsx`) handle interaction and state orchestration.
4. **Universal Bilingual Support (`EN` / `RU`)**: Every UI screen, template, methodology guide, SHA-256 inventory, auto-grouping rule, and privacy check works natively in both English and Russian.

## 2. System Component Diagram

```text
+------------------------------------------------------------------------------+
|                           Browser (100% Local Core)                          |
|                                                                              |
|  +-----------------------+    +-------------------------------------------+  |
|  |   LocaleContext       |--->|  React Workstation (App.tsx)              |  |
|  |   (?lang / storage /  |    |  - TopNav (RU/EN, Theme, PWAInstallButton)|  |
|  |    navigator -> EN)   |    |  - CompilerWorkspace (3-pane split)       |  |
|  +-----------------------+    |    * SectionNavDrawer (resizable + DnD)   |  |
|                               |    * Pinned Dropzone + SectionCard        |  |
|                               |      (SectionDossierPanel, MirrorsPanel)  |  |
|                               |    * CompileControlRail (Pre-Flight,      |  |
|                               |      Smart KB/MB Limit, Size Budget, PII) |  |
|                               |    * PagePreviewLightbox (Full-screen zoom)| |
|                               |    * RedactionModal (Visual PII burn-in)    |  |
|                               |    * ClipboardPasteModal (Rich HTML paste)  |  |
|                               |    * PortalWebFormHelper (Char cap + SHA)   |  |
|                               |    * OfflineIndicator (PWA offline badge)   |  |
|                               |  - Lazy Views (React.lazy + Suspense):      |  |
|                               |    TemplatesStudio, MethodologyReader,      |  |
|                               |    PrivacyReleaseChecklist (+PdfInspector), |  |
|                               |    HelpGuideView                            |  |
|                               +---------------------+---------------------+  |
|                                                     |                        |
|  +--------------------------------------------------+---------------------+  |
|  | Pure Domain & Codec Layer (Node.js + Browser, unit-tested)             |  |
|  |  - compilerLogic.ts      (grouping, ordinal sort, JSON v1-v6, SHA-256) |  |
|  |  - pdfRedaction.ts       (normalized [0..1] PII masks & bleed mapping) |  |
|  |  - releaseZipBuilder.ts  (1-click offline JSZip release packager)      |  |
|  |  - pdfInspector.ts       (SHA-256 verifier, APC1 & FЗ-152 meta audit)  |  |
|  |  - clipboardHtml.ts      (Google Docs/Word HTML sanitizer & wrapper)   |  |
|  |  - portalWebForm.ts      (HTML->plain text, char-cap, dual filenames)  |  |
|  |  - pdfVolumeSplitter.ts  (multi-volume planner & combined SHA-256)     |  |
|  |  - pwaUtils.ts           (PWA runtime, standalone HTML & iOS guards)   |  |
|  |  - uiMode.ts             (Simple vs Pro UI mode feature flags)         |  |
|  |  - historyStack.ts       (zero-copy 40-step structural undo/redo)      |  |
|  |  - sectionFilter.ts      (instant multi-token search + status filters) |  |
|  |  - limitInput.ts         (free-form KB/MB portal limit parser/clamp)   |  |
|  |  - preflightCheck.ts     (portal readiness blockers/warnings report)   |  |
|  |  - portalPresets.ts      (community RU/EU/US/UK/KZ JSON preset loader) |  |
|  |  - sizeBudget.ts         (per-section KB shares + 1-click hints)       |  |
|  |  - scanHeuristic.ts      (paper scan & blue ink stamp classifier)      |  |
|  |  - rebuttalTemplateBuilder.ts (Second-Wave Rebuttal Matrix HTML)       |  |
|  |  - agentApi.ts           (window.__APPEAL_COMPILER_API__ + live JSON)  |  |
|  |  - webMcpBridge.ts       (progressive WebMCP navigator.modelContext)   |  |
|  |  - bw1BitEncoder.ts      (1-bit Flate adaptive B&W scan encoder)       |  |
|  |  - htmlPdfLayout.ts      (@page orientation + HTML block/table parser) |  |
|  |  - pdfOutlines.ts        (ISO 32000 multi-level /Outlines bookmarks)   |  |
|  |  - pdfTemplateCodec.ts   (APC1: Info dict codec + legacy PDF recovery) |  |
|  |  - webDocUtils.ts        (GDocs URL norm, custom proxy + SSRF guards)  |  |
|  +--------------------------------------------------+---------------------+  |
|                                                     |                        |
|  +--------------------------------------------------+---------------------+  |
|  | Browser Engine & Persistence Layer                                     |  |
|  |  - pdfEngine.ts + src/lib/pdf/ (pdfFonts, pdfBanners, pdfRasterUtils,  |  |
|  |    pdfPlainText — pdf-lib + fontkit + pdfjs-dist + mammoth)            |  |
|  |  - pdfSmartImageRecompress.ts (vector-preserving photo recompression)  |  |
|  |  - handleVault.ts        (IndexedDB FileSystemHandle vault + autosave) |  |
|  |  - VitePWA Workbox SW    (offline precache; disabled in offline HTML)  |  |
|  +------------------------------------------------------------------------+  |
+------------------------------------+-----------------------------------------+
                                     | Optional HTTP (online mode only)
                                     v
+------------------------------------------------------------------------------+
|                        Express Server (server.ts)                            |
|  - POST /api/fetch-web-doc         (SSRF-hardened public URL / GDocs proxy)  |
|  - GET  /api/export-standalone-html (builds self-contained offline HTML)     |
|  - Vite dev middleware (dev) / static dist/ + public/ (production)           |
|  - NO mutating HTTP control endpoints                                        |
+------------------------------------------------------------------------------+

+------------------------------------------------------------------------------+
|             Optional Local stdio MCP Server (npm run mcp)                    |
|  - src/mcp/appealMcpServer.ts + src/mcp/mcpHandlers.ts (JSON-RPC 2.0)        |
|  - Strictly stdin/stdout (zero open network ports); 9 tools + 3 resources    |
+------------------------------------------------------------------------------+
```

## 3. Core Data Flows

### 3.1 File, Folder & Project Ingestion
1. **Drag-and-Drop / Picker / Folder Open**:
   - Chromium browsers use `window.showDirectoryPicker` / `showOpenFilePicker` and store handles in IndexedDB (`handleVault.ts`) for 1-click session restoration and direct folder auto-save (`appeal-project.json`).
   - Firefox, Safari, `file://`, and iframe sandboxes gracefully degrade to `<input webkitdirectory>` with clear read-only notices and manual timestamped JSON export (`<Title>_project_YYYY-MM-DD_HH-MM-SS.json`).
2. **Smart Auto-Structuring (`compilerLogic.ts`)**:
   - Subfolders matching `Приложение*` / `Appendix*` / `Annex*` / `Exhibit*` collapse into composite sections.
   - Signature sheet files/folders (`Подписной лист*`, `Signature Sheet*`) auto-group into a composite section with `printTitleInBanner: true` and `headerMode: 'top_banner'`.
   - Appendices with numbers (`1, 2, 2.1, 10`) or letters (`А–Я` including `Ё`, or `A–Z`) are automatically inserted into their exact ordinal slot via `insertSectionsWithAppendixOrder`.
3. **Project Auto-Title**:
   - Unless locked by the user's check button (`isProjectTitleLocked`), `projectTitle` automatically mirrors the first substantive text/document section.

### 3.2 Backwards-Compatible Project Recovery (JSON & PDF)
- **JSON Import (`mergeImportedProjectConfig`)**: Accepts current v5+ configs (`format: 'appeal-pdf-compiler-project'`), legacy v2–v4 objects, wrapped `{ project: ... }` payloads, raw v1 arrays, UTF-8 BOMs, percentage JPEG quality values, and aliased field names. Missing fields receive safe defaults; folder-auto-discovery compares Unix timestamps (`savedAtUnix`) to pick the newest snapshot.
- **PDF Import (`pdfTemplateCodec.ts`)**:
  1. First attempts lossless extraction of invisible `APC1:` compressed JSON embedded in PDF `Info` metadata (`extractProjectTemplateFromPdf`).
  2. If absent (legacy compiled PDFs), `extractLegacyStructureFromPdf` walks PDF Outlines (bookmarks) and `/URI` link annotations across pages to reconstruct sections, page ranges, and cloud mirrors, then automatically binds the opened PDF into the recovered slots.

### 3.3 Vector PDF Compilation Pipeline (`pdfEngine.ts`)
1. **Disk Refresh**: Re-reads local files from `FileSystemFileHandle` when available so external edits in Word/LibreOffice are picked up automatically.
2. **Orientation Detection & Override**:
   - `probeSourceOrientation` inspects PDF MediaBox/CropBox + rotation, image pixel dimensions, and HTML CSS `@page` rules or wide table heuristics (`htmlPdfLayout.ts`).
   - Each section defaults to `pageOrientation: 'auto'` (preserving native portrait/landscape) and can be overridden to `portrait` or `landscape` A4.
3. **Rendering & Compression Modes**:
   - **Exclude Filtering**: Sections or individual sources with `excluded: true` are skipped during compilation (and shaded gray in the UI cards and sidebar navigation) while remaining preserved in `appeal-project.json`.
   - **HTML files**: Parsed into structured headings, paragraphs, callouts, lists, and `<table>` grids (`htmlPdfLayout.ts`) and drawn natively as crisp vector PDF tables with repeating headers, inline bold/colors, and clickable links.
   - **DOCX / TXT / MD / Inline Text**: Typeset into vector A4 pages with embedded `DejaVu Sans` / `DejaVu Sans Bold` (full Latin + Cyrillic coverage).
   - **PDF sources**: Copied losslessly (`vector`), selectively image-recompressed while preserving vector text (`smart_images` via `pdfSmartImageRecompress.ts`), hybrid page-1 vector + compressed remaining pages (`hybrid_p1_vector`), 1-bit bi-level `/FlateDecode` monochrome scans (`bw1BitEncoder.ts` preserving blue stamps/signatures), or rasterized JPEG (`compress_all`) via `pdfjs-dist` + HTML5 Canvas.
   - **Chapter Dividers & Multi-Level Outlines**: Single-page vector A4 cover sheets with clickable internal `/GoTo` TOC rows and ISO 32000 UTF-16BE `/Outlines` bookmarks (`pdfOutlines.ts`).
   - **Cloud Mirror Banners & Page-1 Dossier Frame**: Page-1 top/bottom vector banners (shifting underlying content so nothing overlaps), framed legal dossier notes (`bannerNote`), or dedicated cover pages with clickable `/URI` PDF annotations.
4. **Adaptive Auto-Fit (`calculateAutoTuneStep`)**: Two-phase narrowing search over pixel width and JPEG quality (down to `600 px` / `0.15`) to fit strictly beneath `targetLimitKB` while maximizing visual quality.
5. **Cryptographic Digest**: Computes `SHA-256` via Web Crypto API (`crypto.subtle.digest`) and formats the localized attachment inventory (`buildSummaryText`).
6. **AI-Native Local-First Reference Standard (Decoupled Browser AI Layer vs. Portless `stdio` MCP)**:
   - **Browser-Native AI Layer (works identically on `:3000`, installed PWA, and single-file offline `Appeal_Compiler_Local.html` with zero Node.js)**: exposes (a) a JSON-LD `SoftwareApplication` passport (with keywords & featureList) + `<link rel="alternate" href="/llms.txt">`, (b) a privacy-safe live DOM JSON summary (`<script id="appeal-agent-live-state" type="application/json">`, updated via `.textContent` and strictly omitting petition text, signatory PII, PII notes, OS disk paths, and proxy URLs), (c) a progressive **WebMCP** (`navigator.modelContext`) bridge registering **18 structured tools** when supported (`src/lib/webMcpBridge.ts`), and (d) the typed same-origin JS API (`src/lib/agentApi.ts` `v1.5.0`, 37 methods: compile, Dual Bundle, Multi-Volume, `setSourceOutlineTitle`, `setSourceRedactions`, `exportRedactedSourcePdf`, `exportReleaseZip`, `inspectCurrentPdf`, `fillSignatureSheet`, `clearSignatureSheetRows`, `generateRebuttalMatrix`, `getPortalWebFormText`).
   - **Independent Portless Desktop `stdio` MCP (`npm run mcp`)**: runs strictly as a child process over `stdin`/`stdout` (9 tools + 3 resources, zero open TCP/HTTP ports, completely independent of port `3000`), paired with the 5 progressive-disclosure **`.agents/skills/`** (`agentskills.io`) playbooks. Running `server.ts` on port `3000` intentionally never launches MCP or mutating HTTP control endpoints.

### 3.4 Standalone Offline HTML Exporter (`standaloneHtmlBuilder.ts`)
- Runs an in-memory Vite production build (`format: 'iife'`, `cssCodeSplit: false`, `jsxRuntime: 'automatic'`) and inlines:
  - Production JS & CSS bundles (escaped against `</script` and `<!--` injection) plus a JSON-LD `SoftwareApplication` passport for offline browser AI sidebars.
  - Base64-encoded `DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`, and `pdf.worker.min.mjs` under `window.__APPEAL_EMBEDDED_ASSETS__`.
- Produces a single portable `Appeal_Compiler_Local.html` file that runs offline via double-click with zero network requests.

## 4. Internationalization Architecture (`src/i18n/`)

- **Supported Locales**: `'en'` (global default) and `'ru'`.
- **Resolution Priority**:
  1. URL query parameter (`?lang=en` or `?lang=ru`)
  2. Persisted `localStorage` (`appeal_compiler_locale`)
  3. Browser `navigator.languages` / `navigator.language`
  4. Fallback `'en'`
- **Data Parity**:
  - Methodology chapters: `methodology/*.md` (RU) and `methodology/en/*.md` (EN), loaded statically via Vite `?raw` imports.
  - Standalone templates: `templates/*.html` (RU) and `templates/en/*.html` (EN).
  - Pure logic functions accept an optional `locale: AppLocale = 'ru'` parameter so all existing tests remain backwards compatible while full English formatting is available everywhere.

## 5. Security & Threat Model

| Surface | Mitigation |
| :--- | :--- |
| **User document confidentiality** | 100% client-side compilation; files never leave the browser. |
| **SSRF on `/api/fetch-web-doc`** | Strict `http:`/`https:` protocol allowlist, blocked hostnames (`localhost`, `.local`, `.internal`), DNS resolution check against RFC 1918 / loopback / link-local / CGNAT / IPv6 ULA ranges on every redirect hop (`redirect: 'manual'`), 5-hop cap, 20s timeout, 25 MB size cap. |
| **HTML/JS injection in Offline Export** | `escapeInlineScript` & `escapeInlineStyle` escape `</script`, `</style`, and `<!--` sequences; verified by unit tests. |
| **Accidental PII publication** | Built-in `scanPrivacyRisks` flags signature sheets, email addresses, phone numbers, and apartment/suite identifiers before repository/release publishing. |
| **Localhost CSRF / unauthorized AI control** | `server.ts` (`:3000`) exposes zero mutating HTTP control endpoints and never binds MCP to a TCP port. Browser AI agents use in-page WebMCP / `window.__APPEAL_COMPILER_API__` (works offline in `Appeal_Compiler_Local.html`), while desktop/IDE agents spawn portless `stdio` MCP (`npm run mcp`) independently. |
| **Browser sandbox boundaries** | Graceful fallback when File System Access API or write permissions are unavailable in iframes, `file://`, Firefox, or Safari. |

## 6. Licensing, Attribution & Automated Repository Synchronization

Every source, documentation, template, and workflow file in this repository is licensed under **MIT License (`MIT`)** and attributed to **Lebedev Igor Viktorovich + Gemini**. Compliance and cross-artifact synchronization (AI connector versions/counts, EN/RU methodology & template parity, multi-locale Light/Dark `docs/screenshots/`, test registration, cross-agent router integrity, and sandbox hygiene) are enforced automatically in CI via `npm run verify:headers` and `npm run verify:sync` (paired with `.agents/skills/change-sync-autopilot/SKILL.md` and `npm run screenshots`).
