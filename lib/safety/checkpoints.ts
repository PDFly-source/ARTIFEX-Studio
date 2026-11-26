/**
 * Verified working checkpoints and instant rollback.
 *
 * A checkpoint stores the exact source, a checksum of it, and what validation
 * was actually performed. The "verified" label is only applied when a smoke run
 * passed; otherwise it is an honest pre-update recovery checkpoint.
 */
import { getDb } from '@/lib/db/database';
import { createId } from '@/lib/storage/workspaceService';
import { computeSha256Hex, computeSourceFingerprint, computeTextStats } from '@/lib/utils/htmlAnalysis';
import type { ActivityEvent, Artifact, ArtifactVersion, CheckpointRecord } from '@/types';

export interface CheckpointInput {
  artifact: Artifact;
  label?: string;
  validation: CheckpointRecord['validation'];
  updateId?: string | null;
}

export async function createCheckpoint(input: CheckpointInput): Promise<CheckpointRecord> {
  const { artifact } = input;
  const checksum = await computeSha256Hex(artifact.source);
  const verified = input.validation.smoke === 'passed' && input.validation.errors === 0;
  const record: CheckpointRecord = {
    id: createId('chk'),
    artifactId: artifact.id,
    artifactVersionId: artifact.currentVersionId,
    sourceChecksum: checksum,
    createdAt: Date.now(),
    label: input.label?.trim() || (verified ? 'Verified Working Checkpoint' : 'Pre-Update Recovery Checkpoint'),
    kind: verified ? 'verified-working' : 'pre-update-recovery',
    validation: input.validation,
    updateId: input.updateId ?? null,
    status: 'active',
    source: artifact.source,
  };
  await getDb().checkpoints.put(record);
  return record;
}

export async function listCheckpoints(artifactId: string): Promise<CheckpointRecord[]> {
  const rows = await getDb().checkpoints.where('artifactId').equals(artifactId).toArray();
  return rows
    .filter((row: CheckpointRecord) => row.status !== 'deleted')
    .sort((a: CheckpointRecord, b: CheckpointRecord) => b.createdAt - a.createdAt);
}

export async function verifyCheckpoint(checkpoint: CheckpointRecord): Promise<boolean> {
  return (await computeSha256Hex(checkpoint.source)) === checkpoint.sourceChecksum;
}

export async function renameCheckpoint(id: string, label: string): Promise<void> {
  const trimmed = label.trim();
  if (!trimmed) throw new Error('A checkpoint label cannot be empty.');
  await getDb().checkpoints.update(id, { label: trimmed.slice(0, 120) });
}

export async function deleteCheckpoint(id: string): Promise<void> {
  await getDb().checkpoints.update(id, { status: 'deleted' });
}

export interface RestoreResult {
  ok: boolean;
  error?: string;
  artifact?: Artifact;
}

/**
 * Restores a checkpoint inside one IndexedDB transaction: the artifact, its new
 * version record and the rollback history entry either all land or none do.
 */
export async function restoreCheckpoint(checkpointId: string): Promise<RestoreResult> {
  try {
    const checkpoint = await getDb().checkpoints.get(checkpointId);
    if (!checkpoint) return { ok: false, error: 'That checkpoint no longer exists.' };
    if (!(await verifyCheckpoint(checkpoint))) {
      return { ok: false, error: 'The checkpoint failed its checksum test, so nothing was restored.' };
    }

    const restored = await getDb().transaction(
      'rw',
      [getDb().artifacts, getDb().versions, getDb().checkpoints, getDb().activities],
      async () => {
        const artifact = await getDb().artifacts.get(checkpoint.artifactId);
        if (!artifact) throw new Error('The artifact for this checkpoint no longer exists.');

        const versions = await getDb().versions.where('artifactId').equals(artifact.id).toArray();
        const nextNumber = versions.reduce((max, version) => Math.max(max, version.versionNumber), 0) + 1;
        const now = Date.now();
        const stats = computeTextStats(checkpoint.source);

        const version: ArtifactVersion = {
          id: createId('ver'),
          artifactId: artifact.id,
          versionNumber: nextNumber,
          label: `Rollback to ${checkpoint.label}`,
          source: checkpoint.source,
          sourceFingerprint: computeSourceFingerprint(checkpoint.source),
          byteSize: stats.byteSize,
          lineCount: stats.lineCount,
          createdAt: now,
          kind: 'recovery',
        };
        await getDb().versions.put(version);

        await getDb().artifacts.update(artifact.id, {
          source: checkpoint.source,
          currentVersionId: version.id,
          updatedAt: now,
          metadata: {
            ...artifact.metadata,
            byteSize: stats.byteSize,
            lineCount: stats.lineCount,
            wordCount: stats.wordCount,
            charCount: stats.charCount,
            sourceFingerprint: computeSourceFingerprint(checkpoint.source),
            hasInlineScripts: /<script(?![^>]*\bsrc=)/i.test(checkpoint.source),
          },
        });

        const activity: ActivityEvent = {
          id: createId('act'),
          type: 'rollback',
          artifactId: artifact.id,
          artifactTitle: artifact.title,
          summary: `Restored "${checkpoint.label}" (checkpoint ${checkpoint.id}).`,
          createdAt: now,
        };
        await getDb().activities.put(activity);

        const updated = await getDb().artifacts.get(artifact.id);
        return updated ?? null;
      }
    );

    if (!restored) return { ok: false, error: 'The restore finished but the artifact could not be read back.' };
    return { ok: true, artifact: restored };
  } catch (error) {
    return {
      ok: false,
      error: (error as Error).message || 'The restore failed and the current artifact was left untouched.',
    };
  }
}
