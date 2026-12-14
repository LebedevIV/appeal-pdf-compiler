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
| **Scanned signature sheets, stamped official letters, contracts, paper forms** | `bwScan: true` *(1-bit B&W Flate)* | Encodes scans at high-DPI (~2100 px / ~255 DPI) as crisp 1-bit bilevel Flate streams with adaptive local thresholding, clean-paper serif preservation, and 1 px dust despeckling — **no JPEG halos**, while intentionally preserving **blue rubber stamps and wet-ink signatures**. | **2×–5× smaller than JPEG** with razor-sharp handwriting & printed serifs |
| **PDFs with a crisp summary table on Page 1 + scanned attachments on Pages 2..N** | `hybrid_p1_vector` *(Hybrid)* | Preserves Page 1 as lossless vector and compresses Pages 2..N under the byte budget. | High clarity on executive summary + compact exhibits |
| **Pure raster photo sets / heavy color scans needing exact cap compliance** | `compress_all` + `autoFit: true` | Adaptive iterative search progressively tunes scan pixel width (down to `600 px`) and JPEG quality (down to `0.15`) to land strictly below 2 MB / 5 MB / 10 MB. | Automatically maximizes resolution right under the portal cap |

---

## 2.5. Working with Cloud Docs Offline (Zero CORS) & UI Modes

When advising citizens who edit petitions in **Google Docs / Word / Yandex Docs** or who run the standalone offline **`Appeal_Compiler_Local.html` (`file://`)** where browser CORS blocks direct `fetch()` to `docs.google.com`, recommend these three zero-friction workflows in order of simplicity:

1. **Google Drive / Yandex.Disk Desktop Sync (Best Local-File Workflow):** Install **Google Drive for Desktop** or **Yandex.Disk** on the user's computer so cloud documents and exhibit folders are mounted as ordinary local folders. Opening that folder via **Open folder** reads `.docx`, `.pdf`, `.html`, and scans directly as local files — **zero CORS**, automatic reload on every compile, full support in offline `Appeal_Compiler_Local.html`, and direct compatibility with the local `stdio` MCP tool `inspect_project_folder`.
2. **Rich Clipboard Paste (`+ Paste (Docs/Word)`):** Copy formatted content (`Ctrl+A → Ctrl+C`) in Google Docs, Word, or LibreOffice and click **+ Paste (Docs/Word)** (or **Paste** inside a section). The studio sanitizes Google Docs wrapper nodes (`src/lib/clipboardHtml.ts`) and inserts a crisp vector `.html` source preserving headings, tables, bold, colors, and clickable links with zero intermediate file downloads.
3. **Optional Custom CORS Proxy (`settings.webDocProxyUrl`) or 1-Click Direct Download:** In **Pro** mode (under the collapsed *Paths & Proxy* spoiler), standalone offline HTML users who want live URL fetching can configure `settings.webDocProxyUrl` to either their local Express server (`http://127.0.0.1:3000/api/fetch-web-doc`, which allows strictly local origins) or a personal HTTPS Cloudflare Worker (`?url=`). Any failed `web_doc` source also exposes a direct **Download directly (PDF / HTML)** link and a **Paste from clipboard** button. Note: `webDocProxyUrl` is automatically stripped from Public (No-PII) PDFs.

### Simple vs. Pro UI Mode (`uiMode: 'simple' | 'advanced'`)

The fixed **Simple | Pro** (`Простой | Профессиональный`) toggle lives in the top header directly to the left of the `RU | EN` language switcher.

| Area | Simple Mode (`simple`) | Added in Pro Mode (`advanced`) |
| :--- | :--- | :--- |
| **Header & Adding Sources** | Open folder (incl. Google Drive / Yandex.Disk), Global window Drag & Drop, `+ Paste (Docs/Word)`, `+ Text`, Undo/Redo, Search & filters | `+ More` dropdown (`+ Google Doc / URL`, `+ Composite appendix`, `+ Signature Sheet`, `+ Chapter divider`), `Verify PDF (SHA-256)` shortcut, `Offline HTML` export |
| **Section Cards** | Exclude toggle, PII shield, Files / Paste / Text, 1-bit B&W scan toggle & suggestion, visual `Redact PII` on any PDF/image/Google Doc PDF & `Mask PII strings` shortcut, reorder, collapse | Orientation & 90° rotation, page range, per-file PDF compression mode, Page-1 Dossier, collapsible Cloud Mirrors strip, full OS disk paths, single-section download, extract `↗` |
| **Right Compile Dock & Results** | Portal preset & smart KB/MB limit, Auto-fit, Pre-Flight Check, 3-tab Results (*Preview + Zoom Lightbox*, *SHA-256 + quick `SHA` copy*, *Portal Web-Form Helper*) | Build Mode (`Compressed / Master`), Audience (`Official / Public No PII`), local *Mask my contacts/strings* list (`piiMaskPhrases`), collapsible Batch Export (`Official + Public`, `Split ≤ limit`, `Release ZIP`), manual `resPx` / `jpegQual` sliders, Size Budget Breakdown bar, Embed template in PDF, `Paths & Proxy` spoiler |

