import { getDb } from '@/lib/db/database';
import type { ArtifactThumbnailRecord } from '@/types';
import {
  THUMBNAIL_VERSION,
  buildArtifactThumbnail,
  hashSource,
  thumbnailDataUrl,
} from '@/lib/preview/thumbnail';

/**
 * Thumbnail cache. Thumbnails are generated from source text and stored beside
 * the artifact in IndexedDB, keyed by artifact id with a content hash so a
 * changed document regenerates on next view. Generation never blocks a save:
 * it is lazy, synchronous and wrapped by the caller's error handling.
 */

const MAX_CACHED_THUMBNAILS = 200;

export async function readThumbnail(artifactId: string): Promise<ArtifactThumbnailRecord | null> {
  try {
    const record = await getDb().thumbnails.get(artifactId);
    return record ?? null;
  } catch {
    return null;
  }
}

export async function writeThumbnail(
  artifactId: string,
  source: string
): Promise<ArtifactThumbnailRecord | null> {
  try {
    const model = buildArtifactThumbnail(source);
    const record: ArtifactThumbnailRecord = {
      artifactId,
      hash: model.hash,
      version: model.version,
      svg: model.svg,
      title: model.title,
      updatedAt: Date.now(),
    };
    await getDb().thumbnails.put(record);
    return record;
  } catch {
    return null;
  }
}

/** Returns a cached thumbnail when it still matches the source, else regenerates. */
export async function ensureThumbnail(
  artifactId: string,
  source: string
): Promise<{ record: ArtifactThumbnailRecord | null; stale: boolean }> {
  const expectedHash = hashSource(source || '');
  const cached = await readThumbnail(artifactId);
  if (cached && cached.hash === expectedHash && cached.version === THUMBNAIL_VERSION) {
    return { record: cached, stale: false };
  }
  const record = await writeThumbnail(artifactId, source);
  return { record, stale: Boolean(cached) };
}

export function thumbnailSrc(record: ArtifactThumbnailRecord | null): string | null {
  if (!record?.svg) return null;
  return thumbnailDataUrl(record.svg);
}

export async function deleteThumbnail(artifactId: string): Promise<void> {
  try {
    await getDb().thumbnails.delete(artifactId);
  } catch {
    // A missing cache row is not an error.
  }
}

/** Keeps the cache bounded so a large library cannot grow storage forever. */
export async function pruneThumbnails(limit = MAX_CACHED_THUMBNAILS): Promise<number> {
  try {
    const db = getDb();
    const total = await db.thumbnails.count();
    if (total <= limit) return 0;
    const excess = await db.thumbnails.orderBy('updatedAt').limit(total - limit).toArray();
    await db.thumbnails.bulkDelete(excess.map((row) => row.artifactId));
    return excess.length;
  } catch {
    return 0;
  }
}

/** Called when an artifact is deleted so the cache cannot outlive it. */
export async function pruneOrphanThumbnails(): Promise<number> {
  try {
    const db = getDb();
    const rows = await db.thumbnails.toArray();
    const artifacts = await db.artifacts.toCollection().primaryKeys();
    const alive = new Set(artifacts as string[]);
    const orphans = rows.filter((row) => !alive.has(row.artifactId)).map((row) => row.artifactId);
    if (orphans.length) await db.thumbnails.bulkDelete(orphans);
    return orphans.length;
  } catch {
    return 0;
  }
}
