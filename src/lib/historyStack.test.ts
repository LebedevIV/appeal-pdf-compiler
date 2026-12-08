/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { SectionItem } from '../types/compiler';
import { createDemoSections } from './compilerLogic';
import {
  createEmptyHistoryState,
  pushHistoryEntry,
  stepRedoHistory,
  stepUndoHistory,
} from './historyStack';

function makeDemo(): SectionItem[] {
  let secId = 1;
  let srcId = 1;
  return createDemoSections(
    () => secId++,
    () => srcId++,
    'ru',
  );
}

test('pushHistoryEntry, stepUndoHistory, and stepRedoHistory round-trip sections and clear redo on new branch', () => {
  const initial = makeDemo();
  const afterDelete = initial.slice(0, 1);
  const afterClear: SectionItem[] = [];

  let history = createEmptyHistoryState(10);
  assert.equal(history.past.length, 0);
  assert.equal(history.future.length, 0);

  // Record before deleting section 2
  history = pushHistoryEntry(history, {
    sections: initial,
    projectTitle: 'Проект А',
    isProjectTitleLocked: false,
    label: 'Удалён раздел',
    timestamp: 1000,
  });
  // Record before clearing all
  history = pushHistoryEntry(history, {
    sections: afterDelete,
    projectTitle: 'Проект А',
    isProjectTitleLocked: true,
    label: 'Очищен пакет',
    timestamp: 2000,
  });

  assert.equal(history.past.length, 2);

  // Undo 1: restores afterDelete
  const u1 = stepUndoHistory(history, {
    sections: afterClear,
    projectTitle: 'Проект А',
    isProjectTitleLocked: true,
    timestamp: 3000,
  });
  assert.ok(u1.restored);
  assert.equal(u1.restored.sections.length, 1);
  assert.equal(u1.restored.label, 'Очищен пакет');
  assert.equal(u1.history.past.length, 1);
  assert.equal(u1.history.future.length, 1);

  // Undo 2: restores initial
  const u2 = stepUndoHistory(u1.history, {
    sections: u1.restored.sections,
    projectTitle: u1.restored.projectTitle,
    isProjectTitleLocked: u1.restored.isProjectTitleLocked,
    timestamp: 4000,
  });
  assert.ok(u2.restored);
  assert.equal(u2.restored.sections.length, 2);
  assert.equal(u2.restored.isProjectTitleLocked, false);
  assert.equal(u2.history.past.length, 0);
  assert.equal(u2.history.future.length, 2);

  // Redo 1: goes back to afterDelete
  const r1 = stepRedoHistory(u2.history, {
    sections: u2.restored.sections,
    projectTitle: u2.restored.projectTitle,
    isProjectTitleLocked: u2.restored.isProjectTitleLocked,
    timestamp: 5000,
  });
  assert.ok(r1.restored);
  assert.equal(r1.restored.sections.length, 1);
  assert.equal(r1.history.past.length, 1);
  assert.equal(r1.history.future.length, 1);

  // New mutation clears redo stack
  const branched = pushHistoryEntry(r1.history, {
    sections: r1.restored.sections,
    projectTitle: 'Новое название',
    isProjectTitleLocked: true,
    label: 'Переименование',
    timestamp: 6000,
  });
  assert.equal(branched.past.length, 2);
  assert.equal(branched.future.length, 0);
});

test('history stack enforces maxDepth and returns null safely when empty', () => {
  const demo = makeDemo();
  let history = createEmptyHistoryState(2);

  assert.equal(
    stepUndoHistory(history, {
      sections: demo,
      projectTitle: 'T',
      isProjectTitleLocked: false,
    }).restored,
    null,
  );
  assert.equal(
    stepRedoHistory(history, {
      sections: demo,
      projectTitle: 'T',
      isProjectTitleLocked: false,
    }).restored,
    null,
  );

  history = pushHistoryEntry(history, {
    sections: demo,
    projectTitle: 'Step 1',
    isProjectTitleLocked: false,
    label: '1',
  });
  history = pushHistoryEntry(history, {
    sections: demo,
    projectTitle: 'Step 2',
    isProjectTitleLocked: false,
    label: '2',
  });
  history = pushHistoryEntry(history, {
    sections: demo,
    projectTitle: 'Step 3',
    isProjectTitleLocked: false,
    label: '3',
  });

  assert.equal(history.past.length, 2);
  assert.equal(history.past[0].projectTitle, 'Step 2');
  assert.equal(history.past[1].projectTitle, 'Step 3');
});
