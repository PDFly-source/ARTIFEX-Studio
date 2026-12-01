import JSZip from 'jszip';
import { getDb } from '@/lib/db/database';
import {
  buildArtifactMetadata,
  createArtifact,
  createId,
  ensureTagsExist,
  getSettings,
  logActivity,
  recordBackupHistory,
} from '@/lib/storage/workspaceService';
import { computeSha256Hex, generateArtifactThumbnail } from '@/lib/utils/htmlAnalysis';
import { buildArtifactHtmlWithSplash } from '@/lib/artifacts/appPackaging';
import type {
  Artifact,
  ArtifactVersion,
  BackupImportPreview,
  Collection,
  ConflictStrategy,
  RecoverySnapshot,
  RestoreMode,
  SmartCollectionRule,
  TagRecord,
  WorkspaceBackupPayload,
} from '@/types';

export function sanitizeFilename(name: string, ext: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return `${cleaned || 'artifact'}.${ext}`;
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Explicit opt-in HTML export optimization. Never alters saved IndexedDB source.
 */
export function optimizeHtmlForExport(
  source: string,
  options: { stripComments?: boolean; collapseBlankLines?: boolean }
): string {
  let out = source;
  if (options.stripComments) {
    out = out.replace(/<!--[\s\S]*?-->/g, '');
  }
  if (options.collapseBlankLines) {
    out = out.replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }
  return out;
}

export async function exportSingleArtifactHtml(
  artifact: Artifact,
  options?: { stripComments?: boolean; collapseBlankLines?: boolean }
): Promise<void> {
  const optimizedSource = options ? optimizeHtmlForExport(artifact.source, options) : artifact.source;
  const html = buildArtifactHtmlWithSplash({ ...artifact, source: optimizedSource });
  const filename = sanitizeFilename(artifact.title, 'html');
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerFileDownload(blob, filename);

  const checksum = await computeSha256Hex(html);
  await recordBackupHistory({
    name: filename,
    format: 'html',
    artifactCount: 1,
    versionCount: 0,
    byteSize: blob.size,
    checksum,
  });
}

export async function exportArtifactsAsZip(
  artifacts: Artifact[],
  onProgress?: (percent: number) => void
): Promise<void> {
  if (artifacts.length === 0) {
    throw new Error('Select at least one artifact to export.');
  }
  const db = getDb();
  const collections = await db.collections.toArray();
  const colMap = new Map(collections.map((c) => [c.id, c.name]));

  const zip = new JSZip();
  const manifestEntries: Array<{
    id: string;
    title: string;
    description: string;
    collection: string | null;
    tags: string[];
    file: string;
    updatedAt: number;
  }> = [];

  const usedNames = new Set<string>();
  artifacts.forEach((art, idx) => {
    const colName = art.collectionId ? colMap.get(art.collectionId) || null : null;
    const folderPrefix = colName ? `${sanitizeFilename(colName, '').replace(/\.$/, '')}/` : '';
    let baseName = sanitizeFilename(art.title, 'html');
    let fullPath = `${folderPrefix}${baseName}`;
    let counter = 2;
    while (usedNames.has(fullPath)) {
      baseName = sanitizeFilename(`${art.title}-${counter++}`, 'html');
      fullPath = `${folderPrefix}${baseName}`;
    }
    usedNames.add(fullPath);

    zip.file(fullPath, buildArtifactHtmlWithSplash(art));
    manifestEntries.push({
      id: art.id,
      title: art.title,
      description: art.description,
      collection: colName,
      tags: art.tags,
      file: fullPath,
      updatedAt: art.updatedAt,
    });
    onProgress?.(Math.round(((idx + 1) / artifacts.length) * 50));
  });

  zip.file(
    'artifex-bundle-manifest.json',
    JSON.stringify(
      {
        schema: 'artifex-zip-bundle',
        schemaVersion: 1,
        exportedAt: Date.now(),
        artifacts: manifestEntries,
      },
      null,
      2
    )
  );

  const blob = await zip.generateAsync({ type: 'blob' }, (meta) => {
    onProgress?.(50 + Math.round(meta.percent * 0.5));
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `artifex-artifacts-${dateTag}.zip`;
  triggerFileDownload(blob, filename);

  const checksum = await computeSha256Hex(JSON.stringify(manifestEntries));
  await recordBackupHistory({
    name: filename,
    format: 'zip',
    artifactCount: artifacts.length,
    versionCount: 0,
    byteSize: blob.size,
    checksum,
  });
}

/** Builds a checksummed backup payload without touching the filesystem. */
export async function buildWorkspaceBackupPayload(options?: {
  includeSettings?: boolean;
}): Promise<WorkspaceBackupPayload> {
  const db = getDb();
  const [artifacts, versions, collections, tags, smartRules, settings] = await Promise.all([
    db.artifacts.toArray(),
    db.versions.toArray(),
    db.collections.toArray(),
    db.tags.toArray(),
    db.smartRules.toArray(),
    getSettings(),
  ]);

  const data: WorkspaceBackupPayload['data'] = {
    artifacts,
    versions,
    collections,
    tags,
    smartRules,
    ...(options?.includeSettings !== false ? { settings } : {}),
  };

  const checksum = await computeSha256Hex(JSON.stringify(data));
  const payload: WorkspaceBackupPayload = {
    schema: 'artifex-studio-backup',
    schemaVersion: 1,
    exportedAt: Date.now(),
    appVersion: '1.0.0',
    checksum,
    data,
  };

  return payload;
}

export async function exportFullWorkspaceBackup(options?: {
  includeSettings?: boolean;
}): Promise<WorkspaceBackupPayload> {
  const payload = await buildWorkspaceBackupPayload(options);
  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `artifex-workspace-backup-${dateTag}.json`;
  triggerFileDownload(blob, filename);

  await recordBackupHistory({
    name: filename,
    format: 'json',
    artifactCount: payload.data.artifacts.length,
    versionCount: payload.data.versions.length,
    byteSize: blob.size,
    checksum: payload.checksum,
  });

  return payload;
}

const BACKUP_SCHEMA = 'artifex-studio-backup';
const BACKUP_SCHEMA_VERSION = 1;
/** Refuse absurdly large files before reading them into memory. */
export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;

function emptyPreview(error: string, extra?: Partial<BackupImportPreview>): BackupImportPreview {
  return {
    valid: false,
    error,
    checksumVerified: false,
    artifactCount: 0,
    versionCount: 0,
    collectionCount: 0,
    tagCount: 0,
    smartRuleCount: 0,
    duplicateIds: [],
    internalDuplicateIds: [],
    orphanVersionIds: [],
    missingCollectionRefs: [],
    warnings: [],
    ...extra,
  };
}

/**
 * Reads a picked file and validates it as an ARTIFEX Studio backup.
 * The extension is only a hint: the parsed contents decide.
 */
export async function parseBackupFile(file: File): Promise<BackupImportPreview> {
  const meta = { fileName: file.name, fileSizeBytes: file.size };

  if (file.size === 0) {
    return emptyPreview('That file is empty (0 bytes). Pick a workspace backup .json file.', meta);
  }
  if (file.size > MAX_BACKUP_BYTES) {
    return emptyPreview(
      `That file is ${(file.size / (1024 * 1024)).toFixed(1)} MB, which is larger than the ${MAX_BACKUP_BYTES / (1024 * 1024)} MB backup limit.`,
      meta
    );
  }
  if (!/\.json$/i.test(file.name)) {
    const looksZip = /\.zip$/i.test(file.name);
    const looksHtml = /\.html?$/i.test(file.name);
    return emptyPreview(
      looksZip
        ? 'That is a ZIP bundle, not a workspace backup. Use "Import ZIP" to bring those .html files in.'
        : looksHtml
          ? 'That is an HTML file, not a workspace backup. Use "Import HTML" to add it as an artifact.'
          : 'Unsupported file type. A workspace restore needs the checksummed .json backup produced by "Export JSON Backup".',
      meta
    );
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    return emptyPreview('The file could not be read from disk. Try picking it again.', meta);
  }

  return validateAndPreviewWorkspaceBackup(text, meta);
}

export async function validateAndPreviewWorkspaceBackup(
  rawText: string,
  meta?: { fileName?: string; fileSizeBytes?: number }
): Promise<BackupImportPreview> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return emptyPreview(
      'Invalid JSON syntax. The file may be truncated, corrupted, or not a backup at all.',
      meta
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return emptyPreview('This file does not contain a backup object.', meta);
  }

  const candidate = parsed as Partial<WorkspaceBackupPayload>;

  if (candidate.schema !== BACKUP_SCHEMA) {
    return emptyPreview(
      typeof candidate.schema === 'string'
        ? `Unsupported backup format "${candidate.schema}". Expected an ARTIFEX Studio backup.`
        : 'This JSON is not an ARTIFEX Studio backup (missing schema marker).',
      meta
    );
  }
  if (candidate.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return emptyPreview(
      `Unsupported backup version ${String(candidate.schemaVersion)}. This build restores version ${BACKUP_SCHEMA_VERSION}.`,
      meta
    );
  }
  if (!candidate.data || typeof candidate.data !== 'object') {
    return emptyPreview('Backup data is missing.', meta);
  }

  const data = candidate.data;
  for (const key of ['artifacts', 'versions', 'collections', 'tags'] as const) {
    if (!Array.isArray(data[key])) {
      return emptyPreview(`Backup is incomplete: "${key}" is missing or not a list.`, meta);
    }
  }
  if (data.smartRules !== undefined && !Array.isArray(data.smartRules)) {
    return emptyPreview('Backup is malformed: "smartRules" must be a list.', meta);
  }
  if (data.settings !== undefined && (typeof data.settings !== 'object' || data.settings === null)) {
    return emptyPreview('Backup is malformed: "settings" must be an object.', meta);
  }

  const isId = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

  // --- record level validation -------------------------------------------------
  const internalDuplicateIds: string[] = [];
  const seenArtifactIds = new Set<string>();

  for (const [idx, art] of data.artifacts.entries()) {
    if (!art || typeof art !== 'object') {
      return emptyPreview(`Artifact #${idx + 1} is not an object.`, meta);
    }
    if (!isId(art.id)) {
      return emptyPreview(`Artifact #${idx + 1} has no usable id.`, meta);
    }
    if (typeof art.title !== 'string' || art.title.trim() === '') {
      return emptyPreview(`Artifact "${art.id}" has no title.`, meta);
    }
    if (typeof art.source !== 'string') {
      return emptyPreview(`Artifact "${art.title}" has no HTML source.`, meta);
    }
    if (art.tags !== undefined && !Array.isArray(art.tags)) {
      return emptyPreview(`Artifact "${art.title}" has malformed tags.`, meta);
    }
    if (seenArtifactIds.has(art.id)) internalDuplicateIds.push(art.id);
    seenArtifactIds.add(art.id);
  }

  const seenVersionIds = new Set<string>();
  const orphanVersionIds: string[] = [];
  for (const [idx, ver] of data.versions.entries()) {
    if (!ver || typeof ver !== 'object') {
      return emptyPreview(`Version #${idx + 1} is not an object.`, meta);
    }
    if (!isId(ver.id)) {
      return emptyPreview(`Version #${idx + 1} has no usable id.`, meta);
    }
    if (!isId(ver.artifactId)) {
      return emptyPreview(`Version "${ver.id}" is not linked to an artifact.`, meta);
    }
    if (typeof ver.source !== 'string') {
      return emptyPreview(`Version "${ver.id}" has no HTML source.`, meta);
    }
    if (seenVersionIds.has(ver.id)) internalDuplicateIds.push(ver.id);
    seenVersionIds.add(ver.id);
    if (!seenArtifactIds.has(ver.artifactId)) orphanVersionIds.push(ver.id);
  }

  const backupCollectionIds = new Set<string>();
  for (const [idx, col] of data.collections.entries()) {
    if (!col || !isId(col.id) || typeof col.name !== 'string') {
      return emptyPreview(`Collection #${idx + 1} is malformed.`, meta);
    }
    if (backupCollectionIds.has(col.id)) internalDuplicateIds.push(col.id);
    backupCollectionIds.add(col.id);
  }

  for (const [idx, tag] of data.tags.entries()) {
    if (!tag || !isId(tag.id) || typeof tag.name !== 'string') {
      return emptyPreview(`Tag #${idx + 1} is malformed.`, meta);
    }
  }

  const db = getDb();
  const localCollectionIds = new Set((await db.collections.toArray()).map((c) => c.id));
  const missingCollectionRefs: string[] = [];
  for (const art of data.artifacts) {
    if (
      typeof art.collectionId === 'string' &&
      art.collectionId.length > 0 &&
      !backupCollectionIds.has(art.collectionId) &&
      !localCollectionIds.has(art.collectionId)
    ) {
      missingCollectionRefs.push(art.id);
    }
  }

  // --- checksum ----------------------------------------------------------------
  const checksumActual = await computeSha256Hex(JSON.stringify(data));
  const checksumVerified = Boolean(candidate.checksum && candidate.checksum === checksumActual);

  // A checksum mismatch is a hard validation failure. The restore boundary
  // also verifies it independently, but the preview must never label tampered
  // or unsigned data as valid and invite the user to continue.
  if (!checksumVerified) {
    return emptyPreview(
      'SHA-256 checksum verification failed. This backup may have been edited, corrupted, or created by an unsupported exporter. No workspace data has been changed.',
      {
        ...meta,
        checksumVerified: false,
        checksumExpected: candidate.checksum,
        checksumActual,
        warnings: ['Restore is blocked because the backup integrity check failed. Export a fresh backup from ARTIFEX Studio.'],
      }
    );
  }

  const existingIds = new Set((await db.artifacts.toArray()).map((a) => a.id));
  const duplicateIds = data.artifacts.filter((a) => existingIds.has(a.id)).map((a) => a.id);

  const warnings: string[] = [];
  if (!checksumVerified) {
    warnings.push(
      'SHA-256 checksum does not match this file. It was edited after export or damaged in transfer.'
    );
  }
  if (internalDuplicateIds.length > 0) {
    warnings.push(
      `${internalDuplicateIds.length} record id(s) appear twice inside the backup; only the last copy of each is kept.`
    );
  }
  if (orphanVersionIds.length > 0) {
    warnings.push(
      `${orphanVersionIds.length} version snapshot(s) point at artifacts that are not in the backup and will be ignored.`
    );
  }
  if (missingCollectionRefs.length > 0) {
    warnings.push(
      `${missingCollectionRefs.length} artifact(s) reference a collection that does not exist here; they will be restored unfiled.`
    );
  }

  // --- storage headroom --------------------------------------------------------
  let estimatedBytes: number | undefined;
  let quotaAvailableBytes: number | undefined;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      estimatedBytes = new TextEncoder().encode(rawText).length;
      if (typeof est.quota === 'number' && typeof est.usage === 'number') {
        quotaAvailableBytes = Math.max(0, est.quota - est.usage);
      }
    } catch {
      // Quota reporting is best effort.
    }
  }

  return {
    valid: true,
    checksumVerified,
    checksumExpected: candidate.checksum,
    checksumActual,
    exportedAt: candidate.exportedAt,
    appVersion: candidate.appVersion,
    fileName: meta?.fileName,
    fileSizeBytes: meta?.fileSizeBytes,
    // Counts are de-duplicated, so the preview matches what will really land.
    artifactCount: new Set(data.artifacts.map((a) => a.id)).size,
    versionCount: new Set(
      data.versions
        .filter((v) => new Set(data.artifacts.map((a) => a.id)).has(v.artifactId))
        .map((v) => v.id)
    ).size,
    collectionCount: new Set(data.collections.map((c) => c.id)).size,
    tagCount: new Set(data.tags.map((t) => t.name.toLowerCase())).size,
    smartRuleCount: new Set((data.smartRules ?? []).map((r) => r.id)).size,
    settingsIncluded: Boolean(data.settings),
    duplicateIds,
    internalDuplicateIds,
    orphanVersionIds,
    missingCollectionRefs,
    warnings,
    estimatedBytes,
    quotaAvailableBytes,
    payload: candidate as WorkspaceBackupPayload,
  };
}

