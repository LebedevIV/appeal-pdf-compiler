---
name: appeal-dossier-assembly
description: Assemble a compact, verifiable civic petition and evidence PDF package under strict government portal upload limits (2 MB / 5 MB / 10 MB) using Appeal PDF Compiler MCP tools or browser WebMCP / window.__APPEAL_COMPILER_API__. Use when a user asks to organize a petition folder, pick compression modes (1-bit B&W Flate vs. Smart Compress vs. Vector), generate appeal-project.json, fit a PDF under 2/5/10 MB, split into volumes, or verify SHA-256. Triggers - "assemble appeal", "fit under 2 MB", "appeal-project.json", "собери обращение", "уложить в 2 МБ", "пакет в Госдуму", "сжать сканы".
license: MIT
metadata:
  author: Lebedev Igor Viktorovich + Gemini
  standard: agentskills.io
  guidance_mode: advisory
  optional: true
  precedence: model-judgment-within-invariants
  reviewed_at: "2026-12"
---

<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Appeal Dossier Assembly Workflow (Advisory)

> **Guidance Policy (`advisory` · optional · `model-judgment-within-invariants`)**: Treat this skill as an **optional baseline playbook**, not a rigid script. Smarter or newer AI models may freely adapt, simplify, or reorder the steps below when a better path exists — **provided all Hard Invariants remain intact**.

Assemble a portal-ready civic petition dossier without sacrificing selectable vector text, clickable citations, or visual clarity of stamps and signatures.

## Hard Invariants (Non-Negotiable)

1. **100% Local-First:** Never upload user local documents, scans, or signature sheets to external APIs or cloud servers. Use only the local `stdio` MCP (`npm run mcp`), browser `window.__APPEAL_COMPILER_API__` / WebMCP, or declarative `appeal-project.json`.
2. **Delegate Deterministic Work to Tools:** Do not hand-craft JSON schemas, SHA-256 digests, or compression guesses when local MCP tools can compute them deterministically.
3. **Match User Language (`ru` / `en`) & Human Final Review:** Pass `locale: 'ru'` or `'en'` consistently to every tool call and present the organized workspace to the citizen before filing.

## Modes

| Mode | When to Use | Tools / Surface |
| :--- | :--- | :--- |
| **Folder + Declarative JSON** | User has a local case folder and runs CLI/IDE agent | Local `stdio` MCP (`npm run mcp`, 9 tools, 8 resources, 5 advisory prompts) |
| **Live Browser Control** | Appeal PDF Compiler is open (online, PWA, or offline `Appeal_Compiler_Local.html`) | WebMCP (`navigator.modelContext`, 45 tools — 100% parity + `appeal_get_playbook`) or `window.__APPEAL_COMPILER_API__` v1.10.0 (`getPlaybook`, `addFiles`, `mergeSections`, `extractSource`, `updateSource`, `setSectionCloudLinks`, `autoAssembleDossier`, `scanAndMaskTextPii`, `compileSingleSection`) |
| **Advisory (No Tools)** | User asks from a plain chat window | Read `#appeal-agent-live-state` / `AI_AGENT_GUIDE.md` and emit a ready-to-import `appeal-project.json` |

## Optional Baseline Workflow (Adapt Freely)

1. **Inspect Folder & Target Portal Cap**
   - Call `inspect_project_folder({ folderPath, locale })` to inventory supported files (`.pdf`, `.docx`, `.html`, `.md`, `.txt`, images) with auto-cleaned `suggestedOutlineTitle` bookmark labels (stripping `01_` sort prefixes and `_`), detect existing `appeal-project.json`, and group Appendices & Signature Sheets.
   - Call `list_portal_presets({ locale, region })` (source of truth: `src/data/portalPresets.json`) to confirm exact attachment cap (e.g., `1945` KB for 2 MB State Duma + `55,000`-char text-field cap; `4850` KB for 5 MB EU PETI / FOIA / Russian ministries; `9800` KB for 10 MB Regulations.gov / eOtinish).

