<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Appeal PDF Compiler

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![AGENTS.md Standard](https://img.shields.io/badge/AGENTS.md-AAIF%20Standard-0f2942.svg)](AGENTS.md)
[![Languages: EN / RU](https://img.shields.io/badge/Languages-English%20%7C%20%D0%A0%D1%83%D1%81%D1%81%D0%BA%D0%B8%D0%B9-1e40af.svg)](README.ru.md)

**[English](README.md)** · **[Русский](README.ru.md)** · **[AI Agent Guide (`AI_AGENT_GUIDE.md`)](AI_AGENT_GUIDE.md)** · **[`llms.txt`](public/llms.txt)** · **[Architecture](ARCHITECTURE.md)** · **[Coding Agents (`AGENTS.md`)](AGENTS.md)** · **[Contributing](CONTRIBUTING.md)** · **[Security](SECURITY.md)**

**Appeal PDF Compiler** is a 100% browser-local, **MIT-licensed** open-source studio and civic methodology for assembling petitions, regulatory complaints, FOIA/access-to-information requests, and multi-exhibit evidence dossiers into compact, verifiable PDFs that satisfy strict government portal upload limits (2 MB / 5 MB / 10 MB) without sacrificing selectable vector text, clickable citations, or visual legibility.

Designed for **universal civic use in any country worldwide** — empowering both **citizens and AI assistants** to overcome bureaucratic bottlenecks, turn complex facts into crystal-clear illustrated dossiers that busy officials can verify in minutes, and leave zero room for formalistic brush-offs.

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
  - **Portal Web-Form Plain Text Helper**: Automatically extracts clean plain text from your petition section (DOCX, HTML, PDF, Google Doc, or inline text), appends the SHA-256 exhibit inventory, tracks live remaining characters against portal text-box caps (55,000 chars State Duma, 5,000 chars Regulations.gov), and copies in 1 click.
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
- **Simple & Advanced UI Modes**: Toggle between a streamlined **Simple** workspace for everyday citizens and **Advanced** mode for power controls (orientation/90° rotation, manual compression sliders, Dossier/Mirrors, chapter dividers, Size Budget Breakdown, custom CORS proxy) — also controllable via `window.__APPEAL_COMPILER_API__.setUiMode()`.
- **Single-File Offline HTML Export**: Click **Offline HTML** to download `Appeal_Compiler_Local.html` — a self-contained portable edition with embedded fonts and PDF engine that runs locally via double-click with zero internet connection.
- **Built-in Templates, Methodology & Privacy Studio**:
  - Standalone offline interactive builder ([`templates/en/universal_signature_sheets.html`](templates/en/universal_signature_sheets.html) & [`templates/universal_signature_sheets.html`](templates/universal_signature_sheets.html)) for **Two-Tier Signature Sheets + Title Summary Registry** (Arial font, inline `contenteditable` fields, handwritten blank-lines mode, configurable row counts, and selective printing), **Landscape Analytical Appendix**, and **Second-Wave Anti-Brushoff Rebuttal Matrix** ([`templates/en/rebuttal_brushoff_matrix.html`](templates/en/rebuttal_brushoff_matrix.html) / [`templates/rebuttal_brushoff_matrix.html`](templates/rebuttal_brushoff_matrix.html)).
  - **Size Budget Breakdown Bar & Scan / Blue-Stamp Heuristic**: Visual per-section KB share chart after compilation with clickable jump-to-section & 1-click optimization hints, plus automatic pixel-level detection of paper scans and blue ink stamps offering 1-click `1-bit B&W` switching.
  - **Open Community International Portal Presets ([`src/data/portalPresets.json`](src/data/portalPresets.json))**: Region-grouped upload & text-field limits (`RU / EU / US / UK / KZ / GLOBAL`) that anyone can extend via a simple JSON pull request.
  - 4-chapter civic methodology guide (Evidence Levels, Institutional Routing, Portal Limits & **Anti-Brushoff / Second-Wave Protocol**, Supporter Campaigns & Privacy, Cloud Mirrors & SHA-256).
  - Automated PII / privacy scanner and GitHub/GitLab Release Notes generator.
- **Bilingual (`EN` / `RU`)**: Instant switcher in the top bar (`?lang=en` / `?lang=ru`, persisted in `localStorage`, browser locale auto-detection).

---

## Using With AI Assistants & External AI Agents

Appeal PDF Compiler is designed from day one to be **equally clear for human citizens and AI agents** (browser agents, IDE agents, and conversational AI assistants):

- **[`AI_AGENT_GUIDE.md`](AI_AGENT_GUIDE.md)** — Complete, self-contained manual for AI assistants helping citizens assemble evidence packages, pick optimal compression modes per material, and avoid formal rejections.
- **[`public/llms.txt`](public/llms.txt)** (served at **`/llms.txt`**) — Machine-readable discovery index following the [`llmstxt.org`](https://llmstxt.org/) standard.
- **Local `stdio` MCP Server (`npm run mcp`)** — Zero-dependency Model Context Protocol server (`src/mcp/appealMcpServer.ts`, zero open network ports, no mutating HTTP API) for **Claude Desktop, Gemini CLI, Cursor**, and other local MCP clients, exposing 7 tools (`list_portal_presets`, `recommend_compression_strategy`, `inspect_project_folder`, `build_project_json`, `audit_project_privacy`, `generate_rebuttal_matrix_html`, `generate_signature_sheets_html`) and 3 resources.
- **Built-in Browser Automation API (`window.__APPEAL_COMPILER_API__`)** — Clean, typed, 100% browser-local programmatic interface (works both on `localhost:3000` and inside offline `Appeal_Compiler_Local.html`) allowing external browser agents to inspect capabilities (`getManifest()`), read live project state (`getState()`), add/toggle/reorder/exclude sections (`addTextSection`, `addWebDocSection`, `setSectionExcluded`, `setSourceExcluded`, `enableAll`), import/export `appeal-project.json`, run PDF compilation (`compile()`), and trigger downloads (`downloadPdf()`).
- **Declarative `appeal-project.json` Generation** — Any LLM without browser access can generate a valid `appeal-project.json` (schema `v6`) with sections, compression modes, cloud mirrors, and portal caps that the user drops straight into the studio.

> **Tip for citizens:** Give your AI assistant the repository URL (or `/llms.txt` + `AI_AGENT_GUIDE.md`) and say: *"Read `AI_AGENT_GUIDE.md` and help me structure my appeal, choose the right compression modes (1-bit B&W for scans, Smart Compress for illustrated PDFs), and build a compact dossier under my agency's upload limit."*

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
- `npm run verify:headers` — verifies `MIT` SPDX headers and author attribution on every file
- `npm run build` — builds production bundle into `dist/`
- `npm start` — serves the built app (`server.ts`, port `3000` by default)

---

## Repository Structure

```text
├── AGENTS.md                        # Linux Foundation / AAIF open-standard coding-agent instructions
├── AI_AGENT_GUIDE.md                # AI-assistant & external browser-agent manual + API reference
├── ARCHITECTURE.md                  # System architecture, data flows, i18n, and threat model
├── CHANGELOG.md                     # Release history
├── CONTRIBUTING.md                  # Human & AI agent contribution guidelines
├── LICENSE                          # MIT License
├── README.md / README.ru.md         # Bilingual documentation
├── SECURITY.md                      # Privacy model, SSRF controls, and vulnerability disclosure
├── public/llms.txt                  # llmstxt.org AI discovery index (served at /llms.txt)
├── server.ts                        # Express server (SPA + SSRF-hardened web-doc proxy + offline HTML)
├── scripts/
│   └── verify-license-headers.ts    # Automated SPDX MIT header verifier
├── methodology/                     # Russian & English (methodology/en/) civic methodology chapters
├── templates/                       # Standalone printable A4 HTML templates (RU & templates/en/)
└── src/
    ├── App.tsx                      # Application state, orchestration & window.__APPEAL_COMPILER_API__
    ├── components/                  # Bilingual React UI workstation
    ├── data/                        # Bundled methodology chapters & template builders
    ├── i18n/                        # Locale detection, context, and unit tests
    ├── lib/                         # Pure logic, 1-bit B&W encoder, smart image recompressor, outlines, HTML tables, agentApi, PDF engine
    └── server/                      # Single-file offline HTML bundle builder
```

---

## AI-Agent-Ready Open Source

This repository is structured for seamless collaboration between human maintainers and autonomous AI agents (Gemini CLI, OpenAI Codex, Claude Code, GitHub Copilot, Cursor, Aider, Windsurf, and browser agents):

- **`AGENTS.md`** follows the vendor-neutral [Agentic AI Foundation (`AGENTS.md`)](https://agents.md/) open standard.
- **`AI_AGENT_GUIDE.md`** and **`/llms.txt`** give any assistant instant mastery over compression modes, methodology, and `window.__APPEAL_COMPILER_API__`.
- **`ARCHITECTURE.md`** maps every module boundary, data flow, and security invariant.
- **`npm run check`** provides a single deterministic verification gate (`lint` + `test` + `verify:headers` + `build`) enforced in GitHub Actions CI.

---

## License & Authorship

**Copyright © 2026 Lebedev Igor Viktorovich + Gemini**

Licensed under the **MIT License (`MIT`)**. See [`LICENSE`](LICENSE) for the full license text. Every source, template, documentation, and workflow file in this repository carries an explicit `SPDX-License-Identifier: MIT` header.
