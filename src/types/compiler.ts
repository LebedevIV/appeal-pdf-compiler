/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import type { NormalizedPdfTextItem } from '../lib/pdfRedactionTextLayer';

export type FileKind = 'pdf' | 'image' | 'docx' | 'text' | 'inline_text';

export type ProcessingMode =
  | 'vector'
  | 'smart_images'
  | 'hybrid_p1_vector'
  | 'compress_all'
  | 'vector_text';

export type BannerMode = 'top_banner' | 'bottom_banner' | 'cover_page' | 'none';

export type PageNumberPosition = 'bottom_right' | 'top_right' | 'bottom_center' | 'none';

export type ReorderAction = 'top' | 'up' | 'down' | 'bottom';

export type SectionKind = 'document' | 'chapter_divider';

export type SectionVisualCategory =
  | 'main_appeal'
  | 'appendix'
  | 'signature_sheet'
  | 'chapter_divider'
  | 'document';

export type PageOrientationSetting = 'auto' | 'portrait' | 'landscape';

export type SourceOrientationSetting = 'inherit' | PageOrientationSetting;

export type PageRotationDegrees = 0 | 90 | 180 | 270;

export type CompileMode = 'compressed' | 'uncompressed';

export type BuildAudience = 'official' | 'public_no_pii';

export type DetectedOrientation = 'portrait' | 'landscape' | 'mixed';

export interface CloudLink {
  label: string;
  url: string;
}

export type RedactionScope = 'public_only' | 'all_builds';

export type RedactionStyle = 'graphite_pii' | 'light_framed_pii' | 'solid_black';

export type RedactionOrigin = 'manual' | 'ai_suggested';

export type RedactionReviewStatus = 'pending' | 'approved';

export type PiiEntityCategory =
  | 'email'
  | 'phone'
  | 'address'
  | 'id_number'
  | 'person_name'
  | 'other';

export interface RedactionRect {
  id: string;
  /** 1-based page number (1 for images, 1..N for PDFs) */
  page: number;
  /** Normalized coordinates [0..1] from top-left of rendered page */
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * Build audience scope for this redaction box:
   * - 'public_only' (default when omitted): burned irreversibly ONLY in Public (No PII) builds
   * - 'all_builds': burned irreversibly in ALL builds (both Official agency PDF and Public PDF)
   */
  scope?: RedactionScope;
  /** Optional editor-only tag (stripped from public PDF templates) */
  label?: string;
  /** Origin of this redaction box ('manual' when omitted; 'ai_suggested' for local auto-detect or AI agent) */
  origin?: RedactionOrigin;
  /** Human-in-the-loop review state ('pending' awaiting user check; 'approved' or omitted when confirmed) */
  reviewStatus?: RedactionReviewStatus;
  /** PII-free category tag for review showcase (stripped from public PDF templates) */
  category?: PiiEntityCategory;
  /** Short PII-free human explanation (never raw PII text; stripped from public PDF templates) */
  reason?: string;
}

