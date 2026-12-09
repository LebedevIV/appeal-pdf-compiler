/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import JSZip from 'jszip';
import type { AppLocale } from '../i18n/locale';
import type {
  CompilationResult,
  MultiVolumeResult,
  ProjectConfigExport,
} from '../types/compiler';

export interface ReleaseZipBuildInput {
  projectTitle: string;
  locale: AppLocale;
  official?: {
    fileName: string;
    result: CompilationResult;
  } | null;
  publicNoPii?: {
    fileName: string;
    result: CompilationResult;
  } | null;
  multiVolume?: MultiVolumeResult | null;
  summaryText: string;
  webFormText?: string;
  sanitizedProjectConfig?: ProjectConfigExport | null;
  generatedAtIso?: string;
}

export interface ReleaseZipManifestArtifact {
  path: string;
  role: 'official_pdf' | 'public_pdf' | 'volume_pdf' | 'inventory' | 'web_form_text' | 'project_template';
  sizeKB: number;
  pages?: number;
  sha256?: string;
  redactedPiiSectionsCount?: number;
  redactedPagesCount?: number;
}

export interface ReleaseZipManifest {
  format: 'appeal-pdf-compiler-release-bundle';
  version: 1;
  projectTitle: string;
  locale: AppLocale;
  generatedAtIso: string;
  artifacts: ReleaseZipManifestArtifact[];
}

export interface ReleaseZipBuildResult {
  zipBytes: Uint8Array;
  fileName: string;
  sizeKB: number;
  entryPaths: string[];
  manifest: ReleaseZipManifest;
}

function sanitizeZipSlug(title: string, fallback: string): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function buildReleaseZipFileName(projectTitle: string, locale: AppLocale): string {
  const fallback = locale === 'en' ? 'Appeal_Package' : 'Paket_Obrashcheniya';
  const slug = sanitizeZipSlug(projectTitle, fallback);
  return locale === 'en' ? `${slug}_Release_Package.zip` : `${slug}_Release_Paket.zip`;
}

export function buildReleaseZipManifest(input: ReleaseZipBuildInput): ReleaseZipManifest {
  const artifacts: ReleaseZipManifestArtifact[] = [];
  const generatedAtIso = input.generatedAtIso || new Date().toISOString();

  if (input.official) {
    artifacts.push({
      path: `01_OFFICIAL/${input.official.fileName}`,
      role: 'official_pdf',
      sizeKB: input.official.result.totalKB,
      pages: input.official.result.totalPages,
      sha256: input.official.result.sha256Hex,
    });
  }

  if (input.multiVolume && input.multiVolume.volumes.length > 0) {
    const folder =
      input.multiVolume.buildAudience === 'public_no_pii'
        ? '02_PUBLIC_VOLUMES'
        : '01_OFFICIAL_VOLUMES';
    for (const vol of input.multiVolume.volumes) {
      artifacts.push({
        path: `${folder}/${vol.fileName}`,
        role: 'volume_pdf',
        sizeKB: vol.totalKB,
        pages: vol.totalPages,
        sha256: vol.sha256Hex,
      });
    }
  }

  if (input.publicNoPii) {
    artifacts.push({
      path: `02_PUBLIC_NO_PII/${input.publicNoPii.fileName}`,
      role: 'public_pdf',
      sizeKB: input.publicNoPii.result.totalKB,
      pages: input.publicNoPii.result.totalPages,
      sha256: input.publicNoPii.result.sha256Hex,
      ...(typeof input.publicNoPii.result.redactedPiiSectionsCount === 'number'
        ? { redactedPiiSectionsCount: input.publicNoPii.result.redactedPiiSectionsCount }
        : {}),
      ...(typeof input.publicNoPii.result.redactedPagesCount === 'number'
        ? { redactedPagesCount: input.publicNoPii.result.redactedPagesCount }
        : {}),
    });
  }

  if (input.summaryText.trim().length > 0) {
    const bytes = new TextEncoder().encode(input.summaryText.trim()).byteLength;
    artifacts.push({
      path: input.locale === 'en' ? '03_INVENTORY_SHA256.txt' : '03_OPIS_SHA256.txt',
      role: 'inventory',
      sizeKB: Math.max(1, Math.round(bytes / 1024)),
    });
  }

  if (input.webFormText && input.webFormText.trim().length > 0) {
    const bytes = new TextEncoder().encode(input.webFormText.trim()).byteLength;
    artifacts.push({
      path: '04_WEB_FORM_TEXT.txt',
      role: 'web_form_text',
      sizeKB: Math.max(1, Math.round(bytes / 1024)),
    });
  }

  if (input.sanitizedProjectConfig) {
    const jsonBytes = new TextEncoder().encode(
      JSON.stringify(input.sanitizedProjectConfig, null, 2),
    ).byteLength;
    artifacts.push({
      path: '05_PROJECT_TEMPLATE.json',
      role: 'project_template',
      sizeKB: Math.max(1, Math.round(jsonBytes / 1024)),
    });
  }

  return {
    format: 'appeal-pdf-compiler-release-bundle',
    version: 1,
    projectTitle: input.projectTitle.trim() || (input.locale === 'en' ? 'Appeal Project' : 'Проект обращения'),
    locale: input.locale,
    generatedAtIso,
    artifacts,
  };
}

