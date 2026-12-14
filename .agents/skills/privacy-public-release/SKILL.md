---
name: privacy-public-release
description: Audit and sanitize a civic appeal project and compiled PDF before public open-source release (GitHub, GitVerse, media, supporters) under FZ-152 / GDPR using audit_project_privacy, inspect_pdf_file, Public (No-PII) builds, Visual PII Redaction, and Release ZIP packaging. Use when preparing a public version without personal data, verifying PDF SHA-256 hashes, checking metadata/disk-path leaks, or auditing AI IDE sandbox folders before Git push. Triggers - "public no pii", "audit privacy", "FZ-152", "GDPR redact", "публичная версия без ПДн", "проверить на ПДн", "проверить PDF SHA-256", "релиз на GitHub".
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

# Privacy & Public Release Audit Workflow (FZ-152 / GDPR · Advisory)

> **Guidance Policy (`advisory` · optional · `model-judgment-within-invariants`)**: The **Hard Invariants** below are non-negotiable legal/privacy boundaries. The step-by-step workflow underneath is an **optional baseline recipe** that newer or stronger AI models may freely adapt as long as every invariant holds.

Ensure a clear separation between the **Official** filing (sent confidentially to government authorities) and the **Public (No-PII)** archive (shared with supporters, journalists, or public Git repositories).

## Hard Invariants (Non-Negotiable)

1. **Zero Personal Data in Public Releases:** Citizen full names, residential addresses, apartment numbers, phone numbers, personal emails, IDs, and wet-ink signatures belong exclusively in the confidential Official PDF — never in public PDFs, project JSON snapshots, or Git history.
2. **Never Expose Private Local Paths, Proxies, or Raw Citizen PII to AI Context:** Strip `projectBaseDir`, `absolutePath`, `piiMaskPhrases`, and custom `webDocProxyUrl` from public PDFs and DOM summaries. Prefer blind browser-local scanning (`appeal_scan_and_mask_text_pii` and `appeal_detect_pii_candidates`) so external AI agents never receive raw addresses/phones.
3. **Irreversible Burn-In with High-DPI Clarity & Leak-Proof Searchable Text:** When a scan or PDF page mixes public facts with personal details, use visual redaction boxes (`setSourceRedactions` / UI **Redact PII**) with scope `public_only` (Public build only) or `all_builds` (burned into BOTH Official & Public PDFs). Choose a 100%-opaque burn-in style via `settings.redactionStyle` (`graphite_pii` calm slate + `PII REDACTED`/`ПДн скрыты` stamp by default, `light_framed_pii`, or `solid_black`). Redacted PDF pages burn pixels irreversibly, keep a protected high-DPI clarity floor (`>= 1850 px` / `q >= 0.74`, or `~2100 px` 1-bit B&W), and reconstruct an invisible (`3 Tr`) searchable/copyable Unicode text layer strictly for non-redacted surrounding text (zero PII left in pixels or text).

## Optional Baseline Workflow (Adapt Freely)

1. **Audit `appeal-project.json` Structure**
   - Call MCP tool `audit_project_privacy({ projectFilePath, locale })` (or read `api.getState().privacyRisks` in browser).
   - Review every flagged risk (`signature_sheet`, `email`, `phone`, `address`).
   - Mark entire sensitive sections (especially Signature Sheets and Summary Registries) with `containsPii: true` (or `excluded: true` if not needed in a specific build).