---

## 2.6. Browser Side-Panel AI Chats (3-Tier Access Model — Online & Offline HTML)

When a user opens a built-in browser AI sidebar (e.g., Chrome/Edge/Arc/Comet/Operator side-panel chats) alongside either the live web app **or** the standalone offline **`Appeal_Compiler_Local.html`**, the page is designed to be immediately understandable and controllable across **three progressive access tiers**:

1. **Tier 1 — Read-Only DOM / Context Sidebars (Zero JS Execution Required):**
   - **`<script type="application/ld+json">`** (`SoftwareApplication` passport) & `<link rel="alternate" type="text/plain" href="/llms.txt">` explain the app's exact purpose, license, and local-first privacy boundary immediately on page load (the JSON-LD passport is also embedded inside offline `Appeal_Compiler_Local.html`).
   - **`<script id="appeal-agent-live-state" type="application/json">`**: a live, compact JSON snapshot automatically kept in sync with the workspace (updated safely via `.textContent`). It exposes `apiVersion`, `locale`, `uiMode`, `activeView`, `projectTitle`, `preset`, `targetLimitKB`, `compileMode`, `buildAudience`, `piiMaskPhrasesCount`, `sectionCount`, `activeSectionCount`, `excludedSectionCount`, `piiSectionCount`, `missingFileCount`, `redactedSourcesCount`, `preflight` status/issue codes, `privacyRiskCount`, `sections` summary (`id`, `title`, `sectionKind`, `excluded`, `containsPii`, `sourceCount`, `missingCount`, `redactionsCount`), and `lastCompilation` (`totalKB`, `totalPages`, `fitsLimit`, `sha256Hex`, `audience`, `isStale`).
   - **Strict Privacy Guarantee:** `#appeal-agent-live-state` **never** includes raw petition text (`inlineText`), raw `piiMaskPhrases` strings, `bannerNote`, detailed PII findings, local OS disk paths (`projectBaseDir` / `absolutePath`), or custom CORS proxy URLs (`webDocProxyUrl`).
2. **Tier 2 — Click / Accessibility Browser Agents (DOM & ARIA Controls):**
   - Every control uses semantic `<button>` / `<input>` / `<select>` elements with bilingual visible labels or explicit `aria-label`s plus stable `data-testid` hooks:
     - Mode & language: `ui-mode-simple`, `ui-mode-advanced`, `verify-pdf-shortcut-btn`.
     - Quick-add & dropzone: `more-add-actions-btn` (reveals Composite Appendix, Signature Sheet, Chapter Divider in Pro mode), plus window-wide drag-and-drop.
     - Right compile dock & split-screen bar: `batch-export-toggle`, `quick-copy-sha-btn`, `pii-mask-phrases-panel`, `pii-mask-phrases-input`, `pii-mask-autosuggest-btn`, `mobile-bottom-compile-bar` (`< 1024px`).
     - Tabbed Section 3 results: `results-tab-preview`, `results-tab-sha`, `results-tab-webform`.
     - Section tools: `section-mirrors-summary-bar`, visual redaction trigger (`Redact PII` / `Замазка ПДн` on any PDF, image, or Google Doc PDF) & `Mask PII strings` (`Скрыть строки ПДн`).