/**
 * Packages official/public PDFs, multi-volume PDFs, SHA-256 inventory, portal web-form plain text,
 * sanitized project template JSON, and a machine-readable MANIFEST.json into a local browser ZIP.
 */
export async function buildReleaseZipBytes(
  input: ReleaseZipBuildInput,
): Promise<ReleaseZipBuildResult> {
  const zip = new JSZip();
  const manifest = buildReleaseZipManifest(input);
  const entryPaths: string[] = [];

  if (input.official) {
    const p = `01_OFFICIAL/${input.official.fileName}`;
    zip.file(p, input.official.result.pdfBytes, { binary: true, compression: 'STORE' });
    entryPaths.push(p);
  }

  if (input.multiVolume && input.multiVolume.volumes.length > 0) {
    const folder =
      input.multiVolume.buildAudience === 'public_no_pii'
        ? '02_PUBLIC_VOLUMES'
        : '01_OFFICIAL_VOLUMES';
    for (const vol of input.multiVolume.volumes) {
      const p = `${folder}/${vol.fileName}`;
      zip.file(p, vol.pdfBytes, { binary: true, compression: 'STORE' });
      entryPaths.push(p);
    }
  }

  if (input.publicNoPii) {
    const p = `02_PUBLIC_NO_PII/${input.publicNoPii.fileName}`;
    zip.file(p, input.publicNoPii.result.pdfBytes, { binary: true, compression: 'STORE' });
    entryPaths.push(p);
  }

  if (input.summaryText.trim().length > 0) {
    const p = input.locale === 'en' ? '03_INVENTORY_SHA256.txt' : '03_OPIS_SHA256.txt';
    zip.file(p, `${input.summaryText.trim()}\n`, { compression: 'DEFLATE' });
    entryPaths.push(p);
  }

  if (input.webFormText && input.webFormText.trim().length > 0) {
    const p = '04_WEB_FORM_TEXT.txt';
    zip.file(p, `${input.webFormText.trim()}\n`, { compression: 'DEFLATE' });
    entryPaths.push(p);
  }

  if (input.sanitizedProjectConfig) {
    const p = '05_PROJECT_TEMPLATE.json';
    zip.file(p, `${JSON.stringify(input.sanitizedProjectConfig, null, 2)}\n`, {
      compression: 'DEFLATE',
    });
    entryPaths.push(p);
  }

  zip.file('MANIFEST.json', `${JSON.stringify(manifest, null, 2)}\n`, {
    compression: 'DEFLATE',
  });
  entryPaths.push('MANIFEST.json');

  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    zipBytes,
    fileName: buildReleaseZipFileName(input.projectTitle, input.locale),
    sizeKB: Math.max(1, Math.round(zipBytes.byteLength / 1024)),
    entryPaths,
    manifest,
  };
}
