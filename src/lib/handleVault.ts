/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

/**
 * Browser IndexedDB vault for FileSystemFileHandle and FileSystemDirectoryHandle.
 * Allows Chromium-based browsers to remember granted file/folder handles across sessions
 * so opening a saved JSON or PDF project template can restore local sources in 1 click
 * without manually re-picking every file.
 *
 * Gracefully degrades to no-op in browsers/origins where IndexedDB or File System Access API
 * is unavailable (e.g., Firefox, Safari, private mode, or opaque file:// origin).
 */

const DB_NAME = 'appeal-pdf-compiler-handles-v1';
const DB_VERSION = 1;
const FILE_STORE = 'file_handles';
const DIR_STORE = 'dir_handles';

const SUPPORTED_EXT_RE = /\.(pdf|jpe?g|png|webp|bmp|docx|txt|md|html?)$/i;
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.DS_Store', '__MACOSX']);

export interface CollectedFolderFile {
  file: File;
  handle: FileSystemFileHandle | null;
  relativePath: string;
}

interface PermissionCapableHandle extends FileSystemHandle {
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

type IterableDirectoryHandle = {
  entries?: () => AsyncIterable<[string, FileSystemHandle]>;
};

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FILE_STORE)) {
          db.createObjectStore(FILE_STORE);
        }
        if (!db.objectStoreNames.contains(DIR_STORE)) {
          db.createObjectStore(DIR_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function generateHandleId(fileName: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  const slug = fileName
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, '_')
    .slice(0, 24);
  return `fh_${slug}_${randomPart}`;
}

export async function saveFileHandle(
  handleId: string,
  handle: FileSystemFileHandle,
): Promise<void> {
  if (!handleId || !handle) return;
  const db = await openVaultDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(FILE_STORE, 'readwrite');
      tx.objectStore(FILE_STORE).put(handle, handleId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getFileHandle(handleId: string): Promise<FileSystemFileHandle | null> {
  if (!handleId) return null;
  const db = await openVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FILE_STORE, 'readonly');
      const req = tx.objectStore(FILE_STORE).get(handleId);
      req.onsuccess = () => resolve((req.result as FileSystemFileHandle) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveProjectDirHandle(
  key: string,
  handle: FileSystemDirectoryHandle,
): Promise<void> {
  if (!key || !handle) return;
  const db = await openVaultDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DIR_STORE, 'readwrite');
      tx.objectStore(DIR_STORE).put(handle, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getProjectDirHandle(
  key: string,
): Promise<FileSystemDirectoryHandle | null> {
  if (!key) return null;
  const db = await openVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DIR_STORE, 'readonly');
      const req = tx.objectStore(DIR_STORE).get(key);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Returns true when running inside a cross-origin iframe (such as cloud IDE / AI Studio previews)
 * where Chromium blocks `FileSystemHandle.requestPermission()` and `showDirectoryPicker()`.
 */
export function isCrossOriginIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self === window.top) return false;
    return Boolean(window.top && window.top.location.origin !== window.location.origin);
  } catch {
    return true;
  }
}

export function canRequestHandlePermission(): boolean {
  return !isCrossOriginIframe();
}

export async function verifyHandlePermission(
  handle: FileSystemHandle,
  requestIfPrompt: boolean,
  mode: 'read' | 'readwrite' = 'read',
): Promise<boolean> {
  const permHandle = handle as PermissionCapableHandle;
  try {
    if (typeof permHandle.queryPermission === 'function') {
      const state = await permHandle.queryPermission({ mode });
      if (state === 'granted') return true;
      if (state === 'denied') return false;
      if (
        requestIfPrompt &&
        canRequestHandlePermission() &&
        typeof permHandle.requestPermission === 'function'
      ) {
        const next = await permHandle.requestPermission({ mode });
        return next === 'granted';
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface CollectedJsonFile {
  fileName: string;
  relativePath: string;
  rawText: string;
  lastModified: number;
}

const MAX_PROJECT_JSON_BYTES = 5 * 1024 * 1024;

export async function collectFilesFromDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  prefix = '',
  depth = 0,
): Promise<CollectedFolderFile[]> {
  if (depth > 5) return [];
  const iterDir = dirHandle as IterableDirectoryHandle;
  if (typeof iterDir.entries !== 'function') return [];

  const results: CollectedFolderFile[] = [];
  for await (const [name, entry] of iterDir.entries()) {
    if (!name || name.startsWith('.') || IGNORED_DIRS.has(name)) continue;
    const relPath = prefix ? `${prefix}/${name}` : name;

    if (entry.kind === 'file') {
      if (!SUPPORTED_EXT_RE.test(name)) continue;
      try {
        const fh = entry as FileSystemFileHandle;
        const file = await fh.getFile();
        results.push({ file, handle: fh, relativePath: relPath });
      } catch {
        // Skip unreadable file entry
      }
    } else if (entry.kind === 'directory') {
      const nested = await collectFilesFromDirectoryHandle(
        entry as FileSystemDirectoryHandle,
        relPath,
        depth + 1,
      );
      results.push(...nested);
    }
  }
  return results;
}

/**
 * Scans the root (and 1 nested level) of a directory handle for candidate .json files
 * so an existing Appeal PDF Compiler project file can be auto-detected and loaded.
 */
export async function collectProjectJsonFilesFromDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  prefix = '',
  depth = 0,
): Promise<CollectedJsonFile[]> {
  if (depth > 1) return [];
  const iterDir = dirHandle as IterableDirectoryHandle;
  if (typeof iterDir.entries !== 'function') return [];

  const results: CollectedJsonFile[] = [];
  for await (const [name, entry] of iterDir.entries()) {
    if (!name || name.startsWith('.') || IGNORED_DIRS.has(name)) continue;
    const relPath = prefix ? `${prefix}/${name}` : name;

    if (entry.kind === 'file') {
      if (!name.toLowerCase().endsWith('.json')) continue;
      try {
        const fh = entry as FileSystemFileHandle;
        const file = await fh.getFile();
        if (file.size <= 0 || file.size > MAX_PROJECT_JSON_BYTES) continue;
        const rawText = await file.text();
        results.push({
          fileName: file.name,
          relativePath: relPath,
          rawText,
          lastModified: file.lastModified || 0,
        });
      } catch {
        // Skip unreadable JSON file
      }
    } else if (entry.kind === 'directory' && depth < 1) {
      const nested = await collectProjectJsonFilesFromDirectoryHandle(
        entry as FileSystemDirectoryHandle,
        relPath,
        depth + 1,
      );
      results.push(...nested);
    }
  }
  return results;
}

export async function collectProjectJsonFilesFromInputList(
  files: FileList | File[],
): Promise<CollectedJsonFile[]> {
  const arr = Array.from(files);
  const results: CollectedJsonFile[] = [];
  for (const file of arr) {
    if (!file.name.toLowerCase().endsWith('.json')) continue;
    if (file.size <= 0 || file.size > MAX_PROJECT_JSON_BYTES) continue;
    const rawRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const relPath = rawRel ? rawRel.replace(/\\/g, '/') : file.name;
    // Only inspect root and 1-level nested JSONs (relative to picked folder)
    const segments = relPath.split('/').filter(Boolean);
    if (segments.length > 3) continue;
    if (segments.some((seg) => seg.startsWith('.') || IGNORED_DIRS.has(seg))) continue;
    try {
      const rawText = await file.text();
      results.push({
        fileName: file.name,
        relativePath: relPath,
        rawText,
        lastModified: file.lastModified || 0,
      });
    } catch {
      // Skip unreadable JSON file
    }
  }
  return results;
}

type WritableFileHandleLike = {
  createWritable?: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
};

type WritableDirectoryHandle = {
  getFileHandle?: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<WritableFileHandleLike>;
};

/**
 * Writes a UTF-8 text file into the root of the given FileSystemDirectoryHandle.
 * Uses File System Access API createWritable() (atomic swap on close).
 */
export async function writeTextFileToDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  fileName: string,
  content: string,
): Promise<boolean> {
  const writableDir = dirHandle as WritableDirectoryHandle;
  if (typeof writableDir.getFileHandle !== 'function') return false;
  // Prevent path traversal; only write to a direct filename in the linked folder root
  const safeName = fileName.replace(/[/\\]+/g, '').trim();
  if (!safeName) return false;
  try {
    const fileHandle = await writableDir.getFileHandle(safeName, { create: true });
    if (typeof fileHandle.createWritable !== 'function') return false;
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export function isSupportedDocumentFileName(fileName: string): boolean {
  return SUPPORTED_EXT_RE.test(String(fileName || '').trim());
}

export function collectFilesFromInputList(files: FileList | File[]): CollectedFolderFile[] {
  const arr = Array.from(files);
  const results: CollectedFolderFile[] = [];
  for (const file of arr) {
    if (!SUPPORTED_EXT_RE.test(file.name)) continue;
    const rawRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const relPath = rawRel ? rawRel.replace(/\\/g, '/') : file.name;
    results.push({ file, handle: null, relativePath: relPath });
  }
  return results;
}

/**
 * Extracts supported document files (including nested directories and live Chromium
 * FileSystemFileHandles) from a browser DragEvent DataTransfer snapshot.
 * Synchronously captures DataTransferItem handles before any `await`.
 */
export async function extractDroppedEntriesFromDataTransfer(
  dt: DataTransfer | null | undefined,
): Promise<{ files: CollectedFolderFile[]; skippedUnsupportedCount: number }> {
  if (!dt) return { files: [], skippedUnsupportedCount: 0 };

  const rawItems = dt.items ? Array.from(dt.items) : [];
  const fallbackFiles = dt.files ? Array.from(dt.files) : [];

  const fileTasks: Array<{
    syncFile: File | null;
    handlePromise: Promise<FileSystemHandle | null>;
  }> = [];

  for (const item of rawItems) {
    if (!item || item.kind !== 'file') continue;
    const syncFile = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
    const itemWithHandle = item as DataTransferItem & {
      getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
    };
    const handlePromise: Promise<FileSystemHandle | null> =
      typeof itemWithHandle.getAsFileSystemHandle === 'function'
        ? itemWithHandle
            .getAsFileSystemHandle()
            .then((rawH) => rawH || null)
            .catch(() => null)
        : Promise.resolve(null);

    fileTasks.push({ syncFile, handlePromise });
  }

  const collected: CollectedFolderFile[] = [];
  let skippedUnsupportedCount = 0;

  if (fileTasks.length > 0) {
    for (const { syncFile, handlePromise } of fileTasks) {
      const handle = await handlePromise;
      if (handle && handle.kind === 'directory') {
        const dirHandle = handle as FileSystemDirectoryHandle;
        const nested = await collectFilesFromDirectoryHandle(dirHandle, dirHandle.name);
        collected.push(...nested);
        continue;
      }
      const fileHandle =
        handle && handle.kind === 'file' ? (handle as FileSystemFileHandle) : null;
      let file = syncFile;
      if (!file && fileHandle) {
        try {
          file = await fileHandle.getFile();
        } catch {
          file = null;
        }
      }
      if (!file) continue;
      if (!SUPPORTED_EXT_RE.test(file.name)) {
        skippedUnsupportedCount += 1;
        continue;
      }
      collected.push({ file, handle: fileHandle, relativePath: file.name });
    }
  } else if (fallbackFiles.length > 0) {
    for (const file of fallbackFiles) {
      if (!SUPPORTED_EXT_RE.test(file.name)) {
        skippedUnsupportedCount += 1;
        continue;
      }
      collected.push({ file, handle: null, relativePath: file.name });
    }
  }

  collected.sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath, 'ru', { numeric: true, sensitivity: 'base' }),
  );

  return { files: collected, skippedUnsupportedCount };
}