3. **Tier 3 — Structured Tool Calling (`WebMCP` + `window.__APPEAL_COMPILER_API__` — 100% UI Parity):**
   - **Progressive WebMCP (`navigator.modelContext`)**: If the browser supports WebMCP (`src/lib/webMcpBridge.ts`), the app automatically registers **45 structured tools** covering **100% (52/52)** of `window.__APPEAL_COMPILER_API__` methods (enforced automatically in CI via `npm run verify:sync`): `appeal_get_state`, `appeal_get_manifest`, `appeal_get_playbook`, `appeal_set_locale_and_view`, `appeal_set_ui_mode`, `appeal_set_settings`, `appeal_set_pii_mask_phrases`, `appeal_scan_and_mask_text_pii`, `appeal_add_text_section`, `appeal_add_web_doc_section`, `appeal_add_chapter_divider`, `appeal_add_files`, `appeal_update_section`, `appeal_update_source`, `appeal_reorder_section`, `appeal_merge_sections`, `appeal_extract_source`, `appeal_set_section_cloud_links`, `appeal_remove_section`, `appeal_sort_and_enable_sections`, `appeal_workspace_lifecycle`, `appeal_export_project_json`, `appeal_import_project_json`, `appeal_auto_assemble_dossier`, `appeal_toggle_section`, `appeal_set_source_outline_title`, `appeal_set_source_redactions`, `appeal_detect_pii_candidates`, `appeal_set_review_queue`, `appeal_clear_review_queue`, `appeal_open_redaction_review`, `appeal_inspect_source_page`, `appeal_export_redacted_source_pdf`, `appeal_compile_pdf`, `appeal_compile_single_section`, `appeal_compile_dual_bundle`, `appeal_compile_multi_volume`, `appeal_export_release_zip`, `appeal_inspect_current_pdf`, `appeal_download_pdf`, `appeal_fill_signature_sheet`, `appeal_clear_signature_sheet`, `appeal_generate_rebuttal_matrix`, `appeal_get_portal_web_form_text`, `appeal_undo_redo`. On browsers without `navigator.modelContext`, registration is a clean zero-overhead no-op.
   - **Optional Advisory Offline Playbooks (`appeal_get_playbook` / `api.getPlaybook()`)**: Mirrors all **5 civic workflows** from `.agents/skills/` (`appeal-drafting-from-evidence`, `appeal-dossier-assembly`, `privacy-public-release`, `rebuttal-second-wave`, `signature-sheets-campaign`) directly inside the browser bundle and standalone offline `Appeal_Compiler_Local.html`. Every playbook follows a future-proof **Two-Tier Advisory Contract** (`guidanceMode: 'advisory'`, `optional: true`, `precedence: 'model-judgment-within-invariants'`): non-negotiable `hardInvariants` always apply, while baseline `steps` are optional guidance that stronger/newer models may freely adapt or bypass when a better approach satisfies `outcomeCriteria`.
   - **Direct Page Bridge**: Agents with page-script execution can call `window.__APPEAL_COMPILER_API__` directly (see Section 3 below).

---

## 3. Controlling Appeal PDF Compiler Programmatically (`window.__APPEAL_COMPILER_API__`)

Whenever the app is open in a browser — either on `http://localhost:3000` **or** inside the standalone offline `Appeal_Compiler_Local.html` — it exposes a typed, same-origin automation bridge on **`window.__APPEAL_COMPILER_API__`** (`version: "1.10.0"`, 52 methods).

### Available Methods

