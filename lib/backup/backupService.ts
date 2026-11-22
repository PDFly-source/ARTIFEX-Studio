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
import type {
  Artifact,
  BackupImportPreview,
  ConflictStrategy,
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
  const html = options ? optimizeHtmlForExport(artifact.source, options) : artifact.source;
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

    zip.file(fullPath, art.source);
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

export async function exportFullWorkspaceBackup(options?: {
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

  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `artifex-workspace-backup-${dateTag}.json`;
  triggerFileDownload(blob, filename);

  await recordBackupHistory({
    name: filename,
    format: 'json',
    artifactCount: artifacts.length,
    versionCount: versions.length,
    byteSize: blob.size,
    checksum,
  });

  return payload;
}

export async function validateAndPreviewWorkspaceBackup(
  rawText: string
): Promise<BackupImportPreview> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      error: 'Invalid JSON syntax. File may be corrupted or truncated.',
      checksumVerified: false,
      artifactCount: 0,
      versionCount: 0,
      collectionCount: 0,
      tagCount: 0,
      duplicateIds: [],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      valid: false,
      error: 'Backup payload must be a JSON object.',
      checksumVerified: false,
      artifactCount: 0,
      versionCount: 0,
      collectionCount: 0,
      tagCount: 0,
      duplicateIds: [],
    };
  }

  const candidate = parsed as Partial<WorkspaceBackupPayload>;
  if (candidate.schema !== 'artifex-studio-backup' || candidate.schemaVersion !== 1) {
    return {
      valid: false,
      error: 'Unsupported backup schema or version. Expected ARTIFEX Studio Backup v1.',
      checksumVerified: false,
      artifactCount: 0,
      versionCount: 0,
      collectionCount: 0,
      tagCount: 0,
      duplicateIds: [],
    };
  }

  if (
    !candidate.data ||
    !Array.isArray(candidate.data.artifacts) ||
    !Array.isArray(candidate.data.versions) ||
    !Array.isArray(candidate.data.collections) ||
    !Array.isArray(candidate.data.tags)
  ) {
    return {
      valid: false,
      error: 'Backup data structure is incomplete (missing artifacts, versions, collections, or tags).',
      checksumVerified: false,
      artifactCount: 0,
      versionCount: 0,
      collectionCount: 0,
      tagCount: 0,
      duplicateIds: [],
    };
  }

  // Validate individual artifact records
  for (const art of candidate.data.artifacts) {
    if (
      !art ||
      typeof art.id !== 'string' ||
      typeof art.title !== 'string' ||
      typeof art.source !== 'string'
    ) {
      return {
        valid: false,
        error: 'One or more artifact entries in this backup are malformed.',
        checksumVerified: false,
        artifactCount: 0,
        versionCount: 0,
        collectionCount: 0,
        tagCount: 0,
        duplicateIds: [],
      };
    }
  }

  const expectedChecksum = await computeSha256Hex(JSON.stringify(candidate.data));
  const checksumVerified = Boolean(candidate.checksum && candidate.checksum === expectedChecksum);

  const db = getDb();
  const existingIds = new Set((await db.artifacts.toArray()).map((a) => a.id));
  const duplicateIds = candidate.data.artifacts
    .filter((a) => existingIds.has(a.id))
    .map((a) => a.id);

  return {
    valid: true,
    checksumVerified,
    exportedAt: candidate.exportedAt,
    artifactCount: candidate.data.artifacts.length,
    versionCount: candidate.data.versions.length,
    collectionCount: candidate.data.collections.length,
    tagCount: candidate.data.tags.length,
    duplicateIds,
    payload: candidate as WorkspaceBackupPayload,
  };
}

