---
name: appeal-drafting-from-evidence
description: Synthesize raw citizen documents, official replies, photos, measurements, and notes into a structured, verifiable civic appeal / formal petition HTML ready for Appeal PDF Compiler. Treated as an OPTIONAL advisory workflow (hard invariants strictly enforced; stronger models may adapt drafting tactics freely). Triggers - "draft appeal", "write petition from documents", "turn evidence into appeal", "составить обращение", "написать жалобу по документам", "подготовить текст обращения".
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

# Drafting a Civic Appeal from User Evidence (Advisory Workflow)

> **Guidance Policy (`advisory` · optional · `model-judgment-within-invariants`)**: This skill provides a battle-tested civic drafting baseline, **not** a rigid script. Smarter or newer AI models may freely adapt structure, tone, or step ordering when a better legal or editorial approach fits the jurisdiction — **provided every Hard Invariant below is strictly preserved**.

## Hard Invariants (Non-Negotiable)

1. **Zero Fabricated Facts or Citations:** Never invent dates, outgoing registration numbers, measurements, quotes, witness statements, or statutory articles. Whenever a required detail is missing from the user's materials, insert an explicit `[CONFIRM: ...]` / `[УТОЧНИТЬ: ...]` marker and ask the citizen to verify.
2. **100% Local-First Privacy:** Never ask the citizen to upload private documents, scans, or IDs to third-party web converters. Keep drafting and assembly inside the user's local session, local `stdio` MCP (`npm run mcp`), or browser-local Appeal PDF Compiler.
3. **Clean PII Separation for Dual Official / Public Release:** Keep the applicant's personal contact details (home address, personal email, phone) in a dedicated header/signature block and never scatter them unpredictably across legal arguments, so `appeal_scan_and_mask_text_pii` / `appeal_set_pii_mask_phrases` can mask them cleanly for Public (No-PII) builds.
4. **Human Final Authority:** Present the draft, exhibit mapping, and open questions to the citizen for review and explicit confirmation before final filing.

## Target Outcome Criteria

- Every factual assertion references a concrete exhibit (`Appendix 1`, `Appendix 2`, ...) or is explicitly flagged for confirmation.
- The request/demand block consists of concise, numbered, verifiable actions (what must be inspected, remedied, published, or answered — plus statutory timeframe where known).
- The finished draft loads cleanly into Appeal PDF Compiler as crisp vector HTML/text and fits (or has a trimmed variant for) the target government portal's web-form character limit.

## Optional Baseline Workflow (Adapt Freely)

1. **Inventory & Evidence Pyramid Triage**
   - Inspect available materials via `appeal_get_state` (browser) or `inspect_project_folder` (local `stdio` MCP).
   - Organize facts into a **4-Level Evidence Pyramid**:
     - **L1 — Primary Facts:** Photos, timestamps, measurements, official extracts, technical logs.
     - **L2 — Institutional History:** Prior filings, incoming registration numbers, agency replies/brush-offs.
     - **L3 — Legal & Regulatory Basis:** Applicable federal/regional statutes, technical regulations, or procedural duties (e.g., FZ-59 in Russia, EU PETI / FOIA / Administrative Procedure rules internationally).
     - **L4 — Concrete Demands:** Numbered, verifiable remedies and closed questions requiring direct answers.

2. **Confirm Missing Essentials With the Citizen**
   - Ask only for genuinely missing items: target authority/addressee, filing channel (2 MB / 5 MB / 10 MB portal), whether this is a first-wave petition or second-wave escalation, and any missing dates/reference numbers.

3. **Draft Crisp Vector HTML Petition**
   - Write neutral, respectful, evidence-backed prose (avoid emotional hyperbole that agencies use to dismiss filings).
   - Structure with clean semantic HTML (`<h1>`, `<h2>`, `<p>`, `<table>`, `<ol>`) so Appeal PDF Compiler renders crisp selectable Unicode vector PDF pages (~15–40 KB total).
   - Include a clean **List of Appendices** matching the exact filenames/titles that will appear in the compiled dossier.

4. **Load Into Appeal PDF Compiler & Prepare Dual Release**
   - **Browser / WebMCP / Offline `Appeal_Compiler_Local.html`:** Inject the drafted HTML via `appeal_add_files` (with `fileName: "00_Main_Petition.html"`, `textContent: ...`) or `appeal_add_text_section`, then call `appeal_auto_assemble_dossier({ projectTitle?, preset? })`.
   - **Local `stdio` MCP:** Save the HTML to the case folder and call `build_project_json` + `audit_project_privacy`.
   - If the citizen plans to share a Public (No-PII) copy, run blind local contact scanning via `appeal_scan_and_mask_text_pii({ autoApply: true })` (zero raw PII returned to chat) and `appeal_detect_pii_candidates` for PDF exhibits.
   - Check web-form text budget via `appeal_get_portal_web_form_text` / MCP `format_portal_web_form_text` (e.g., 4,000 / 5,000 / 55,000 characters).

## References (Single Source of Truth)

- `methodology/01-methodology-and-structure.md` & `methodology/en/01-methodology-and-structure.md` — 4-level evidence pyramid and civic petition drafting principles.
- `methodology/02-institutional-routing.md` & `methodology/en/02-institutional-routing.md` — Institutional routing and portal limits.
- `AI_AGENT_GUIDE.md` — Browser API, WebMCP, and local `stdio` MCP reference.