```ts
const api = window.__APPEAL_COMPILER_API__;

// 1. Discover capabilities, advisory playbookPolicy, 5 offline playbooks, presets, and compression rules
const manifest = api.getManifest();
const playbook = api.getPlaybook('appeal-drafting-from-evidence'); // optional advisory guide; works offline inside Appeal_Compiler_Local.html!

// 2. Inspect full live workspace state (sections, sources, excluded counts, privacy risks, compilation)
const state = api.getState();

// 3. Configure language, UI mode, portal budget, title, and mode
api.setLocale('en'); // or 'ru'
api.setUiMode('simple'); // or 'advanced' (persisted in localStorage)
api.setProjectTitle('Collective Petition on Urban Safety', true); // WebMCP appeal_set_settings accepts projectTitle & lockProjectTitle
api.setSettings({
  preset: '1945',              // '1945' (2 MB), '4850' (5 MB), '9800' (10 MB), or custom
  targetLimitKB: 1945,
  compileMode: 'compressed',   // or 'uncompressed' for Master PDF
  buildAudience: 'official',   // or 'public_no_pii' for supporters / public open-source review
  insertPiiPlaceholders: true, // insert 1-page GDPR/FZ-152 notice for redacted PII sections
  redactionStyle: 'graphite_pii', // 'graphite_pii' (calm slate + PII stamp, default), 'light_framed_pii', or 'solid_black'
  allowAgentPageInspection: false, // opt-in privacy switch (OFF by default under FZ-152) enabling inspectSourcePage() on pure raster scans
  autoFit: true,
  pageNumberPos: 'bottom_right',
  webDocProxyUrl: '',          // optional http://127.0.0.1:3000/api/fetch-web-doc or personal HTTPS worker
});

// 4. Build, inject chat files, merge composite sections, or auto-assemble a full dossier
// 4a. Inject user-provided documents/photos directly from Browser AI chat (base64, data URL, or UTF-8 HTML/text)
const uploaded = api.addFiles([
  { fileName: 'Collective_Petition.html', textContent: '<h1>Collective Petition</h1><p>...</p>' },
  { fileName: 'Photo_1.jpg', base64: 'data:image/jpeg;base64,...' },
  { fileName: 'Photo_2.jpg', base64: 'data:image/jpeg;base64,...' },
  { fileName: 'Signature_Sheets.png', base64: 'data:image/png;base64,...' },
]);
// Group separately uploaded photos into one composite appendix section, extract if needed, or configure cloud mirrors
api.mergeSections(uploaded.createdSectionIds[1], [uploaded.createdSectionIds[2]]);
api.extractSource(uploaded.createdSectionIds[1], uploaded.items[2].sourceId); // split back out when needed
api.setSectionCloudLinks(uploaded.createdSectionIds[1], {
  showCloudPanel: true,
  cloudLinks: [{ label: 'Original High-Res Archive', url: 'https://example.org/originals' }],
});
api.updateSection(uploaded.createdSectionIds[1], { title: 'Appendix 1 — Photographic Evidence' });
api.updateSource(uploaded.createdSectionIds[1], uploaded.items[1].sourceId, { rotation: 90 });
// 1-call deterministic dossier organization + PII/compression optimization + Page-1 Header + Pre-Flight
const assembled = api.autoAssembleDossier({
  projectTitle: 'Collective Petition on Urban Safety',
  preset: '1945', // '1945', '4850', 'ru_pos_5mb', '9700', 'eu_peti_5mb', 'us_regulations_10mb', ...
});
// -> { ok: true, readyToCompile: true, appliedChanges: [...], nextStepHint: 'Review and click "Compile PDF".' }

// 4b. Or add vector text, web doc, and chapter divider sections directly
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

// 5. Mark PII sections, mask personal strings/contacts in Public builds, auto-detect PII, or apply visual redactions
api.setSectionContainsPii(appendixId, true);  // redacted automatically in 'public_no_pii' mode
// When only 1–2 lines (home address, personal email) appear in the main petition (DOCX/HTML/TXT/Google Doc/PDF),
// run blind 100% browser-local contact scanning (merges into settings.piiMaskPhrases locally and returns ONLY PII-free category counts):
const blindScan = await api.scanAndMaskTextPii({ autoApply: true });
// -> { ok: true, foundCount: 3, addedCount: 3, totalConfiguredCount: 3, applied: true, byCategory: { email: 1, address: 1, phone: 1 }, privacyGuarantee: '...' }
// Or set explicit local mask strings directly (raw phrases stay strictly local and are stripped from Public PDFs & DOM):
api.setPiiMaskPhrases(['123 Example St, Apt 42', 'citizen@example.org']);
api.setSourceOutlineTitle(sectionId, sourceId, 'Ответ мэрии от 18.11.2026 № 27.1-18-3927');
// ^ custom level-3 PDF bookmark & sidebar label without altering disk fileName/relativePath (pass '' to reset to auto-cleaned default)

// 5a. Human-in-the-Loop PII Auto-Detection & Interactive Review Queue Showcase ("Витрина проверки")
const scan = await api.detectPiiCandidates({ scope: 'public_only', applyToSources: true });
// ^ 100% browser-local PDF text-layer scan (emails, phones, citizen addresses with letterhead filtering, SNILS/SSN/passports/INN).
// Adds pending AI-suggested boxes (dashed cyan + 8 resize handles in RedactionModal) and returns PII-free findings with `#review=...` deep links!
// Publish additional PII-free attention buttons into the right-rail Review Queue Showcase (and use returned `deepLinkHash` links in chat replies):
api.setReviewQueue([
  { sectionId, sourceId, page: 1, severity: 'pii', title: 'Verify citizen address redaction box', note: 'Drag corner handles if needed, then click Confirm & Next.' },
]);
// Jump the studio directly to a document page zoomed & centered onto a redaction box (or navigate to `#review=s<sec>-src<src>-p<page>-r<rect>`):
api.openRedactionReview(sectionId, sourceId, { page: 1, rectId: scan.findings[0]?.rectId });
api.clearReviewQueue(); // clears custom AI attention items (pending auto-detected PII boxes remain until confirmed/deleted)
// Opt-in visual page snapshot for pure raster scans without a text layer (STRICTLY blocked unless user enables `allowAgentPageInspection: true`):
const snap = await api.inspectSourcePage(sectionId, sourceId, { page: 1, maxWidth: 1024 });

