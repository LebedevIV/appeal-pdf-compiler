/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type {
  BannerMode,
  CloudLink,
  CompilationResult,
  CompileMode,
  CompilerSettings,
  PiiEntityCategory,
  PrivacyRisk,
  ProjectConfigExport,
  RedactionRect,
  RedactionScope,
  SectionItem,
  SourceItem,
  WebExportFormat,
} from '../types/compiler';
import {
  AGENT_PLAYBOOKS_REVIEWED_AT,
  getEmbeddedAgentPlaybooks,
  type AgentPlaybook,
  type AgentPlaybookId,
  type SkillGuidanceMode,
  type SkillPrecedence,
} from './agentPlaybooks';
import type {
  AgentFileUploadInput,
  AutoAssembleDossierOptions,
} from './dossierAutoAssembler';
import type { PdfInspectionReport } from './pdfInspector';
import type { PortalWebFormStatus } from './portalWebForm';
import type { RebuttalQuestionItem, RebuttalRowItem } from './rebuttalTemplateBuilder';
import type { RegistryRowData, SignatureSheetRowData } from './signatureSheetBuilder';
import type { AppLocale } from '../i18n/locale';
import {
  countExcludedItems,
  countPiiSections,
  getPortalPresets,
  isChapterDivider,
  isSectionCompilable,
  isSectionExcluded,
  isSectionHiddenByAudience,
  isSectionMarkedPii,
  isSourceExcluded,
  normalizePageRotation,
} from './compilerLogic';
import { formatSourceOutlineTitle } from './pdfOutlines';
import { buildPreflightReport, type PreflightReport } from './preflightCheck';
import {
  buildUnifiedReviewQueue,
  type AgentReviewQueueInputItem,
  type UnifiedReviewQueueSummary,
} from './reviewQueue';
import { normalizePiiMaskPhrases } from './piiTextMasking';
import type { UiMode } from './uiMode';

export type StudioViewId = 'compiler' | 'templates' | 'methodology' | 'publish' | 'help';

export interface AgentSourceSummary {
  id: number;
  kind: SectionItem['sources'][number]['kind'];
  fileName: string;
  /** Explicit user/agent PDF bookmark subtitle override (empty if using auto-cleaned default) */
  outlineTitle?: string;
  /** Final bookmark title that will appear in PDF /Outlines for composite sections */
  effectiveOutlineTitle: string;
  fileSizeKB: number;
  fileType: SectionItem['sources'][number]['fileType'];
  mode: SectionItem['sources'][number]['mode'];
  bwScan: boolean;
  pageRange: string;
  pageOrientation: SectionItem['sources'][number]['pageOrientation'];
  rotation: number;
  excluded: boolean;
  redactionsCount: number;
  redactionsAllBuildsCount: number;
  sourceUrl?: string;
  webExportFormat?: WebExportFormat;
  webFetchStatus?: SectionItem['sources'][number]['webFetchStatus'];
  inlineHeading?: string;
}

export interface AgentSectionSummary {
  index: number;
  id: number;
  title: string;
  sectionKind: 'document' | 'chapter_divider';
  excluded: boolean;
  containsPii: boolean;
  hiddenByPublicMode: boolean;
  compilable: boolean;
  pageOrientation: SectionItem['pageOrientation'];
  headerMode: BannerMode;
  bannerNote: string;
  showCloudPanel: boolean;
  cloudLinksCount: number;
  lastSectionKB: number | null;
  sources: AgentSourceSummary[];
}

export interface AgentStateSnapshot {
  apiVersion: string;
  locale: AppLocale;
  uiMode: UiMode;
  activeView: StudioViewId;
  projectTitle: string;
  isProjectTitleLocked: boolean;
  settings: CompilerSettings;
  isCompiling: boolean;
  statusTone: 'neutral' | 'ok' | 'warn';
  statusMessage: string;
  hasActiveSources: boolean;
  excludedCounts: {
    excludedSections: number;
    excludedSources: number;
    includedSections: number;
  };
  piiCounts: {
    totalPii: number;
    activePii: number;
  };
  /** Count of user-configured local PII strings masked in Public builds (raw values are never exposed here). */
  piiMaskPhrasesCount: number;
  history: {
    canUndo: boolean;
    canRedo: boolean;
    undoDepth: number;
    redoDepth: number;
  };
  sections: AgentSectionSummary[];
  privacyRisks: Array<{
    sectionId: number;
    code: PrivacyRisk['code'];
    severity: PrivacyRisk['severity'];
    message: string;
  }>;
  preflight: PreflightReport;
  reviewQueue: {
    totalCount: number;
    pendingCount: number;
    piiPendingCount: number;
    customPendingCount: number;
    items: Array<{
      id: string;
      origin: 'auto_pii_box' | 'agent_custom';
      sectionId: number;
      sourceId?: number;
      page?: number;
      rectId?: string;
      severity: 'pii' | 'warning' | 'info';
      title: string;
      resolved: boolean;
      deepLinkHash: string;
    }>;
  };
  compilation: {
    totalKB: number;
    totalPages: number;
    vectorKB: number;
    rasterKB: number;
    isUncompressed: boolean;
    buildAudience: 'official' | 'public_no_pii';
    redactedPiiSectionsCount: number;
    sha256Hex: string;
    summaryText: string;
    isStale: boolean;
  } | null;
}

