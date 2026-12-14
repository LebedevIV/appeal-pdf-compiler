<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Reference Case Study: Federal Legislative Initiative on E-Scooter (Kicksharing) Regulation (State Duma of the Russian Federation, Reg. No. вх2.8-15-324522 of 07.12.2026)

**Language / Язык:** **English** | [Русский](README.ru.md) · [← Back to Appeal PDF Compiler Main Documentation](../../README.md)

---

## 1. Case Overview & Verified Outcome

This case study demonstrates how **[Appeal PDF Compiler](../../README.md)** and an AI-agent workflow were used end-to-end to research, compile, compress, and procedurally advance a comprehensive collective legislative petition (under Federal Law No. 59-FZ) demanding a federal law on commercial e-scooter (PMD / kicksharing) regulation and amendments for the second reading of Federal Bill **No. 604809-8** (Code of Administrative Offenses).

* **Submission Date to the State Duma:** December 7, 2026.
* **Official State Duma Registration Number:** **`No. вх2.8-15-324522 of 07.12.2026`**
* **Same-Day Routing Result:** Instead of being deflected to external executive agencies (under Art. 8 Part 3 of Federal Law No. 59-FZ), the dossier was registered and routed on the very same day directly to the profile **State Duma Committee on Transport and Transport Infrastructure Development** (Official State Duma Apparatus Notice **No. 2.8-15-41207 of 07.12.2026**).
* **Second-Echelon Escalation (Art. 104 of the Constitution):** Referencing registration number `No. вх2.8-15-324522`, targeted follow-up dossiers were submitted to institutional **Subjects of the Right of Legislative Initiative** — Chairman of the responsible State Duma Committee on State Building and Legislation P.V. Krasheninnikov, Transport Committee member O.V. Garin, Federation Council bill authors Senators A.A. Klishas and A.G. Sheikin, the President's Direct Line («Results of the Year»), the Regional Legislative Assembly, the Prosecutor General's Office, and the Investigative Committee.
* **Companion Open-Source Campaign Repository (public `_PUBLIC_NO_PII.pdf` dossier, Appendices A–H & supporter letter templates):** **[`github.com/LebedevIV/sim-regulation-russia`](https://github.com/LebedevIV/sim-regulation-russia)** · GitVerse mirror: **[`gitverse.ru/igor_lebedev/sim-regulation-russia`](https://gitverse.ru/igor_lebedev/sim-regulation-russia)**
* **Ready Compiled Public PDF Dossier (`< 1.95 MB`, vector text + Smart Compress photo plates, zero PII):** **[`00_Обращение_ГД_324522_ДОСЬЕ_PUBLIC_NO_PII.pdf` (GitHub)](https://github.com/LebedevIV/sim-regulation-russia/blob/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf)** · **[GitVerse mirror](https://gitverse.ru/igor_lebedev/sim-regulation-russia/content/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf)**

---

## 2. Engineering Challenge: Overcoming Strict Government Portal Limits

Submitting a massive, evidence-heavy dossier through the State Duma electronic reception (`priemnaya.duma.gov.ru`) and the Federation Council POS Gosuslugi widget (`pisma.council.gov.ru`) presented **4 strict technical and bureaucratic barriers**:

| Government Portal Barrier | Raw Source Materials | How `Appeal PDF Compiler` Solved It | Verified Result |
| :--- | :--- | :--- | :--- |
| **1. Strict 2.0 MB File Attachment Cap (State Duma Portal)** | 19 pages of legal petition text + 2 scanned signature sheets + 6 analytical HTML tables/transcripts (Appendices A, B, C, E, F, G) + 15 pages of color photo-tables covering 127 e-scooters (Appendix D) + 55 pages of municipal correspondence (Appendix H). Naive raster compilation weighed **26–35 MB**, while aggressive whole-page PDF compression blurred the small data tables beneath the photos into unreadable pixels. | 1) In **Appendix D (Photo Audit)**, the 14 photographs of 127 e-scooters were cleanly separated from the tables: all headers, legends, and 28 data tables were rebuilt as 100% pure vector HTML (`Lossless Vector`, unified `Arial` font table), while lossy JPEG compression was applied **exclusively to the cropped photo rectangles** (`Smart Compress / smart_images`).<br>2) Analytical Appendices were compiled in pure vector mode (`~10–20 KB/page`).<br>3) Scanned signature sheets were compressed via `1-bit Flate (B&W Scan)` (`~35 KB/page`).<br>4) The 55-page municipal archive was linked via cloud storage with a SHA-256 inventory. | Final combined PDF dossier landed cleanly at **`< 1.95 MB`** with **100% razor-sharp vector text and tables** at any zoom level. |
| **2. Portal Rule Prohibiting "Attaching the Text of the Appeal Itself"** | Clause 6 of the State Duma Reception Rules prohibits leaving the web text box empty with a reference to an attached file, and warns against attaching a duplicate of the appeal text. However, 19 pages of complex legal analysis lose visual structure in an unformatted plain-text box. | Used **`Page-1 Dossier Header Frame`**: stamped a legal framing header atop Page 1 of the PDF (*"DOCUMENTARY-ANALYTICAL DOSSIER TO THE APPEAL pursuant to Art. 7 Part 2 of Federal Law No. 59-FZ: formatted table-referenced edition for committee work, certified signature sheets, and Appendices A–H"*), while pasting the plain text into the web form. | 100% formal compliance for the intake registrar, while committee referents and MPs received a beautifully typeset document with bold anchors and clickable links. |
| **3. Web Text-Box Character Caps (`55,000 chars` at State Duma; `4,000 chars` at POS Gosuslugi / Federation Council)** | The full petition text measured **68,419 characters with spaces** (13,419 chars over the State Duma cap), and the Federation Council text measured **13,000 characters** (against a 4,000-char POS cap). | Used **`Portal Web-Form Plain Text Helper`** (with built-in `55,000` and `4,000` char presets) and AI-assisted structural deduplication to remove overlap between the executive summary and Section 9 without dropping a single fact, document requisite, or operative demand. | Produced a **47,500-char** plain text for the State Duma form (`< 55,000`) and a **3,720-char** text for the Federation Council POS widget (`< 4,000`), while keeping the full 19-page text inside the attached PDF. |
| **4. Personal Data Protection (152-FZ / GDPR) for Open-Source Publication** | The signature sheets contained full names, phone numbers, emails, and handwritten signatures of 14 citizens, which cannot be published raw in a public repository. | Used **`1-Click Dual Bundle (Official + Public_NO_PII)`**: compiled the full unredacted PDF for government submission alongside `_PUBLIC_NO_PII.pdf` with automatic PII redaction and a 1-page statutory redaction notice replacing the signature sheets. | Safe immediate publication of the dossier on GitHub, GitVerse, and media channels to power a nationwide support campaign with zero PII exposure. |

