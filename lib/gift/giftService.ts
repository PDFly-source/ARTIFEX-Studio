import { getDb } from '@/lib/db/database';
import type {
  GiftExpiryOption,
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
    options: {
      holdToUnlock: templateId === 'proposal',
      scratchCard: templateId === 'proposal' || templateId === 'birthday',
      treasureHunt: false,
    },
    tags: [],
    collection: '',
    isFavorite: false,
    createdAt: now,
    updatedAt: now,
    lastSharedAt: null,
    sharedCount: 0,
    ...overrides,
  };
}

export async function listGiftProjects(): Promise<GiftProject[]> {
  if (typeof window === 'undefined') return [];
  const rows = await getDb().giftProjects.toArray();
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getGiftProject(id: string): Promise<GiftProject | null> {
  if (typeof window === 'undefined') return null;
  return (await getDb().giftProjects.get(id)) ?? null;
}

export async function saveGiftProject(project: GiftProject): Promise<GiftProject> {
  const next: GiftProject = { ...project, updatedAt: Date.now() };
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
