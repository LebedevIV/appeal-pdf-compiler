<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Appeal PDF Compiler

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Local-First Offline HTML](https://img.shields.io/badge/Local--First-Offline%20HTML%20%2B%20PWA-047857.svg)](ARCHITECTURE.md)
[![WebMCP + stdio MCP](https://img.shields.io/badge/AI%20Ready-WebMCP%20%2B%20stdio%20MCP-0369a1.svg)](AI_AGENT_GUIDE.md)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-agentskills.io-4f46e5.svg)](.agents/skills)
[![AGENTS.md Standard](https://img.shields.io/badge/AGENTS.md-AAIF%20Standard-0f2942.svg)](AGENTS.md)
[![Languages: EN / RU](https://img.shields.io/badge/Languages-English%20%7C%20%D0%A0%D1%83%D1%81%D1%81%D0%BA%D0%B8%D0%B9-1e40af.svg)](README.ru.md)

**[English](README.md)** · **[Русский](README.ru.md)** · **[Reference Case Study](examples/case-study-sim-regulation/README.md)** · **[Compiled PDF Example (`_PUBLIC_NO_PII.pdf`)](https://github.com/LebedevIV/sim-regulation-russia/blob/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf)** ([GitVerse mirror](https://gitverse.ru/igor_lebedev/sim-regulation-russia/content/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf)) · **[AI Agent Guide (`AI_AGENT_GUIDE.md`)](AI_AGENT_GUIDE.md)** · **[`llms.txt`](public/llms.txt)** · **[Architecture](ARCHITECTURE.md)** · **[Coding Agents (`AGENTS.md`)](AGENTS.md)** · **[Contributing](CONTRIBUTING.md)** · **[Security](SECURITY.md)**

**Appeal PDF Compiler** is a 100% browser-local, **MIT-licensed** open-source studio and civic methodology for assembling petitions, regulatory complaints, FOIA/access-to-information requests, and multi-exhibit evidence dossiers into compact, verifiable PDFs that satisfy strict government portal upload limits (2 MB / 5 MB / 10 MB) without sacrificing selectable vector text, clickable citations, or visual legibility.

Designed for **universal civic use in any country worldwide** — empowering both **citizens and AI assistants** to overcome bureaucratic bottlenecks, turn complex facts into crystal-clear illustrated dossiers that busy officials can verify in minutes, and leave zero room for formalistic brush-offs.

![Appeal PDF Compiler — Workspace (English, Light Theme)](docs/screenshots/workspace-en-light.png)

<details>
<summary>Dark theme preview (1440×900)</summary>

![Appeal PDF Compiler — Workspace (English, Dark Theme)](docs/screenshots/workspace-en-dark.png)

</details>

---

## Why This Tool Exists

Government e-filing portals worldwide (parliaments, ministries, city halls, regulators, ombudsmen, courts, FOIA portals) routinely impose rigid attachment limits (**2 MB, 5 MB, or 10 MB**) and strip formatting from web text fields. When citizens run evidence through generic PDF compressors, analytical tables turn into blurry images, hyperlinks die, and scans of stamps or citizen signatures blow past the file-size cap.

**Appeal PDF Compiler** solves this with a **material-aware compression engine + two-layer evidence architecture**:

1. **Portal-Ready Illustrated Vector + Compressed PDF**: Packs the maximum number of legible illustrations, tables, and signature sheets into a tiny upload cap by applying the right algorithm to every page type — keeping text/tables pure vector while encoding scans in 1-bit bi-level Flate and selectively shrinking only embedded photos.
2. **Uncompressed Master + Clickable Cloud Mirrors + SHA-256**: Stamps clickable cloud mirror banners onto Page 1 of any section (or a dedicated cover page) and generates a ready-to-paste exhibit inventory with the package's cryptographic **SHA-256** digest so every claim is independently auditable.

---

## Smart Multi-Tier Compression (Maximum Visual Evidence Under 2–10 MB)

Every section and individual file uses the exact compression pipeline best suited to its content — automatically diagnosed when you drop files in, and fully overridable per section:

| Material Type | Recommended Mode | How It Works & Typical Footprint |
| :--- | :--- | :--- |
| **Signature sheets, stamped letters, monochrome scans, receipts** | **B&W Scan (`1-bit Flate`)** | Encodes scans as crisp 1-bit bi-level `/FlateDecode` bitmaps with **zero JPEG halos** (**2–5× smaller than JPEG**, ~25–60 KB/page). Adaptive local thresholding removes gray paper shadows while preserving **blue ink stamps and handwritten signatures**, fitting dozens of signed sheets under 2 MB. |
| **Analytical PDFs with embedded photos, charts, or diagrams** | **Smart Compress (`smart_images`)** | Auto-selected by PDF diagnostics. Keeps **100% of selectable vector text, tables, fonts, and clickable links untouched**, downscaling and JPEG-recompressing *only* heavy embedded photos inside the PDF. |
| **Main petition text, DOCX, HTML tables, pure text PDFs** | **Lossless Vector (`vector`)** | Copies vector PDFs 1:1 and renders DOCX/HTML/Markdown natively with embedded Unicode `DejaVu Sans`, repeating `<thead>` rows, inline bold/colors, and clickable links (~10–25 KB/page). |
| **Cover summary table + multi-page photo plates** | **Hybrid (`hybrid_p1_vector`)** | Keeps Page 1 in razor-sharp vector while compressing photo sheets from Page 2 onward under the upload budget. |
| **Heavy color photographs & complex visual evidence** | **Compress All + Adaptive Auto-Fit** | Two-phase narrowing search over pixel width & JPEG quality (down to `600 px` / `0.15`) that lands cleanly below the exact portal cap (2 / 5 / 10 MB) while keeping diagrams and photos readable for officials. |

---

## Key Features

- **100% Local-First Privacy**: All PDF compilation, 1-bit scan encoding, smart image recompression, DOCX/HTML parsing, SHA-256 hashing, and PII scanning happen strictly inside your browser. Local files are never uploaded to any server.
- **Native Vector Rendering & Per-Source Layout Control**:
  - `.docx`, `.txt`, `.md`, inline text, and `.html` (including multi-column `<table>` layouts with `colspan`, repeating headers, inline bold/colors, and distinct clickable links) render as pure selectable vector PDF.
  - Automatic portrait/landscape detection (`@page` CSS, PDF MediaBox, image dimensions) + **per-source orientation override and 90°/180°/270° clockwise rotation**.
  - **Multi-level PDF Outlines (Bookmarks)** (`Chapters` → `Sections` → `Files` → internal `H1–H3` headings) and clickable Chapter Divider TOC links so officials navigate 50-page dossiers in one click.
  - **1-Click Public Build (No PII) & Dual Bundle (`Official + Public`)**: Toggle Build Audience to **Public (No PII)** or click **Build Both: Official + Public** to generate both the full agency PDF and the sanitized `_PUBLIC_NO_PII.pdf` (signature sheets & `PII` sections replaced by a 1-page GDPR/FZ-152 redaction notice, private links & disk paths stripped from `APC1:` metadata) in one pass (`api.compileDualBundle()`).
  - **Portal Web-Form Plain Text Helper**: Automatically extracts clean plain text from your petition section (DOCX, HTML, PDF, Google Doc, or inline text), appends the SHA-256 exhibit inventory, tracks live remaining characters against portal text-box caps (**55,000 chars** State Duma, **4,000 chars** POS Gosuslugi / Federation Council / Regional portals, **5,000 chars** US Regulations.gov — switchable in 1 click inside the Web-Form tab without changing your PDF byte target), and copies in 1 click.
  - **Auto Multi-Volume Split (`Vol. 1 of N` ≤ Portal Limit)**: Automatically divides oversized or high-resolution dossiers into sequential PDF volumes (`Vol_1_of_N.pdf`, `Vol_2_of_N.pdf`) respecting section boundaries (with binary-search page-range fallback for oversized single exhibits), stamps localized volume/page footers, embeds the project template in Volume 1, and builds a combined SHA-256 inventory across all volumes (`api.compileMultiVolume()`).
  - **Per-Section & Per-Item Exclude Switches**: Temporarily toggle any section or individual exhibit off (visibly shaded gray in both cards and sidebar navigation) to generate targeted packages for different agencies or audiences without deleting files.
  - **Page-1 Dossier Header Frame**: Optional compact framed legal header stamped above Page 1 (auto-adapted to portal preset, signature sheets, and appendices) for portals that restrict duplicating petition text in attachments.
- **Smart Project & Folder Workstation**:
  - Open an entire project folder (`Open folder` or drag-and-drop): auto-groups `Appendix` / `Annex` / `Exhibit` / `Приложение` folders and `Signature Sheet` / `Подписной лист` scans, inserts numbered/lettered appendices in exact ordinal order, displays full copyable source file paths (with optional local **Base disk folder path** in Settings for full OS absolute paths), and auto-saves `appeal-project.json` directly into the folder (Chromium File System Access API).
  - **Undo / Redo History (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`)**: Instant 40-step zero-copy structural undo/redo for deletions, reorders, merges, excludes, PII flags, and optimizations without detaching local file handles (also exposed via `window.__APPEAL_COMPILER_API__.undo()` / `redo()`).
  - **Instant Section Search, Quick Status Filters & Collapsible Cards**: Search large packages across titles, filenames, OS disk paths, URLs, and inline text; filter by `All / Missing / PII / Excluded`; and collapse individual cards or toggle **Collapse all / Expand all** (jumping from the sidebar automatically expands the target card).
  - **Smart KB/MB Portal Limit Input, Pre-Flight Readiness Check & Full-Screen Page Lightbox**: Type custom portal caps freely in KB or MB (`3500`, `4 850 KB`, `3.5 MB` — committed on Enter/blur with live MB conversion and `≥ 150 KB` floor), audit blockers/warnings in the live **Pre-Flight Portal Readiness** panel with 1-click jumps to offending sections (`getState().preflight`), and click any rasterized preview page (or **Zoom**) to inspect compressed stamps and signatures full-screen (`Fit / 100% / 150%`, `← / →`, `Esc`).
  - Timestamped JSON snapshots (`<Title>_project_YYYY-MM-DD_HH-MM-SS.json`) with full backwards compatibility for legacy `v1`–`v6` JSON files.
  - **Invisible PDF Project Embedding (`APC1:`)** + **Legacy PDF Structure Recovery**: reopen any compiled PDF to restore its section structure, page ranges, and cloud mirror links.
- **Google Docs, Cloud Drive Sync, Rich Clipboard Paste & Offline CORS Solutions**:
  - **Best zero-CORS workflow:** Sync your project folder with **Google Drive for Desktop** or **Yandex.Disk** so cloud files appear as ordinary local folders (`Open folder`, auto-reloaded on compile, works 100% offline).
  - **Rich Clipboard Paste (`+ Paste (Docs/Word)`)**: Copy formatted text/tables from Google Docs, Word, or LibreOffice and paste straight into a crisp vector `.html` section — zero CORS and zero intermediate downloads even in standalone `file://` HTML.
  - **Live Web URLs, Custom CORS Proxy & 1-Click Direct Download**: Pull public Google Docs / Sheets / Slides / Drive URLs via the SSRF-hardened proxy, configure an optional local or personal HTTPS CORS proxy in Advanced settings, or click the direct export download link on CORS errors.
  - **Scoped Visual Redaction, Local PII Auto-Detection, Review Queue Showcase & Leak-Proof Copyable Text**: Run 100% browser-local PDF text-layer PII auto-detection (**Scan PII** / `api.detectPiiCandidates()`) to spot personal emails, phones, residential addresses (filtering out agency letterheads), and IDs into an interactive **Review Queue Showcase** (`#review=...` deep links). Signature sheets and `PII`-flagged sections safely default to a 1-page GDPR/FZ-152 notice page in Public builds, while the **Redact PII** canvas editor (`50–400%` precision zoom, `Space+drag` pan, drag-to-move & 8-handle resize, **Confirm & Next →** review bar) offers 3 100%-opaque burn-in styles (*Graphite + PII* calm slate default, *Light + PII*, *Black*) and a unified 2-button scope toggle with `?` help (**Public only** or **All builds incl. Official**). Redacted PDF pages automatically keep a protected high-DPI clarity floor (`≥ 1850 px` / `~2100 px` 1-bit B&W) and reconstruct an invisible searchable/copyable text layer strictly for non-redacted surrounding text (zero PII in pixels or text). Includes 1-click **Download Redacted PDF of this file** for safe cloud mirror uploads without modifying originals on disk.
  - **Sticky Bottom Export Footer, Pro `Additional Export` & Local SHA-256 Verifier**: Configure portal caps and settings at the top of the right column and compile/download right below; Pro mode groups **Compile 2 PDFs (Official + No PII)**, **Multi-Volume Split**, and full offline **Release ZIP** (`Official + Public PDF`, SHA-256 inventory, web-form text, sanitized JSON, and `MANIFEST.json`) cleanly inside **Additional Export**, alongside the local **Verify PDF** inspector (*Privacy → Verifier*).
  - **Installable Offline PWA & Single-File `Appeal_Compiler_Local.html`**: Install the studio as a standalone offline desktop/mobile Progressive Web App directly from the header (**Install App**), or export a single portable `Appeal_Compiler_Local.html` with embedded DejaVu Sans fonts and PDF worker that opens via double-click with zero internet connection.
  - **Simple & Pro UI Modes + Streamlined Ergonomics**: Fixed header switcher (**Simple | Pro**, left of `RU | EN`), slim sticky compile dock with 1-click **Copy SHA-256** (`SHA`), 3-tab compiled results (*Preview / SHA-256 / Web-Form*), collapsible Cloud Mirrors summary strips, `< 1024px` split-screen sticky bottom compile bar, and global window drag-and-drop miss protection — also controllable via `window.__APPEAL_COMPILER_API__.setUiMode()`.
- **Built-in Templates, Methodology & Privacy Studio**:
  - Standalone offline interactive builder ([`templates/en/universal_signature_sheets.html`](templates/en/universal_signature_sheets.html) & [`templates/universal_signature_sheets.html`](templates/universal_signature_sheets.html)) for **Two-Tier Signature Sheets + Title Summary Registry** (Arial font, inline `contenteditable` fields, handwritten blank-lines mode, configurable row counts, and selective printing), **Landscape Analytical Appendix**, and **Second-Wave Anti-Brushoff Rebuttal Matrix** ([`templates/en/rebuttal_brushoff_matrix.html`](templates/en/rebuttal_brushoff_matrix.html) / [`templates/rebuttal_brushoff_matrix.html`](templates/rebuttal_brushoff_matrix.html)).
  - **Size Budget Breakdown Bar & Scan / Blue-Stamp Heuristic**: Visual per-section KB share chart after compilation with clickable jump-to-section & 1-click optimization hints, plus automatic pixel-level detection of paper scans and blue ink stamps offering 1-click `1-bit B&W` switching.
  - **Open Community International Portal Presets ([`src/data/portalPresets.json`](src/data/portalPresets.json))**: Region-grouped upload & text-field limits (`RU / EU / US / UK / KZ / GLOBAL`) that anyone can extend via a simple JSON pull request.
  - 4-chapter civic methodology guide (Evidence Levels, Institutional Routing, Portal Limits & **Anti-Brushoff / Second-Wave Protocol**, Supporter Campaigns & Privacy, Cloud Mirrors & SHA-256).
  - Automated PII / privacy scanner, local SHA-256 PDF verifier, and GitHub/GitLab Release Notes generator.
- **Verified Real-World Case Study ([`examples/case-study-sim-regulation/README.md`](examples/case-study-sim-regulation/README.md) · campaign repo [GitHub](https://github.com/LebedevIV/sim-regulation-russia) / [GitVerse](https://gitverse.ru/igor_lebedev/sim-regulation-russia) · ready compiled PDF `_PUBLIC_NO_PII.pdf` on [GitHub](https://github.com/LebedevIV/sim-regulation-russia/blob/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf) / [GitVerse](https://gitverse.ru/igor_lebedev/sim-regulation-russia/content/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf))**: End-to-end engineering & procedural breakdown of packing 19 pages of legal text, 2 scanned signature sheets, 6 analytical HTML tables, and 15 pages of 127-scooter photo plates cleanly under the **2.0 MB** State Duma cap (same-day registration `No. вх2.8-15-324522 of 07.12.2026` & direct Transport Committee routing `No. 2.8-15-41207`) plus **4,000-char** POS Gosuslugi / Federation Council submission.
- **Bilingual (`EN` / `RU`)**: Instant switcher in the top bar (`?lang=en` / `?lang=ru`, persisted in `localStorage`, browser locale auto-detection).

---

## Using With AI Assistants & External AI Agents

Appeal PDF Compiler is designed from day one to be **equally clear for human citizens and AI agents** (browser agents, IDE agents, and conversational AI assistants):

- **[`AI_AGENT_GUIDE.md`](AI_AGENT_GUIDE.md)** — Complete, self-contained manual for AI assistants and browser side-panel AI chats helping citizens assemble evidence packages, pick optimal compression modes per material, and avoid formal rejections.
- **[`public/llms.txt`](public/llms.txt)** (served at **`/llms.txt`** and linked via `<link rel="alternate">`) — Machine-readable discovery index following the [`llmstxt.org`](https://llmstxt.org/) standard.
- **Browser Side-Panel AI Chat Ergonomics (Online & Offline `Appeal_Compiler_Local.html`)**:
  - **JSON-LD `SoftwareApplication` Passport** + **Privacy-Safe Live State JSON (`<script id="appeal-agent-live-state" type="application/json">`)**: lets read-only browser AI sidebars instantly inspect preset, byte budget, pre-flight blockers, and compiled SHA-256 without ever exposing raw petition text, PII notes, OS disk paths, or custom proxy URLs.
  - **Progressive WebMCP Bridge (`navigator.modelContext`)**: registers **43 structured tools** covering **100% (50/50)** of `window.__APPEAL_COMPILER_API__` actions (enforced in CI via `npm run verify:sync`), including **embedded offline civic playbooks** (`appeal_get_playbook`), `appeal_detect_pii_candidates`, `appeal_set_review_queue`, `appeal_clear_review_queue`, `appeal_open_redaction_review`, opt-in `appeal_inspect_source_page`, `appeal_add_files`, `appeal_merge_sections`, `appeal_extract_source`, `appeal_set_section_cloud_links`, `appeal_auto_assemble_dossier`, `appeal_compile_single_section`, visual redaction, signature-sheet prefill, rebuttal matrix, and undo/redo when supported by WebMCP-capable browsers (clean no-op elsewhere).
  - **Typed Browser Automation API (`window.__APPEAL_COMPILER_API__` v1.8.0, 50 methods)**: clean, 100% browser-local JS interface (`getManifest()`, `getPlaybook(id?)`, `getState()`, `addFiles`, `updateSection`, `updateSource`, `mergeSections`, `extractSource`, `setSectionCloudLinks`, `autoAssembleDossier`, `detectPiiCandidates`, `setReviewQueue`, `clearReviewQueue`, `openRedactionReview`, opt-in `inspectSourcePage`, `addTextSection`, `addWebDocSection`, `addChapterDivider`, `setSectionExcluded`, `setSourceExcluded`, `setSourceOutlineTitle`, `setSourceRedactions`, `exportRedactedSourcePdf`, `enableAll`, `compile()`, `compileSingleSection()`, `compileDualBundle()`, `compileMultiVolume()`, `exportReleaseZip()`, `inspectCurrentPdf()`, `fillSignatureSheet(...)`, `clearSignatureSheetRows()`, `generateRebuttalMatrix()`, `getPortalWebFormText()`, `downloadPdf()`, `undo()`, `redo()`).
- **Local `stdio` MCP Server (`npm run mcp`)** — Zero-dependency Model Context Protocol server (`src/mcp/appealMcpServer.ts`, zero open network ports, no mutating HTTP API) for **Claude Desktop, Gemini CLI, Cursor**, and other local MCP clients, exposing **9 tools** (`list_portal_presets`, `recommend_compression_strategy`, `inspect_project_folder` with `suggestedOutlineTitle`, `build_project_json` with multi-file `files[]` & `outlineTitle`, `audit_project_privacy`, `generate_rebuttal_matrix_html`, `generate_signature_sheets_html` with chat/Excel `bulkSignatoriesText` & `prefilledRows`, `format_portal_web_form_text`, `inspect_pdf_file`) and 3 resources.
- **Portable Agent Skills (`.agents/skills/`, `agentskills.io` Standard)** — 6 progressive-disclosure `SKILL.md` workflows (`change-sync-autopilot`, `appeal-dossier-assembly`, `rebuttal-second-wave`, `privacy-public-release`, `signature-sheets-campaign`, `repo-release-workflow`) pairing a single general-purpose agent (Codex, Gemini CLI, Cursor, Claude Code) with our deterministic MCP tools, browser APIs, and automated repo-sync checks.
- **Declarative `appeal-project.json` Generation** — Any LLM without browser access can generate a valid `appeal-project.json` (schema `v6`) with sections, custom `outlineTitle` PDF bookmarks, compression modes, cloud mirrors, and portal caps that the user drops straight into the studio.

### Reference Architecture: How Online Server, Standalone Offline HTML & `stdio` MCP Stay Cleanly Decoupled

Appeal PDF Compiler serves as an open **reference blueprint for privacy-first, AI-native web apps and standalone HTML tools**, intentionally separating browser-side AI interfaces from OS-level MCP so neither compromises security or offline portability:

| Execution Mode | Needs Node.js / Port `3000`? | Active AI & Automation Surface | Security & Privacy Boundary |
| :--- | :---: | :--- | :--- |
| **Standalone Offline `Appeal_Compiler_Local.html` (`file://`) or Installed PWA** | **No** (zero server, zero terminal) | **Browser-Native AI Layer** embedded directly inside the HTML: JSON-LD `SoftwareApplication`, privacy-safe `#appeal-agent-live-state`, ARIA/`data-testid`, embedded offline civic playbooks (`appeal_get_playbook`), progressive **WebMCP** (`navigator.modelContext`, 43 tools — 100% parity), and **`window.__APPEAL_COMPILER_API__` v1.8.0** (50 methods; works with built-in browser AI chats for 1-step autonomous dossier assembly, PII auto-detection & Review Queue Showcase!) | 100% browser sandbox; zero network calls; zero OS process execution; raw petition text, signatory PII, PII notes, disk paths, and proxy URLs omitted from DOM state |
| **Local / Hosted Web Server (`npm run dev` / `npm start`, port `3000`)** | Yes (HTTP `:3000`) | Same **Browser-Native AI Layer** + `/llms.txt`, offline HTML exporter, and SSRF-hardened `POST /api/fetch-web-doc` | **Never starts MCP on port `3000`** and exposes **zero mutating HTTP control endpoints**, eliminating cross-site `localhost` CSRF attack surfaces |
| **Desktop / IDE `stdio` MCP (`npm run mcp`)** | **No** (port `3000` can stay off) | **9 deterministic local tools + 3 resources** over `stdin`/`stdout` (folder scan, v6 `appeal-project.json` builder, privacy audit, printable templates incl. bulk signatory pre-fill, portal web-form formatter, local PDF SHA-256 & metadata leak verifier) | Zero open TCP/HTTP ports; launched on demand as a child process by Claude Desktop, Cursor, Gemini CLI, or Codex CLI |
| **Portable Agent Skills (`.agents/skills/`) + `AGENTS.md` + `llms.txt`** | **No** (plain repo files) | **6 progressive-disclosure `SKILL.md` playbooks** (`agentskills.io`, incl. `change-sync-autopilot`) routing a single general-purpose AI agent to the right tools without bloating context | Version-controlled, vendor-neutral, verified automatically in CI (`npm run verify:headers` + `npm run verify:sync`) |

> **Tip for citizens:** Even when you open the standalone offline **`Appeal_Compiler_Local.html`** directly in your browser (zero server, zero Node.js), your browser's built-in AI sidebar can still control the local compiler! Drop your documents & photos into the studio (or straight into the browser AI chat) and say: *"Assemble and verify my appeal dossier (`appeal_add_files` / `appeal_auto_assemble_dossier`) under my portal's size limit so I only need to review and click Compile PDF"* — or paste a list of signatories to fill the printable Signature Sheet (`appeal_fill_signature_sheet`).

---

## Methodology for Collecting & Certifying Petition Signatures

To give a collective petition maximum legal weight and prevent administrative rejections, Appeal PDF Compiler uses a **two-tier system: Independent Signature Sheets + Title Summary Registry (Inventory)** powered by the zero-dependency interactive HTML builder ([`templates/en/universal_signature_sheets.html`](templates/en/universal_signature_sheets.html) / [`templates/universal_signature_sheets.html`](templates/universal_signature_sheets.html)):

### Why Independent Sheets + Summary Registry Works Better
1. **Parallel Collection Across Volunteers:** Each `Signature Sheet No. ___` is self-contained and certifies only the signatures collected **on that specific sheet**, allowing simultaneous distribution across neighborhoods or cities.
2. **Append Late Signatures Without Rewriting Closed Sheets:** Previously certified sheets (`Sheet #1`, `Sheet #2`, ...) never need edits when new sheets arrive later — simply add rows to the Title **Summary Registry (Inventory)**.
3. **Built-In Administrative Safeguards:**
   - **No "Blank Sheet" Claims:** Every sheet displays a 3–6 line summary of the petition subject and core demands directly above the signature table.
   - **Single Authorized Reply Recipient:** Every sheet designates the coordinator and contact details for receiving the official written response.
   - **Data-Protection Consent:** Signatories explicitly consent to personal-data processing solely by the named addressees for reviewing the petition (never for public repository release).

### Closing & Certifying Sheets Before Scanning
1. **Legible Signatory Entries:** Full name, city + contact (email, phone, or street address), date signed, and personal wet-ink signature.
2. **Cancel Unused Rows (The "Z-Rule"):** Cross out any unfilled rows diagonally (or with a large `Z`) before certification to prevent post-hoc additions.
3. **Certify Each Sheet:** Record the sheet number (`#1`, `#2`, ...), signature count in both digits and words (e.g., `6 (six)`), certifier signature, and date.
4. **Complete the Title Summary Registry:** List all certified sheets in order, fill in the total sheet count and **grand total of citizen signatures across all sheets**, and scan the Summary Registry together with the signature sheets into a single PDF block (compile with **1-bit B&W Flate** for razor-sharp stamps & signatures at 25–60 KB/page).

---

## Quick Start

### Prerequisites
- **Node.js 20+** and **npm 10+**

### Install & Run Locally

```bash
git clone https://github.com/LebedevIV/appeal-pdf-compiler.git
cd appeal-pdf-compiler
npm install
npm run dev
```

Open **`http://localhost:3000`** in your browser (`http://localhost:3000?lang=en` for English, `http://localhost:3000?lang=ru` for Russian).

### Production Build & Verification

```bash
# Run TypeScript typecheck, all unit tests, SPDX MIT license header check, and production build
npm run check
```

Individual commands:
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm test` — Node.js unit test suite (`node:test` + `tsx`)
- `npm run test:e2e` — HTTP, PWA manifest, SSRF, offline HTML & optional Chromium E2E smoke test
- `npm run verify:headers` — verifies `MIT` SPDX headers, author attribution, and `SKILL.md` frontmatter on every file
- `npm run verify:sync` (`-- --diff`) — verifies zero drift across AI connectors, EN/RU parity, screenshots, test registration, agent routers, and sandbox hygiene
- `npm run screenshots` — automatically regenerates all multi-locale (`EN`/`RU`) Light & Dark `1440×900` README screenshots via headless Chromium
- `npm run build` — builds production bundle into `dist/`
- `npm start` — serves the built app (`server.ts`, port `3000` by default)

---

## Repository Structure

```text
├── .agents/skills/                  # 6 portable agentskills.io workflows (incl. change-sync-autopilot)
├── AGENTS.md                        # Linux Foundation / AAIF open-standard coding-agent instructions & skill router
├── CLAUDE.md                        # Thin-shim pointer -> @AGENTS.md (single source of truth)
├── .github/copilot-instructions.md  # Thin-shim pointer -> AGENTS.md (single source of truth)
├── AI_AGENT_GUIDE.md                # AI-assistant, browser side-panel AI, WebMCP & stdio MCP reference
├── ARCHITECTURE.md                  # System architecture, data flows, i18n, and threat model
├── CHANGELOG.md                     # Release history
├── CONTRIBUTING.md                  # Human & AI agent contribution guidelines
├── LICENSE                          # MIT License
├── README.md / README.ru.md         # Bilingual documentation
├── SECURITY.md                      # Privacy model, SSRF controls, and vulnerability disclosure
├── public/llms.txt                  # llmstxt.org AI discovery index (served at /llms.txt)
├── docs/screenshots/                # README workspace screenshots (light & dark, EN & RU)
├── examples/case-study-sim-regulation/ # Verified real-world State Duma & POS Gosuslugi case study (EN & RU)
├── server.ts                        # Express server (SPA + SSRF-hardened web-doc proxy + offline HTML)
├── scripts/
│   ├── verify-license-headers.ts    # Automated SPDX MIT header & SKILL.md frontmatter verifier
│   ├── verify-repo-sync.ts          # Automated connector, i18n, screenshot, test & router drift audit
│   ├── generate-screenshots.ts      # 1-command multi-locale Light/Dark README screenshot generator
│   └── e2e-smoke.ts                 # HTTP/PWA/SSRF/Offline/Chromium E2E smoke test
├── methodology/                     # Russian & English (methodology/en/) civic methodology chapters
├── templates/                       # Standalone printable A4 HTML templates (RU & templates/en/)
└── src/
    ├── App.tsx                      # Application state, orchestration, WebMCP & window.__APPEAL_COMPILER_API__
    ├── components/                  # Bilingual React UI workstation (incl. RedactionModal, PdfInspectorPanel)
    ├── hooks/                       # PWA, online status, UI mode, and undo/redo hooks
    ├── data/                        # Portal presets JSON, bundled methodology chapters & template builders
    ├── i18n/                        # Locale detection, SUPPORTED_LOCALES, context, and unit tests
    ├── lib/                         # Pure logic, 1-bit B&W, smart recompress, redaction, Release ZIP, PDF verifier, agentApi, webMcpBridge, repoSyncAudit, PDF engine
    ├── mcp/                         # Local stdio-only MCP server (9 tools, 3 resources)
    └── server/                      # Single-file offline HTML bundle builder
```

---

## AI-Agent-Ready Open Source

This repository is structured for seamless collaboration between human maintainers and autonomous AI agents (Gemini CLI, OpenAI Codex, Claude Code, GitHub Copilot, Cursor, Aider, Windsurf, and browser agents):

- **`AGENTS.md`** follows the vendor-neutral [Agentic AI Foundation (`AGENTS.md`)](https://agents.md/) open standard with a compact progressive-disclosure router to **`.agents/skills/`** ([`agentskills.io`](https://agentskills.io/)).
- **`AI_AGENT_GUIDE.md`**, **`/llms.txt`**, **JSON-LD + `#appeal-agent-live-state`**, **WebMCP**, and **portless `stdio` MCP** together establish a reusable blueprint for privacy-first, AI-ready web apps and standalone single-file HTML pages.
- **`ARCHITECTURE.md`** maps every module boundary, data flow, and security invariant.
- **`npm run check`** provides a single deterministic verification gate (`lint` + `test` + `verify:headers` + `verify:sync` + `build`) enforced in GitHub Actions CI.

### Recommended GitHub Repository Topics / Tags

```text
local-first offline-html single-file-html ai-native-web-app webmcp mcp-server stdio-mcp agent-skills agents-md llms-txt browser-ai-agent civic-tech pdf-compiler pii-redaction sha256 pwa privacy-first bilingual
```

---

## License & Authorship

**Copyright © 2026 Lebedev Igor Viktorovich + Gemini**

Licensed under the **MIT License (`MIT`)**. See [`LICENSE`](LICENSE) for the full license text. Every source, template, documentation, and workflow file in this repository carries an explicit `SPDX-License-Identifier: MIT` header.