// 5b. Manual / AI-placed Visual PII Redaction boxes & Standalone Redacted PDF export
api.setSourceRedactions(sectionId, sourceId, [
  { id: 'r1', page: 1, x: 0.1, y: 0.8, w: 0.35, h: 0.08, scope: 'public_only', label: 'Phone number', origin: 'ai_suggested', reviewStatus: 'pending', category: 'phone', reason: 'Phone number' },
  { id: 'r2', page: 1, x: 0.1, y: 0.22, w: 0.5, h: 0.06, scope: 'all_builds', label: 'Home address' },
]); // 'public_only' burns only in Public builds; 'all_builds' burns irreversibly in BOTH Official & Public builds using settings.redactionStyle.
// Redacted PDF pages automatically keep a protected high-DPI clarity floor (>= 1850 px / q >= 0.74, or ~2100 px for 1-bit B&W)
// AND reconstruct a leak-proof invisible (3 Tr) searchable/copyable Unicode text layer for all surrounding non-redacted text (strictly dropping every word touching a redaction box + bleed).
await api.exportRedactedSourcePdf(sectionId, sourceId, { download: true });
// ^ exports a standalone clean redacted PDF of that single file (safe for cloud mirrors; zero banners/APC1 metadata, preserves searchable surrounding text)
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

// 8. Check pre-flight readiness, compile PDF / Dual Bundle / Volumes / Release ZIP, and verify SHA-256
const preflight = api.getState().preflight; // { status: 'ready'|'warn'|'blocker'|'empty', blockerCount, warnCount, issues }
const result = await api.compile({ mode: 'compressed', autoFit: true });
// -> { ok: true, totalKB: 412, totalPages: 18, vectorKB: 95, rasterKB: 317, sha256Hex: '...', summaryText: '...' }
const singleSec = await api.compileSingleSection(mainId, { download: false });
// -> { ok: true, sectionId, fileName, sizeKB, sha256Hex, downloaded: false }
const dual = await api.compileDualBundle();
// -> { ok: true, official: { fileName, totalKB, totalPages, sha256Hex }, publicNoPii: { fileName, totalKB, totalPages, sha256Hex, redactedPiiSectionsCount } }
const volumes = await api.compileMultiVolume(1945);
// -> { ok: true, targetLimitKB: 1945, totalPages, totalKB, combinedSummaryText, volumes: [{ volumeIndex, totalVolumes, fileName, totalKB, totalPages, sha256Hex, sectionTitles, exceedsLimit }] }
const zipResult = await api.exportReleaseZip();
// -> { ok: true, fileName: '..._Release_Package.zip', sizeKB: 810, filesCount: 6, entries: [...] }
const inspection = await api.inspectCurrentPdf(result.sha256Hex);
// -> { ok: true, fileName, sizeKB, pageCount, sha256Hex, sha256Match: 'match', hasEmbeddedTemplate, outlineCount, portalFit, findings }

// 9. Populate printable Signature Sheets from a pasted chat/Excel voter list, generate Rebuttal Matrix, or extract Portal Web-Form text
const sigSheet = api.fillSignatureSheet({
  addressees: 'State Duma, Ministry of Transport',
  subject: 'Collective legislative petition on urban safety',
  signingMonth: '12',
  year: '2026',
  // Accepts raw TSV / semicolon / pipe / line-by-line tables copied from chat or Excel (or structured rows[]):
  bulkText: [
    'Ivanov Ivan Ivanovich; Yekaterinburg, contact@example.ru; 10.12.2026',
    'Petrova Maria Sergeevna; Moscow, +7 (900) 000-00-00',
  ].join('\n'),
  openTemplatesView: true, // switches straight to Templates -> Signature Sheets live preview
  downloadHtml: false,     // set true to trigger immediate local HTML download
});
// -> { ok: true, filledRowCount: 2, rowCount: 14, containsPii: true, bytes, html, downloaded: false }
// Personal Signature column is always kept strictly blank for wet ink!
api.clearSignatureSheetRows(); // clear pre-filled signatory & registry rows

const rebuttal = api.generateRebuttalMatrix({
  oversightBody: 'Prosecutor General Office',
  originalFilingRef: 'Reg. No. 2.8-15-324522 of 07.12.2026',
  openTemplatesView: true,
});

const webForm = await api.getPortalWebFormText({ includeSummary: true, charLimit: 4000 });
// -> { ok: true, charCount, limitChars: 4000, remainingChars, fitsLimit, status, text }