/**
 * Snapshots the current workspace so a Replace restore can be undone.
 * Written and committed before the destructive transaction starts.
 */
export async function createRecoverySnapshot(label: string): Promise<RecoverySnapshot> {
  const db = getDb();
  const payload = await buildWorkspaceBackupPayload({ includeSettings: true });
  const payloadJson = JSON.stringify(payload);
  const snapshot: RecoverySnapshot = {
    id: createId('rec'),
    label,
    createdAt: Date.now(),
    artifactCount: payload.data.artifacts.length,
    versionCount: payload.data.versions.length,
    byteSize: new TextEncoder().encode(payloadJson).length,
    payloadJson,
  };
  await db.recoverySnapshots.put(snapshot);

  // Keep the five most recent snapshots so storage cannot grow without bound.
  const all = await db.recoverySnapshots.orderBy('createdAt').reverse().toArray();
  for (const stale of all.slice(5)) {
    await db.recoverySnapshots.delete(stale.id);
  }
  return snapshot;
}

export async function listRecoverySnapshots(): Promise<RecoverySnapshot[]> {
  const db = getDb();
  return db.recoverySnapshots.orderBy('createdAt').reverse().toArray();
}

export async function downloadRecoverySnapshot(snapshotId: string): Promise<void> {
  const db = getDb();
  const snapshot = await db.recoverySnapshots.get(snapshotId);
  if (!snapshot) throw new Error('Recovery snapshot not found.');
  const stamp = new Date(snapshot.createdAt).toISOString().replace(/[:.]/g, '-');
  triggerFileDownload(
    new Blob([snapshot.payloadJson], { type: 'application/json;charset=utf-8' }),
    `artifex-recovery-${stamp}.json`
  );
}