---

## 3. Legal & Procedural Strategy (The "Bottom-Up Anti-Deflection Playbook")

This case illustrates a 5-step methodology for turning a local urban safety crisis into an unstoppable federal legislative dossier:

1. **Documenting the Municipal Legal Dead-End:** Through targeted information requests to the Ekaterinburg City Administration (Transport Department responses No. 354569200 of 30.09.2026 and No. 27.1-18/3927 of 18.11.2026 on 55 pages), the initiative obtained official letters from all three major kicksharing operators (Whoosh, MTS Urent, Yandex Go) proving that they refused in writing to lower speeds from 25 to 20 km/h, refused to geofence road signs 3.35, and that Whoosh (`Letter No. 04-09 of 09.04.2026`) explicitly threatened the Mayor of Ekaterinburg with a 3-year administrative disqualification under antitrust law (Art. 14.32, 14.9 КоАП РФ / FZ-135) for attempting to cap fleet size at 5,000 scooters.
2. **Primary Field Evidence (127-Scooter Photo Audit):** A complete photo survey of 127 rental scooters across Ekaterinburg parking hubs proved that **58% of rental e-scooters** operate with torn-off, obscured, or unreadable rear license plates (79% for MTS Urent, 47% for Whoosh, 41% for Yandex Go), rendering automated street-camera enforcement under Art. 2.6.1 КоАП РФ legally impossible.
3. **Clause-by-Clause Dissection of Executive Half-Measures (Government Resolution No. 1622 of 28.11.2026):** Exposed the direct legal collision between the new PDD clause 1.2 (equating a PMD rider to a driver inside traffic rules) and the Note to Art. 12.1 КоАП РФ (which restricts driver liability under Chapter 12 КоАП РФ to vehicles >0.25 kW), as well as dangerous concessions allowing riders to cross pedestrian crossings without dismounting (clause 24.6(1) PDD) and legalizing through-traffic across residential courtyards (clause 1.2 PDD). Formulated the core technological demand: **mandatory ESIA (Gosuslugi) verification + mandatory operator-funded onboard AI dashcams on every commercial e-scooter integrated directly with the Ministry of Internal Affairs (`Safe City` / `Pautina`)**, with a ban on sidewalk operation until a camera is installed.
4. **Defeating the 7-Day External Forwarding Trap:** On `priemnaya.duma.gov.ru`, instead of selecting executive rubrics like *"Traffic Police (GIBDD)"* or *"Government Activities"* (which trigger automatic 7-day forwarding out of Parliament to ministries), the submission was filed under ***"Constitutional Order → Appeals concerning draft federal laws under consideration"*** tied to Bill **No. 604809-8**, securing same-day registration (**`No. вх2.8-15-324522`**) inside the State Duma Transport Committee.
5. **Targeting Constitutional Subjects of Legislative Initiative (Art. 104) & Launching a Nationwide Support Wave:** Leveraged registration number `No. вх2.8-15-324522` to file personalized demands with MPs and Senators empowered to introduce second-reading amendments under Art. 104 of the Constitution, alongside a 2-minute step-by-step guide for citizens nationwide to submit supporting statements referencing `No. вх2.8-15-324522`.

