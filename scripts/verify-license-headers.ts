/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const REQUIRED_SPDX = 'SPDX-License-Identifier: MIT';
const REQUIRED_AUTHOR = 'Lebedev Igor Viktorovich + Gemini';

const CHECKED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.html',
  '.htm',
  '.md',
  '.yml',
  '.yaml',
]);

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'dev-dist',
  '.playwright-cli',
  '.aistudio',
  'public',
]);

const IGNORED_FILES = new Set(['LICENSE', 'package-lock.json']);

async function collectFiles(dir: string): Promise<string[]> {
  const results: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await collectFiles(fullPath);
      results.push(...nested);
    } else if (entry.isFile()) {
      if (IGNORED_FILES.has(entry.name)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (CHECKED_EXTENSIONS.has(ext)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

function validateSkillFrontmatter(fullPath: string, content: string): string[] {
  const issues: string[] = [];
  const lines = content.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    issues.push('YAML frontmatter must start with "---" on line 1 (agentskills.io standard)');
    return issues;
  }
  const endIdx = lines.slice(1, 30).findIndex((l) => l.trim() === '---');
  if (endIdx === -1) {
    issues.push('Unclosed YAML frontmatter block in SKILL.md');
    return issues;
  }
  const frontmatter = lines.slice(1, endIdx + 1).join('\n');
  const expectedName = path.basename(path.dirname(fullPath));
  const nameMatch = /^name:\s*([a-z0-9-]+)\s*$/m.exec(frontmatter);
  if (!nameMatch) {
    issues.push('YAML frontmatter missing lowercase "name:"');
  } else if (nameMatch[1] !== expectedName) {
    issues.push(`YAML frontmatter name "${nameMatch[1]}" must match folder "${expectedName}"`);
  }
  if (!/^description:\s*\S+/m.test(frontmatter)) {
    issues.push('YAML frontmatter missing "description:"');
  }
  if (!/^license:\s*MIT\s*$/m.test(frontmatter)) {
    issues.push('YAML frontmatter missing "license: MIT"');
  }
  return issues;
}

async function main() {
  const files = (await collectFiles(ROOT_DIR)).sort();
  const failures: Array<{ file: string; missing: string[] }> = [];

  for (const fullPath of files) {
    const content = await fs.readFile(fullPath, 'utf-8');
    const isSkillDoc = path.basename(fullPath) === 'SKILL.md';
    // Inspect header block (first 35 lines for SKILL.md with YAML frontmatter, 25 lines otherwise)
    const head = content
      .split(/\r?\n/)
      .slice(0, isSkillDoc ? 35 : 25)
      .join('\n');
    const missing: string[] = [];
    if (isSkillDoc) {
      missing.push(...validateSkillFrontmatter(fullPath, content));
    }
    if (!head.includes(REQUIRED_SPDX)) missing.push(REQUIRED_SPDX);
    if (!head.includes(REQUIRED_AUTHOR)) missing.push(REQUIRED_AUTHOR);
    if (missing.length > 0) {
      failures.push({
        file: path.relative(ROOT_DIR, fullPath),
        missing,
      });
    }
  }

  if (failures.length > 0) {
    console.error(`License header check FAILED (${failures.length}/${files.length} files):`);
    for (const f of failures) {
      console.error(`  - ${f.file}: missing ${f.missing.join(', ')}`);
    }
    process.exit(1);
  }

  console.log(
    `License header check PASSED: ${files.length} files carry "${REQUIRED_SPDX}" and "${REQUIRED_AUTHOR}".`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