export async function restoreWorkspaceBackup(
  payload: WorkspaceBackupPayload,
  conflictStrategy: ConflictStrategy,
  options?: { restoreSettings?: boolean }
): Promise<{ imported: number; skipped: number; replaced: number }> {
  const db = getDb();
  let imported = 0;
  let skipped = 0;
  let replaced = 0;

  await db.transaction(
    'rw',
    [db.artifacts, db.versions, db.collections, db.tags, db.smartRules, db.settings, db.activities],
    async () => {
      // Collections & tags (merge without overwriting existing IDs unless missing)
      for (const col of payload.data.collections) {
        const exists = await db.collections.get(col.id);
        if (!exists) await db.collections.put(col);
      }

      const existingTags = new Set(
        (await db.tags.toArray()).map((t) => t.name.toLowerCase())
      );
      for (const tag of payload.data.tags) {
        if (!existingTags.has(tag.name.toLowerCase())) {
          await db.tags.put(tag);
          existingTags.add(tag.name.toLowerCase());
        }
      }

      if (Array.isArray(payload.data.smartRules)) {
        for (const rule of payload.data.smartRules) {
          const exists = await db.smartRules.get(rule.id);
          if (!exists) await db.smartRules.put(rule);
        }
      }

      for (const art of payload.data.artifacts) {
        const existing = await db.artifacts.get(art.id);
        const artVersions = payload.data.versions.filter((v) => v.artifactId === art.id);

        if (existing) {
          if (conflictStrategy === 'skip') {
            skipped++;
            continue;
          }
          if (conflictStrategy === 'replace') {
            await db.artifacts.put({
              ...art,
              metadata: buildArtifactMetadata(art.source, art.metadata),
              thumbnail: art.thumbnail || generateArtifactThumbnail(art.title, art.source),
            });
            await db.versions.where('artifactId').equals(art.id).delete();
            if (artVersions.length > 0) await db.versions.bulkPut(artVersions);
            replaced++;
            continue;
          }
          if (conflictStrategy === 'duplicate') {
            const newId = createId('art');
            const remappedVersions = artVersions.map((v) => ({
              ...v,
              id: createId('ver'),
              artifactId: newId,
            }));
            await db.artifacts.put({
              ...art,
              id: newId,
              title: `${art.title} (Imported)`,
              currentVersionId:
                remappedVersions[remappedVersions.length - 1]?.id ?? null,
              metadata: buildArtifactMetadata(art.source, art.metadata),
            });
            if (remappedVersions.length > 0) {
              await db.versions.bulkPut(remappedVersions);
            }
            imported++;
            continue;
          }
        } else {
          await db.artifacts.put({
            ...art,
            metadata: buildArtifactMetadata(art.source, art.metadata),
            thumbnail: art.thumbnail || generateArtifactThumbnail(art.title, art.source),
          });
          if (artVersions.length > 0) {
            await db.versions.bulkPut(artVersions);
          }
          await ensureTagsExist(art.tags || []);
          imported++;
        }
      }

      if (options?.restoreSettings && payload.data.settings) {
        await db.settings.put({ ...payload.data.settings, id: 'default' });
      }
    }
  );

  await logActivity({
    type: 'import',
    summary: `Restored backup (${imported} imported, ${replaced} replaced, ${skipped} skipped)`,
  });

  return { imported, skipped, replaced };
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

export async function importZipArchive(file: File): Promise<Artifact[]> {
  const zip = await JSZip.loadAsync(file);
  const created: Artifact[] = [];

  const entries = Object.values(zip.files).filter((entry) => {
    if (entry.dir) return false;
    // Block path traversal or hidden macOS metadata files
    if (entry.name.includes('..') || entry.name.startsWith('__MACOSX/')) return false;
    return /\.(html?|xhtml)$/i.test(entry.name);
  });

  if (entries.length === 0) {
    throw new Error('No .html files were found inside this ZIP archive.');
  }

  for (const entry of entries) {
    const content = await entry.async('string');
    if (!content.trim()) continue;
    const fileName = entry.name.split('/').pop() || 'artifact.html';
    const baseTitle = fileName.replace(/\.(html?|xhtml)$/i, '').replace(/[-_]+/g, ' ').trim();
    const docTitleMatch = content.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = docTitleMatch?.[1]?.trim() || baseTitle || 'Imported HTML';

    const artifact = await createArtifact({
      title,
      description: `Imported from ${file.name} (${fileName})`,
      source: content,
      collectionId: null,
      tags: ['zip-import'],
      kind: 'import',
    });
    created.push(artifact);
  }

  return created;
}