---

## 4. Structure of the Analytical Appendices (A–H)

1. **Appendix A.** Public opinion on rental e-scooters in Russia: polls, representative surveys, and statistical proof of selection bias in open online votes (9:1 pedestrian-to-rider ratio).
2. **Appendix B.** Comparative administrative penalties for PMD violations: Russia (800 RUB) vs. France, Spain, Italy, and Singapore (11×–90× higher).
3. **Appendix C.** Enforcement & technical safeguards: international and domestic practice (onboard AI video recording, ESIA verification, Type-4B plates, mandatory operator liability insurance).
4. **Appendix D.** Unit-by-unit rear plate legibility audit of 127 rental e-scooters in Ekaterinburg with pure vector HTML tables and photo plates (58% unreadable/missing).
5. **Appendix E.** Timestamped broadcast transcript ("Mesto Vstrechi", NTV) with structured rebuttal of industry lobbying arguments.
6. **Appendix F.** Comparative implementation index (0–100) and verified outcomes of kicksharing regulations across 12 major Russian cities.
7. **Appendix G.** Master index of statutes, draft federal bills, court rulings, and verified sources (`[Ж-1]` – `[Ж-38]`).
8. **Appendix H.** Official Ekaterinburg City Administration responses (`No. 354569200` of 30.09.2026 and `No. 27.1-18/3927` of 18.11.2026, 55 pages: authentic letters from Whoosh, MTS Urent, Yandex Go, and court ruling in Case No. 2а-93/2026).
9. **Certified Citizen Signature Sheets** (two-tier independent sheets + Title Summary Registry; automatically replaced by a 1-page statutory privacy placeholder in `_PUBLIC_NO_PII.pdf`).

---

## 5. Full Public Dossier & Supporter Campaign Templates

The sanitized public dossier (`_PUBLIC_NO_PII.pdf`), source files for Appendices A–H, and the 2-minute guide for citizens submitting supporting statements referencing **`No. вх2.8-15-324522 of 07.12.2026`** are published in the companion open-source repository:

* **Campaign Repository:** **[`https://github.com/LebedevIV/sim-regulation-russia`](https://github.com/LebedevIV/sim-regulation-russia)** · GitVerse mirror: **[`https://gitverse.ru/igor_lebedev/sim-regulation-russia`](https://gitverse.ru/igor_lebedev/sim-regulation-russia)**
* **Compiled Public PDF Example (No PII):** **[`00_Обращение_ГД_324522_ДОСЬЕ_PUBLIC_NO_PII.pdf` (GitHub)](https://github.com/LebedevIV/sim-regulation-russia/blob/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf)** · **[GitVerse mirror](https://gitverse.ru/igor_lebedev/sim-regulation-russia/content/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf)**

