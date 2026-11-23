import Dexie, { type Table } from 'dexie';
import type {
  Artifact,
  ArtifactAsset,
  ArtifactVersion,
  ActivityEvent,
  BackupRecord,
  Collection,
  RecoverySnapshot,
  SessionDraft,
  SmartCollectionRule,
  TagRecord,
  TrashItem,
  WorkspaceSettings,
} from '@/types';
import type { GiftProject } from '@/types/gift';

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