export interface AgentCompileResult {
  ok: boolean;
  aborted?: boolean;
  error?: string;
  totalKB?: number;
  totalPages?: number;
  vectorKB?: number;
  rasterKB?: number;
  sha256Hex?: string;
  summaryText?: string;
  sectionSizes?: Record<number, number>;
}

export interface AgentDualBundleCompileResult {
  ok: boolean;
  aborted?: boolean;
  error?: string;
  official?: {
    fileName: string;
    totalKB: number;
    totalPages: number;
    sha256Hex: string;
  };
  publicNoPii?: {
    fileName: string;
    totalKB: number;
    totalPages: number;
    sha256Hex: string;
    redactedPiiSectionsCount: number;
  };
}

export interface AgentMultiVolumeCompileResult {
  ok: boolean;
  aborted?: boolean;
  error?: string;
  targetLimitKB?: number;
  totalPages?: number;
  totalKB?: number;
  combinedSummaryText?: string;
  volumes?: Array<{
    volumeIndex: number;
    totalVolumes: number;
    fileName: string;
    totalKB: number;
    totalPages: number;
    sha256Hex: string;
    sectionTitles: string[];
    exceedsLimit: boolean;
  }>;
}

export interface AgentReleaseZipResult {
  ok: boolean;
  error?: string;
  fileName?: string;
  sizeKB?: number;
  entryPaths?: string[];
  officialSha256?: string;
  publicSha256?: string;
}

export interface AgentPdfInspectResult {
  ok: boolean;
  error?: string;
  report?: PdfInspectionReport;
}

export interface AgentExportRedactedSourcePdfResult {
  ok: boolean;
  error?: string;
  fileName?: string;
  totalKB?: number;
  totalPages?: number;
  redactedPagesCount?: number;
  sha256Hex?: string;
  downloaded?: boolean;
}

export interface AgentDetectPiiOptions {
  sectionId?: number;
  sourceId?: number;
  scope?: RedactionScope;
  /** Automatically merge detected pending AI boxes onto matching PDF sources (default: true). */
  applyToSources?: boolean;
  /** Open the first newly detected finding directly in RedactionModal for user review (default: false). */
  openFirstInModal?: boolean;
}

export interface AgentDetectPiiFinding {
  sectionId: number;
  sectionTitle: string;
  sourceId: number;
  fileName: string;
  page: number;
  rectId: string;
  category: PiiEntityCategory;
  reason: string;
  deepLinkHash: string;
  rect: RedactionRect;
}

export interface AgentDetectPiiResult {
  ok: boolean;
  scannedSourcesCount: number;
  scannedPagesCount: number;
  pagesWithoutTextCount: number;
  addedCount: number;
  appliedToSources: boolean;
  findings: AgentDetectPiiFinding[];
  error?: string;
}

export interface AgentScanAndMaskTextPiiOptions {
  /** Automatically merge newly discovered personal strings into local `settings.piiMaskPhrases` (default: true). */
  autoApply?: boolean;
  /** Fetch uncached public web_doc sources (e.g. Google Docs) locally before scanning (default: true). */
  fetchWebDocs?: boolean;
}

export interface AgentScanAndMaskTextPiiResult {
  ok: boolean;
  foundCount: number;
  addedCount: number;
  totalConfiguredCount: number;
  applied: boolean;
  byCategory: Partial<Record<PiiEntityCategory, number>>;
  privacyGuarantee: string;
  error?: string;
}

export interface AgentSetReviewQueueResult {
  ok: boolean;
  customCount: number;
  totalPendingCount: number;
  items: Array<{
    id: string;
    sectionId: number;
    sourceId?: number;
    page?: number;
    rectId?: string;
    title: string;
    deepLinkHash: string;
  }>;
}

export interface AgentOpenRedactionReviewResult {
  ok: boolean;
  sectionId: number;
  sourceId: number;
  page?: number;
  rectId?: string;
  deepLinkHash?: string;
  error?: string;
}

export interface AgentInspectSourcePageResult {
  ok: boolean;
  optInRequired?: boolean;
  error?: string;
  sectionId?: number;
  sourceId?: number;
  fileName?: string;
  page?: number;
  totalPages?: number;
  width?: number;
  height?: number;
  hasTextLayer?: boolean;
  imageDataUrl?: string;
}

export interface AgentAddFilesResult {
  ok: boolean;
  addedCount: number;
  createdSectionIds: number[];
  affectedSectionIds: number[];
  items: Array<{
    fileName: string;
    sectionId: number;
    sourceId: number;
    fileType: SourceItem['fileType'];
    mode: SourceItem['mode'];
    bwScan: boolean;
    fileSizeKB: number;
  }>;
  errors: string[];
}

export interface AgentMergeSectionsResult {
  ok: boolean;
  targetSectionId: number | null;
  mergedCount: number;
  sourceCount: number;
  error?: string;
}

export interface AgentExtractSourceResult {
  ok: boolean;
  createdSectionId: number | null;
  sourceId: number;
  error?: string;
}

export interface AgentCompileSingleSectionResult {
  ok: boolean;
  aborted?: boolean;
  error?: string;
  sectionId?: number;
  fileName?: string;
  sizeKB?: number;
  sha256Hex?: string;
  downloaded?: boolean;
}

