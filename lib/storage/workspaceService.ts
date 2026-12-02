import { DEFAULT_SETTINGS, getDb } from '@/lib/db/database';
import {
  analyzeHtmlDocument,
  computeSourceFingerprint,
  computeTextStats,
  generateArtifactThumbnail,
} from '@/lib/utils/htmlAnalysis';
import type {
  ActivityEvent,
  Artifact,
  ArtifactMetadata,
  ArtifactSplashConfig,
  ArtifactVersion,
  BackupRecord,
  Collection,
  SessionDraft,
  SmartCollectionRule,
  TagRecord,
  TrashItem,
  WorkspaceSettings,
} from '@/types';

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function buildArtifactMetadata(
  source: string,
  prev?: Partial<ArtifactMetadata>
): ArtifactMetadata {
  const stats = computeTextStats(source);
  const analysis = analyzeHtmlDocument(source);
  const externalDeps = analysis.dependencies.filter((d) => d.scope === 'external');

  return {
    byteSize: stats.byteSize,
    lineCount: stats.lineCount,
    wordCount: stats.wordCount,
    charCount: stats.charCount,
    sourceFingerprint: computeSourceFingerprint(source),
    hasExternalResources: externalDeps.length > 0,
    externalResourceCount: externalDeps.length,
    hasInlineScripts: analysis.js.inlineScriptCount > 0,
    notes: prev?.notes ?? '',
    customLabels: prev?.customLabels ?? [],
    lastOpenedAt: prev?.lastOpenedAt ?? Date.now(),
  };
}

export async function logActivity(
  entry: Omit<ActivityEvent, 'id' | 'createdAt'>
): Promise<void> {
  const db = getDb();
  await db.activities.add({
    id: createId('act'),
    createdAt: Date.now(),
    ...entry,
  });
}

