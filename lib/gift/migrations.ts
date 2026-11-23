import { GIFT_SCHEMA_VERSION } from '@/types/gift';
import type { GiftExportRecord, GiftProject } from '@/types/gift';

/**
 * Gift Project migrations.
 *
 * These helpers are deliberately pure and dependency-free so the same code runs
 * inside a Dexie upgrade transaction and inside the Node self-test.
 *
 * Rules:
 *  - only ever fill in missing fields, never delete or rewrite user content;
 *  - unknown/future fields are left untouched, so a newer build can still read
 *    a record written by an older one (and the reverse);
 *  - the function mutates in place because Dexie's `modify()` needs it.
 */

export type GiftProjectRecord = Partial<GiftProject> & Record<string, unknown>;

export function backfillGiftProjectRecord<T extends GiftProjectRecord>(record: T): T {
  if (!record || typeof record !== 'object') return record;

  if (!Array.isArray(record.exportHistory)) {
    record.exportHistory = [] as GiftExportRecord[];
  } else {
    record.exportHistory = record.exportHistory.filter(
      (entry): entry is GiftExportRecord =>
        Boolean(entry) && typeof (entry as GiftExportRecord).at === 'number'
    );
  }

  if (typeof record.collectionId !== 'string') record.collectionId = '';
  if (typeof record.collection !== 'string') record.collection = '';
  if (typeof record.lastPreviewedAt !== 'number') record.lastPreviewedAt = null;
  if (typeof record.sharedCount !== 'number') record.sharedCount = 0;
  if (!Array.isArray(record.tags)) record.tags = [];
  if (typeof record.schemaVersion !== 'number') record.schemaVersion = GIFT_SCHEMA_VERSION;

  return record;
}

/** True when a stored record still needs the v4 backfill. */
export function needsGiftBackfill(record: GiftProjectRecord | null | undefined): boolean {
  if (!record) return false;
  return (
    !Array.isArray(record.exportHistory) ||
    typeof record.collectionId !== 'string' ||
    typeof record.collection !== 'string' ||
    !(typeof record.lastPreviewedAt === 'number' || record.lastPreviewedAt === null) ||
    typeof record.schemaVersion !== 'number'
  );
}