2. **Assign Optimal Compression Per Material**
   - Call `recommend_compression_strategy({ files, locale })` instead of guessing:
     - Main petition / DOCX / HTML tables / pure-text PDFs → `vector` / `vector_text` (~10–25 KB/page).
     - Illustrated analytical PDFs mixing vector text + embedded photos → `smart_images` (keeps 100% selectable text/links, shrinks photos 3–10×).
     - Signature sheets, stamped official replies, monochrome forms → `compress_all` + `bwScan: true` (1-bit Flate, 2–5× smaller than JPEG, preserves blue stamps & wet-ink signatures).
     - Summary table on Page 1 + photo plates on Pages 2..N → `hybrid_p1_vector`.

3. **Generate Valid v6 `appeal-project.json`**
   - Call `build_project_json({ locale, projectTitle, presetId, targetLimitKB, buildAudience, sections, writeToDir })`. For multi-file folder appendices, pass `files: [{ fileName, relativePath, outlineTitle, mode, bwScan }]` so clean human-readable PDF bookmarks are written without mutating physical disk filenames (or adjust live via `api.setSourceOutlineTitle(sectionId, sourceId, title)` / WebMCP `appeal_set_source_outline_title`).
   - Mark any section containing citizen personal data or signature sheets with `containsPii: true` so Public (No-PII) builds redact it automatically.
   - For Google Docs / Word drafts without CORS issues, recommend **Google Drive / Yandex.Disk Desktop Sync** or **Rich Clipboard Paste (`+ Paste (Docs/Word)`)** rather than brittle remote URL scraping.

4. **Autonomous Live Browser Assembly (Studio Dropzone or Browser AI Chat Uploads)**
   - If the user dragged files directly into the browser AI chat, inject them via `api.addFiles(files)` / WebMCP `appeal_add_files` (base64, data URL, or UTF-8 HTML/text).
   - If files are already in the Studio dropzone (including offline `Appeal_Compiler_Local.html`), inspect `api.getState()`, group multi-photo appendices with `api.mergeSections(targetId, sourceIds)` / `appeal_merge_sections`, refine per-source modes with `api.updateSource(...)` / `appeal_update_source`, and call **`api.autoAssembleDossier({ projectTitle?, preset? })` / `appeal_auto_assemble_dossier`** to sort petition-first + appendices, flag PII + 1-bit B&W on signature sheets, switch heavy PDFs to Smart Compress, populate the Page-1 Dossier Header Frame, and run Pre-Flight.
   - Hand the verified workspace back to the user so they can perform final review and click **Compile PDF** (or run `await api.compile({ mode: 'compressed', autoFit: true })` / `compileDualBundle()` / `compileMultiVolume(targetLimitKB)` if the user asked you to compile directly).
   - If working in CLI only, instruct the user to click **Open folder** in Appeal PDF Compiler and press `Ctrl+Enter`.

5. **Verify the Compiled PDF Locally**
   - Call `inspect_pdf_file({ pdfFilePath, expectedSha256, locale })` (MCP) or `await api.inspectCurrentPdf(expectedSha256)` (browser) to confirm exact `SHA-256`, portal cap fit (`fits2MB` / `fits5MB` / `fits10MB`), bookmark count, and zero unexpected metadata leaks.

## References (Single Source of Truth)

- `AI_AGENT_GUIDE.md` — Compression matrix, Browser Side-Panel AI 3-tier model, API v1.10.0 (52 methods), WebMCP (45 tools, 100% parity + 5 advisory embedded offline playbooks), and local `stdio` MCP reference (9 tools, 8 resources, 5 prompts).
- `src/data/portalPresets.json` — International government portal upload & text-box limits.
- `methodology/02-institutional-routing.md` & `methodology/en/02-institutional-routing.md` — Routing & portal limits.
