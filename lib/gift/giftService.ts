import { getDb } from '@/lib/db/database';
import { GIFT_SCHEMA_VERSION } from '@/types/gift';
import type {
  GiftCollection,
  GiftExpiryOption,
  GiftExportKind,
  GiftExportRecord,
  GiftProject,
  GiftTemplateId,
  GiftViewRecord,
} from '@/types/gift';

/**
 * Gift project persistence.
 *
 * Projects live in their own IndexedDB table so they never mix with HTML5
 * artifacts, collections or versions. Nothing here touches the artifact tables:
 * existing workspace data is untouched by the v3 migration.
 */

export function createGiftId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `gift_${crypto.randomUUID()}`;
  }
  return `gift_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const DEFAULT_ENVELOPE_TITLES = [
  'Open when you miss me',
  'Open when you feel sad',
  'Open when you cannot sleep',
  'Open when you need motivation',
  'Open on our special day',
  'Open when you just want a voice',
];

export function createEmptyGiftProject(
  templateId: GiftTemplateId = 'proposal',
  overrides: Partial<GiftProject> = {}
): GiftProject {
  const now = Date.now();
  return {
    id: createGiftId(),
    title: 'Untitled Gift',
    templateId,
    themeId: templateId === 'birthday' ? 'birthday-celebration' : 'romantic-rose',
    customTheme: null,
    recipientName: '',
    senderName: '',
    specialDate: '',
    customTitle: '',
    loveNote: '',
    secretMessage: '',
    photos: [],
    voiceNote: null,
    envelopes: DEFAULT_ENVELOPE_TITLES.map((title, index) => ({
      id: `env-${index}-${now.toString(36)}`,
      title,
      body: '',
      photoDataUrl: null,
      audioDataUrl: null,
      availableFrom: null,
    })),
    songs: [],
    clues: [
      { id: 'clue-0', clue: '', reveal: '' },
      { id: 'clue-1', clue: '', reveal: '' },
      { id: 'clue-2', clue: '', reveal: '' },
    ],
    privacy: {
      passcodeEnabled: false,
      oneView: false,
      oneViewSeconds: null,
      expiry: 'never' as GiftExpiryOption,
      customExpiry: null,
    },
    branding: {
      watermark: true,
      creatorName: '',
      logoDataUrl: null,
      footer: '',
    },
    voucher: {
      enabled: false,
      title: '',
      code: '',
      note: '',
    },
    options: {
      holdToUnlock: templateId === 'proposal',
      scratchCard: templateId === 'proposal' || templateId === 'birthday',
      treasureHunt: false,
    },
    tags: [],
    collection: '',
    collectionId: '',
    isFavorite: false,
    createdAt: now,
    updatedAt: now,
    lastSharedAt: null,
    sharedCount: 0,
    exportHistory: [],
    lastPreviewedAt: null,
    schemaVersion: GIFT_SCHEMA_VERSION,
    ...overrides,
  };
}

/**
 * Backfill a stored record so older projects (written before v4) always expose
 * the current shape. Never drops or rewrites user content.
 */
export function normaliseGiftProject(raw: Partial<GiftProject>): GiftProject {
  const base = createEmptyGiftProject((raw.templateId as GiftTemplateId) ?? 'proposal');
  const merged: GiftProject = {
    ...base,
    ...raw,
    privacy: { ...base.privacy, ...(raw.privacy ?? {}) },
    branding: { ...base.branding, ...(raw.branding ?? {}) },
    options: { ...base.options, ...(raw.options ?? {}) },
    voucher: {
      enabled: Boolean(raw.voucher?.enabled),
      title: typeof raw.voucher?.title === 'string' ? raw.voucher.title.slice(0, 120) : '',
      code: typeof raw.voucher?.code === 'string' ? raw.voucher.code.slice(0, 40) : '',
      note: typeof raw.voucher?.note === 'string' ? raw.voucher.note.slice(0, 200) : '',
    },
    photos: Array.isArray(raw.photos) ? raw.photos : [],
    envelopes: Array.isArray(raw.envelopes) ? raw.envelopes : [],
    songs: Array.isArray(raw.songs) ? raw.songs : [],
    clues: Array.isArray(raw.clues) ? raw.clues : [],
    tags: Array.isArray(raw.tags) ? raw.tags.filter((tag) => typeof tag === 'string') : [],
    collection: typeof raw.collection === 'string' ? raw.collection : '',
    collectionId: typeof raw.collectionId === 'string' ? raw.collectionId : '',
    exportHistory: Array.isArray(raw.exportHistory)
      ? raw.exportHistory.filter((entry) => entry && typeof entry.at === 'number')
      : [],
    lastPreviewedAt: typeof raw.lastPreviewedAt === 'number' ? raw.lastPreviewedAt : null,
    schemaVersion: GIFT_SCHEMA_VERSION,
  };
  return merged;
}

export async function listGiftProjects(): Promise<GiftProject[]> {
  if (typeof window === 'undefined') return [];
  const rows = await getDb().giftProjects.toArray();
  return rows.map((row) => normaliseGiftProject(row)).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getGiftProject(id: string): Promise<GiftProject | null> {
  if (typeof window === 'undefined') return null;
  const row = await getDb().giftProjects.get(id);
  return row ? normaliseGiftProject(row) : null;
}

/**
 * Keep the mirrored collection name and the collection record in sync. A name
 * typed in the personalizer creates the collection on first save.
 */
export async function syncGiftCollection(project: GiftProject): Promise<GiftProject> {
  const name = (project.collection ?? '').trim();
  if (!name) {
    return project.collectionId ? { ...project, collectionId: '', collection: '' } : project;
  }
  const collections = await listGiftCollections();
  const match =
    collections.find((collection) => collection.name.toLowerCase() === name.toLowerCase()) ?? null;
  if (match) {
    if (match.id === project.collectionId && match.name === project.collection) return project;
    return { ...project, collectionId: match.id, collection: match.name };
  }
  const created = await createGiftCollection(name);
  if (!created) return project;
  return { ...project, collectionId: created.id, collection: created.name };
}

export async function saveGiftProject(project: GiftProject): Promise<GiftProject> {
  const synced = await syncGiftCollection(project);
  const next: GiftProject = normaliseGiftProject({ ...synced, updatedAt: Date.now() });
  await getDb().giftProjects.put(next);
  return next;
}

export async function deleteGiftProject(id: string): Promise<void> {
  await getDb().giftProjects.delete(id);
  clearGiftViewRecord(id);
}

export async function duplicateGiftProject(id: string): Promise<GiftProject | null> {
  const original = await getGiftProject(id);
  if (!original) return null;
  const now = Date.now();
  const copy: GiftProject = {
    ...structuredCloneSafe(original),
    id: createGiftId(),
    title: `${original.title} copy`,
    isFavorite: false,
    createdAt: now,
    updatedAt: now,
    lastSharedAt: null,
    sharedCount: 0,
    exportHistory: [],
    lastPreviewedAt: null,
    schemaVersion: GIFT_SCHEMA_VERSION,
  };
  await saveGiftProject(copy);
  return copy;
}

export async function toggleGiftFavorite(id: string): Promise<boolean> {
  const project = await getGiftProject(id);
  if (!project) return false;
  const next = { ...project, isFavorite: !project.isFavorite, updatedAt: Date.now() };
  await getDb().giftProjects.put(next);
  return next.isFavorite;
}

export async function renameGiftProject(id: string, title: string): Promise<void> {
  const project = await getGiftProject(id);
  if (!project) return;
  await getDb().giftProjects.put({ ...project, title: title.slice(0, 160), updatedAt: Date.now() });
}

export async function recordGiftShared(id: string): Promise<void> {
  const project = await getGiftProject(id);
  if (!project) return;
  await getDb().giftProjects.put({
    ...project,
    lastSharedAt: Date.now(),
    sharedCount: project.sharedCount + 1,
  });
}

/** Deep clone that survives older browsers without `structuredClone`. */
function structuredCloneSafe<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

/* ------------------------------------------------------------- collections */

export function createCollectionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `col_${crypto.randomUUID()}`;
  }
  return `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function listGiftCollections(): Promise<GiftCollection[]> {
  if (typeof window === 'undefined') return [];
  const rows = await getDb().giftCollections.toArray();
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** Create (or return the existing) collection with this name. */
export async function createGiftCollection(name: string): Promise<GiftCollection | null> {
  const clean = name.trim().slice(0, 60);
  if (!clean) return null;
  const existing = (await listGiftCollections()).find(
    (collection) => collection.name.toLowerCase() === clean.toLowerCase()
  );
  if (existing) return existing;
  const now = Date.now();
  const collection: GiftCollection = {
    id: createCollectionId(),
    name: clean,
    createdAt: now,
    updatedAt: now,
  };
  await getDb().giftCollections.add(collection);
  return collection;
}

/** Rename a collection and keep the mirrored project field in sync. */
export async function renameGiftCollection(id: string, name: string): Promise<void> {
  const clean = name.trim().slice(0, 60);
  if (!clean) return;
  const db = getDb();
  const collection = await db.giftCollections.get(id);
  if (!collection) return;
  await db.giftCollections.put({ ...collection, name: clean, updatedAt: Date.now() });
  const affected = await db.giftProjects.where('collectionId').equals(id).toArray();
  await Promise.all(
    affected.map((project) =>
      db.giftProjects.put({ ...project, collection: clean, updatedAt: Date.now() })
    )
  );
}

/** Delete a collection record only — projects stay and become unfiled. */
export async function deleteGiftCollection(id: string): Promise<void> {
  const db = getDb();
  await db.giftCollections.delete(id);
  const affected = await db.giftProjects.where('collectionId').equals(id).toArray();
  await Promise.all(
    affected.map((project) =>
      db.giftProjects.put({ ...project, collectionId: '', collection: '', updatedAt: Date.now() })
    )
  );
}

export async function assignGiftCollection(projectId: string, collectionId: string): Promise<void> {
  const db = getDb();
  const project = await db.giftProjects.get(projectId);
  if (!project) return;
  let name = '';
  if (collectionId) {
    const collection = await db.giftCollections.get(collectionId);
    if (!collection) return;
    name = collection.name;
  }
  await db.giftProjects.put({
    ...project,
    collectionId: collectionId || '',
    collection: name,
    updatedAt: Date.now(),
  });
}

/* -------------------------------------------------- export + preview history */

const EXPORT_HISTORY_LIMIT = 25;

export async function recordGiftExport(
  projectId: string,
  kind: GiftExportKind,
  filename: string,
  byteSize: number | null
): Promise<void> {
  const db = getDb();
  const project = await db.giftProjects.get(projectId);
  if (!project) return;
  const entry: GiftExportRecord = {
    id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    kind,
    at: Date.now(),
    filename,
    byteSize,
  };
  const history = [entry, ...(Array.isArray(project.exportHistory) ? project.exportHistory : [])].slice(
    0,
    EXPORT_HISTORY_LIMIT
  );
  await db.giftProjects.put({ ...project, exportHistory: history });
}

export async function markGiftPreviewed(projectId: string): Promise<void> {
  const db = getDb();
  const project = await db.giftProjects.get(projectId);
  if (!project) return;
  await db.giftProjects.put({ ...project, lastPreviewedAt: Date.now() });
}

export async function updateGiftTags(projectId: string, tags: string[]): Promise<string[]> {
  const db = getDb();
  const project = await db.giftProjects.get(projectId);
  if (!project) return [];
  const clean = Array.from(
    new Set(
      tags
        .map((tag) => tag.trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, 12);
  await db.giftProjects.put({ ...project, tags: clean, updatedAt: Date.now() });
  return clean;
}

/* --------------------------------------------------------- one-view records */

const VIEW_KEY_PREFIX = 'artifex.gift.view.';

export function getGiftViewRecord(giftId: string): GiftViewRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${VIEW_KEY_PREFIX}${giftId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GiftViewRecord>;
    if (typeof parsed.firstViewedAt !== 'number') return null;
    return {
      id: giftId,
      firstViewedAt: parsed.firstViewedAt,
      lastViewedAt: typeof parsed.lastViewedAt === 'number' ? parsed.lastViewedAt : parsed.firstViewedAt,
      viewCount: typeof parsed.viewCount === 'number' ? parsed.viewCount : 1,
      sealedUntil: typeof parsed.sealedUntil === 'number' ? parsed.sealedUntil : null,
    };
  } catch {
    return null;
  }
}

export function markGiftViewed(giftId: string, durationSeconds: number | null): GiftViewRecord {
  const existing = getGiftViewRecord(giftId);
  const now = Date.now();
  const record: GiftViewRecord = {
    id: giftId,
    firstViewedAt: existing?.firstViewedAt ?? now,
    lastViewedAt: now,
    viewCount: (existing?.viewCount ?? 0) + 1,
    sealedUntil: durationSeconds && durationSeconds > 0 ? now + durationSeconds * 1000 : null,
  };
  try {
    window.localStorage.setItem(`${VIEW_KEY_PREFIX}${giftId}`, JSON.stringify(record));
  } catch {
    // Storage may be full or blocked; the gift still opens, only the local
    // one-view record is unavailable.
  }
  return record;
}

export function clearGiftViewRecord(giftId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${VIEW_KEY_PREFIX}${giftId}`);
  } catch {
    // ignore
  }
}

/** Sealed once the local countdown has elapsed (same browser only). */
export function isGiftSealedLocally(record: GiftViewRecord | null): boolean {
  if (!record) return false;
  if (record.sealedUntil) return Date.now() >= record.sealedUntil;
  // No countdown configured: a single view seals it immediately.
  return record.viewCount >= 1;
}