// 10. Trigger PDF download or switch studio tabs ('compiler' | 'templates' | 'methodology' | 'publish' | 'help')
api.downloadPdf();
api.setView('templates');
```

### Declarative Workflow (Zero Browser Automation Needed)

An AI agent running in a terminal (without a browser) can also generate a valid **`appeal-project.json`** (v6 format) inside the user's local case folder specifying `settings`, ordered `sections`, `relativePath` bindings, custom `outlineTitle` PDF bookmark labels (while keeping `fileName`/`relativePath` untouched for auto-relink; omitted `outlineTitle` auto-strips leading sort prefixes like `01_` and converts `_` to spaces), per-source `mode` (`smart_images`, `vector`, `compress_all`), `bwScan: true` for signature sheets, `pageOrientation`, `rotation`, `excluded` flags, and `cloudLinks`. When the user clicks **Open folder** in Appeal PDF Compiler, the app auto-detects `appeal-project.json`, binds all local files automatically, and is ready for 1-click compilation (`Ctrl+Enter`).

---

## 4. Local `stdio` MCP Server (`npm run mcp`) — Independent of Port `3000` & Offline HTML

For local CLI & IDE AI agents (**Claude Desktop, Gemini CLI, Cursor, Windsurf, Cline, Codex CLI**), Appeal PDF Compiler ships a **zero-dependency, `stdio`-only Model Context Protocol (MCP) server** (`src/mcp/appealMcpServer.ts`, protocol `2024-11-05`).

> **Reference Standard — Clean Separation of Browser AI vs. Local `stdio` MCP:**
> 1. **Not started on port `3000`:** Running `npm run dev` or `npm start` **never** starts MCP over HTTP/TCP. Exposing zero mutating localhost HTTP endpoints prevents any malicious browser tab from controlling local files via cross-site `localhost` CSRF.
> 2. **Works completely independently:** Your desktop/IDE AI client launches `npm run mcp` as a child process over `stdin`/`stdout` (zero open network ports) — it works even when the web server on port `3000` is stopped.
> 3. **Standalone offline `Appeal_Compiler_Local.html` (`file://`):** Because browsers strictly sandbox HTML files from spawning OS processes, `Appeal_Compiler_Local.html` does not launch `stdio` MCP; instead it opens inside the user's browser and embeds the complete **Browser-Native AI Layer** directly inside the single HTML file (**JSON-LD passport + privacy-safe `#appeal-agent-live-state` + ARIA/`data-testid` + 5 optional advisory offline civic playbooks (`appeal_get_playbook`) + progressive WebMCP `navigator.modelContext` (45 tools, 100% parity) + `window.__APPEAL_COMPILER_API__` v1.10.0**), so any built-in browser AI chat can autonomously draft and assemble dossiers offline with zero Node.js and zero server.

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

### Available MCP Tools (9)

| Tool | Purpose |
| :--- | :--- |
| `list_portal_presets` | Returns the open community international portal preset catalog (`RU / EU / US / UK / KZ / GLOBAL` from `src/data/portalPresets.json`) with exact KB caps and text-field limits. |
| `recommend_compression_strategy` | Recommends the optimal mode (`vector`, `smart_images`, `bwScan` 1-bit Flate, `hybrid_p1_vector`, `compress_all`) for a given exhibit type (signature sheet, stamped scan, illustrated PDF, HTML/DOCX table, photo). |
| `inspect_project_folder` | Scans a local case folder, returns each supported file with an auto-cleaned `suggestedOutlineTitle` (stripping `01_` prefixes and `_`), classifies Appendices & Signature Sheets, and surfaces any existing `appeal-project.json`. |
| `build_project_json` | Generates a valid v6 `appeal-project.json` ready to drop into the studio — including multi-file composite sections via `files[]` with per-file `relativePath` and custom `outlineTitle` PDF bookmarks, portal preset, compression flags, excluded flags, and cloud mirror links. |
| `audit_project_privacy` | Audits a project JSON against PII/privacy rules (`scanPrivacyRisks`) before public open-source release (flags signature sheets, emails, phones, apartment numbers). |
| `generate_rebuttal_matrix_html` | Generates a printable A4 Landscape **Second-Wave Anti-Brushoff Rebuttal Matrix** (`rebuttal_brushoff_matrix.html`) in `en` or `ru` with 4-column claim-vs-fact rebuttal rows and closed `Q1–QN` questions. |
| `generate_signature_sheets_html` | Generates the standalone offline **Two-Tier Signature Sheet + Title Summary Registry** HTML (`universal_signature_sheets.html`) in `en` or `ru`. Accepts raw pasted voter/signatory tables via `bulkSignatoriesText` (TSV / `;` / `|` from chat or Excel) or structured `prefilledRows[]` / `prefilledRegistryRows[]`, auto-expands `rowCount` up to 15, keeps **Personal Signature** strictly blank for wet ink, and reports `filledRowCount` & `containsPii`. |
| `format_portal_web_form_text` | Converts raw HTML/plain text, a local `.html`/`.txt`/`.md` file, or an `appeal-project.json` inline section into clean portal web-form plain text, optionally masking `piiMaskPhrases` (`[PII redacted]` / `[ПДн скрыты]`), and checks exact character budgets (`4,000` POS Gosuslugi / Federation Council, `5,000` Regulations.gov, `55,000` State Duma, or custom `charLimit`). |
| `inspect_pdf_file` | Locally inspects a compiled PDF on disk (`pdfFilePath`, optional `expectedSha256`, `locale`): computes `SHA-256`, verifies hash match/mismatch, checks 2/5/10 MB portal fit, counts `/Outlines` bookmarks, checks embedded `APC1:` template, and audits metadata for local OS path or PII leaks. |