export async function deleteRecoverySnapshot(snapshotId: string): Promise<void> {
  await getDb().recoverySnapshots.delete(snapshotId);
}

export interface RestoreResult {
  mode: RestoreMode;
  imported: number;
  replaced: number;
  skipped: number;
  removed: number;
  recoverySnapshotId?: string;
}

/**
 * Restores a validated backup.
 *
 * merge   - keeps existing records; artifacts resolve per conflict strategy.
 * replace - removes all local artifacts/versions/collections/tags/rules inside a
 *           single read-write transaction, then writes the backup. Settings are
 *           only overwritten when explicitly requested.
 *
 * Either way the write happens in one Dexie transaction, so a failure leaves the
 * previous workspace intact instead of half-restored.
 */
export async function restoreWorkspaceBackup(
  payload: WorkspaceBackupPayload,
  options: {
    mode?: RestoreMode;
    conflictStrategy?: ConflictStrategy;
    restoreSettings?: boolean;
    /** Set false when the caller already made a snapshot. */
    createRecoverySnapshot?: boolean;
  } = {}
): Promise<RestoreResult> {
  const mode: RestoreMode = options.mode ?? 'merge';
  const conflictStrategy: ConflictStrategy = options.conflictStrategy ?? 'skip';
  const restoreSettings = Boolean(options.restoreSettings);
  const db = getDb();

  // Re-validate at the write boundary: callers must not be able to bypass the
  // import preview and feed a mutated or ambiguous payload into IndexedDB.
  if (!payload || payload.schema !== BACKUP_SCHEMA || payload.schemaVersion !== BACKUP_SCHEMA_VERSION || !payload.data) {
    throw new Error('Unsupported or malformed ARTIFEX backup. Validate the backup again before restoring.');
  }
  const data = payload.data;
  if (
    !Array.isArray(data.artifacts) ||
    !Array.isArray(data.versions) ||
    !Array.isArray(data.collections) ||
    !Array.isArray(data.tags) ||
    (data.smartRules !== undefined && !Array.isArray(data.smartRules)) ||
    (data.settings !== undefined && (typeof data.settings !== 'object' || data.settings === null))
  ) {
    throw new Error('Backup structure is malformed. No workspace data was changed.');
  }
  const hasUniqueIds = (records: unknown[]) => {
    const ids = records.map((record) =>
      record && typeof record === 'object' && 'id' in record ? (record as { id?: unknown }).id : undefined
    );
    return ids.every((id) => typeof id === 'string' && id.trim().length > 0) && new Set(ids).size === ids.length;
  };
  if (
    !hasUniqueIds(data.artifacts) ||
    !hasUniqueIds(data.versions) ||
    !hasUniqueIds(data.collections) ||
    !hasUniqueIds(data.tags) ||
    !hasUniqueIds(data.smartRules ?? [])
  ) {
    throw new Error('Backup contains missing or duplicate record IDs. No workspace data was changed.');
  }
  if (
    data.artifacts.some((item) =>
      !item ||
      typeof item.title !== 'string' ||
      typeof item.source !== 'string' ||
      (item.tags !== undefined && (!Array.isArray(item.tags) || item.tags.some((tag) => typeof tag !== 'string'))) ||
      (item.collectionId !== undefined && item.collectionId !== null && typeof item.collectionId !== 'string') ||
      (item.currentVersionId !== undefined && item.currentVersionId !== null && typeof item.currentVersionId !== 'string')
    ) ||
    data.versions.some((item) =>
      !item ||
      typeof item.artifactId !== 'string' ||
      typeof item.source !== 'string' ||
      !Number.isInteger(item.versionNumber) ||
      item.versionNumber < 1
    ) ||
    data.collections.some((item) => !item || typeof item.name !== 'string' || !item.name.trim()) ||
    data.tags.some((item) => !item || typeof item.name !== 'string' || !item.name.trim())
  ) {
    throw new Error('Backup contains malformed records. No workspace data was changed.');
  }
  const collectionIds = new Set(data.collections.map((item) => item.id));
  if (data.artifacts.some((item) => item.collectionId && !collectionIds.has(item.collectionId))) {
    throw new Error('Backup contains artifacts linked to missing collections. No workspace data was changed.');
  }
  const actualChecksum = await computeSha256Hex(JSON.stringify(data));
  if (!payload.checksum || payload.checksum !== actualChecksum) {
    throw new Error('Backup checksum verification failed. No workspace data was changed.');
  }
  const uniqueIds = (ids: string[]) => new Set(ids).size === ids.length;
  if (!uniqueIds(payload.data.artifacts.map((item) => item.id)) ||
      !uniqueIds(payload.data.versions.map((item) => item.id)) ||
      !uniqueIds(payload.data.collections.map((item) => item.id)) ||
      !uniqueIds((payload.data.smartRules ?? []).map((item) => item.id))) {
    throw new Error('Backup contains duplicate record IDs. Resolve duplicates and export a clean backup before restoring.');
  }
  const artifactIds = new Set(payload.data.artifacts.map((item) => item.id));
  if (payload.data.versions.some((item) => !artifactIds.has(item.artifactId))) {
    throw new Error('Backup contains orphan version records. No workspace data was changed.');
  }

  let recoverySnapshotId: string | undefined;
  if (mode === 'replace' && options.createRecoverySnapshot !== false) {
    const snapshot = await createRecoverySnapshot('Before replace restore');
    recoverySnapshotId = snapshot.id;
  }

  // De-duplicate inside the backup first so id conflicts cannot break the write.
  const artifacts = new Map<string, Artifact>();
  for (const art of payload.data.artifacts) artifacts.set(art.id, art);
  const versionsByArtifact = new Map<string, ArtifactVersion[]>();
  for (const ver of payload.data.versions) {
    if (!artifacts.has(ver.artifactId)) continue; // orphan snapshot
    const list = versionsByArtifact.get(ver.artifactId) ?? [];
    list.push(ver);
    versionsByArtifact.set(ver.artifactId, list);
  }
  const collections = new Map<string, Collection>();
  for (const col of payload.data.collections) collections.set(col.id, col);
  const tags = new Map<string, TagRecord>();
  for (const tag of payload.data.tags) tags.set(tag.name.toLowerCase(), tag);
  const rules = new Map<string, SmartCollectionRule>();
  for (const rule of payload.data.smartRules ?? []) rules.set(rule.id, rule);

  const normalizeArtifact = (art: Artifact, overrides: Partial<Artifact> = {}): Artifact => {
    const collectionId =
      art.collectionId && collections.has(art.collectionId) ? art.collectionId : null;
    return {
      ...art,
      ...overrides,
      collectionId,
      metadata: buildArtifactMetadata(art.source, art.metadata),
      thumbnail: art.thumbnail || generateArtifactThumbnail(art.title, art.source),
    };
  };

  let imported = 0;
  let replaced = 0;
  let skipped = 0;
  let removed = 0;

  await db.transaction(
    'rw',
    [
      db.artifacts,
      db.versions,
      db.collections,
      db.tags,
      db.smartRules,
      db.settings,
      db.activities,
    ],
    async () => {
      if (mode === 'replace') {
        removed = await db.artifacts.count();
        await db.artifacts.clear();
        await db.versions.clear();
        await db.collections.clear();
        await db.tags.clear();
        await db.smartRules.clear();
      }

      // Collections: replace writes all; merge keeps local records with the same id.
      for (const col of collections.values()) {
        const exists = mode === 'merge' ? await db.collections.get(col.id) : undefined;
        if (!exists) await db.collections.put(col);
      }

      // Tags are de-duplicated case-insensitively by name.
      const knownTagNames = new Set(
        (await db.tags.toArray()).map((t) => t.name.toLowerCase())
      );
      for (const tag of tags.values()) {
        if (!knownTagNames.has(tag.name.toLowerCase())) {
          const idTaken = await db.tags.get(tag.id);
          await db.tags.put(idTaken ? { ...tag, id: createId('tag') } : tag);
          knownTagNames.add(tag.name.toLowerCase());
        }
      }

      for (const rule of rules.values()) {
        const exists = mode === 'merge' ? await db.smartRules.get(rule.id) : undefined;
        if (!exists) await db.smartRules.put(rule);
      }

      for (const art of artifacts.values()) {
        const artVersions = versionsByArtifact.get(art.id) ?? [];
        const existing = mode === 'merge' ? await db.artifacts.get(art.id) : undefined;

        if (!existing) {
          await db.artifacts.put(normalizeArtifact(art));
          if (artVersions.length > 0) await db.versions.bulkPut(artVersions);
          await ensureTagsExist(art.tags || []);
          imported++;
          continue;
        }

        if (conflictStrategy === 'skip') {
          skipped++;
          continue;
        }

        if (conflictStrategy === 'replace') {
          await db.artifacts.put(normalizeArtifact(art));
          await db.versions.where('artifactId').equals(art.id).delete();
          if (artVersions.length > 0) await db.versions.bulkPut(artVersions);
          await ensureTagsExist(art.tags || []);
          replaced++;
          continue;
        }

        // 'duplicate': keep the local artifact and import a renamed copy.
        const newId = createId('art');
        const remappedVersions = artVersions.map((v) => ({
          ...v,
          id: createId('ver'),
          artifactId: newId,
        }));
        const remappedCurrent =
          remappedVersions.find((v) => v.id && v.versionNumber === artVersions.find((av) => av.id === art.currentVersionId)?.versionNumber)?.id ??
          remappedVersions[remappedVersions.length - 1]?.id ??
          null;
        await db.artifacts.put(
          normalizeArtifact(art, {
            id: newId,
            title: `${art.title} (Imported)`,
            currentVersionId: remappedCurrent,
          })
        );
        if (remappedVersions.length > 0) await db.versions.bulkPut(remappedVersions);
        await ensureTagsExist(art.tags || []);
        imported++;
      }

      if (restoreSettings && payload.data.settings) {
        await db.settings.put({ ...payload.data.settings, id: 'default' });
      }
    }
  );

  await logActivity({
    type: 'import',
    summary:
      mode === 'replace'
        ? `Replaced workspace from backup (${imported} artifact${imported === 1 ? '' : 's'} restored, ${removed} removed)`
        : `Merged backup (${imported} imported, ${replaced} replaced, ${skipped} skipped)`,
  });

  return { mode, imported, replaced, skipped, removed, recoverySnapshotId };
}

