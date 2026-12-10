export type ThemeMode = 'dark' | 'light' | 'system';
export type AccentPreset = 'indigo' | 'cyan' | 'emerald' | 'amber' | 'rose';
export type WorkspaceDensity = 'comfortable' | 'compact';
export type StudioLayoutMode = 'split-horizontal' | 'split-vertical' | 'editor-only' | 'preview-only';
export type ScriptPermissionMode = 'safe-static' | 'sandboxed-scripts';
export type PreviewDeviceMode = 'desktop' | 'tablet' | 'mobile' | 'custom';

export type WorkspaceScreen =
  | 'dashboard'
  | 'studio'
  | 'library'
  | 'detail'
  | 'favorites'
  | 'collections'
  | 'tags'
  | 'versions'
  | 'compare'
  | 'search'
  | 'backups'
  | 'multidevice'
  | 'inspectors'
  | 'relationships'
  | 'storage'
  | 'privacy'
  | 'trash'
  | 'gifts'
  | 'templates'
  | 'advanced'
  | 'apk-builder'
  | 'settings'
  | 'store';

export interface ArtifactMetadata {
  byteSize: number;
  lineCount: number;
  wordCount: number;
  charCount: number;
  sourceFingerprint: string;
  hasExternalResources: boolean;
  externalResourceCount: number;
  hasInlineScripts: boolean;
  notes?: string;
  customLabels?: string[];
  lastOpenedAt?: number;
}

export interface ArtifactSplashConfig {
  enabled: boolean;
  imageDataUrl: string | null;
  backgroundColor: string;
  durationMs: number;
}

export interface Artifact {
  id: string;
  title: string;
  description: string;
  source: string;
  /** Per-artifact app launch branding; optional for backward compatibility. */
  splashScreen?: ArtifactSplashConfig | null;
  /** Optional per-artifact native and PWA launcher icon. */
  appIconDataUrl?: string | null;
  thumbnail: string | null;
  collectionId: string | null;
  tags: string[];
  isFavorite: boolean;
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
  currentVersionId: string | null;
  metadata: ArtifactMetadata;
}

export interface ArtifactVersion {
  id: string;
  artifactId: string;
  versionNumber: number;
  label: string;
  source: string;
  sourceFingerprint: string;
  byteSize: number;
  lineCount: number;
  createdAt: number;
  kind: 'auto' | 'manual' | 'recovery' | 'initial' | 'import';
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: number;
  updatedAt: number;
}

export interface SmartCollectionRule {
  id: string;
  name: string;
  description: string;
  conditions: {
    tagIncludes?: string;
    onlyFavorites?: boolean;
    onlyPinned?: boolean;
    titleContains?: string;
    modifiedWithinDays?: number | null;
    hasExternalResources?: boolean | null;
  };
  createdAt: number;
}

export interface TagRecord {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface TrashItem {
  id: string;
  artifact: Artifact;
  versions: ArtifactVersion[];
  deletedAt: number;
}

export interface BackupRecord {
  id: string;
  name: string;
  format: 'json' | 'zip' | 'html';
  artifactCount: number;
  versionCount: number;
  byteSize: number;
  checksum: string;
  createdAt: number;
}

export interface ArtifactAsset {
  id: string;
  artifactId: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  byteSize: number;
  createdAt: number;
}

export interface ActivityEvent {
  id: string;
  type:
    | 'create'
    | 'edit'
    | 'version'
    | 'restore-version'
    | 'duplicate'
    | 'delete'
    | 'restore-trash'
    | 'export'
    | 'import'
    | 'backup'
    | 'rollback'
    | 'merge'
    | 'checkpoint';
  artifactId?: string;
  artifactTitle?: string;
  summary: string;
  createdAt: number;
}

export interface CheckpointRecord {
  id: string;
  artifactId: string;
  artifactVersionId: string | null;
  sourceChecksum: string;
  createdAt: number;
  label: string;
  kind: 'verified-working' | 'pre-update-recovery';
  validation: {
    status: string;
    errors: number;
    warnings: number;
    smoke: 'passed' | 'failed' | 'timeout' | 'unavailable' | null;
  };
  updateId: string | null;
  status: 'active' | 'deleted';
  source: string;
}

export interface ChangelogEntry {
  id: string;
  artifactId: string;
  versionId: string | null;
  versionNumber: number;
  updateId: string | null;
  featureName: string;
  description: string;
  kind: 'merge' | 'transplant' | 'upgrade' | 'fork';
  createdAt: number;
  htmlSummary: string;
  cssSummary: string;
  jsSummary: string;
  changedSelectors: string[];
  changedFunctions: string[];
  checkpointId: string | null;
  verification: 'smoke-passed' | 'static-only' | 'manual';
  highlightSelectors: string[];
  parentArtifactId?: string | null;
  status: 'active' | 'deleted';
}

export interface SessionDraft {
  id: string;
  artifactId: string | null;
  title: string;
  description: string;
  source: string;
  collectionId: string | null;
  tags: string[];
  updatedAt: number;
}

export interface WorkspaceSettings {
  id: 'default';
  theme: ThemeMode;
  accent: AccentPreset;
  density: WorkspaceDensity;
  sidebarCollapsed: boolean;
  studioLayout: StudioLayoutMode;
  editorFontSize: number;
  editorFontFamily: 'jetbrains' | 'system-mono' | 'fira';
  editorTheme: 'auto' | 'one-dark' | 'light';
  editorLineWrap: boolean;
  editorTabSize: 2 | 4;
  autoSaveDrafts: boolean;
  autoSnapshotOnSave: boolean;
  defaultScriptPermission: ScriptPermissionMode;
  blockExternalResources: boolean;
  warnExternalResources: boolean;
  backupReminderDays: number;
  lastBackupAt: number | null;
  keyboardShortcuts: {
    commandPalette: string;
    saveArtifact: string;
    newArtifact: string;
    formatCode: string;
    togglePreview: string;
  };
}

export interface WorkspaceTab {
  tabId: string;
  artifactId: string | null; // null = unsaved new draft
  title: string;
  description: string;
  source: string;
  savedSource: string;
  collectionId: string | null;
  tags: string[];
  notes: string;
  customLabels: string[];
  isDirty: boolean;
}

export interface PreviewConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  message: string;
  timestamp: number;
  source?: string;
}

