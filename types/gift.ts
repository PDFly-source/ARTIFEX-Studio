/**
 * Gift & Surprise Studio — data model.
 *
 * Everything here is browser-local. There is no backend, no account and no
 * remote storage: a Gift Project is a record in IndexedDB and a shared gift is
 * a self-contained payload carried in the URL fragment or an exported file.
 */

/** Bumped whenever the stored Gift Project shape changes. */
export const GIFT_SCHEMA_VERSION = 2;

export type GiftTemplateId =
  | 'proposal'
  | 'anniversary'
  | 'birthday'
  | 'envelopes'
  | 'mixtape'
  | 'apology';

export type GiftThemeId =
  | 'romantic-rose'
  | 'midnight-love'
  | 'luxury-gold'
  | 'birthday-celebration'
  | 'minimal-elegance'
  | 'aurora-dream'
  | 'vintage-memories'
  | 'custom';

export type GiftExpiryOption = 'never' | '24h' | '3d' | '7d' | 'custom';

export type GiftMediaKind = 'photo' | 'audio';

export interface GiftMedia {
  id: string;
  kind: GiftMediaKind;
  name: string;
  mimeType: string;
  /** Self-contained data URL. Media is never uploaded anywhere. */
  dataUrl: string;
  byteSize: number;
  width?: number;
  height?: number;
  durationMs?: number;
  createdAt: number;
}

export interface GiftEnvelope {
  id: string;
  title: string;
  body: string;
  photoDataUrl: string | null;
  audioDataUrl: string | null;
  /** ISO date (yyyy-mm-dd). When set, the envelope stays sealed until then. */
  availableFrom: string | null;
}

export interface GiftSong {
  id: string;
  title: string;
  artist: string;
  note: string;
  audioDataUrl: string | null;
  photoDataUrl: string | null;
}

export interface GiftClue {
  id: string;
  clue: string;
  reveal: string;
}

export interface GiftPrivacy {
  /** Enables real payload encryption (PBKDF2 + AES-GCM), not a visual gate. */
  passcodeEnabled: boolean;
  oneView: boolean;
  /** Seconds the gift stays readable in one-view mode. null = no countdown. */
  oneViewSeconds: number | null;
  expiry: GiftExpiryOption;
  /** ISO datetime for the `custom` expiry option. */
  customExpiry: string | null;
}

/** Optional closing voucher / final surprise. Never a payment instrument. */
export interface GiftVoucher {
  enabled: boolean;
  title: string;
  code: string;
  note: string;
}

export interface GiftBranding {
  watermark: boolean;
  creatorName: string;
  logoDataUrl: string | null;
  footer: string;
}

export interface GiftOptions {
  holdToUnlock: boolean;
  scratchCard: boolean;
  treasureHunt: boolean;
}

export interface GiftCustomTheme {
  background: string;
  surface: string;
  primary: string;
  secondary: string;
  text: string;
}

export type GiftExportKind = 'html' | 'zip' | 'bundle' | 'link';

/** One row per export action, so the studio can show real export history. */
export interface GiftExportRecord {
  id: string;
  kind: GiftExportKind;
  at: number;
  filename: string;
  byteSize: number | null;
}

/** A named group of gift projects, stored beside them in IndexedDB. */
export interface GiftCollection {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface GiftProject {
  id: string;
  title: string;
  templateId: GiftTemplateId;
  themeId: GiftThemeId;
  customTheme: GiftCustomTheme | null;
  recipientName: string;
  senderName: string;
  /** ISO date used by the anniversary counter and countdowns. */
  specialDate: string;
  customTitle: string;
  loveNote: string;
  secretMessage: string;
  photos: GiftMedia[];
  voiceNote: GiftMedia | null;
  envelopes: GiftEnvelope[];
  songs: GiftSong[];
  clues: GiftClue[];
  privacy: GiftPrivacy;
  voucher: GiftVoucher;
  branding: GiftBranding;
  options: GiftOptions;
  tags: string[];
  /** Human-readable collection name, kept for search and share payloads. */
  collection: string;
  /** Id of the owning GiftCollection record. Empty string = unfiled. */
  collectionId: string;
  isFavorite: boolean;
  createdAt: number;
  updatedAt: number;
  lastSharedAt: number | null;
  sharedCount: number;
  /** Local export history — never uploaded anywhere. */
  exportHistory: GiftExportRecord[];
  /** Last time the gift was opened in the local preview. */
  lastPreviewedAt: number | null;
  /** Shape version of this record, for safe forward migrations. */
  schemaVersion: number;
}

/** Device-local record of a one-view gift having been opened. */
export interface GiftViewRecord {
  id: string;
  firstViewedAt: number;
  lastViewedAt: number;
  viewCount: number;
  /** Timestamp after which the local one-view countdown has elapsed. */
  sealedUntil: number | null;
}

export type GiftExportFormat = 'html' | 'zip';

export type GiftErrorCode =
  | 'missing-payload'
  | 'malformed'
  | 'unsupported-version'
  | 'too-large'
  | 'passphrase-required'
  | 'wrong-passphrase'
  | 'expired'
  | 'sealed'
  | 'unsupported-browser';

export interface GiftLoadError {
  code: GiftErrorCode;
  message: string;
  detail?: string;
}

/** Compact payload written into the share URL fragment. */
export interface GiftPayload {
  /** Schema version — required for forward compatibility. */
  v: 2;
  id: string;
  createdAt: number;
  expiresAt: number | null;
  oneView: boolean;
  oneViewSeconds: number | null;
  project: GiftProject;
}

export interface GiftEnvelopePayload {
  alg: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  ct: string;
  /**
   * Present and true when the plaintext was deflate-compressed before it was
   * encrypted. Older links omit it and decrypt as plain JSON.
   */
  z?: boolean;
  v: 2;
}
