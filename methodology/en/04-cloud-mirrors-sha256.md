<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# 04. Bypassing Portal Size Limits: Cloud Mirrors, Releases & SHA-256

Government e-filing portals routinely impose strict upload limits — often **2 MB**, **5 MB**, or **10 MB** per attachment — while comprehensive evidence packages with photos, official scans, and tables easily reach 30–100 MB.

---

## The Two-Layer Evidence Architecture

1. **Layer 1 — Portal-Ready Hybrid PDF (under 2 MB / 5 MB / 10 MB):**
   * Main petition, tables, DOCX/HTML/MD sources, and Google Docs are embedded as **lossless vector text** (sharp at any zoom, searchable, copyable).
   * Heavy photographic evidence and scanned letters are compressed via **iterative binary search** to fit cleanly under the exact byte limit (e.g., `1945 KB` to stay safely below decimal `2,000,000 bytes`).
   * The first page of every compressed section displays a **clickable vector mirror banner** linking directly to the uncompressed full-resolution originals.

2. **Layer 2 — Uncompressed Archival Reference PDF + Redundant Cloud Mirrors:**
   * Generated in one click with identical section order and continuous page numbering, zero image downsampling.
   * Published in **GitHub / GitVerse Releases** (never in regular Git commits) and mirrored across at least **two independent cloud providers** (e.g., Google Drive + Nextcloud / Yandex.Disk / Internet Archive) for resilience against regional blocks.

---

## Cryptographic Integrity with SHA-256

* Every compiled PDF automatically receives a **SHA-256 cryptographic checksum** computed locally in the browser.
* Paste the auto-generated **Document Inventory + SHA-256** into the end of your petition text and into your public Release notes.
* Anyone (a clerk, auditor, journalist, or court) can verify with a single command (`sha256sum <file.pdf>`) that the filed document and the public archive are bit-for-bit identical.

---

## Real-World Compiled Dossier Example (Reference Case Study)

Inspect how vector tables, `Smart Compress` photo plates, `Page-1 Dossier Header Frame`, and Public (No-PII) redaction perform in a real federal legislative petition (State Duma Reg. No. `вх2.8-15-324522 of 07.12.2026`, packed under `1.95 MB`):

* **Companion Case Study Repository:** [github.com/LebedevIV/sim-regulation-russia](https://github.com/LebedevIV/sim-regulation-russia) · GitVerse mirror: [gitverse.ru/igor_lebedev/sim-regulation-russia](https://gitverse.ru/igor_lebedev/sim-regulation-russia)
* **Ready Compiled Public PDF Example (No PII):** [00_Обращение_ГД_324522_ДОСЬЕ_PUBLIC_NO_PII.pdf (GitHub)](https://github.com/LebedevIV/sim-regulation-russia/blob/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf) · [GitVerse mirror](https://gitverse.ru/igor_lebedev/sim-regulation-russia/content/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf)

