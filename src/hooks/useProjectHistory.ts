/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { useCallback, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { SectionItem } from '../types/compiler';
import {
  createEmptyHistoryState,
  pushHistoryEntry,
  stepRedoHistory,
  stepUndoHistory,
  type WorkspaceHistoryState,
} from '../lib/historyStack';

interface UseProjectHistoryOptions {
  sectionsRef: MutableRefObject<SectionItem[]>;
  projectTitleRef: MutableRefObject<string>;
  isProjectTitleLockedRef: MutableRefObject<boolean>;
  isCompilingRef: MutableRefObject<boolean>;
  setSections: React.Dispatch<React.SetStateAction<SectionItem[]>>;
  setProjectTitle: (next: string) => void;
  setIsProjectTitleLocked: (next: boolean) => void;
  clearLastMergeUndo: () => void;
  markStaleIfCompiled: () => void;
  showActionToast: (tone: 'neutral' | 'ok' | 'warn', text: string) => void;
  setStatus: (tone: 'neutral' | 'ok' | 'warn', msg: string) => void;
  t: (ru: string, en: string) => string;
}

/**
 * Encapsulates the 40-step zero-copy Undo/Redo structural history stack for workspace sections.
 */
export function useProjectHistory(options: UseProjectHistoryOptions) {
  const [historyState, setHistoryState] = useState<WorkspaceHistoryState>(() =>
    createEmptyHistoryState(),
  );
  const historyRef = useRef<WorkspaceHistoryState>(historyState);

  const resetHistory = useCallback(() => {
    const empty = createEmptyHistoryState();
    historyRef.current = empty;
    setHistoryState(empty);
  }, []);

  const recordHistory = useCallback(
    (label: string) => {
      const nextHistory = pushHistoryEntry(historyRef.current, {
        sections: options.sectionsRef.current,
        projectTitle: options.projectTitleRef.current,
        isProjectTitleLocked: options.isProjectTitleLockedRef.current,
        label,
      });
      historyRef.current = nextHistory;
      setHistoryState(nextHistory);
    },
    [options.sectionsRef, options.projectTitleRef, options.isProjectTitleLockedRef],
  );

  const handleUndo = useCallback((): boolean => {
    const { history: next, restored } = stepUndoHistory(historyRef.current, {
      sections: options.sectionsRef.current,
      projectTitle: options.projectTitleRef.current,
      isProjectTitleLocked: options.isProjectTitleLockedRef.current,
    });
    if (!restored) return false;
    historyRef.current = next;
    setHistoryState(next);
    options.sectionsRef.current = restored.sections;
    options.setSections(restored.sections);
    options.setProjectTitle(restored.projectTitle);
    options.setIsProjectTitleLocked(restored.isProjectTitleLocked);
    options.clearLastMergeUndo();
    options.markStaleIfCompiled();
    const msg = options.t(`Отменено: ${restored.label}`, `Undone: ${restored.label}`);
    options.showActionToast('neutral', msg);
    if (!options.isCompilingRef.current) {
      options.setStatus('neutral', msg);
    }
    return true;
  }, [options]);

  const handleRedo = useCallback((): boolean => {
    const { history: next, restored } = stepRedoHistory(historyRef.current, {
      sections: options.sectionsRef.current,
      projectTitle: options.projectTitleRef.current,
      isProjectTitleLocked: options.isProjectTitleLockedRef.current,
    });
    if (!restored) return false;
    historyRef.current = next;
    setHistoryState(next);
    options.sectionsRef.current = restored.sections;
    options.setSections(restored.sections);
    options.setProjectTitle(restored.projectTitle);
    options.setIsProjectTitleLocked(restored.isProjectTitleLocked);
    options.clearLastMergeUndo();
    options.markStaleIfCompiled();
    const msg = options.t(`Повторено: ${restored.label}`, `Redone: ${restored.label}`);
    options.showActionToast('neutral', msg);
    if (!options.isCompilingRef.current) {
      options.setStatus('neutral', msg);
    }
    return true;
  }, [options]);

  return {
    historyState,
    historyRef,
    recordHistory,
    resetHistory,
    handleUndo,
    handleRedo,
  };
}