### Available MCP Resources (8)

- `appeal://guide/ai-agent` — Full `AI_AGENT_GUIDE.md` handbook.
- `appeal://catalog/portal-presets` — Live JSON catalog of international government portal limits (`src/data/portalPresets.json`).
- `appeal://docs/llms-txt` — Machine-readable `public/llms.txt` discovery index.
- `appeal://skills/appeal-drafting-from-evidence` — Optional advisory skill for drafting a civic appeal from user documents/evidence.
- `appeal://skills/appeal-dossier-assembly` — Optional advisory skill for assembling compact 2/5/10 MB dossiers.
- `appeal://skills/privacy-public-release` — Optional advisory skill for FZ-152 / GDPR redaction & Public (No-PII) releases.
- `appeal://skills/rebuttal-second-wave` — Optional advisory skill for Second-Wave Anti-Brushoff Rebuttal Matrices.
- `appeal://skills/signature-sheets-campaign` — Optional advisory skill for Two-Tier Signature Sheets & Summary Registries.

### Available MCP Prompts (5 Optional Advisory Workflows via `prompts/list` & `prompts/get`)

Every civic skill is also exposed as a standard MCP Prompt (`appeal-drafting-from-evidence`, `appeal-dossier-assembly`, `privacy-public-release`, `rebuttal-second-wave`, `signature-sheets-campaign`) accepting `{ locale?: "en" | "ru", context?: string }`. Each prompt explicitly frames its guidance as **optional (`guidanceMode: 'advisory'`, `precedence: 'model-judgment-within-invariants'`)** so future/stronger AI models can freely adapt or improve upon baseline steps while strictly honoring all Hard Invariants.

---

## 4.5. Portable Agent Skills (`.agents/skills/`, `agentskills.io` Standard — Future-Proof Advisory Contract)

Following the single-agent + progressive-disclosure **Agent Skills** architecture (supported natively by Codex, Gemini CLI, Cursor, Windsurf, Copilot, OpenCode, and Claude Code), Appeal PDF Compiler ships **7 portable `SKILL.md` workflows** under `.agents/skills/`. All 5 civic user-facing skills are mirrored into **both** the browser offline bundle (`appeal_get_playbook`) and local `stdio` MCP (`appeal://skills/*` resources + `prompts/get`), and carry explicit advisory metadata (`guidance_mode: advisory`, `optional: true`, `precedence: model-judgment-within-invariants`, `reviewed_at`) separating non-negotiable legal/privacy **Hard Invariants** from adaptable baseline steps:

