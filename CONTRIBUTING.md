<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->

# Contributing to Appeal PDF Compiler

We welcome contributions from both **human developers** and **AI coding agents**!

Before making any code or documentation changes, please read:
1. [`AGENTS.md`](AGENTS.md) — repository operating rules, commands, and non-negotiable architectural invariants.
2. [`ARCHITECTURE.md`](ARCHITECTURE.md) — module boundaries, data flows, and security model.
3. [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — community standards and privacy etiquette.

## Contribution Requirements

1. **License & SPDX Header (`MIT`)**
   - All contributions are licensed under **MIT License (`MIT`)**.
   - Every new or modified source, stylesheet, HTML, Markdown, or YAML file must include the SPDX header verified by `npm run verify:headers`:
     - `SPDX-License-Identifier: MIT`
     - `Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini` (you may append your own copyright line beneath it for substantial new contributions).
2. **Bilingual Parity (`EN` / `RU`)**
   - Every user-facing string, template, or documentation change affecting the UI must support both English and Russian (`useLocale()` / `locale: AppLocale`).
3. **Pure Logic & Tests**
   - Place parsing, sorting, migration, orientation, privacy, and URL validation logic in pure framework-free modules (`src/lib/`, `src/i18n/`) with accompanying `node:test` unit tests.
4. **Local-First & Zero PII**
   - Never transmit user-selected local files to any server.
   - Never commit real personal data (names, home addresses, phones, emails, or real signature scans) into tests, fixtures, or documentation.
5. **Human–Agent Feature Parity (`AGENTS.md` Invariant #9)**
   - Whenever you add or extend a user-facing capability, also expose equivalent commands in `window.__APPEAL_COMPILER_API__`, WebMCP (`src/lib/webMcpBridge.ts`), and local `stdio` MCP (`src/mcp/mcpHandlers.ts` when DOM-free), and sync `AI_AGENT_GUIDE.md`, `public/llms.txt`, and `.agents/skills/*/SKILL.md`.

## Development Workflow

```bash
# 1. Install dependencies
npm install

# 2. Start local dev server (http://localhost:3000)
npm run dev

# 3. Run the complete verification gate before committing
npm run check
```

`npm run check` runs TypeScript linting (`tsc --noEmit`), all `node:test` suites, the SPDX license header verifier, and the Vite production build.

## Pull Request Checklist

- [ ] All applicable items in the **Change-Impact Synchronization Matrix** (`AGENTS.md`) were completed, including **Human–Agent Feature Parity** (Browser API, WebMCP, `stdio` MCP, Skills & AI docs).
- [ ] `npm run check` passes cleanly with zero errors.
- [ ] Both `?lang=en` and `?lang=ru` (Light & Dark) were verified in a browser for UI changes, and `docs/screenshots/workspace-{en,ru}-{light,dark}.png` were regenerated if the interface changed.
- [ ] New behavior is covered by unit tests.
- [ ] `CHANGELOG.md` is updated for user-facing features or fixes.