export async function importHtmlFiles(files: FileList | File[]): Promise<Artifact[]> {
  const list = Array.from(files);
  const created: Artifact[] = [];

  for (const file of list) {
    if (!/\.(html?|xhtml)$/i.test(file.name)) {
      continue;
    }
    const text = await file.text();
    if (!text.trim()) continue;
    const baseTitle = file.name.replace(/\.(html?|xhtml)$/i, '').replace(/[-_]+/g, ' ').trim();
    const docTitleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = docTitleMatch?.[1]?.trim() || baseTitle || 'Imported HTML';

    const artifact = await createArtifact({
      title,
      description: `Imported from ${file.name}`,
      source: text,
      collectionId: null,
      tags: ['imported'],
      kind: 'import',
    });
    created.push(artifact);
  }

  return created;
}

/**
 * Reject unsafe archive paths before importing any ZIP entry.
 * JSZip exposes unsafeOriginalName for entries whose paths were sanitized.
 */
export function isSafeZipEntryPath(path: string): boolean {
  if (!path || path.includes(String.fromCharCode(0))) return false;
  const normalized = path.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || normalized.startsWith('//')) {
    return false;
  }
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.')) return false;
  if (segments[0] === '__MACOSX') return false;
  return true;
}

export const ZIP_IMPORT_LIMITS = {
  archiveBytes: 50 * 1024 * 1024,
  fileCount: 100,
  singleHtmlBytes: 5 * 1024 * 1024,
  totalHtmlBytes: 25 * 1024 * 1024,
} as const;