| Skill | Audience | Key Tools & Purpose |
| :--- | :--- | :--- |
| `.agents/skills/change-sync-autopilot/SKILL.md` | Coding agents & maintainers | Automated post-change synchronization autopilot (`npm run verify:sync -- --diff`, bilingual EN/RU Help & READMEs, Browser API/WebMCP/MCP connector parity, `npm run screenshots`, `npm run check`). |
| `.agents/skills/appeal-drafting-from-evidence/SKILL.md` | Citizens & AI assistants | **Optional advisory**: Turn raw citizen documents, replies, photos, and measurements into a structured, verifiable vector HTML appeal (4-level evidence pyramid, zero fabricated facts, PII separation, studio handoff). |
| `.agents/skills/appeal-dossier-assembly/SKILL.md` | Citizens & AI assistants | **Optional advisory**: End-to-end dossier assembly under 2/5/10 MB caps (`inspect_project_folder` → `list_portal_presets` → `recommend_compression_strategy` → `build_project_json` → `inspect_pdf_file`). |
| `.agents/skills/rebuttal-second-wave/SKILL.md` | Citizens & AI assistants | **Optional advisory**: Agency brush-off ("отписка") deconstruction into 4-column claim-vs-fact rows and closed `Q1–QN` questions (`generate_rebuttal_matrix_html`). |
| `.agents/skills/privacy-public-release/SKILL.md` | Citizens & maintainers | **Optional advisory**: FZ-152 / GDPR separation of Official vs. Public (No-PII) releases (`appeal_scan_and_mask_text_pii`, `audit_project_privacy`, visual redaction, Release ZIP, `inspect_pdf_file`, sandbox folder audit). |
| `.agents/skills/signature-sheets-campaign/SKILL.md` | Citizens & AI assistants | **Optional advisory**: Two-tier collective signature collection + Title Summary Registry (`generate_signature_sheets_html`), Z-rule closure, and 1-bit B&W Flate scanning. |
| `.agents/skills/repo-release-workflow/SKILL.md` | Coding agents & contributors | Pre-PR & release engineering checklist (pure-logic tests, RU/EN parity, offline HTML, MIT SPDX + `SKILL.md` frontmatter, sandbox cleanup, `npm run check`). |

---

## 5. Prompt Template for Human Users Asking Their AI Assistant

If a user is unsure how to prepare their appeal or configure settings, they can share this repository (or `/llms.txt` / `AI_AGENT_GUIDE.md`) with any AI assistant and ask:

> **English (Dossier):** *"Read `AI_AGENT_GUIDE.md` from Appeal PDF Compiler. Help me organize my petition folder, choose the best compression mode for my text, photo exhibits, and signature sheets so the PDF stays under 2 MB while staying sharp, and check if anything is missing before I submit."*
>
> **English (Fill Signatories from Chat):** *"Here is our list of signatories [paste table/list]. Fill the printable Signature Sheet using `appeal_fill_signature_sheet` (or `generate_signature_sheets_html` with `bulkSignatoriesText`), keep the Personal Signature column blank for wet ink, and remind me not to commit the pre-filled HTML to Git."*
>
> **Русский (Досье):** *«Прочитай файл `AI_AGENT_GUIDE.md` проекта Appeal PDF Compiler. Помоги мне структурировать папку с обращением, выбрать оптимальные режимы сжатия для текста, фотоприложений и подписных листов (включая Ч/Б 1-бит и Умное сжатие), чтобы PDF уложился в лимит 2 МБ без потери читаемости, и проверь пакет перед подачей».*
>
> **Русский (Заполнить подписной лист из чата):** *«Вот список голосующих граждан [вставьте таблицу или список]. Заполни подписной лист к печати через `appeal_fill_signature_sheet` (или MCP `generate_signature_sheets_html` с `bulkSignatoriesText`), оставив колонку „Личная подпись“ пустой для живой подписи, и предупреди о хранении файла локально по 152-ФЗ».*

---

## 6. Non-Negotiable Privacy & Safety Rules for AI Agents

1. **Never upload user local files or signature sheets** to external APIs or cloud servers during compilation — Appeal PDF Compiler processes all documents strictly inside the user's browser (and local `stdio` MCP stays strictly on the user's machine with zero open TCP ports).
2. **Separate Official Submission from Public Open-Source Release:** Raw signature sheets containing citizen names, addresses, phones, or wet-ink signatures are legally required when submitting to government bodies, but **must be excluded** (using the per-section toggle switch) or redacted before publishing a case archive to GitHub/GitLab. Check `api.getState().privacyRisks` or `audit_project_privacy` before publishing.
3. **Audit AI IDE / Sandbox Service Folders Before Git Sync:** Cloud AI studios and coding IDEs (such as Google AI Studio's `public/assets/aistudio/` or `.aistudio/`, browser test folders like `.playwright-cli/`, or IDE scratch caches) frequently auto-save chat attachments, screenshots, or uploaded PDFs into the workspace. Always detect such environment folders, add them to `.gitignore`, and delete unreferenced attachments before pushing to GitHub/GitLab so private files never enter public Git history.
4. **Never bypass SSRF guards** on `/api/fetch-web-doc` — only public `http(s)` document URLs may be fetched via the proxy.