export interface HtmlIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  category: 'structure' | 'metadata' | 'markup' | 'accessibility' | 'css' | 'script' | 'privacy';
  title: string;
  detail: string;
  checkType: 'automated' | 'manual-review';
  snippet?: string;
}

export interface DependencyItem {
  type: 'stylesheet' | 'script' | 'image' | 'font' | 'iframe' | 'link' | 'media';
  url: string;
  scope: 'external' | 'local' | 'data-uri' | 'inline';
  tag: string;
  attributes: string[];
}

export interface DocumentOutlineNode {
  tag: string;
  level: number;
  text: string;
  kind: 'heading' | 'landmark';
  idAttr?: string;
}

export interface CssAnalysisResult {
  styleBlockCount: number;
  inlineStyleCount: number;
  totalRules: number;
  importantCount: number;
  repeatedDeclarations: Array<{ declaration: string; count: number }>;
  issues: HtmlIssue[];
}

export interface JsAnalysisResult {
  inlineScriptCount: number;
  externalScriptCount: number;
  scripts: Array<{
    index: number;
    kind: 'inline' | 'external';
    src?: string;
    type: string;
    async: boolean;
    defer: boolean;
    byteSize: number;
    flags: string[];
  }>;
  issues: HtmlIssue[];
}

export interface HtmlAnalysisReport {
  isValidSyntax: boolean;
  hasDoctype: boolean;
  detectedTitle: string;
  langAttribute: string | null;
  elementCount: number;
  qualityIssues: HtmlIssue[];
  accessibilityIssues: HtmlIssue[];
  manualA11yChecklist: HtmlIssue[];
  dependencies: DependencyItem[];
  outline: DocumentOutlineNode[];
  css: CssAnalysisResult;
  js: JsAnalysisResult;
}

export interface WorkspaceBackupPayload {
  schema: 'artifex-studio-backup';
  schemaVersion: 1;
  exportedAt: number;
  appVersion: string;
  checksum: string;
  data: {
    artifacts: Artifact[];
    versions: ArtifactVersion[];
    collections: Collection[];
    tags: TagRecord[];
    smartRules?: SmartCollectionRule[];
    settings?: WorkspaceSettings;
  };
}

export type ConflictStrategy = 'skip' | 'replace' | 'duplicate';

/** Merge keeps the current workspace; replace swaps it out entirely. */
export type RestoreMode = 'merge' | 'replace';

/** A full pre-restore copy of the workspace, kept in IndexedDB. */
export interface RecoverySnapshot {
  id: string;
  label: string;
  createdAt: number;
  artifactCount: number;
  versionCount: number;
  byteSize: number;
  /** Serialized WorkspaceBackupPayload (checksummed, restorable as-is). */
  payloadJson: string;
}

export interface BackupImportPreview {
  valid: boolean;
  error?: string;
  checksumVerified: boolean;
  checksumExpected?: string;
  checksumActual?: string;
  exportedAt?: number;
  appVersion?: string;
  fileName?: string;
  fileSizeBytes?: number;
  artifactCount: number;
  versionCount: number;
  collectionCount: number;
  tagCount: number;
  smartRuleCount?: number;
  settingsIncluded?: boolean;
  /** Artifact IDs that already exist in this workspace. */
  duplicateIds: string[];
  /** IDs repeated inside the backup file itself (a corrupted/edited file). */
  internalDuplicateIds?: string[];
  /** Versions whose artifact is missing from the backup. */
  orphanVersionIds?: string[];
  /** Artifacts pointing at a collection that is neither in the backup nor local. */
  missingCollectionRefs?: string[];
  /** Non-fatal notes shown in the restore panel. */
  warnings?: string[];
  /** Bytes needed on top of current usage, when the browser reports it. */
  estimatedBytes?: number;
  quotaAvailableBytes?: number;
  payload?: WorkspaceBackupPayload;
}

/** Cached, generated artifact thumbnail (see lib/preview/thumbnail.ts). */
export interface ArtifactThumbnailRecord {
  artifactId: string;
  hash: string;
  version: number;
  svg: string;
  title: string;
  updatedAt: number;
}