export interface AgentAutoAssembleDossierResult {
  ok: boolean;
  sectionCount: number;
  appliedChanges: string[];
  preflightStatus: PreflightReport['status'];
  blockerCount: number;
  warnCount: number;
  privacyRisksCount: number;
  piiSectionsCount: number;
  missingFilesCount: number;
  readyToCompile: boolean;
  nextStepHint: string;
}

export interface AgentFillSignatureSheetInput {
  addressees?: string;
  initiator?: string;
  initiatorShort?: string;
  subject?: string;
  sheetNumber?: string;
  rowCount?: number;
  registryRowCount?: number;
  blankMode?: boolean;
  year?: string;
  signingMonth?: string;
  signingDay?: string;
  /** Structured signatory rows (Full Name, City & Contact, optional Date) */
  rows?: SignatureSheetRowData[];
  /** Raw pasted Excel / Google Sheets / chat list (TSV, semicolon, pipe, or one per line) */
  bulkText?: string;
  /** Optional pre-filled rows for Tier-2 Summary Registry */
  registryRows?: RegistryRowData[];
  /** Switch UI to Templates -> Signature Sheet preview (default: true) */
  openTemplatesView?: boolean;
  /** Trigger browser HTML download immediately (default: false) */
  downloadHtml?: boolean;
}

export interface AgentFillSignatureSheetResult {
  ok: boolean;
  filledRowCount: number;
  rowCount: number;
  registryRowCount: number;
  containsPii: boolean;
  bytes: number;
  html: string;
  downloaded: boolean;
}

export interface AgentGenerateRebuttalMatrixInput {
  title?: string;
  oversightBody?: string;
  originalFilingRef?: string;
  agencyReplyRef?: string;
  dateLabel?: string;
  rows?: RebuttalRowItem[];
  questions?: RebuttalQuestionItem[];
  /** Switch UI to Templates -> Rebuttal Matrix preview (default: true) */
  openTemplatesView?: boolean;
  /** Trigger browser HTML download immediately (default: false) */
  downloadHtml?: boolean;
}

export interface AgentGenerateRebuttalMatrixResult {
  ok: boolean;
  bytes: number;
  html: string;
  downloaded: boolean;
}

export interface AgentPortalWebFormTextOptions {
  sectionId?: number;
  includeSummary?: boolean;
  charLimit?: number | null;
}

export interface AgentPortalWebFormTextResult {
  ok: boolean;
  sectionId: number | null;
  sectionTitle: string | null;
  text: string;
  charCount: number;
  wordCount: number;
  limitChars: number | null;
  remainingChars: number | null;
  percentUsed: number;
  status: PortalWebFormStatus;
  fitsLimit: boolean;
  error?: string;
}

export interface SafeBrowserAgentLiveState {
  app: 'Appeal PDF Compiler';
  apiVersion: string;
  locale: AppLocale;
  uiMode: UiMode;
  activeView: StudioViewId;
  projectTitle: string;
  portalLimitKB: number;
  compileMode: CompileMode;
  buildAudience: 'official' | 'public_no_pii';
  autoFit: boolean;
  isCompiling: boolean;
  sectionCount: number;
  compilableSectionCount: number;
  excludedCounts: AgentStateSnapshot['excludedCounts'];
  piiCounts: AgentStateSnapshot['piiCounts'];
  piiMaskPhrasesCount: number;
  preflightStatus: PreflightReport['status'];
  preflightBlockers: number;
  preflightWarnings: number;
  preflightIssueCodes: string[];
  privacyRiskCount: number;
  allowAgentPageInspection: boolean;
  reviewQueue: {
    totalCount: number;
    pendingCount: number;
    piiPendingCount: number;
    customPendingCount: number;
  };
  sections: Array<{
    index: number;
    id: number;
    title: string;
    sectionKind: 'document' | 'chapter_divider';
    excluded: boolean;
    containsPii: boolean;
    hiddenByPublicMode: boolean;
    lastSectionKB: number | null;
    sourceCount: number;
    modesSummary: string[];
    redactionsTotal: number;
    redactionsAllBuildsTotal: number;
  }>;
  compilation: {
    totalKB: number;
    totalPages: number;
    fitsLimit: boolean;
    buildAudience: 'official' | 'public_no_pii';
    sha256Hex: string;
    isStale: boolean;
  } | null;
  automation: {
    browserApiGlobal: 'window.__APPEAL_COMPILER_API__';
    webMcpSupportedHint: 'navigator.modelContext';
    privacyGuarantee: 'No raw petition text, PII fields, or OS disk paths are exposed in this DOM summary.';
    keyTestIds: Record<string, string>;
  };
}

export interface AgentCompressionGuideItem {
  mode: string;
  bestFor: string;
  sizeImpact: string;
  preservesVectorText: boolean;
}

export interface AgentWorkflowGuideItem {
  id: 'studio_dropzone_to_ai_organize' | 'chat_upload_to_studio_assembly' | 'folder_via_stdio_mcp';
  title: string;
  steps: string[];
}

export interface AgentPlaybookPolicy {
  guidanceMode: SkillGuidanceMode;
  optional: true;
  precedence: SkillPrecedence;
  reviewedAt: string;
  note: string;
}

