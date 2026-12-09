import Dexie, { type Table } from 'dexie';
import type {
  Artifact,
  ArtifactAsset,
  ArtifactThumbnailRecord,
  ArtifactVersion,
  ActivityEvent,
  BackupRecord,
  CheckpointRecord,
  ChangelogEntry,
  Collection,
  RecoverySnapshot,
  SessionDraft,
  SmartCollectionRule,
  TagRecord,
  TrashItem,
  WorkspaceSettings,
} from '@/types';
import type { GiftCollection, GiftProject } from '@/types/gift';
import { backfillGiftProjectRecord } from '@/lib/gift/migrations';

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  id: 'default',
  theme: 'dark',
  accent: 'indigo',
  density: 'comfortable',
  sidebarCollapsed: false,
  studioLayout: 'split-horizontal',
  editorFontSize: 14,
  editorFontFamily: 'jetbrains',
  editorTheme: 'auto',
  editorLineWrap: true,
  editorTabSize: 2,
  autoSaveDrafts: true,
  autoSnapshotOnSave: true,
  defaultScriptPermission: 'safe-static',
  blockExternalResources: false,
  warnExternalResources: true,
  backupReminderDays: 7,
  lastBackupAt: null,
  keyboardShortcuts: {
    commandPalette: 'mod+k',
    saveArtifact: 'mod+s',
    newArtifact: 'mod+shift+n',
    formatCode: 'mod+shift+f',
    togglePreview: 'mod+shift+p',
  },
};

export interface DeviceCredential { id: 'platform-device'; deviceId: string; accessToken: string; apiBase: string; createdAt: number; }

export class ArtifexDatabase extends Dexie {
  artifacts!: Table<Artifact, string>;
  versions!: Table<ArtifactVersion, string>;
  collections!: Table<Collection, string>;
  tags!: Table<TagRecord, string>;
  settings!: Table<WorkspaceSettings, string>;
  backups!: Table<BackupRecord, string>;
  trash!: Table<TrashItem, string>;
  artifactAssets!: Table<ArtifactAsset, string>;
  activities!: Table<ActivityEvent, string>;
  smartRules!: Table<SmartCollectionRule, string>;
  sessionDrafts!: Table<SessionDraft, string>;
  recoverySnapshots!: Table<RecoverySnapshot, string>;
  giftProjects!: Table<GiftProject, string>;
  giftCollections!: Table<GiftCollection, string>;
  thumbnails!: Table<ArtifactThumbnailRecord, string>;
  checkpoints!: Table<CheckpointRecord, string>;
  changelog!: Table<ChangelogEntry, string>;
  deviceCredentials!: Table<DeviceCredential, string>;

  constructor() {
    super('ArtifexStudioDB');

    this.version(1).stores({
      artifacts:
        'id, title, collectionId, isFavorite, isPinned, createdAt, updatedAt, *tags',
      versions: 'id, artifactId, versionNumber, createdAt, sourceFingerprint',
      collections: 'id, name, createdAt, updatedAt',
      tags: 'id, &name, createdAt',
      settings: 'id',
      backups: 'id, format, createdAt',
      trash: 'id, deletedAt',
      artifactAssets: 'id, artifactId, createdAt',
      activities: 'id, type, artifactId, createdAt',
      smartRules: 'id, name, createdAt',
      sessionDrafts: 'id, artifactId, updatedAt',
    });

    // v2: pre-restore recovery snapshots (safe replace + undo history).
    this.version(2).stores({
      recoverySnapshots: 'id, createdAt',
    });

    // v3: Gift & Surprise Studio projects. A new table only — existing artifact,
    // version, collection and backup data is left exactly as it was.
    this.version(3).stores({
      giftProjects: 'id, title, templateId, updatedAt, isFavorite, collection, *tags',
    });

    // v4: gift collections, export history, preview timestamps and explicit
    // record schema versioning. Purely additive: the upgrade backfills missing
    // fields in place and never deletes or rewrites user content.
    this.version(4)
      .stores({
        giftProjects:
          'id, title, templateId, updatedAt, isFavorite, collection, collectionId, *tags',
        giftCollections: 'id, name, createdAt, updatedAt',
      })
      .upgrade(async (tx) => {
        const table = tx.table('giftProjects');
        // Backfill only — never drops or rewrites stored gift content.
        await table.toCollection().modify((record: Partial<GiftProject>) => {
          backfillGiftProjectRecord(record as Record<string, unknown>);
        });
      });

    // v7: cross-artifact changelog. Additive table; no existing row is touched.
    this.version(7).stores({
      changelog: 'id, artifactId, versionId, createdAt, kind',
    });

    // v8: per-artifact app launch branding. Additive backfill only.
    this.version(8).upgrade(async (tx) => {
      await tx.table('artifacts').toCollection().modify((record: Record<string, unknown>) => {
        if (!('splashScreen' in record)) record.splashScreen = null;
      });
    });

    // v6: safety checkpoints for Smart Update. Additive table only; every
    // existing artifact, version, collection, gift project and backup stays.
    this.version(6).stores({
      checkpoints: 'id, artifactId, createdAt, status',
    });

    // v5: cached artifact thumbnails. Additive table only; artifacts, versions,
    // collections, gift projects and backups are untouched.
    this.version(5).stores({
      thumbnails: 'artifactId, updatedAt',
    });

    // v9: optional anonymous platform device credential; additive only.
    this.version(9).stores({
      deviceCredentials: 'id, deviceId, createdAt',
    });
  }
}

let dbInstance: ArtifexDatabase | null = null;

export function getDb(): ArtifexDatabase {
  if (!dbInstance) {
    dbInstance = new ArtifexDatabase();
  }
  return dbInstance;
}

export const db = typeof window !== 'undefined' ? getDb() : (null as unknown as ArtifexDatabase);
