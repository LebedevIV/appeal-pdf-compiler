/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCustomizedRebuttalHtml,
  getDefaultRebuttalParams,
} from './rebuttalTemplateBuilder';

test('buildCustomizedRebuttalHtml generates RU & EN anti-brushoff tables with XSS escaping', () => {
  const ruParams = {
    ...getDefaultRebuttalParams('ru'),
    title: 'Разбор <script>alert(1)</script> отписки',
  };
  const ruHtml = buildCustomizedRebuttalHtml(ruParams, 'ru');
  assert.match(ruHtml, /SPDX-License-Identifier: MIT/);
  assert.match(ruHtml, /@page \{ size: A4 landscape;/);
  assert.match(ruHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(ruHtml, /<script>alert\(1\)<\/script>/);
  assert.match(ruHtml, /Q1/);

  const enHtml = buildCustomizedRebuttalHtml(getDefaultRebuttalParams('en'), 'en', {
    hideEmbeddedToolbar: true,
  });
  assert.match(enHtml, /lang="en"/);
  assert.match(enHtml, /Point-by-Point Rebuttal/);
  assert.doesNotMatch(enHtml, /class="toolbar no-print"/);
});

test('standalone templates/rebuttal_brushoff_matrix.html (RU & EN) exist with MIT headers', () => {
  const ruPath = path.resolve(process.cwd(), 'templates/rebuttal_brushoff_matrix.html');
  const enPath = path.resolve(process.cwd(), 'templates/en/rebuttal_brushoff_matrix.html');
  assert.ok(fs.existsSync(ruPath), 'missing templates/rebuttal_brushoff_matrix.html');
  assert.ok(fs.existsSync(enPath), 'missing templates/en/rebuttal_brushoff_matrix.html');
  assert.match(fs.readFileSync(ruPath, 'utf8'), /SPDX-License-Identifier: MIT/);
  assert.match(fs.readFileSync(enPath, 'utf8'), /SPDX-License-Identifier: MIT/);
});
