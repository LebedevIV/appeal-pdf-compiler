/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { SectionItem } from '../types/compiler';

export interface WorkspaceHistoryEntry {
  sections: SectionItem[];
  projectTitle: string;
  isProjectTitleLocked: boolean;
  label: string;
  timestamp: number;
}

export interface WorkspaceHistoryState {
  past: WorkspaceHistoryEntry[];
  future: WorkspaceHistoryEntry[];
  maxDepth: number;
}

export const DEFAULT_HISTORY_MAX_DEPTH = 40;

/**
 * Creates a shallow-cloned snapshot of sections/sources while intentionally preserving
 * live File, FileSystemFileHandle, and SourceCache object references in memory so
 * Undo/Redo is instant and never detaches local files.
 */
export function snapshotSectionsForHistory(sections: SectionItem[]): SectionItem[] {
  return sections.map((sec) => ({
    ...sec,
    cloudLinks: sec.cloudLinks.map((link) => ({ ...link })),
    sources: sec.sources.map((src) => ({ ...src })),
  }));
}

export function createEmptyHistoryState(
  maxDepth: number = DEFAULT_HISTORY_MAX_DEPTH,
): WorkspaceHistoryState {
  return {
    past: [],
    future: [],
    maxDepth: Math.max(1, maxDepth),
  };
}

/**
 * Records a pre-mutation state onto the undo stack and clears the redo stack.
 */
export function pushHistoryEntry(
  history: WorkspaceHistoryState,
  entry: Omit<WorkspaceHistoryEntry, 'timestamp'> & { timestamp?: number },
): WorkspaceHistoryState {
  const nextEntry: WorkspaceHistoryEntry = {
    sections: snapshotSectionsForHistory(entry.sections),
    projectTitle: entry.projectTitle,
    isProjectTitleLocked: entry.isProjectTitleLocked,
    label: entry.label,
    timestamp: entry.timestamp ?? Date.now(),
  };
  const nextPast = [...history.past, nextEntry];
  if (nextPast.length > history.maxDepth) {
    nextPast.splice(0, nextPast.length - history.maxDepth);
  }
  return {
    ...history,
    past: nextPast,
    future: [],
  };
}

export interface HistoryStepResult {
  history: WorkspaceHistoryState;
  restored: WorkspaceHistoryEntry | null;
}

/**
 * Pops the latest entry from `past` to restore it, pushing `current` onto `future`
 * so the user can Redo back to it.
 */
export function stepUndoHistory(
  history: WorkspaceHistoryState,
  current: Omit<WorkspaceHistoryEntry, 'timestamp' | 'label'> & { timestamp?: number },
): HistoryStepResult {
  if (history.past.length === 0) {
    return { history, restored: null };
  }
  const restored = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  const redoEntry: WorkspaceHistoryEntry = {
    sections: snapshotSectionsForHistory(current.sections),
    projectTitle: current.projectTitle,
    isProjectTitleLocked: current.isProjectTitleLocked,
    label: restored.label,
    timestamp: current.timestamp ?? Date.now(),
  };
  const nextFuture = [...history.future, redoEntry];
  if (nextFuture.length > history.maxDepth) {
    nextFuture.splice(0, nextFuture.length - history.maxDepth);
  }
  return {
    history: {
      ...history,
      past: nextPast,
      future: nextFuture,
    },
    restored: {
      ...restored,
      sections: snapshotSectionsForHistory(restored.sections),
    },
  };
}

/**
 * Pops the latest entry from `future` to reapply it, pushing `current` back onto `past`.
 */
export function stepRedoHistory(
  history: WorkspaceHistoryState,
  current: Omit<WorkspaceHistoryEntry, 'timestamp' | 'label'> & { timestamp?: number },
): HistoryStepResult {
  if (history.future.length === 0) {
    return { history, restored: null };
  }
  const restored = history.future[history.future.length - 1];
  const nextFuture = history.future.slice(0, -1);
  const undoEntry: WorkspaceHistoryEntry = {
    sections: snapshotSectionsForHistory(current.sections),
    projectTitle: current.projectTitle,
    isProjectTitleLocked: current.isProjectTitleLocked,
    label: restored.label,
    timestamp: current.timestamp ?? Date.now(),
  };
  const nextPast = [...history.past, undoEntry];
  if (nextPast.length > history.maxDepth) {
    nextPast.splice(0, nextPast.length - history.maxDepth);
  }
  return {
    history: {
      ...history,
      past: nextPast,
      future: nextFuture,
    },
    restored: {
      ...restored,
      sections: snapshotSectionsForHistory(restored.sections),
    },
  };
}