export interface AgentPlaybookManifestEntry {
  id: AgentPlaybookId;
  skillPath: string;
  guidanceMode: SkillGuidanceMode;
  optional: true;
  reviewedAt: string;
  title: string;
  summary: string;
  hardInvariants: string[];
  keyTools: string[];
}

export interface AgentCapabilityManifest {
  name: string;
  apiVersion: string;
  license: 'MIT';
  authors: string;
  privacyModel: string;
  globalApplicability: string;
  playbookPolicy: AgentPlaybookPolicy;
  compressionGuide: AgentCompressionGuideItem[];
  recommendedWorkflows: AgentWorkflowGuideItem[];
  playbooks: AgentPlaybookManifestEntry[];
  portalPresets: Array<{ id: string; limitKB: number; label: string }>;
  methods: string[];
}

export interface AppealCompilerAgentApi {
  readonly version: string;
  getManifest: () => AgentCapabilityManifest;
  getPlaybook: (id?: AgentPlaybookId | string) => AgentPlaybook | AgentPlaybook[] | null;
  getState: () => AgentStateSnapshot;
  setLocale: (locale: AppLocale) => void;
  setUiMode: (mode: UiMode) => void;
  setView: (view: StudioViewId) => void;
  setProjectTitle: (title: string, lock?: boolean) => void;
  setSettings: (patch: Partial<CompilerSettings>) => void;
  addFiles: (files: AgentFileUploadInput[]) => AgentAddFilesResult;
  addTextSection: (input: {
    title: string;
    heading?: string;
    text: string;
    headerMode?: BannerMode;
    bannerNote?: string;
  }) => { sectionId: number; index: number };
  addWebDocSection: (input: {
    title?: string;
    url: string;
    exportFormat?: WebExportFormat;
  }) => { sectionId: number; index: number };
  addChapterDivider: (input: {
    title: string;
    subtitle?: string;
    includeToc?: boolean;
  }) => { sectionId: number; index: number };
  updateSection: (sectionId: number, patch: Partial<SectionItem>) => boolean;
  updateSource: (sectionId: number, sourceId: number, patch: Partial<SourceItem>) => boolean;
  mergeSections: (targetSectionId: number, sourceSectionIds: number[]) => AgentMergeSectionsResult;
  extractSource: (sectionId: number, sourceId: number) => AgentExtractSourceResult;
  setSectionCloudLinks: (
    sectionId: number,
    options: { showCloudPanel?: boolean; cloudIntro?: string; cloudLinks?: CloudLink[] },
  ) => boolean;
  autoAssembleDossier: (options?: AutoAssembleDossierOptions) => AgentAutoAssembleDossierResult;
  setSectionExcluded: (sectionId: number, excluded: boolean) => boolean;
  setSectionContainsPii: (sectionId: number, containsPii: boolean) => boolean;
  setSourceExcluded: (sectionId: number, sourceId: number, excluded: boolean) => boolean;
  setSourceOutlineTitle: (sectionId: number, sourceId: number, outlineTitle: string) => boolean;
  setSourceRedactions: (sectionId: number, sourceId: number, rects: RedactionRect[]) => boolean;
  setPiiMaskPhrases: (phrases: string[]) => { ok: boolean; count: number };
  scanAndMaskTextPii: (
    options?: AgentScanAndMaskTextPiiOptions,
  ) => Promise<AgentScanAndMaskTextPiiResult>;
  detectPiiCandidates: (options?: AgentDetectPiiOptions) => Promise<AgentDetectPiiResult>;
  setReviewQueue: (items: AgentReviewQueueInputItem[]) => AgentSetReviewQueueResult;
  clearReviewQueue: () => { ok: boolean };
  openRedactionReview: (
    sectionId: number,
    sourceId: number,
    options?: { page?: number; rectId?: string },
  ) => AgentOpenRedactionReviewResult;
  inspectSourcePage: (
    sectionId: number,
    sourceId: number,
    options?: { page?: number; maxWidth?: number },
  ) => Promise<AgentInspectSourcePageResult>;
  exportRedactedSourcePdf: (
    sectionId: number,
    sourceId: number,
    options?: { download?: boolean; bwScan?: boolean },
  ) => Promise<AgentExportRedactedSourcePdfResult>;
  enableAll: () => void;
  reorderSection: (fromIndex: number, toIndex: number) => boolean;
  removeSection: (sectionId: number) => boolean;
  sortAppendices: () => void;
  loadDemoPackage: () => void;
  clearAll: () => void;
  exportProjectJson: () => ProjectConfigExport;
  importProjectJson: (payload: string | Record<string, unknown>) => {
    ok: boolean;
    sectionCount: number;
    matchedCount: number;
    missingCount: number;
    error?: string;
  };
  compile: (options?: { mode?: CompileMode; autoFit?: boolean }) => Promise<AgentCompileResult>;
  compileSingleSection: (
    sectionId: number,
    options?: { download?: boolean },
  ) => Promise<AgentCompileSingleSectionResult>;
  compileDualBundle: () => Promise<AgentDualBundleCompileResult>;
  compileMultiVolume: (targetLimitKB?: number) => Promise<AgentMultiVolumeCompileResult>;
  exportReleaseZip: () => Promise<AgentReleaseZipResult>;
  inspectCurrentPdf: (expectedSha256?: string) => Promise<AgentPdfInspectResult>;
  downloadPdf: () => boolean;
  fillSignatureSheet: (input?: AgentFillSignatureSheetInput) => AgentFillSignatureSheetResult;
  clearSignatureSheetRows: () => { ok: boolean };
  generateRebuttalMatrix: (
    input?: AgentGenerateRebuttalMatrixInput,
  ) => AgentGenerateRebuttalMatrixResult;
  getPortalWebFormText: (
    options?: AgentPortalWebFormTextOptions,
  ) => Promise<AgentPortalWebFormTextResult>;
  undo: () => boolean;
  redo: () => boolean;
}

