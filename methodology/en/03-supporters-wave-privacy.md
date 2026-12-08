<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# 03. Collective Support Waves, Signature Integrity & Data Privacy

Collective civic action multiplies institutional attention when organized cleanly — while strict data-protection discipline protects signatories from unauthorized disclosure.

---

## 1. Coordinating a Supporter Wave

1. **Anchor on the official docket or registration number.** Once the lead collective petition is filed and assigned an official tracking/docket number, invite supporters to submit concise individual letters referencing that exact number.
2. **Avoid copy-paste spam filters.** Provide a structured outline of key facts and requested amendments, encouraging each supporter to write in their own words and cite local impact.
3. **Keep the reference package public and immutable.** Link to the anonymized Open Source release with its SHA-256 digest so every supporter and journalist cites the exact same verified evidence.

---

## 2. Two-Tier Signature Collection: Independent Sheets + Title Summary Registry

To give a collective petition maximum evidentiary weight and protect against administrative challenges, use the **two-tier system: Independent Signature Sheets + Title Summary Registry (Inventory)** with the standalone interactive template `templates/en/universal_signature_sheets.html` (also built into the **Templates** tab):

### Why a Summary Registry Outperforms Sequential Sheets
1. **Parallel Collection Without Coordination Bottlenecks:** The `Signature Sheet No. ___` form is self-contained and can be distributed to any number of volunteers across neighborhoods or cities. Each sheet certifies the signature count **on that sheet alone**.
2. **Append Late Signatures Without Rewriting Closed Sheets:** If additional signed sheets arrive days or weeks later, previously certified sheets (`Sheet #1`, `Sheet #2`, etc.) never need to be altered — simply add new rows to the Title **Summary Registry (Inventory)**.
3. **Protection Against Administrative Challenges:**
   * **Prevents "blank sheet" claims:** Every sheet header carries a 3–6 line summary of the petition subject and core demands above the signature table.
   * **Single Authorized Recipient:** Every sheet explicitly designates the petition coordinator and contact address/email for receiving the official written reply.
   * **Data-Protection Consent:** The header states that signatories consent to processing of their personal data strictly by the named addressees for reviewing the petition.

### Closing & Certifying Sheets Before Scanning
1. **Complete Entries:** Each signatory writes their full name legibly, city + contact (email, phone, or postal street), date, and wet-ink signature.
2. **Cancel Unused Rows (The "Z-Rule"):** If only 6 of 14 rows on a sheet are filled, cross out rows 7–14 diagonally (or with a large **Z**) before certification to prevent post-hoc additions.
3. **Certify Each Sheet:** Fill in the sheet number (`#1`, `#2`, ...), write the sheet's signature count in digits and words (e.g. `6 (six)`), and sign/date the collector/coordinator certification line.
4. **Compile the Title Summary Registry:** List all certified sheets in order on the **Summary Registry** cover sheet, enter the total sheet count and **grand total of signatures across all sheets**, and scan the Summary Registry together with the signature sheets into a single PDF block.

---

## 3. Privacy-by-Design (GDPR / Data Minimization / FZ-152)

* **100% Local Processing:** Appeal PDF Compiler runs entirely in your browser — raw scans, signatures, and personal data are never uploaded to third-party servers.
* **Two-Edition Rule:**
  1. **Official Filing Edition (Private):** Sent exclusively to the authorized public authority, containing wet-ink signature sheets and full coordinator contact details.
  2. **Public Open-Source & Supporters Edition (Anonymized):** Shared with supporters, journalists, and published in GitHub/GitVerse Releases with signature scans, personal phone numbers, and street/apartment addresses completely removed or replaced by an anonymized redaction notice.
* **Never commit raw personal data to Git.** Git history is permanent — always run the built-in Privacy Scanner before committing or publishing a release.

---

## 4. Sharing With Supporters Without Exposing Personal Data (Public Build Mode & Exclude Toggles)

In real civic campaigns, your **supporters group, co-organizers, or community chat need to review the full petition text and evidentiary exhibits**, yet **must not receive raw signature sheets** or documents containing other citizens' personal data (full names, phone numbers, home addresses, wet-ink signatures — GDPR / FZ-152 data-minimization rules).

**Appeal PDF Compiler** handles this directly inside the same workspace — **without duplicating project folders or deleting files**:

1. **1-Click "Public (No PII)" Build Audience (Recommended):**
   * Signature sheet sections are auto-detected and marked with the **`PII`** shield badge; you can also toggle **`PII`** on any other sensitive section (personal certificates, IDs, private correspondence).
   * Switch the Build Audience control from **Official** to **Public (No PII)** and click **Compile Public PDF**:
     * the exported filename automatically appends `_PUBLIC_NO_PII.pdf` so you can never mix up public and official copies;
     * every `PII` section is replaced with a crisp 1-page vector redaction notice explaining that personal data was withheld for supporters/public review under GDPR / FZ-152 (or omitted entirely if you uncheck placeholder pages);
     * private cloud links, PII filenames, and any local base folder paths are automatically stripped from the text inventory and embedded PDF metadata (`APC1:`).
   * Switch back to **Official** whenever you are ready to compile the full filing for the government portal — none of your manual toggles or files are altered.
2. **Per-Section & Per-Item Exclude Switches:**
   * When you need fine-grained control (for instance, hiding one specific exhibit for a certain agency or temporarily excluding an unfinished attachment), click the exclude switch on any section card or individual file row — it turns shaded gray and is skipped during compilation without deleting the source.