2. **Mask Personal Strings in the Main Petition OR Apply Visual Redaction (Any PDF / Image / Google Doc PDF)**
   - **Only 1–2 personal lines (home address, personal email, phone) in the main petition or DOCX/HTML/TXT/Google Doc?** Do **not** mark the entire section with `containsPii: true` (which replaces the whole section with a 1-page placeholder when zero visual boxes exist). Instead, run **blind 100% browser-local contact scanning** via `await api.scanAndMaskTextPii({ autoApply: true })` (WebMCP: `appeal_scan_and_mask_text_pii` — automatically merges detected personal emails, phones, residential addresses, and IDs into local `settings.piiMaskPhrases` and returns ONLY PII-free category counts), or configure explicit strings via `api.setPiiMaskPhrases([...])` / WebMCP `appeal_set_pii_mask_phrases` (or right-rail **Mask my contacts/strings (Public)** with 1-click **Find contacts**). In `Public (No PII)` builds, DOCX/HTML/TXT/Google Docs/Web-Form text receive pure vector `[PII redacted]` / `[ПДн скрыты]` substitution while PDFs & Google Doc PDFs track those exact phrases dynamically across the PDF text layer and burn them out cleanly. Raw `piiMaskPhrases` are always stripped from public PDF templates and `#appeal-agent-live-state`.
   - **Visual redaction on any PDF, image, or Google Doc PDF:** Run 100% browser-local PDF text-layer PII auto-detection via `await api.detectPiiCandidates({ scope: 'public_only' })` (WebMCP: `appeal_detect_pii_candidates`) or click **Scan PII** (`Найти ПДн`) in the right-rail **Review Queue Showcase** (`Витрина проверки`). It auto-fetches public `web_doc` PDFs if needed and locates personal emails, phones, residential addresses (filtering agency letterheads), and IDs without uploading any data, adding pending AI-suggested boxes (`origin: 'ai_suggested', reviewStatus: 'pending'`).
   - For pure raster scans without a text layer, only call `appeal_inspect_source_page` / `api.inspectSourcePage()` after the user explicitly enables the opt-in `allowAgentPageInspection` toggle (OFF by default under FZ-152), then pass detected boxes via `appeal_set_source_redactions` with `origin: 'ai_suggested', reviewStatus: 'pending'`.
   - Use `appeal_set_review_queue` to publish additional PII-free attention items into the Review Queue Showcase, and include the returned `#review=s<sec>-src<src>-p<page>-r<rect>` deep links in chat replies — clicking any button or link opens **Redact PII** (`Замазка ПДн`) zoomed directly onto the box (`50%–400%` zoom, `Space+drag` pan, drag-to-move + 8 resize handles, **Confirm & Next →** bar) so the human can fine-tune boundaries before compiling.
   - Use `scope: 'public_only'` when PII must stay visible in the confidential Official agency PDF and disappear only in `Public (No PII)` builds, or `scope: 'all_builds'` when a sensitive detail (e.g., personal home address) must be burned irreversibly into BOTH Official and Public PDFs. Originals on disk are never modified; call `api.exportRedactedSourcePdf(sectionId, sourceId)` if you need a standalone clean redacted file for cloud mirrors.

3. **Build Dual Bundle or Release ZIP**
   - Prefer `await api.compileDualBundle()` (generates both Official PDF and `_PUBLIC_NO_PII.pdf` in one pass) or `await api.exportReleaseZip()` (packages Official + Public PDFs, combined SHA-256 inventory, portal web-form text, sanitized project JSON, and `MANIFEST.json`).

4. **Cryptographically Verify & Audit the Final Public PDF**
   - Call MCP tool `inspect_pdf_file({ pdfFilePath, expectedSha256, locale })` or browser `await api.inspectCurrentPdf(expectedSha256)`.
   - Confirm:
     - `sha256Match === 'match'` (when comparing against an inventory or receipt).
     - Zero `risk` findings: no `local_disk_path_in_template`, no `pii_section_present_in_template`, no `personal_author_or_creator`, and no `custom_proxy_in_template`.
     - Portal fit badges (`fits2MB` / `fits5MB` / `fits10MB`) match the target portal.

5. **Audit AI IDE / Sandbox Service Folders Before Git Push**
   - Check the repository/case directory for auto-saved chat attachments or browser captures: `public/assets/aistudio/`, `.aistudio/`, `.playwright-cli/`.
   - Confirm those paths are listed in `.gitignore` and delete any unreferenced user files before committing or pushing.

## References

- `methodology/03-supporters-and-privacy.md` & `methodology/en/03-supporters-and-privacy.md`
- `SECURITY.md` — Local-first privacy guarantees and threat model.
- `src/lib/pdfInspector.ts`, `src/lib/pdfRedaction.ts` & `src/lib/pdfRedactionTextLayer.ts`