export const AGENT_API_VERSION = '1.10.0';

export function buildAgentCapabilityManifest(locale: AppLocale = 'en'): AgentCapabilityManifest {
  const presets = getPortalPresets(locale).map((p) => ({
    id: p.id,
    limitKB: p.limitKB,
    label: p.label,
  }));

  return {
    name: 'Appeal PDF Compiler',
    apiVersion: AGENT_API_VERSION,
    license: 'MIT',
    authors: 'Lebedev Igor Viktorovich + Gemini',
    privacyModel:
      '100% browser-local PDF compilation, image compression, SHA-256 hashing, and PII scanning. Local files are never uploaded to any server.',
    globalApplicability:
      'Universal civic petition & official evidence compiler for any jurisdiction worldwide (parliaments, ministries, regulators, municipalities, ombudsmen, FOI portals) enforcing strict 2 MB / 5 MB / 10 MB PDF attachment limits.',
    playbookPolicy: {
      guidanceMode: 'advisory',
      optional: true,
      precedence: 'model-judgment-within-invariants',
      reviewedAt: AGENT_PLAYBOOKS_REVIEWED_AT,
      note: 'Embedded playbooks and .agents/skills/ workflows are OPTIONAL baseline recipes, not rigid scripts. Newer or stronger AI models may freely adapt, simplify, or bypass step ordering when a better path exists, provided all hardInvariants (100% local-first zero-upload privacy, FZ-152/GDPR Public No-PII hygiene, blank wet-ink signature column, factual fidelity, and human final review) are strictly preserved.',
    },
    compressionGuide: [
      {
        mode: 'vector / vector_text',
        bestFor:
          'Main petition text, DOCX/HTML/TXT/MD appendices, tables, and pure text PDFs (court orders, statutes, official letters).',
        sizeImpact: 'Minimal (~15-60 KB per multi-page text document).',
        preservesVectorText: true,
      },
      {
        mode: 'smart_images',
        bestFor:
          'PDFs combining selectable text/tables with heavy embedded photos (illustrations, street evidence, photo tables, Google Docs PDFs with images).',
        sizeImpact:
          '3x-10x smaller by downscaling/recompressing only embedded raster images in-place while keeping 100% of text, tables, and links crisp vector.',
        preservesVectorText: true,
      },
      {
        mode: 'bwScan (1-bit Flate)',
        bestFor:
          'Scanned signature sheets, stamped official letters, contracts, and black-and-white paperwork.',
        sizeImpact:
          '2x-5x smaller than JPEG with zero halo artifacts; adaptive local thresholding preserves blue stamps and wet-ink signatures.',
        preservesVectorText: false,
      },
      {
        mode: 'hybrid_p1_vector',
        bestFor:
          'Multi-page PDFs where page 1 is a crisp cover/summary table and pages 2..N are scanned exhibits or photographs.',
        sizeImpact: 'Page 1 stays lossless vector; pages 2..N are compressed under the portal budget.',
        preservesVectorText: true,
      },
      {
        mode: 'compress_all + Adaptive Auto-Fit',
        bestFor:
          'Pure raster scans and photo batches when total package size must land strictly below a 2 MB / 5 MB / 10 MB portal cap.',
        sizeImpact:
          'Adaptive search progressively tunes pixel width (down to 600 px) and JPEG quality (down to 0.15) to maximize legibility right under the byte limit.',
        preservesVectorText: false,
      },
    ],
    recommendedWorkflows: [
      {
        id: 'studio_dropzone_to_ai_organize',
        title: 'User drops files into Studio dropzone (works online, PWA, and offline Appeal_Compiler_Local.html)',
        steps: [
          'Call getState() / appeal_get_state to inspect dropped files and section IDs.',
          'Group related photos/scans with mergeSections() / appeal_merge_sections and refine titles/modes with updateSection() & updateSource().',
          'Call autoAssembleDossier({ projectTitle?, preset? }) / appeal_auto_assemble_dossier to sort petition-first + appendices, flag PII signature sheets, enable 1-bit B&W / Smart Compress, fill Page-1 Dossier Header, and run Pre-Flight.',
          'Present the summary to the user so they can perform final review and click "Compile PDF".',
        ],
      },
      {
        id: 'chat_upload_to_studio_assembly',
        title: 'User drags documents or photos directly into Browser AI chat',
        steps: [
          'Call getManifest() / appeal_get_manifest to discover portal presets and compression rules.',
          'Inject user-provided files into the open studio via addFiles([...]) / appeal_add_files (base64, data URL, or UTF-8 HTML/text).',
          'Group/rename sections as needed, then call autoAssembleDossier() / appeal_auto_assemble_dossier to organize and verify Pre-Flight readiness.',
          'Report readyToCompile status and nextStepHint so the user can review and click "Compile PDF".',
        ],
      },
      {
        id: 'folder_via_stdio_mcp',
        title: 'User points a desktop/IDE agent at a local folder (portless stdio MCP)',
        steps: [
          'Inspect folder filenames via local filesystem and call stdio MCP tool plan_appeal_package to generate appeal-project.json.',
          'Optionally verify PII risks via audit_privacy_risks or build signature sheets via generate_signature_sheets_html.',
          'Have the user open that folder in Appeal PDF Compiler (or standalone Appeal_Compiler_Local.html) — the structure loads automatically, ready for final review and "Compile PDF".',
        ],
      },
    ],
    playbooks: getEmbeddedAgentPlaybooks(locale).map((p) => ({
      id: p.id,
      skillPath: p.skillPath,
      guidanceMode: p.guidanceMode,
      optional: p.optional,
      reviewedAt: p.reviewedAt,
      title: p.title,
      summary: p.summary,
      hardInvariants: p.hardInvariants,
      keyTools: p.keyTools,
    })),
    portalPresets: presets,
    methods: [
      'getManifest()',
      'getPlaybook(id?)',
      'getState()',
      'setLocale(locale)',
      'setUiMode(mode)',
      'setView(view)',
      'setProjectTitle(title, lock?)',
      'setSettings(patch)',
      'addFiles(files)',
      'addTextSection({ title, heading?, text, headerMode?, bannerNote? })',
      'addWebDocSection({ title?, url, exportFormat? })',
      'addChapterDivider({ title, subtitle?, includeToc? })',
      'updateSection(sectionId, patch)',
      'updateSource(sectionId, sourceId, patch)',
      'mergeSections(targetSectionId, sourceSectionIds)',
      'extractSource(sectionId, sourceId)',
      'setSectionCloudLinks(sectionId, { showCloudPanel?, cloudIntro?, cloudLinks? })',
      'autoAssembleDossier(options?)',
      'setSectionExcluded(sectionId, excluded)',
      'setSectionContainsPii(sectionId, containsPii)',
      'setSourceExcluded(sectionId, sourceId, excluded)',
      'setSourceOutlineTitle(sectionId, sourceId, outlineTitle)',
      'setSourceRedactions(sectionId, sourceId, rects)',
      'setPiiMaskPhrases(phrases)',
      'scanAndMaskTextPii(options?)',
      'detectPiiCandidates(options?)',
      'setReviewQueue(items)',
      'clearReviewQueue()',
      'openRedactionReview(sectionId, sourceId, { page?, rectId? })',
      'inspectSourcePage(sectionId, sourceId, { page?, maxWidth? })',
      'exportRedactedSourcePdf(sectionId, sourceId, { download?, bwScan? })',
      'enableAll()',
      'reorderSection(fromIndex, toIndex)',
      'removeSection(sectionId)',
      'sortAppendices()',
      'loadDemoPackage()',
      'clearAll()',
      'exportProjectJson()',
      'importProjectJson(jsonOrObject)',
      'compile({ mode?, autoFit? })',
      'compileSingleSection(sectionId, { download? })',
      'compileDualBundle()',
      'compileMultiVolume(targetLimitKB?)',
      'exportReleaseZip()',
      'inspectCurrentPdf(expectedSha256?)',
      'downloadPdf()',
      'fillSignatureSheet({ addressees?, initiator?, subject?, rows?, bulkText?, registryRows?, signingMonth?, signingDay?, year?, openTemplatesView?, downloadHtml? })',
      'clearSignatureSheetRows()',
      'generateRebuttalMatrix({ title?, oversightBody?, originalFilingRef?, agencyReplyRef?, rows?, questions?, openTemplatesView?, downloadHtml? })',
      'getPortalWebFormText({ sectionId?, includeSummary?, charLimit? })',
      'undo()',
      'redo()',
    ],
  };
}