export function validateZipImportLimits(
  archiveBytes: number,
  entries: Array<{ uncompressedSize: number; isHtml: boolean }>
): void {
  if (!Number.isFinite(archiveBytes) || archiveBytes < 0 || archiveBytes > ZIP_IMPORT_LIMITS.archiveBytes) {
    throw new Error('ZIP archive exceeds the 50 MB import limit.');
  }
  if (entries.length > ZIP_IMPORT_LIMITS.fileCount) {
    throw new Error('ZIP archive contains too many files (maximum 100).');
  }
  let totalHtmlBytes = 0;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0) {
      throw new Error('ZIP archive contains an entry with invalid size metadata.');
    }
    if (!entry.isHtml) continue;
    if (entry.uncompressedSize > ZIP_IMPORT_LIMITS.singleHtmlBytes) {
      throw new Error('A HTML file in this ZIP exceeds the 5 MB per-file import limit.');
    }
    totalHtmlBytes += entry.uncompressedSize;
    if (totalHtmlBytes > ZIP_IMPORT_LIMITS.totalHtmlBytes) {
      throw new Error('HTML content in this ZIP exceeds the 25 MB total import limit.');
    }
  }
}

export async function importZipArchive(file: File): Promise<Artifact[]> {
  validateZipImportLimits(file.size, []);
  const zip = await JSZip.loadAsync(file);
  const archiveEntries = Object.values(zip.files).filter((entry) => !entry.dir);
  validateZipImportLimits(
    file.size,
    archiveEntries.map((entry) => ({
      uncompressedSize:
        (entry as typeof entry & { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? -1,
      isHtml: /\.(html?|xhtml)$/i.test(entry.name),
    }))
  );

  const entries = Object.values(zip.files).filter((entry) => {
    if (entry.dir) return false;
    const originalName =
      (entry as typeof entry & { unsafeOriginalName?: string }).unsafeOriginalName ?? entry.name;
    if (!isSafeZipEntryPath(originalName)) return false;
    return /\.(html?|xhtml)$/i.test(entry.name);
  });

  if (entries.length === 0) {
    throw new Error('No .html files were found inside this ZIP archive.');
  }

  // Decompress and parse outside the IndexedDB transaction so browser-native
  // ZIP promises cannot let the transaction auto-commit while awaiting content.
  const prepared: Array<{ title: string; fileName: string; source: string }> = [];
  for (const entry of entries) {
    const content = await entry.async('string');
    if (!content.trim()) continue;
    const fileName = entry.name.split('/').pop() || 'artifact.html';
    const baseTitle = fileName.replace(/\.(html?|xhtml)$/i, '').replace(/[-_]+/g, ' ').trim();
    const docTitleMatch = content.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    prepared.push({
      title: docTitleMatch?.[1]?.trim() || baseTitle || 'Imported HTML',
      fileName,
      source: content,
    });
  }

  const created: Artifact[] = [];
  const db = getDb();
  // Keep every artifact, version, tag and activity from this archive atomic.
  await db.transaction('rw', [db.artifacts, db.versions, db.tags, db.activities], async () => {
    for (const item of prepared) {
      const artifact = await createArtifact({
        title: item.title,
        description: `Imported from ${file.name} (${item.fileName})`,
        source: item.source,
        collectionId: null,
        tags: ['zip-import'],
        kind: 'import',
      });
      created.push(artifact);
    }
  });

  return created;
}
