---
name: signature-sheets-campaign
description: Organize a legally defensible collective petition signature campaign using the Two-Tier Signature Sheet + Title Summary Registry system (generate_signature_sheets_html MCP tool), Z-rule closure of unused rows, and 1-bit B&W Flate scanning for compact 2 MB portal uploads. Use when preparing printable signature blanks, coordinating volunteers across neighborhoods/cities, certifying sheets, or digitizing signed pages. Triggers - "signature sheets", "summary registry", "collect signatures", "подписные листы", "сводный реестр", "сбор подписей", "бланк подписей".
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

# Two-Tier Signature Sheets Campaign Workflow (Advisory)

> **Guidance Policy (`advisory` · optional · `model-judgment-within-invariants`)**: Treat the logistics steps below as an **optional baseline playbook**. Stronger models may adapt formatting or guidance freely — **provided every Hard Invariant below is strictly preserved** (blank wet-ink signature column, local-only PII hygiene, `containsPii: true` on signed scans).

Prepare printable, offline-ready signature blanks and certify collective signatures so officials cannot dismiss them as "blank sheets" or reject late volunteer batches.

## Hard Invariants & Why Two-Tier Sheets + Summary Registry

1. **Personal Signature Column Strictly Blank for Wet Ink:** Never fabricate, pre-fill, or digitally paste citizen signatures into the Personal Signature column.
2. **Parallel Volunteer Collection & Late-Batch Registry:** Every `Signature Sheet No. ___` certifies only the signatures on that specific sheet, enabling independent distribution across buildings, districts, or cities; late sheets append cleanly to the Title **Summary Registry (Inventory)**.
3. **Built-In Administrative & Privacy Safeguards:** Every sheet carries a 3–6 line petition subject summary above the table, designates a single authorized reply recipient, and includes explicit addressee-only data-protection consent (FZ-152 / GDPR). Keep pre-filled signatory HTML strictly local and flag signed scans with `containsPii: true`.

## Optional Baseline Workflow (Adapt Freely)

1. **Gather Minimal Campaign Header Fields**
   - Confirm with the user (in `ru` or `en`):
     - `addressees` — Named recipient bodies (e.g., Parliamentary Committee, Ministry, Mayor).
     - `initiator` & `initiatorShort` — Authorized coordinator / reply recipient (or blank mode if filled by hand).
     - `subject` — Concise 3–6 line summary of the petition core demands.
     - `rowCount` (default `14`), `registryRowCount` (default `10`), `blankMode` (`true` for handwritten blank lines), and optional `signingDay` / `signingMonth` / `year`.

2. **Generate or Populate the Standalone Interactive HTML Blanks**
   - **Desktop / IDE (`stdio` MCP):** Call `generate_signature_sheets_html({ locale, addressees, initiator, initiatorShort, subject, sheetNumber, rowCount, registryRowCount, blankMode, signingDay, signingMonth, year, bulkSignatoriesText, prefilledRows, prefilledRegistryRows, writeToFile })`.
     - If the user pastes a raw list or table of voters/signatories directly in chat (from Excel, Google Sheets, Messenger, or plain text), pass it directly to `bulkSignatoriesText` (columns separated by Tab, `;`, or `|`: `Full Name ; City & Contact ; Date` — header rows and leading numbers are stripped automatically and `rowCount` auto-expands up to `15`).
   - **Browser AI / WebMCP / Offline `Appeal_Compiler_Local.html`:** Call WebMCP `appeal_fill_signature_sheet({ bulkText, rows, registryRows, addressees, initiator, subject, signingMonth, signingDay, year, openTemplatesView: true, downloadHtml })` or `window.__APPEAL_COMPILER_API__.fillSignatureSheet(...)` to populate and preview the live **Templates → Signature Sheets** sheet immediately (and `appeal_clear_signature_sheet` / `clearSignatureSheetRows()` to reset).
   - **Manual UI:** Point the user to **Templates → Signature Sheets** or standalone `templates/universal_signature_sheets.html` (RU) / `templates/en/universal_signature_sheets.html` (EN).
   - **Privacy & Wet-Ink Rules:** Leave the **Date** column as a `__.MM.YYYY` placeholder unless all signatories are signing together on a known day, and keep the **Personal Signature** column strictly blank for wet ink. When `containsPii: true` (any pre-filled signatory row), remind the user under FZ-152 / GDPR to keep the resulting HTML strictly local and never commit it to public Git repositories.

3. **Instruct Volunteers on Physical Closure & Certification**
   - **Legible entries:** Full name, city + contact (email/phone/address), date (prefer handwritten day), personal wet-ink signature.
   - **Z-Rule:** Cross out all unused rows diagonally (or with a large `Z`) before certification to prevent post-hoc additions.
   - **Per-Sheet Certification:** Fill sheet number (`#1`, `#2`, ...), signature count in digits and words (e.g., `6 (six)` / `6 (шесть)`), certifier signature, and date.
   - **Title Summary Registry:** List all certified sheets in order and record the grand total of sheets and citizen signatures.

4. **Digitize & Compile Compactly for Strict Portal Limits**
   - Place scans inside a subfolder named `Signature Sheets` / `Подписные листы` (auto-grouped by Appeal PDF Compiler into one composite section with a shifted top banner and automatic `containsPii: true` flag).
   - Enable **`bwScan: true` (1-bit B&W Flate)** — removes gray paper shadows while preserving **blue ink stamps and handwritten signatures** at ~25–60 KB/page, fitting dozens of signed sheets inside a single 2 MB filing.
   - Keep `containsPii: true` enabled so **Public (No PII)** builds automatically replace signature sheets with a 1-page privacy redaction notice.

## References

- `templates/universal_signature_sheets.html` & `templates/en/universal_signature_sheets.html`
- `src/lib/signatureSheetBuilder.ts`
- `methodology/03-supporters-and-privacy.md` & `methodology/en/03-supporters-and-privacy.md`