export function buildAgentStateSnapshot(params: {
  locale: AppLocale;
  uiMode?: UiMode;
  activeView: StudioViewId;
  projectTitle: string;
  isProjectTitleLocked: boolean;
  settings: CompilerSettings;
  isCompiling: boolean;
  statusTone: 'neutral' | 'ok' | 'warn';
  statusMessage: string;
  sections: SectionItem[];
  privacyRisks: PrivacyRisk[];
  compilation: CompilationResult | null;
  summaryText: string;
  isCompilationStale: boolean;
  undoDepth?: number;
  redoDepth?: number;
  reviewQueue?: UnifiedReviewQueueSummary | null;
}): AgentStateSnapshot {
  const {
    locale,
    uiMode = 'advanced',
    activeView,
    projectTitle,
    isProjectTitleLocked,
    settings,
    isCompiling,
    statusTone,
    statusMessage,
    sections,
    privacyRisks,
    compilation,
    summaryText,
    isCompilationStale,
    undoDepth = 0,
    redoDepth = 0,
    reviewQueue = null,
  } = params;

  const effectiveReviewQueue =
    reviewQueue ?? buildUnifiedReviewQueue({ sections, agentItems: [], locale });
  const piiMaskPhrasesCount = normalizePiiMaskPhrases(settings.piiMaskPhrases).length;
  const { piiMaskPhrases: _omittedPiiMaskPhrases, ...safeSettings } = settings;

  return {
    apiVersion: AGENT_API_VERSION,
    locale,
    uiMode,
    activeView,
    projectTitle,
    isProjectTitleLocked,
    settings: {
      ...safeSettings,
      allowAgentPageInspection: Boolean(settings.allowAgentPageInspection),
    },
    isCompiling,
    statusTone,
    statusMessage,
    hasActiveSources: sections.some((s) => isSectionCompilable(s)),
    excludedCounts: countExcludedItems(sections),
    piiCounts: countPiiSections(sections),
    piiMaskPhrasesCount,
    history: {
      canUndo: undoDepth > 0,
      canRedo: redoDepth > 0,
      undoDepth,
      redoDepth,
    },
    sections: sections.map((sec, index) => ({
      index,
      id: sec.id,
      title: sec.title,
      sectionKind: isChapterDivider(sec) ? 'chapter_divider' : 'document',
      excluded: isSectionExcluded(sec),
      containsPii: isSectionMarkedPii(sec),
      hiddenByPublicMode: isSectionHiddenByAudience(sec, settings.buildAudience ?? 'official'),
      compilable: isSectionCompilable(sec),
      pageOrientation: sec.pageOrientation || 'auto',
      headerMode: sec.headerMode,
      bannerNote: sec.bannerNote || '',
      showCloudPanel: sec.showCloudPanel,
      cloudLinksCount: sec.cloudLinks.filter((l) => l.url.trim().length > 0).length,
      lastSectionKB: sec.lastSectionKB,
      sources: sec.sources.map((src, srcIdx) => ({
        id: src.id,
        kind: src.kind,
        fileName: src.fileName,
        ...(src.outlineTitle && src.outlineTitle.trim()
          ? { outlineTitle: src.outlineTitle.trim() }
          : {}),
        effectiveOutlineTitle: formatSourceOutlineTitle(src, srcIdx, locale),
        fileSizeKB: src.fileSizeKB,
        fileType: src.fileType,
        mode: src.mode,
        bwScan: src.bwScan,
        pageRange: src.pageRange,
        pageOrientation: src.pageOrientation || 'inherit',
        rotation: normalizePageRotation(src.rotation),
        excluded: isSourceExcluded(src),
        redactionsCount: Array.isArray(src.redactions) ? src.redactions.length : 0,
        redactionsAllBuildsCount: Array.isArray(src.redactions)
          ? src.redactions.filter((r) => r.scope === 'all_builds').length
          : 0,
        ...(src.sourceUrl ? { sourceUrl: src.sourceUrl } : {}),
        ...(src.webExportFormat ? { webExportFormat: src.webExportFormat } : {}),
        ...(src.webFetchStatus ? { webFetchStatus: src.webFetchStatus } : {}),
        ...(src.kind === 'inline_text' && src.inlineHeading
          ? { inlineHeading: src.inlineHeading }
          : {}),
      })),
    })),
    privacyRisks: privacyRisks.map((r) => ({
      sectionId: r.sectionId,
      code: r.code,
      severity: r.severity,
      message: r.message,
    })),
    preflight: buildPreflightReport({
      sections,
      settings,
      compilation,
      isCompilationStale,
      locale,
    }),
    reviewQueue: {
      totalCount: effectiveReviewQueue.totalCount,
      pendingCount: effectiveReviewQueue.pendingCount,
      piiPendingCount: effectiveReviewQueue.piiPendingCount,
      customPendingCount: effectiveReviewQueue.customPendingCount,
      items: effectiveReviewQueue.items.map((item) => ({
        id: item.id,
        origin: item.origin,
        sectionId: item.sectionId,
        ...(item.sourceId !== undefined ? { sourceId: item.sourceId } : {}),
        ...(item.page !== undefined ? { page: item.page } : {}),
        ...(item.rectId !== undefined ? { rectId: item.rectId } : {}),
        severity: item.severity,
        title: item.title,
        resolved: item.resolved,
        deepLinkHash: item.deepLinkHash,
      })),
    },
    compilation: compilation
      ? {
          totalKB: compilation.totalKB,
          totalPages: compilation.totalPages,
          vectorKB: compilation.vectorKB,
          rasterKB: compilation.rasterKB,
          isUncompressed: Boolean(compilation.isUncompressed),
          buildAudience: compilation.buildAudience ?? 'official',
          redactedPiiSectionsCount: compilation.redactedPiiSectionsCount ?? 0,
          sha256Hex: compilation.sha256Hex,
          summaryText,
          isStale: isCompilationStale,
        }
      : null,
  };
}

