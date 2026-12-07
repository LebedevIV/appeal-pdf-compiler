<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# 02. Institutional Routing & Anti-Deflection Procedure

Even well-documented petitions fail when routed to the wrong administrative channel or bounced back to the very body whose lack of authority caused the problem.

---

## 1. Frame Systemic Issues as "Legislative / Regulatory Proposals", Not "Individual Complaints"

* **Individual Complaint ("Complaint"):** Intake clerks routinely forward complaints downward to local enforcement bodies, which reply that existing law gives them no mandate.
* **Systemic Proposal ("Proposal / Rulemaking Comment"):** Explicitly frame the submission as a **legislative or regulatory amendment proposal** addressed to the parliamentary committee, ministry, or rulemaking docket that actually holds statutory competence.

---

## 2. Prevent Circular Forwarding (Anti-Bounce Clause)

Most administrative procedure laws forbid forwarding a petition to an agency whose actions, inaction, or lack of jurisdiction are the subject of the appeal. Include an explicit **routing safeguard** in the operative prayer for relief:

1. Attach prior written replies from lower agencies confirming they lack statutory powers (Level 2 evidence).
2. State explicitly in the requests section: *"Because the municipal/regional agency has already confirmed in writing (Appendix B) that it lacks statutory authority, please do not re-route this proposal back to that agency."*
3. Cite the active bill number, regulatory docket ID, or parliamentary committee name so clerks register the package directly into the legislative record.

---

## 3. Structure the Operative Requests Clearly

End the main petition with numbered, verifiable action items:
1. **Attach** the package and analytical appendices to the relevant committee or public-consultation docket.
2. **Record** each proposed amendment in the official summary of public comments.
3. **Provide** a reasoned written response within the statutory deadline, specifying which recommendations are accepted or rejected and why.

---

## 4. Portal Attachment & Text-Field Limits

| Portal Type | Web-Form Text Limit | Attachment Cap | Recommended Compiler Target |
| :--- | :--- | :--- | :--- |
| **Strict Parliamentary Portal** (e.g. State Duma `priemnaya.duma.gov.ru`) | **55,000 characters** (plain text only) | 2 MB (single file) | **1945 KB** (safely under 2,000,000 bytes) |
| **Executive Ministries / Agencies** | Typically 2,000–5,000 characters | 5 MB | **4850 KB** |
| **Public Rulemaking / Consultation Portals** | Varies by docket | 10 MB | **9700 KB** |

> **Formatting Tip:** Because plain-text web forms strip bold styling, tables, and clickable links, submit the full plain-text petition (within the 55,000-character cap) in the portal box and enable the **Dossier** frame on section 1 in Appeal PDF Compiler to attach a cleanly formatted Documentary & Analytical Dossier with tables, signature sheets, and appendices.

---

## 5. Anti-Brushoff Protocol & Second-Wave Escalation

When an agency responds with a generic brush-off (*"routine measures are underway"*, *"taken into consideration"*), do not start over — launch a **Second-Wave Escalation**:

1. **Closed Numbered Question Matrix (`Q1–Q5`):** End every petition with 3–5 concrete questions tied to exact pages and bookmarks inside your compiled PDF (*"See Exhibit B, pp. 8–11"*). Leaving even one numbered item unanswered creates objective, documentary proof of incomplete administrative review for an ombudsman, inspector general, prosecutor, or court.
2. **Point-by-Point Brush-Off Rebuttal Table:** Open the **Rebuttal Matrix (2nd Wave)** tab inside **Templates** (`templates/en/rebuttal_brushoff_matrix.html`) and align four columns side by side: *Citizen Argument & Dossier Page → Verbatim Quote from Agency Reply → Factual/Legal Contradiction → Specific Corrective Demand*.
3. **One-Minute Supervisory Dossier Assembly:** Use the compiler's **per-section exclude switches** to toggle off secondary exhibits without deleting files, place the scanned agency reply on top in **1-bit B&W Flate** mode (~30–50 KB/page with crisp stamps & signatures), and prepend your vector Rebuttal Matrix HTML for immediate escalation.