export interface SmartImageCacheEntry {
  maxDim: number;
  bwScan: boolean;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface SourceCache {
  rawBuffer: ArrayBuffer | null;
  pdfJsDoc: unknown | null;
  extractedText: string | null;
  rawHtml?: string | null;
  renderedWidth: number;
  renderedBw: boolean | null;
  renderedOrientation?: 'portrait' | 'landscape' | null;
  renderedRotation?: PageRotationDegrees;
  renderedRedactionsSig?: string;
  /** Dynamically matched redaction boxes from `settings.piiMaskPhrases` during Public PDF compilation */
  dynamicPhraseRedactions?: Record<number, RedactionRect[]>;
  renderedPhraseMaskSig?: string;
  selectedPages?: number[];
  canvases: Record<number, HTMLCanvasElement>;
  viewports: Record<number, { width: number; height: number }>;
  pageTextItems?: Record<number, NormalizedPdfTextItem[]>;
  smartImageCache?: Record<string, SmartImageCacheEntry>;
}

export type WebExportFormat = 'pdf' | 'html' | 'txt';

export interface PdfLayerDiagnostics {
  kind: 'vector_text' | 'vector_with_photos' | 'scanned_image';
  pageCount: number;
  hasSelectableText: boolean;
  imageCount: number;
  recompressibleImageCount: number;
  imageBytesKB: number;
}

export interface SourceItem {
  id: number;
  kind: 'file' | 'inline_text' | 'missing_file' | 'web_doc';
  file: File | null;
  fileHandle: FileSystemFileHandle | null;
  fileName: string;
  /** Optional custom bookmark/subtitle shown in compiled PDF outlines & left navigation (never mutates fileName/relativePath) */
  outlineTitle?: string;
  relativePath?: string;
  /** Optional absolute OS path when provided via local desktop/MCP/JSON metadata */
  absolutePath?: string;
  fileSizeBytes?: number;
  lastModified?: number;
  handleId?: string;
  fileSizeKB: number;
  fileType: FileKind;
  mode: ProcessingMode;
  modeUserModified?: boolean;
  bwScan: boolean;
  bwScanUserModified?: boolean;
  pageRange: string;
  inlineHeading: string;
  inlineText: string;
  sourceUrl?: string;
  webExportFormat?: WebExportFormat;
  webFetchStatus?: 'idle' | 'loading' | 'loaded' | 'error';
  webError?: string;
  webResolvedKind?: 'pdf' | 'docx' | 'html' | 'text';
  detectedOrientation?: DetectedOrientation;
  /** Per-source page orientation override ('inherit' falls back to section orientation) */
  pageOrientation?: SourceOrientationSetting;
  /** Clockwise content rotation in degrees (0, 90, 180, 270) */
  rotation?: PageRotationDegrees;
  /** When true, this source item is temporarily excluded from PDF compilation */
  excluded?: boolean;
  pdfDiagnostics?: PdfLayerDiagnostics;
  /** Runtime heuristic hint suggesting 1-bit B&W Flate for scanned documents / blue stamps */
  scanSuggestion?: {
    isLikelyDocumentScan: boolean;
    hasBlueStamp: boolean;
    confidence: number;
  };
  /** Visual redaction boxes burned irreversibly into pixels (per-box scope: 'public_only' or 'all_builds') */
  redactions?: RedactionRect[];
  cache: SourceCache;
}

export interface SectionItem {
  id: number;
  sectionKind?: SectionKind;
  title: string;
  chapterSubtitle?: string;
  includeChapterToc?: boolean;
  pageOrientation?: PageOrientationSetting;
  printTitleInBanner: boolean;
  headerMode: BannerMode;
  /** Optional custom text block printed inside the Page-1 vector banner (e.g. FZ-59 dossier header) */
  bannerNote?: string;
  showCloudPanel: boolean;
  cloudIntro: string;
  cloudLinks: CloudLink[];
  lastSectionKB: number | null;
  /** When true, the entire section is temporarily excluded from PDF compilation */
  excluded?: boolean;
  /**
   * Explicit PII flag for Public/Supporters build mode:
   * - true: marked as containing PII (e.g. signatures, passports, personal addresses)
   * - false: explicitly cleared by user even if filename looks like a signature sheet
   * - undefined: auto-detected via isSignatureSection()
   */
  containsPii?: boolean;
  sources: SourceItem[];
}

export interface CompilerSettings {
  preset: string;
  targetLimitKB: number;
  resPx: number;
  jpegQual: number;
  pageNumberPos: PageNumberPosition;
  embedTemplateInPdf: boolean;
  /** 'compressed' (portal target) or 'uncompressed' (100% archive master) */
  compileMode?: CompileMode;
  /** Automatically run adaptive auto-fit when compressed build exceeds targetLimitKB */
  autoFit?: boolean;
  /** 'official' (full package for authorities) or 'public_no_pii' (redacted for supporters review) */
  buildAudience?: BuildAudience;
  /** When buildAudience is 'public_no_pii', insert a 1-page vector legal notice per redacted PII section */
  insertPiiPlaceholders?: boolean;
  /** Visual burn-in style for PII redaction boxes ('graphite_pii' default | 'light_framed_pii' | 'solid_black') */
  redactionStyle?: RedactionStyle;
  /** Optional local OS base folder path (e.g. C:\\Appeals\\2026) used only to display/copy full paths locally */
  projectBaseDir?: string;
  /** Optional custom CORS proxy URL for web_doc sources in offline/static HTML mode (empty = 100% browser-local) */
  webDocProxyUrl?: string;
  /**
   * Opt-in privacy gate (false by default): when explicitly enabled by the user,
   * allows an external browser AI agent to request a rendered preview image of a scanned page
   * via `inspectSourcePage()` to locate PII on pure raster scans without a text layer.
   */
  allowAgentPageInspection?: boolean;
  /**
   * Optional list of personal contact strings / phrases (e.g. home address, email, phone)
   * automatically masked in Public (No-PII) builds:
   * - Vector text/HTML/DOCX/web-form sources: pure vector substitution (`[ПДн скрыты]` / `[PII redacted]`)
   * - PDF & Google Doc (PDF) sources: dynamic PDF text-layer coordinate tracking & opaque burn-in
   * Strictly local-only: ALWAYS stripped from Public PDFs (`APC1:`) and sanitized public JSON.
   */
  piiMaskPhrases?: string[];
}

export interface PreviewItem {
  label: string;
  dataUrl: string;
}

export interface CompilationResult {
  pdfBytes: Uint8Array;
  sha256Hex: string;
  totalPages: number;
  totalKB: number;
  vectorKB: number;
  rasterKB: number;
  previews: PreviewItem[];
  sectionSizes: Record<number, number>;
  hasEmbeddedTemplate: boolean;
  isUncompressed?: boolean;
  buildAudience?: BuildAudience;
  redactedPiiSectionsCount?: number;
  redactedPagesCount?: number;
}

export interface DualBundleResult {
  official: CompilationResult;
  publicNoPii: CompilationResult;
  officialFileName: string;
  publicFileName: string;
  isUncompressed: boolean;
}

export interface VolumeBuildItem {
  volumeIndex: number;
  totalVolumes: number;
  fileName: string;
  pdfBytes: Uint8Array;
  sha256Hex: string;
  totalPages: number;
  totalKB: number;
  sectionTitles: string[];
  exceedsLimit: boolean;
}

export interface MultiVolumeResult {
  volumes: VolumeBuildItem[];
  targetLimitKB: number;
  totalPages: number;
  totalKB: number;
  buildAudience: BuildAudience;
  redactedPiiSectionsCount: number;
  isUncompressed: boolean;
  combinedSummaryText: string;
}

export interface PrivacyRisk {
  sectionId: number;
  sectionTitle: string;
  severity: 'high' | 'medium';
  code: 'signature_sheet' | 'phone' | 'address' | 'email';
  message: string;
}

export interface SerializedSourceMeta {
  kind: 'file' | 'inline_text' | 'missing_file' | 'web_doc';
  fileName: string;
  outlineTitle?: string;
  relativePath?: string;
  absolutePath?: string;
  fileSizeBytes?: number;
  lastModified?: number;
  handleId?: string;
  fileType?: FileKind;
  mode: ProcessingMode;
  modeUserModified?: boolean;
  bwScan: boolean;
  bwScanUserModified?: boolean;
  pageRange: string;
  inlineHeading: string;
  inlineText: string;
  sourceUrl?: string;
  webExportFormat?: WebExportFormat;
  webResolvedKind?: 'pdf' | 'docx' | 'html' | 'text';
  detectedOrientation?: DetectedOrientation;
  pageOrientation?: SourceOrientationSetting;
  rotation?: PageRotationDegrees;
  excluded?: boolean;
  pdfDiagnostics?: PdfLayerDiagnostics;
  redactions?: RedactionRect[];
}

export interface SerializedSection {
  sectionKind?: SectionKind;
  title: string;
  chapterSubtitle?: string;
  includeChapterToc?: boolean;
  pageOrientation?: PageOrientationSetting;
  printTitleInBanner: boolean;
  headerMode: BannerMode;
  bannerNote?: string;
  showCloudPanel: boolean;
  cloudIntro: string;
  cloudLinks: CloudLink[];
  excluded?: boolean;
  containsPii?: boolean;
  sourcesMeta: SerializedSourceMeta[];
}

export interface ProjectConfigExport {
  format?: 'appeal-pdf-compiler-project';
  version: number;
  locale?: AppLocale;
  createdAtUnix?: number;
  savedAtUnix?: number;
  savedAtIso?: string;
  projectTitle?: string;
  projectTitleLocked?: boolean;
  projectFolderName?: string;
  projectBaseDir?: string;
  settings: CompilerSettings;
  sections: SerializedSection[];
}

export type PortalRegionCode = 'RU' | 'US' | 'EU' | 'UK' | 'KZ' | 'GLOBAL';

export interface PortalPreset {
  id: string;
  label: string;
  shortLabel: string;
  limitKB: number;
  note: string;
  region?: PortalRegionCode;
  regionLabel?: string;
  maxTextChars?: number;
}

export interface EmbeddedOfflineAssets {
  fontRegularBase64?: string;
  fontBoldBase64?: string;
  pdfWorkerBase64?: string;
  pdfWasmBase64?: Record<string, string>;
  isStandaloneHtml?: boolean;
}

declare global {
  interface Window {
    __APPEAL_EMBEDDED_ASSETS__?: EmbeddedOfflineAssets;
    showOpenFilePicker?: (options?: {
      multiple?: boolean;
      types?: Array<{
        description: string;
        accept: Record<string, string[]>;
      }>;
    }) => Promise<FileSystemFileHandle[]>;
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
    }) => Promise<FileSystemDirectoryHandle>;
  }
}
