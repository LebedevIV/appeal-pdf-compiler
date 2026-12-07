<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Security & Privacy Policy

## Privacy Architecture (Local-First by Design)

**Appeal PDF Compiler** is engineered so that sensitive civic documents, scans, signature sheets, and compiled PDF packages **never leave the user's device**:

- PDF merging, JPEG compression, DOCX/HTML/TXT vector rendering, SHA-256 hashing, project serialization, and PII scanning execute **100% locally in browser memory**.
- Folder auto-save uses the browser's local File System Access API and IndexedDB handle storage; no file contents are uploaded to remote storage.
- For air-gapped or high-assurance workflows, use the **Offline HTML** exporter (`Appeal_Compiler_Local.html`) to run the entire compiler directly from disk with zero network connectivity.

## Server-Side Proxy Hardening (`/api/fetch-web-doc`)

The optional Express server (`server.ts`) exposes `/api/fetch-web-doc` solely to fetch *explicitly user-entered public URLs* (such as public Google Docs export links) that browsers cannot read directly due to CORS. To prevent Server-Side Request Forgery (SSRF):

- Only `http:` and `https:` schemes are permitted.
- Localhost, `.local`, `.internal`, and cloud metadata hostnames are blocked.
- DNS resolution is validated on both the initial target and **every redirect hop** (`redirect: 'manual'`), rejecting RFC 1918 private networks, loopback, link-local, CGNAT, and IPv6 ULA/link-local addresses (`src/lib/webDocUtils.ts`).
- Strict limits are enforced: maximum 5 redirects, 20-second request timeout, and 25 MB response body cap.

## PII Hygiene for Public Releases

The compiler includes an automated pre-publication privacy scanner (`scanPrivacyRisks`) to flag signature sheets, email addresses, phone numbers, and apartment/suite identifiers before you publish an appeal package or template to a public repository. Always visually inspect rasterized scans and photos before publishing.

When developing or forking this repository inside cloud AI studios or agentic IDEs (e.g., Google AI Studio, Cursor, Codespaces, Replit), always verify that environment-generated attachment/scratch folders (such as `public/assets/aistudio/`, `.aistudio/`, and `.playwright-cli/`) are ignored in `.gitignore` and purged of user attachments before syncing to Git.

## Reporting a Vulnerability

If you discover a security vulnerability (such as an SSRF bypass, XSS in the standalone HTML exporter, or unintended network egress of local documents):

1. **Do not** disclose the exploit publicly in an issue before a fix is ready.
2. Open a private GitHub Security Advisory on this repository (or contact the maintainer directly via GitHub).
3. Include reproduction steps, affected file/endpoint, and impact assessment.

We aim to acknowledge reports within 72 hours and ship a verified patch with regression tests promptly.
