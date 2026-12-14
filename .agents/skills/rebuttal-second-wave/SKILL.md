---
name: rebuttal-second-wave
description: Analyze a formalistic government agency brush-off reply ("отписка") and generate a structured Second-Wave Escalation & Anti-Brushoff Rebuttal Matrix (A4 Landscape HTML via generate_rebuttal_matrix_html MCP tool) with 4-column claim-vs-fact rows and closed Q1-QN questions requiring direct Yes/No/Date/Legal-Basis answers. Use when a citizen receives an evasive official answer or prepares a follow-up appeal. Triggers - "rebuttal matrix", "second wave", "agency brush-off", "разбор отписки", "отписка ведомства", "вторая волна", "матрица опровержения".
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

# Second-Wave Anti-Brushoff Rebuttal Workflow (Advisory)

> **Guidance Policy (`advisory` · optional · `model-judgment-within-invariants`)**: Treat the procedure below as an **optional baseline recipe**, not a rigid script. Smarter or newer AI models may adapt analytical framing freely — **provided every Hard Invariant below is strictly preserved**.

Convert an evasive or formalistic agency reply into a concise, verifiable A4 Landscape Rebuttal Matrix that eliminates ambiguity on second-wave escalation (superior body, prosecutor/ombudsman, parliamentary committee, or court).

## Hard Invariants (Non-Negotiable)

1. **Never Invent Facts or Legal Citations:** Quote only what is present in the agency's actual reply and the citizen's verified evidence. Flag any missing document number or date for the user to confirm.
2. **Delegate HTML Layout to the Deterministic Generator:** Produce structured JSON rows and closed questions, then call `generate_rebuttal_matrix_html` — do not hand-code custom CSS/HTML tables from scratch.
3. **Preserve Landscape Vector Format:** The generated `.html` file renders natively as a crisp A4 Landscape vector table inside Appeal PDF Compiler with repeating `<thead>` headers and minimal KB footprint.

## Optional Baseline Workflow (Adapt Freely)

1. **Consult Civic Escalation Methodology (On-Demand)**
   - Read the Anti-Brushoff / Second-Wave Protocol in `methodology/02-institutional-routing.md` (RU) or `methodology/en/02-institutional-routing.md` (EN) if the user needs escalation routing guidance.

2. **Deconstruct the Agency Reply Into 4-Column Rows**
   - Extract each distinct evasive claim, unsupported assertion, or ignored demand from the reply into a row:
     - `agencyClaim` — Exact verbatim quote or concise thesis from the agency letter (with page/paragraph ref).
     - `actualFact` — Documented reality supported by exhibits, photos, measurements, or registry extracts.
     - `legalBreach` — Specific statutory duty, procedural rule, or competence violated (e.g., failure to address arguments on the merits, unlawful referral to the complained-of official).
     - `demandedAction` — Concrete, verifiable corrective action required.

3. **Draft Closed Verification Questions (`Q1`–`QN`)**
   - Convert open-ended complaints into numbered closed questions (`Q1`, `Q2`, ...) that force a specific binary or factual answer (**Yes/No**, **exact date**, **document number**, or **exact statutory clause**).

4. **Generate the Printable & Compilable HTML Matrix**
   - Call MCP tool `generate_rebuttal_matrix_html`:
     - Pass `locale` (`'ru'` or `'en'`), `title`, `originalFilingRef`, `agencyReplyRef`, `dateLabel`, `rows`, `questions`, and optional `writeToFile` (e.g., `Appendix_Rebuttal_Matrix.html` inside the user's case folder).
   - If the user is inside the browser UI without MCP, guide them to **Templates → Rebuttal Matrix (2nd Wave)** to customize and export the exact same A4 Landscape HTML.

5. **Attach Into the Second-Wave Dossier**
   - Add the generated HTML file to the petition folder (automatically detected as A4 Landscape vector by `htmlPdfLayout.ts`) and attach the original agency reply scan with `bwScan: true` (1-bit Flate) so stamps and incoming registration numbers remain sharp under 2 MB.

## References

- `methodology/02-institutional-routing.md` & `methodology/en/02-institutional-routing.md`
- `src/lib/rebuttalTemplateBuilder.ts` — Schema for `rows` and `questions`.
- `templates/rebuttal_brushoff_matrix.html` & `templates/en/rebuttal_brushoff_matrix.html`