export async function getSettings(): Promise<WorkspaceSettings> {
  const db = getDb();
  const existing = await db.settings.get('default');
  if (!existing) {
    await db.settings.put(DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  }
  return {
    ...DEFAULT_SETTINGS,
    ...existing,
    keyboardShortcuts: {
      ...DEFAULT_SETTINGS.keyboardShortcuts,
      ...(existing.keyboardShortcuts || {}),
    },
  };
}

export async function updateSettings(
  patch: Partial<WorkspaceSettings>
): Promise<WorkspaceSettings> {
  const db = getDb();
  const current = await getSettings();
  const merged: WorkspaceSettings = {
    ...current,
    ...patch,
    id: 'default',
    keyboardShortcuts: {
      ...current.keyboardShortcuts,
      ...(patch.keyboardShortcuts || {}),
    },
  };
  await db.settings.put(merged);
  return merged;
}

export async function ensureTagsExist(tagNames: string[]): Promise<void> {
  const db = getDb();
  const normalized = Array.from(
    new Set(tagNames.map((t) => t.trim()).filter(Boolean))
  );
  if (normalized.length === 0) return;

  const palette = ['#7657FF', '#28D7E5', '#25C58A', '#F5B94C', '#F16C7A', '#60A5FA'];
  const existing = await db.tags.toArray();
  const existingNames = new Set(existing.map((t) => t.name.toLowerCase()));

  const toAdd: TagRecord[] = [];
  normalized.forEach((name, idx) => {
    if (!existingNames.has(name.toLowerCase())) {
      toAdd.push({
        id: createId('tag'),
        name,
        color: palette[(existing.length + idx) % palette.length],
        createdAt: Date.now(),
      });
    }
  });

  if (toAdd.length > 0) {
    await db.tags.bulkPut(toAdd);
  }
}

export async function createArtifact(input: {
  title: string;
  description: string;
  source: string;
  collectionId: string | null;
  tags: string[];
  thumbnail?: string | null;
  notes?: string;
  customLabels?: string[];
  splashScreen?: ArtifactSplashConfig | null;
  appIconDataUrl?: string | null;
  kind?: 'initial' | 'import';
}): Promise<Artifact> {
  const title = input.title.trim();
  if (!title) {
    throw new Error('Artifact title is required.');
  }
  if (!input.source.trim()) {
    throw new Error('HTML source cannot be empty.');
  }

  const db = getDb();
  const now = Date.now();
  const artifactId = createId('art');
  const versionId = createId('ver');
  const cleanTags = Array.from(new Set(input.tags.map((t) => t.trim()).filter(Boolean)));
  const metadata = buildArtifactMetadata(input.source, {
    notes: input.notes ?? '',
    customLabels: input.customLabels ?? [],
    lastOpenedAt: now,
  });

  const artifact: Artifact = {
    id: artifactId,
    title,
    description: input.description.trim(),
    source: input.source,
    splashScreen: input.splashScreen ?? null,
    appIconDataUrl: input.appIconDataUrl ?? null,
    thumbnail: input.thumbnail ?? generateArtifactThumbnail(title, input.source),
    collectionId: input.collectionId || null,
    tags: cleanTags,
    isFavorite: false,
    isPinned: false,
    createdAt: now,
    updatedAt: now,
    currentVersionId: versionId,
    metadata,
  };

  const initialVersion: ArtifactVersion = {
    id: versionId,
    artifactId,
    versionNumber: 1,
    label: input.kind === 'import' ? 'Imported snapshot' : 'Initial version',
    source: input.source,
    sourceFingerprint: metadata.sourceFingerprint,
    byteSize: metadata.byteSize,
    lineCount: metadata.lineCount,
    createdAt: now,
    kind: input.kind ?? 'initial',
  };

  await db.transaction('rw', [db.artifacts, db.versions, db.tags, db.activities], async () => {
    await db.artifacts.add(artifact);
    await db.versions.add(initialVersion);
    await ensureTagsExist(cleanTags);
    await db.activities.add({
      id: createId('act'),
      type: input.kind === 'import' ? 'import' : 'create',
      artifactId,
      artifactTitle: title,
      summary:
        input.kind === 'import'
          ? `Imported "${title}"`
          : `Created artifact "${title}"`,
      createdAt: now,
    });
  });

  return artifact;
}

export async function updateArtifact(
  id: string,
  changes: {
    title?: string;
    description?: string;
    source?: string;
    collectionId?: string | null;
    tags?: string[];
    thumbnail?: string | null;
    notes?: string;
    customLabels?: string[];
    isFavorite?: boolean;
    isPinned?: boolean;
    splashScreen?: ArtifactSplashConfig | null;
    appIconDataUrl?: string | null;
  },
  options?: {
    createVersionSnapshot?: boolean;
    versionLabel?: string;
    versionKind?: ArtifactVersion['kind'];
    /** Reject a source update if the artifact changed since its preview was built. */
    expectedSource?: string;
  }
): Promise<{ artifact: Artifact; createdVersion: ArtifactVersion | null }> {
  const db = getDb();
  const existing = await db.artifacts.get(id);
  if (!existing) {
    throw new Error('Artifact not found.');
  }

  const nextTitle = changes.title !== undefined ? changes.title.trim() : existing.title;
  if (!nextTitle) {
    throw new Error('Artifact title cannot be empty.');
  }

  const nextSource = changes.source !== undefined ? changes.source : existing.source;
  const nextTags =
    changes.tags !== undefined
      ? Array.from(new Set(changes.tags.map((t) => t.trim()).filter(Boolean)))
      : existing.tags;

  const now = Date.now();
  const nextMetadata = buildArtifactMetadata(nextSource, {
    ...existing.metadata,
    notes: changes.notes !== undefined ? changes.notes : existing.metadata.notes,
    customLabels:
      changes.customLabels !== undefined
        ? changes.customLabels
        : existing.metadata.customLabels,
    lastOpenedAt: now,
  });

  const sourceChanged = nextMetadata.sourceFingerprint !== existing.metadata.sourceFingerprint || nextSource !== existing.source;

  let createdVersion: ArtifactVersion | null = null;
  let nextVersionId = existing.currentVersionId;

  const shouldSnapshot =
    options?.createVersionSnapshot === true &&
    (sourceChanged || options?.versionKind === 'manual');

  await db.transaction('rw', [db.artifacts, db.versions, db.tags, db.activities], async () => {
    if (options?.expectedSource !== undefined) {
      const latest = await db.artifacts.get(id);
      if (!latest) throw new Error('Artifact not found.');
      if (latest.source !== options.expectedSource) {
        throw new Error('This artifact changed after the patch preview. Reopen Smart Update and review the latest source before saving.');
      }
    }
    if (shouldSnapshot) {
      const existingVersions = await db.versions
        .where('artifactId')
        .equals(id)
        .sortBy('versionNumber');
      const latest = existingVersions[existingVersions.length - 1];

      // Never create duplicate snapshot if source is identical
      if (!latest || latest.source !== nextSource) {
        const nextNum = latest ? latest.versionNumber + 1 : 1;
        createdVersion = {
          id: createId('ver'),
          artifactId: id,
          versionNumber: nextNum,
          label:
            options?.versionLabel?.trim() ||
            (options?.versionKind === 'manual'
              ? `Manual snapshot v${nextNum}`
              : `Auto snapshot v${nextNum}`),
          source: nextSource,
          sourceFingerprint: nextMetadata.sourceFingerprint,
          byteSize: nextMetadata.byteSize,
          lineCount: nextMetadata.lineCount,
          createdAt: now,
          kind: options?.versionKind ?? 'auto',
        };
        await db.versions.add(createdVersion);
        nextVersionId = createdVersion.id;
      }
    }

    const updated: Artifact = {
      ...existing,
      title: nextTitle,
      description:
        changes.description !== undefined
          ? changes.description.trim()
          : existing.description,
      source: nextSource,
      splashScreen: changes.splashScreen !== undefined ? changes.splashScreen : (existing.splashScreen ?? null),
      appIconDataUrl: changes.appIconDataUrl !== undefined ? changes.appIconDataUrl : (existing.appIconDataUrl ?? null),
      thumbnail:
        changes.thumbnail !== undefined
          ? changes.thumbnail
          : sourceChanged || nextTitle !== existing.title
            ? generateArtifactThumbnail(nextTitle, nextSource)
            : existing.thumbnail,
      collectionId:
        changes.collectionId !== undefined ? changes.collectionId : existing.collectionId,
      tags: nextTags,
      isFavorite:
        changes.isFavorite !== undefined ? changes.isFavorite : existing.isFavorite,
      isPinned: changes.isPinned !== undefined ? changes.isPinned : existing.isPinned,
      updatedAt: now,
      currentVersionId: nextVersionId,
      metadata: nextMetadata,
    };

    await db.artifacts.put(updated);
    await ensureTagsExist(nextTags);

    if (sourceChanged || changes.title !== undefined) {
      await db.activities.add({
        id: createId('act'),
        type: createdVersion ? 'version' : 'edit',
        artifactId: id,
        artifactTitle: nextTitle,
        summary: createdVersion
          ? `Saved "${nextTitle}" (v${createdVersion.versionNumber})`
          : `Updated "${nextTitle}"`,
        createdAt: now,
      });
    }
  });

  const finalArtifact = (await db.artifacts.get(id))!;
  return { artifact: finalArtifact, createdVersion };
}

export async function markArtifactOpened(id: string): Promise<void> {
  const db = getDb();
  const artifact = await db.artifacts.get(id);
  if (!artifact) return;
  await db.artifacts.update(id, {
    metadata: {
      ...artifact.metadata,
      lastOpenedAt: Date.now(),
    },
  });
}

export async function createManualSnapshot(
  artifactId: string,
  label: string,
  sourceOverride?: string
): Promise<ArtifactVersion> {
  const db = getDb();
  const artifact = await db.artifacts.get(artifactId);
  if (!artifact) throw new Error('Artifact not found.');

  const source = sourceOverride ?? artifact.source;
  const versions = await db.versions
    .where('artifactId')
    .equals(artifactId)
    .sortBy('versionNumber');
  const latest = versions[versions.length - 1];

  if (latest && latest.source === source) {
    throw new Error('Source is unchanged since the latest snapshot.');
  }

  const nextNum = latest ? latest.versionNumber + 1 : 1;
  const stats = computeTextStats(source);
  const now = Date.now();
  const version: ArtifactVersion = {
    id: createId('ver'),
    artifactId,
    versionNumber: nextNum,
    label: label.trim() || `Snapshot v${nextNum}`,
    source,
    sourceFingerprint: computeSourceFingerprint(source),
    byteSize: stats.byteSize,
    lineCount: stats.lineCount,
    createdAt: now,
    kind: 'manual',
  };

  await db.transaction('rw', [db.versions, db.artifacts, db.activities], async () => {
    // Re-read inside the transaction so a stale editor cannot overwrite a newer save.
    const latestArtifact = await db.artifacts.get(artifactId);
    if (!latestArtifact) throw new Error('Artifact not found.');
    if (latestArtifact.source !== artifact.source || latestArtifact.currentVersionId !== artifact.currentVersionId) {
      throw new Error('This artifact changed while the snapshot was being prepared. Reload the latest version and try again.');
    }
    const latestVersions = await db.versions
      .where('artifactId')
      .equals(artifactId)
      .sortBy('versionNumber');
    const latestVersion = latestVersions[latestVersions.length - 1];
    if ((latestVersion?.id ?? null) !== (latest?.id ?? null)) {
      throw new Error('Version history changed while the snapshot was being prepared. Reload and try again.');
    }
    if (latestVersion && latestVersion.source === source) {
      throw new Error('Source is unchanged since the latest snapshot.');
    }
    const safeVersionNumber = latestVersion ? latestVersion.versionNumber + 1 : 1;
    const committedVersion: ArtifactVersion = {
      ...version,
      versionNumber: safeVersionNumber,
    };
    await db.versions.add(committedVersion);
    await db.artifacts.update(artifactId, {
      source,
      currentVersionId: committedVersion.id,
      updatedAt: now,
      metadata: buildArtifactMetadata(source, latestArtifact.metadata),
    });
    await db.activities.add({
      id: createId('act'),
      type: 'version',
      artifactId,
      artifactTitle: latestArtifact.title,
      summary: `Created version v${safeVersionNumber} ("${committedVersion.label}") for "${latestArtifact.title}"`,
      createdAt: now,
    });
    Object.assign(version, committedVersion);
  });

  return version;
}

/**
 * Restores a historical version safely by first saving a recovery snapshot of the current source
 * if the current source differs from the latest stored version.
 */
export async function restoreVersion(
  artifactId: string,
  versionId: string
): Promise<{ artifact: Artifact; recoveryCreated: boolean }> {
  const db = getDb();
  const artifact = await db.artifacts.get(artifactId);
  const targetVersion = await db.versions.get(versionId);
  if (!artifact || !targetVersion || targetVersion.artifactId !== artifactId) {
    throw new Error('Version or artifact not found.');
  }

  let recoveryCreated = false;
  const now = Date.now();

  await db.transaction('rw', [db.artifacts, db.versions, db.activities], async () => {
    const latestArtifact = await db.artifacts.get(artifactId);
    const latestTarget = await db.versions.get(versionId);
    if (!latestArtifact || !latestTarget || latestTarget.artifactId !== artifactId) {
      throw new Error('Version or artifact no longer exists. Reload version history and try again.');
    }
    if (
      latestArtifact.source !== artifact.source ||
      latestArtifact.currentVersionId !== artifact.currentVersionId
    ) {
      throw new Error('This artifact changed while restore was being prepared. Reload the latest version and try again.');
    }
    const versions = await db.versions
      .where('artifactId')
      .equals(artifactId)
      .sortBy('versionNumber');
    let nextNum = versions.length > 0 ? versions[versions.length - 1].versionNumber + 1 : 1;

    // Create recovery snapshot of current state before restoring if not already captured
    const alreadyCaptured = versions.some((v) => v.source === latestArtifact.source);
    if (!alreadyCaptured) {
      const curStats = computeTextStats(latestArtifact.source);
      await db.versions.add({
        id: createId('ver'),
        artifactId,
        versionNumber: nextNum++,
        label: `Pre-restore recovery (before v${latestTarget.versionNumber})`,
        source: latestArtifact.source,
        sourceFingerprint: computeSourceFingerprint(latestArtifact.source),
        byteSize: curStats.byteSize,
        lineCount: curStats.lineCount,
        createdAt: now - 1,
        kind: 'recovery',
      });
      recoveryCreated = true;
    }

    const restoredStats = computeTextStats(latestTarget.source);
    const restoredSnapshot: ArtifactVersion = {
      id: createId('ver'),
      artifactId,
      versionNumber: nextNum,
      label: `Restored from v${latestTarget.versionNumber}`,
      source: latestTarget.source,
      sourceFingerprint: latestTarget.sourceFingerprint,
      byteSize: restoredStats.byteSize,
      lineCount: restoredStats.lineCount,
      createdAt: now,
      kind: 'auto',
    };
    await db.versions.add(restoredSnapshot);

    await db.artifacts.update(artifactId, {
      source: latestTarget.source,
      currentVersionId: restoredSnapshot.id,
      updatedAt: now,
      thumbnail: generateArtifactThumbnail(latestArtifact.title, latestTarget.source),
      metadata: buildArtifactMetadata(latestTarget.source, latestArtifact.metadata),
    });

    await db.activities.add({
      id: createId('act'),
      type: 'restore-version',
      artifactId,
      artifactTitle: latestArtifact.title,
      summary: `Restored "${latestArtifact.title}" to v${latestTarget.versionNumber}`,
      createdAt: now,
    });
  });

  return { artifact: (await db.artifacts.get(artifactId))!, recoveryCreated };
}

export async function deleteVersion(versionId: string): Promise<void> {
  const db = getDb();
  const ver = await db.versions.get(versionId);
  if (!ver) return;
  const all = await db.versions.where('artifactId').equals(ver.artifactId).toArray();
  if (all.length <= 1) {
    throw new Error('Cannot delete the only remaining version of an artifact.');
  }
  await db.versions.delete(versionId);
}

export async function duplicateArtifact(id: string): Promise<Artifact> {
  const db = getDb();
  const orig = await db.artifacts.get(id);
  if (!orig) throw new Error('Artifact not found.');

  const duplicated = await createArtifact({
    title: `${orig.title} (Copy)`,
    description: orig.description,
    source: orig.source,
    collectionId: orig.collectionId,
    tags: [...orig.tags],
    notes: orig.metadata.notes,
    customLabels: [...(orig.metadata.customLabels || [])],
  });

  await logActivity({
    type: 'duplicate',
    artifactId: duplicated.id,
    artifactTitle: duplicated.title,
    summary: `Duplicated "${orig.title}" as "${duplicated.title}"`,
  });

  return duplicated;
}

export async function softDeleteArtifacts(ids: string[]): Promise<number> {
  const db = getDb();
  const now = Date.now();
  let deletedCount = 0;

  await db.transaction('rw', [db.artifacts, db.versions, db.trash, db.activities], async () => {
    for (const id of ids) {
      const artifact = await db.artifacts.get(id);
      if (!artifact) continue;
      const versions = await db.versions.where('artifactId').equals(id).toArray();
      const trashItem: TrashItem = {
        id: createId('trash'),
        artifact,
        versions,
        deletedAt: now,
      };
      await db.trash.add(trashItem);
      await db.artifacts.delete(id);
      await db.versions.where('artifactId').equals(id).delete();
      await db.activities.add({
        id: createId('act'),
        type: 'delete',
        artifactId: id,
        artifactTitle: artifact.title,
        summary: `Moved "${artifact.title}" to Trash`,
        createdAt: now,
      });
      deletedCount++;
    }
  });

  return deletedCount;
}

export async function restoreFromTrash(trashId: string): Promise<Artifact> {
  const db = getDb();
  const item = await db.trash.get(trashId);
  if (!item) throw new Error('Trash item not found.');

  const now = Date.now();
  await db.transaction('rw', [db.artifacts, db.versions, db.trash, db.activities], async () => {
    await db.artifacts.put({ ...item.artifact, updatedAt: now });
    if (item.versions.length > 0) {
      await db.versions.bulkPut(item.versions);
    }
    await db.trash.delete(trashId);
    await db.activities.add({
      id: createId('act'),
      type: 'restore-trash',
      artifactId: item.artifact.id,
      artifactTitle: item.artifact.title,
      summary: `Restored "${item.artifact.title}" from Trash`,
      createdAt: now,
    });
  });

  return item.artifact;
}

export async function permanentlyDeleteTrashItem(trashId: string): Promise<void> {
  const db = getDb();
  await db.trash.delete(trashId);
}

export async function emptyTrash(): Promise<number> {
  const db = getDb();
  const count = await db.trash.count();
  await db.trash.clear();
  return count;
}

export async function bulkAssignCollection(
  artifactIds: string[],
  collectionId: string | null
): Promise<void> {
  const db = getDb();
  const now = Date.now();
  await db.transaction('rw', [db.artifacts], async () => {
    for (const id of artifactIds) {
      await db.artifacts.update(id, { collectionId, updatedAt: now });
    }
  });
}

export async function bulkAddTag(artifactIds: string[], tagName: string): Promise<void> {
  const clean = tagName.trim();
  if (!clean) return;
  const db = getDb();
  const now = Date.now();
  await db.transaction('rw', [db.artifacts, db.tags], async () => {
    await ensureTagsExist([clean]);
    for (const id of artifactIds) {
      const art = await db.artifacts.get(id);
      if (!art) continue;
      if (!art.tags.includes(clean)) {
        await db.artifacts.update(id, {
          tags: [...art.tags, clean],
          updatedAt: now,
        });
      }
    }
  });
}

// Collections
export async function createCollection(input: {
  name: string;
  description?: string;
  color?: string;
}): Promise<Collection> {
  const name = input.name.trim();
  if (!name) throw new Error('Collection name is required.');
  const db = getDb();
  const now = Date.now();
  const col: Collection = {
    id: createId('col'),
    name,
    description: (input.description || '').trim(),
    color: input.color || '#7657FF',
    createdAt: now,
    updatedAt: now,
  };
  await db.collections.add(col);
  return col;
}

export async function updateCollection(
  id: string,
  patch: Partial<Pick<Collection, 'name' | 'description' | 'color'>>
): Promise<void> {
  const db = getDb();
  if (patch.name !== undefined && !patch.name.trim()) {
    throw new Error('Collection name cannot be empty.');
  }
  await db.collections.update(id, {
    ...patch,
    name: patch.name?.trim(),
    updatedAt: Date.now(),
  });
}

export async function deleteCollection(id: string): Promise<void> {
  const db = getDb();
  await db.transaction('rw', [db.collections, db.artifacts], async () => {
    await db.artifacts.where('collectionId').equals(id).modify({ collectionId: null });
    await db.collections.delete(id);
  });
}

// Smart Collection Rules
export async function createSmartRule(
  rule: Omit<SmartCollectionRule, 'id' | 'createdAt'>
): Promise<SmartCollectionRule> {
  const db = getDb();
  const created: SmartCollectionRule = {
    id: createId('rule'),
    createdAt: Date.now(),
    ...rule,
  };
  await db.smartRules.add(created);
  return created;
}

export async function deleteSmartRule(id: string): Promise<void> {
  const db = getDb();
  await db.smartRules.delete(id);
}

// Tags
export async function createTag(name: string, color = '#7657FF'): Promise<TagRecord> {
  const clean = name.trim();
  if (!clean) throw new Error('Tag name is required.');
  const db = getDb();
  const existing = await db.tags.filter((t) => t.name.toLowerCase() === clean.toLowerCase()).first();
  if (existing) throw new Error(`Tag "${clean}" already exists.`);
  const tag: TagRecord = {
    id: createId('tag'),
    name: clean,
    color,
    createdAt: Date.now(),
  };
  await db.tags.add(tag);
  return tag;
}

export async function renameTag(id: string, newName: string, newColor?: string): Promise<void> {
  const clean = newName.trim();
  if (!clean) throw new Error('Tag name cannot be empty.');
  const db = getDb();
  const tag = await db.tags.get(id);
  if (!tag) return;
  const oldName = tag.name;

  await db.transaction('rw', [db.tags, db.artifacts], async () => {
    await db.tags.update(id, { name: clean, color: newColor ?? tag.color });
    if (oldName !== clean) {
      const affected = await db.artifacts.where('tags').equals(oldName).toArray();
      for (const art of affected) {
        const updatedTags = Array.from(
          new Set(art.tags.map((t) => (t === oldName ? clean : t)))
        );
        await db.artifacts.update(art.id, { tags: updatedTags });
      }
    }
  });
}

export async function deleteTag(id: string): Promise<void> {
  const db = getDb();
  const tag = await db.tags.get(id);
  if (!tag) return;
  await db.transaction('rw', [db.tags, db.artifacts], async () => {
    const affected = await db.artifacts.where('tags').equals(tag.name).toArray();
    for (const art of affected) {
      await db.artifacts.update(art.id, {
        tags: art.tags.filter((t) => t !== tag.name),
      });
    }
    await db.tags.delete(id);
  });
}

// Session Draft Recovery
export async function saveSessionDraft(draft: SessionDraft): Promise<void> {
  const db = getDb();
  await db.sessionDrafts.put(draft);
}

export async function clearSessionDraft(id: string): Promise<void> {
  const db = getDb();
  await db.sessionDrafts.delete(id);
}

export async function getAllSessionDrafts(): Promise<SessionDraft[]> {
  const db = getDb();
  return db.sessionDrafts.orderBy('updatedAt').reverse().toArray();
}

// Duplicate Detector
export function detectDuplicateGroups(artifacts: Artifact[]): Array<{
  fingerprint: string;
  items: Artifact[];
}> {
  const map = new Map<string, Artifact[]>();
  for (const art of artifacts) {
    const fp = art.metadata.sourceFingerprint || computeSourceFingerprint(art.source);
    const list = map.get(fp) || [];
    list.push(art);
    map.set(fp, list);
  }
  return Array.from(map.entries())
    .filter(([, items]) => items.length > 1)
    .map(([fingerprint, items]) => ({ fingerprint, items }));
}

// Backup History Log
export async function recordBackupHistory(
  entry: Omit<BackupRecord, 'id' | 'createdAt'>
): Promise<BackupRecord> {
  const db = getDb();
  const now = Date.now();
  const rec: BackupRecord = {
    id: createId('bkp'),
    createdAt: now,
    ...entry,
  };
  await db.backups.add(rec);
  await updateSettings({ lastBackupAt: now });
  await logActivity({
    type: entry.format === 'json' ? 'backup' : 'export',
    summary: `Exported ${entry.name} (${entry.artifactCount} artifact${entry.artifactCount === 1 ? '' : 's'})`,
  });
  return rec;
}

// Storage Estimate & Persistence
export async function getStorageMetrics(): Promise<{
  supported: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  persisted: boolean | null;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, usageBytes: null, quotaBytes: null, persisted: null };
  }
  try {
    const estimate = navigator.storage.estimate ? await navigator.storage.estimate() : {};
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : null;
    return {
      supported: true,
      usageBytes: typeof estimate.usage === 'number' ? estimate.usage : null,
      quotaBytes: typeof estimate.quota === 'number' ? estimate.quota : null,
      persisted,
    };
  } catch {
    return { supported: false, usageBytes: null, quotaBytes: null, persisted: null };
  }
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  granted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, granted: false };
  }
  const granted = await navigator.storage.persist();
  return { supported: true, granted };
}

export async function resetEntireWorkspace(): Promise<void> {
  const db = getDb();
  await db.transaction(
    'rw',
    [
      db.artifacts,
      db.versions,
      db.collections,
      db.tags,
      db.backups,
      db.trash,
      db.artifactAssets,
      db.activities,
      db.smartRules,
      db.sessionDrafts,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.artifacts.clear(),
        db.versions.clear(),
        db.collections.clear(),
        db.tags.clear(),
        db.backups.clear(),
        db.trash.clear(),
        db.artifactAssets.clear(),
        db.activities.clear(),
        db.smartRules.clear(),
        db.sessionDrafts.clear(),
        db.settings.put(DEFAULT_SETTINGS),
      ]);
    }
  );
}
