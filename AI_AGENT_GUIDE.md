<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# AI Agent Guide & Automation Reference — Appeal PDF Compiler

> **Audience:** Autonomous AI agents, browser-automation agents (Playwright MCP, Chrome DevTools MCP, Computer Use, Browser-Use), and human-facing AI assistants (Gemini, Claude, ChatGPT, Copilot) helping citizens assemble high-impact petitions and official evidence packages anywhere in the world.
>
> **License:** MIT (`Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini`) · **Privacy:** 100% browser-local execution (local files never leave the user's device).

---

## 1. Purpose & Universal Civic Mission (Worldwide)

Government e-filing portals, parliaments, ministries, ombudsmen, municipal councils, courts, and FOI / public-consultation platforms across the globe enforce strict PDF attachment caps (typically **2 MB, 5 MB, or 10 MB**) and often restrict web-form text fields to plain unformatted text (e.g., 55,000 characters).

When citizens shrink large evidence packages with generic PDF compressors, text turns into blurry raster images, tables become unreadable, hyperlinks break, and scanned signature sheets balloon past the upload cap — giving bureaucracies an easy excuse to dismiss or delay substantive review.

**Appeal PDF Compiler** empowers **both humans and AI agents** in **any country** to overcome these bureaucratic barriers by combining:

1. **Multi-Tier Intelligent Compression** — keeps text, tables, and links crisp vector while compressing photos and scans with specialized algorithms (including **1-bit adaptive B&W Flate** for signature sheets and **in-place Smart Compress** for photo-rich PDFs) so maximum readable illustrations and signature sheets fit inside tight portal limits.
2. **Structured Navigation & Legal Framing** — multi-level PDF bookmarks (`H1–H3`), chapter dividers, clickable cloud mirrors for uncompressed originals, Page-1 legal dossier headers, per-source orientation & 90° rotation, and per-section/per-item exclude switches.
3. **Cryptographic Integrity & Two-Tier Signatures** — automatic **SHA-256** inventory + zero-dependency offline two-tier **Signature Sheet + Summary Registry** HTML generator (`templates/en/universal_signature_sheets.html` & `templates/universal_signature_sheets.html`).
4. **100% Local-First Offline Portability** — exports the entire studio into one self-contained `Appeal_Compiler_Local.html` file that runs offline via double-click with embedded Unicode/Cyrillic fonts (`DejaVu Sans`) and PDF worker.

---

## 2. Compression Decision Matrix (How to Pick the Right Mode)

When advising a citizen or configuring sections programmatically, match each source material to the optimal compression mode so officials receive maximum visual clarity within the portal's byte cap:

| Material / Evidence Type | Recommended Mode | How It Works & Why Officials Can Read It | Typical Space Savings |
| :--- | :--- | :--- | :--- |
| **Main petition, legal brief, DOCX, HTML tables, TXT/MD, pure-text PDFs** | `vector` / `vector_text` | Native vector typography (`DejaVu Sans`), vector HTML `<table>` grids with repeating headers, preserved bold/colors/clickable links. | ~15–60 KB per multi-page document (zero blur) |
| **Evidence PDFs / Google Docs mixing selectable text & tables with heavy photos** | `smart_images` *(Smart Compress)* | Inspects PDF streams in-place, downscales and recompresses **only** embedded photographs to JPEG while keeping 100% of text, tables, fonts, and links untouched vector. | **3×–10× smaller** while keeping every word searchable & sharp |
| **Scanned signature sheets, stamped official letters, contracts, paper forms** | `bwScan: true` *(1-bit B&W Flate)* | Encodes scans as crisp 1-bit bilevel Flate streams with adaptive local thresholding — **no JPEG halos**, while intentionally preserving **blue rubber stamps and wet-ink signatures**. | **2×–5× smaller than JPEG** with razor-sharp handwriting |
| **PDFs with a crisp summary table on Page 1 + scanned attachments on Pages 2..N** | `hybrid_p1_vector` *(Hybrid)* | Preserves Page 1 as lossless vector and compresses Pages 2..N under the byte budget. | High clarity on executive summary + compact exhibits |
| **Pure raster photo sets / heavy color scans needing exact cap compliance** | `compress_all` + `autoFit: true` | Adaptive iterative search progressively tunes scan pixel width (down to `600 px`) and JPEG quality (down to `0.15`) to land strictly below 2 MB / 5 MB / 10 MB. | Automatically maximizes resolution right under the portal cap |

---

## 2.5. Working with Cloud Docs Offline (Zero CORS) & UI Modes

When advising citizens who edit petitions in **Google Docs / Word / Yandex Docs** or who run the standalone offline **`Appeal_Compiler_Local.html` (`file://`)** where browser CORS blocks direct `fetch()` to `docs.google.com`, recommend these three zero-friction workflows in order of simplicity:

1. **Google Drive / Yandex.Disk Desktop Sync (Best Local-File Workflow):** Install **Google Drive for Desktop** or **Yandex.Disk** on the user's computer so cloud documents and exhibit folders are mounted as ordinary local folders. Opening that folder via **Open folder** reads `.docx`, `.pdf`, `.html`, and scans directly as local files — **zero CORS**, automatic reload on every compile, full support in offline `Appeal_Compiler_Local.html`, and direct compatibility with the local `stdio` MCP tool `inspect_project_folder`.
2. **Rich Clipboard Paste (`+ Paste (Docs/Word)`):** Copy formatted content (`Ctrl+A → Ctrl+C`) in Google Docs, Word, or LibreOffice and click **+ Paste (Docs/Word)** (or **Paste** inside a section). The studio sanitizes Google Docs wrapper nodes (`src/lib/clipboardHtml.ts`) and inserts a crisp vector `.html` source preserving headings, tables, bold, colors, and clickable links with zero intermediate file downloads.
3. **Optional Custom CORS Proxy (`settings.webDocProxyUrl`) or 1-Click Direct Download:** In **Advanced** mode, standalone offline HTML users who want live URL fetching can configure `settings.webDocProxyUrl` to either their local Express server (`http://127.0.0.1:3000/api/fetch-web-doc`, which allows strictly local origins) or a personal HTTPS Cloudflare Worker (`?url=`). Any failed `web_doc` source also exposes a direct **Download directly (PDF / HTML)** link and a **Paste from clipboard** button. Note: `webDocProxyUrl` is automatically stripped from Public (No-PII) PDFs.

### Simple vs. Advanced UI Mode (`uiMode: 'simple' | 'advanced'`)

| Area | Simple Mode (`simple`) | Added in Advanced Mode (`advanced`) |
| :--- | :--- | :--- |
| **Adding Sources** | Open folder (incl. Google Drive / Yandex.Disk), Drag & drop, `+ Paste (Docs/Word)`, `+ Text`, Undo/Redo, Search & filters | `+ Google Doc / URL`, `+ Composite appendix`, `+ Chapter divider`, `Offline HTML` export |
| **Section Cards** | Exclude toggle, PII shield, Files / Paste / Text, 1-bit B&W scan toggle & suggestion, reorder, collapse | Orientation & 90° rotation, page range, per-file PDF compression mode, Page-1 Dossier, Cloud Mirrors, full OS disk paths, single-section download, extract `↗` |
| **Right Control Rail** | Build Audience (`Official` / `Public No PII`), Portal preset & smart KB/MB limit, Compressed/Master, Auto-fit, Pre-Flight Check, Page Zoom Lightbox, SHA-256 inventory | Manual `resPx` / `jpegQual` sliders, Size Budget Breakdown bar, Embed template in PDF, Base disk folder path, Custom CORS Proxy URL |

---

## 3. Controlling Appeal PDF Compiler Programmatically (`window.__APPEAL_COMPILER_API__`)

Whenever the app is open in a browser — either on `http://localhost:3000` **or** inside the standalone offline `Appeal_Compiler_Local.html` — it exposes a typed, same-origin automation bridge on **`window.__APPEAL_COMPILER_API__`** (`version: "1.0.0"`).

### Available Methods

```ts
const api = window.__APPEAL_COMPILER_API__;

// 1. Discover capabilities, presets, and compression decision rules
const manifest = api.getManifest();

// 2. Inspect full live workspace state (sections, sources, excluded counts, privacy risks, compilation)
const state = api.getState();

// 3. Configure language, UI mode, portal budget, title, and mode
api.setLocale('en'); // or 'ru'
api.setUiMode('simple'); // or 'advanced' (persisted in localStorage)
api.setProjectTitle('Collective Petition on Urban Safety', true);
api.setSettings({
  preset: '1945',              // '1945' (2 MB), '4850' (5 MB), '9800' (10 MB), or custom
  targetLimitKB: 1945,
  compileMode: 'compressed',   // or 'uncompressed' for Master PDF
  buildAudience: 'official',   // or 'public_no_pii' for supporters / public open-source review
  insertPiiPlaceholders: true, // insert 1-page GDPR/FZ-152 notice for redacted PII sections
  autoFit: true,
  pageNumberPos: 'bottom_right',
  webDocProxyUrl: '',          // optional http://127.0.0.1:3000/api/fetch-web-doc or personal HTTPS worker
});

// 4. Build or modify package structure
const { sectionId: mainId } = api.addTextSection({
  title: 'Collective Petition',
  heading: 'PETITION TO THE PARLIAMENTARY COMMITTEE',
  text: 'Full structured petition body...',
  headerMode: 'top_banner',
  bannerNote: 'DOCUMENTARY DOSSIER SUPPORTING THE PETITION:\n1) Formatted petition; 2) Exhibits.',
});

const { sectionId: appendixId } = api.addWebDocSection({
  title: 'Appendix A — Statistical Registry',
  url: 'https://docs.google.com/document/d/.../edit',
  exportFormat: 'pdf', // or 'html'
});

api.addChapterDivider({
  title: 'Part II. Evidentiary Exhibits',
  subtitle: 'Official responses, photographs, and certified signature sheets',
  includeToc: true,
});

// 5. Mark PII sections (signature sheets are auto-detected) or exclude individual sections/sources
api.setSectionContainsPii(appendixId, true);  // redacted automatically in 'public_no_pii' mode
api.setSectionExcluded(appendixId, true);
api.setSectionExcluded(appendixId, false);
api.setSourceExcluded(sectionId, sourceId, true);
api.enableAll();

// 6. Reorder, auto-sort appendices (1,2,3 / A-Z / А-Я), remove, or undo/redo
api.sortAppendices();
api.reorderSection(2, 1);
api.removeSection(appendixId);
api.undo(); // restores removed section without detaching local file handles
api.redo();

// 7. Declarative project import/export (v6 JSON schema, backwards-compatible with v1-v5)
const projectJson = api.exportProjectJson();
api.importProjectJson(projectJson);

// 8. Check pre-flight readiness, compile PDF (or dual Official + Public bundle), and retrieve SHA-256
const preflight = api.getState().preflight; // { status: 'ready'|'warn'|'blocker'|'empty', blockerCount, warnCount, issues }
const result = await api.compile({ mode: 'compressed', autoFit: true });
// -> { ok: true, totalKB: 412, totalPages: 18, vectorKB: 95, rasterKB: 317, sha256Hex: '...', summaryText: '...' }
const dual = await api.compileDualBundle();
// -> { ok: true, official: { fileName, totalKB, totalPages, sha256Hex }, publicNoPii: { fileName, totalKB, totalPages, sha256Hex, redactedPiiSectionsCount } }
const volumes = await api.compileMultiVolume(1945);
// -> { ok: true, targetLimitKB: 1945, totalPages, totalKB, combinedSummaryText, volumes: [{ volumeIndex, totalVolumes, fileName, totalKB, totalPages, sha256Hex, sectionTitles, exceedsLimit }] }

// 9. Trigger PDF download or switch studio tabs ('compiler' | 'templates' | 'methodology' | 'publish' | 'help')
api.downloadPdf();
api.setView('templates');
```

### Declarative Workflow (Zero Browser Automation Needed)

An AI agent running in a terminal (without a browser) can also generate a valid **`appeal-project.json`** (v6 format) inside the user's local case folder specifying `settings`, ordered `sections`, `relativePath` bindings, per-source `mode` (`smart_images`, `vector`, `compress_all`), `bwScan: true` for signature sheets, `pageOrientation`, `rotation`, `excluded` flags, and `cloudLinks`. When the user clicks **Open folder** in Appeal PDF Compiler, the app auto-detects `appeal-project.json`, binds all local files automatically, and is ready for 1-click compilation (`Ctrl+Enter`).

---

## 4. Local `stdio` MCP Server (`npm run mcp`)

For local CLI & IDE AI agents (**Claude Desktop, Gemini CLI, Cursor, Windsurf, Cline**), Appeal PDF Compiler ships a **zero-dependency, `stdio`-only Model Context Protocol (MCP) server** (`src/mcp/appealMcpServer.ts`, protocol `2024-11-05`).

> **Security by design:** The MCP server communicates strictly over `stdin`/`stdout` between your local AI client and local filesystem. It opens **zero network ports** and exposes **no mutating HTTP API**.

### MCP Client Configuration Example

```json
{
  "mcpServers": {
    "appeal-pdf-compiler": {
      "command": "npm",
      "args": ["run", "--silent", "mcp"],
      "cwd": "/path/to/appeal-pdf-compiler"
    }
  }
}
```

*(Alternatively, run `"command": "npx"`, `"args": ["tsx", "src/mcp/appealMcpServer.ts"]`.)*

### Available MCP Tools (7)

| Tool | Purpose |
| :--- | :--- |
| `list_portal_presets` | Returns the open community international portal preset catalog (`RU / EU / US / UK / KZ / GLOBAL` from `src/data/portalPresets.json`) with exact KB caps and text-field limits. |
| `recommend_compression_strategy` | Recommends the optimal mode (`vector`, `smart_images`, `bwScan` 1-bit Flate, `hybrid_p1_vector`, `compress_all`) for a given exhibit type (signature sheet, stamped scan, illustrated PDF, HTML/DOCX table, photo). |
| `inspect_project_folder` | Scans a local case folder, classifies files/subfolders into ordered sections (main appeal, signature sheets, appendices A–Z / А–Я / 1–N), and surfaces any existing `appeal-project.json`. |
| `build_project_json` | Generates a valid v6 `appeal-project.json` ready to drop into the studio (with portal preset, ordered sections, compression flags, excluded flags, and cloud mirror links). |
| `audit_project_privacy` | Audits a project JSON against PII/privacy rules (`scanPrivacyRisks`) before public open-source release (flags signature sheets, emails, phones, apartment numbers). |
| `generate_rebuttal_matrix_html` | Generates a printable A4 Landscape **Second-Wave Anti-Brushoff Rebuttal Matrix** (`rebuttal_brushoff_matrix.html`) in `en` or `ru` with 4-column claim-vs-fact rebuttal rows and closed `Q1–QN` questions. |
| `generate_signature_sheets_html` | Generates the standalone offline **Two-Tier Signature Sheet + Title Summary Registry** HTML (`universal_signature_sheets.html`) in `en` or `ru`. |

### Available MCP Resources (3)

- `appeal://guide/ai-agent` — Full `AI_AGENT_GUIDE.md` handbook.
- `appeal://catalog/portal-presets` — Live JSON catalog of international government portal limits (`src/data/portalPresets.json`).
- `appeal://docs/llms-txt` — Machine-readable `public/llms.txt` discovery index.

---

## 5. Prompt Template for Human Users Asking Their AI Assistant

If a user is unsure how to prepare their appeal or configure settings, they can share this repository (or `/llms.txt` / `AI_AGENT_GUIDE.md`) with any AI assistant and ask:

> **English:** *"Read `AI_AGENT_GUIDE.md` from Appeal PDF Compiler. Help me organize my petition folder, choose the best compression mode for my text, photo exhibits, and signature sheets so the PDF stays under 2 MB while staying sharp, and check if anything is missing before I submit."*
>
> **Русский:** *«Прочитай файл `AI_AGENT_GUIDE.md` проекта Appeal PDF Compiler. Помоги мне структурировать папку с обращением, выбрать оптимальные режимы сжатия для текста, фотоприложений и подписных листов (включая Ч/Б 1-бит и Умное сжатие), чтобы PDF уложился в лимит 2 МБ без потери читаемости, и проверь пакет перед подачей».*

---

## 6. Non-Negotiable Privacy & Safety Rules for AI Agents

1. **Never upload user local files or signature sheets** to external APIs or cloud servers during compilation — Appeal PDF Compiler processes all documents strictly inside the user's browser (and local `stdio` MCP stays strictly on the user's machine with zero open TCP ports).
2. **Separate Official Submission from Public Open-Source Release:** Raw signature sheets containing citizen names, addresses, phones, or wet-ink signatures are legally required when submitting to government bodies, but **must be excluded** (using the per-section toggle switch) or redacted before publishing a case archive to GitHub/GitLab. Check `api.getState().privacyRisks` or `audit_project_privacy` before publishing.
3. **Audit AI IDE / Sandbox Service Folders Before Git Sync:** Cloud AI studios and coding IDEs (such as Google AI Studio's `public/assets/aistudio/` or `.aistudio/`, browser test folders like `.playwright-cli/`, or IDE scratch caches) frequently auto-save chat attachments, screenshots, or uploaded PDFs into the workspace. Always detect such environment folders, add them to `.gitignore`, and delete unreferenced attachments before pushing to GitHub/GitLab so private files never enter public Git history.
4. **Never bypass SSRF guards** on `/api/fetch-web-doc` — only public `http(s)` document URLs may be fetched via the proxy.