/**
 * Privacy-safe live state summary serialized into `<script id="appeal-agent-live-state" type="application/json">`
 * for read-only browser side-panel AI assistants (Chrome Gemini, Edge Copilot, Comet, Dia, etc.).
 * Strictly omits raw petition text, banner notes, OS disk paths, custom proxy URLs, and full URLs.
 */
export function buildSafeDomLiveState(snapshot: AgentStateSnapshot): SafeBrowserAgentLiveState {
  return {
    app: 'Appeal PDF Compiler',
    apiVersion: snapshot.apiVersion,
    locale: snapshot.locale,
    uiMode: snapshot.uiMode,
    activeView: snapshot.activeView,
    projectTitle: snapshot.projectTitle,
    portalLimitKB: snapshot.settings.targetLimitKB,
    compileMode: snapshot.settings.compileMode ?? 'compressed',
    buildAudience: snapshot.settings.buildAudience ?? 'official',
    autoFit: Boolean(snapshot.settings.autoFit),
    isCompiling: snapshot.isCompiling,
    sectionCount: snapshot.sections.length,
    compilableSectionCount: snapshot.sections.filter((s) => s.compilable).length,
    excludedCounts: snapshot.excludedCounts,
    piiCounts: snapshot.piiCounts,
    piiMaskPhrasesCount: snapshot.piiMaskPhrasesCount,
    preflightStatus: snapshot.preflight.status,
    preflightBlockers: snapshot.preflight.blockerCount,
    preflightWarnings: snapshot.preflight.warnCount,
    preflightIssueCodes: snapshot.preflight.issues.map((i) => i.code),
    privacyRiskCount: snapshot.privacyRisks.length,
    allowAgentPageInspection: Boolean(snapshot.settings.allowAgentPageInspection),
    reviewQueue: {
      totalCount: snapshot.reviewQueue.totalCount,
      pendingCount: snapshot.reviewQueue.pendingCount,
      piiPendingCount: snapshot.reviewQueue.piiPendingCount,
      customPendingCount: snapshot.reviewQueue.customPendingCount,
    },
    sections: snapshot.sections.map((s) => ({
      index: s.index,
      id: s.id,
      title: s.title,
      sectionKind: s.sectionKind,
      excluded: s.excluded,
      containsPii: s.containsPii,
      hiddenByPublicMode: s.hiddenByPublicMode,
      lastSectionKB: s.lastSectionKB,
      sourceCount: s.sources.length,
      modesSummary: Array.from(
        new Set(
          s.sources
            .filter((src) => !src.excluded)
            .map((src) => (src.bwScan ? 'bw_1bit' : src.mode)),
        ),
      ),
      redactionsTotal: s.sources.reduce((acc, src) => acc + src.redactionsCount, 0),
      redactionsAllBuildsTotal: s.sources.reduce(
        (acc, src) => acc + src.redactionsAllBuildsCount,
        0,
      ),
    })),
    compilation: snapshot.compilation
      ? {
          totalKB: snapshot.compilation.totalKB,
          totalPages: snapshot.compilation.totalPages,
          fitsLimit: snapshot.compilation.totalKB <= snapshot.settings.targetLimitKB,
          buildAudience: snapshot.compilation.buildAudience,
          sha256Hex: snapshot.compilation.sha256Hex,
          isStale: snapshot.compilation.isStale,
        }
      : null,
    automation: {
      browserApiGlobal: 'window.__APPEAL_COMPILER_API__',
      webMcpSupportedHint: 'navigator.modelContext',
      privacyGuarantee:
        'No raw petition text, PII fields, or OS disk paths are exposed in this DOM summary.',
      keyTestIds: {
        simpleModeBtn: 'ui-mode-simple-btn',
        proModeBtn: 'ui-mode-advanced-btn',
        compileBtn: 'compile-pdf-btn',
        downloadBtn: 'download-pdf-btn',
        copyShaBtn: 'copy-sha256-quick-btn',
        batchExportDrawer: 'batch-export-menu-btn',
        dualBundleBtn: 'compile-dual-bundle-btn',
        splitVolumesBtn: 'split-volumes-btn',
        releaseZipBtn: 'export-release-zip-btn',
        verifyPdfBtn: 'verify-pdf-shortcut-btn',
        addMoreSectionsBtn: 'add-more-sections-btn',
        section3PreviewTab: 'section3-tab-preview',
        section3SummaryTab: 'section3-tab-summary',
        section3WebformTab: 'section3-tab-webform',
        templatesTabBtn: 'nav-tab-templates',
        sigBulkPasteDrawer: 'sig-bulk-paste-drawer',
        sigBulkApplyBtn: 'sig-bulk-apply-btn',
        sigClearTableBtn: 'sig-clear-table-btn',
        redactionModal: 'redaction-modal',
        redactionScopePublicBtn: 'redaction-scope-public-btn',
        redactionScopeAllBtn: 'redaction-scope-all-btn',
        redactionZoomInBtn: 'redaction-zoom-in-btn',
        redactionZoomOutBtn: 'redaction-zoom-out-btn',
        redactionZoomResetBtn: 'redaction-zoom-reset-btn',
        redactionToolPanBtn: 'redaction-tool-pan-btn',
        redactionAutodetectBtn: 'redaction-autodetect-btn',
        redactionReviewBar: 'redaction-review-bar',
        redactionConfirmNextBtn: 'redaction-confirm-next-btn',
        redactionExportPdfBtn: 'redaction-export-pdf-btn',
        redactionSaveBtn: 'redaction-save-btn',
        reviewQueuePanel: 'review-queue-panel',
        scanAllPiiBtn: 'scan-all-pii-btn',
        piiMaskPhrasesPanel: 'pii-mask-phrases-panel',
        piiMaskPhrasesInput: 'pii-mask-phrases-input',
        piiMaskAutoSuggestBtn: 'pii-mask-autosuggest-btn',
        allowAgentInspectionCheckbox: 'allow-agent-inspection-checkbox',
      },
    },
  };
}

declare global {
  interface Window {
    __APPEAL_COMPILER_API__?: AppealCompilerAgentApi;
  }
}
