import { GIFT_SCHEMA_VERSION } from '@/types/gift';
import type {
  GiftEnvelope,
  GiftMedia,
  GiftPayload,
  GiftProject,
  GiftSong,
  GiftThemeId,
  GiftTemplateId,
} from '@/types/gift';

/**
 * URL payload architecture.
 *
 * The gift lives in the URL *fragment* (`#gift=...`), which browsers never send
 * to the static host. The JSON payload is deflate-compressed when the browser
 * supports `CompressionStream`, then Base64URL encoded. A payload that exceeds
 * the configured limit is refused with a clear message — media is never
 * silently dropped.
 */

export const PAYLOAD_SCHEMA_VERSION = 2;
export const DEFAULT_PAYLOAD_LIMIT = 12000;
export const MAX_DECODED_BYTES = 6 * 1024 * 1024;
export const FRAGMENT_PREFIX = 'gift=';

const ENCODING_COMPRESSED = 'z';
const ENCODING_RAW = 'r';

export interface PayloadEncodeResult {
  /** Fragment body, e.g. `2.z.eJx...` — append after `#gift=`. */
  token: string;
  /** Full URL including the fragment. */
  url: string;
  characters: number;
  compressed: boolean;
  withinLimit: boolean;
  limit: number;
}

export interface PayloadDecodeSuccess {
  ok: true;
  payload: GiftPayload;
  compressed: boolean;
}

export interface PayloadDecodeFailure {
  ok: false;
  code: 'missing-payload' | 'malformed' | 'unsupported-version' | 'too-large';
  message: string;
}

export type PayloadDecodeResult = PayloadDecodeSuccess | PayloadDecodeFailure;

/* ------------------------------------------------------------------ base64 */

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/* --------------------------------------------------------------- compress */

export function supportsCompression(): boolean {
  return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
}

async function streamThrough(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // Copy into a fresh buffer so the writer always receives a plain ArrayBuffer view.
  writer.write(new Uint8Array(bytes));
  writer.close().catch(() => undefined);
  const response = new Response(stream.readable);
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

export async function compressString(value: string): Promise<Uint8Array> {
  const input = new TextEncoder().encode(value);
  if (!supportsCompression()) return input;
  return streamThrough(input, new CompressionStream('deflate-raw'));
}

export async function decompressString(bytes: Uint8Array): Promise<string> {
  if (!supportsCompression()) {
    throw new Error('This browser cannot decompress the gift payload.');
  }
  const output = await streamThrough(bytes, new DecompressionStream('deflate-raw'));
  return new TextDecoder().decode(output);
}

/* ----------------------------------------------------------------- payload */

/** Build the compact payload that gets shared. */
export function createGiftPayload(project: GiftProject, now = Date.now()): GiftPayload {
  return {
    v: PAYLOAD_SCHEMA_VERSION,
    id: project.id,
    createdAt: now,
    expiresAt: computeExpiresAt(project.privacy.expiry, project.privacy.customExpiry, now),
    oneView: project.privacy.oneView,
    oneViewSeconds: project.privacy.oneViewSeconds,
    project,
  };
}

export function computeExpiresAt(
  expiry: GiftProject['privacy']['expiry'],
  customExpiry: string | null,
  now = Date.now()
): number | null {
  switch (expiry) {
    case '24h':
      return now + 24 * 60 * 60 * 1000;
    case '3d':
      return now + 3 * 24 * 60 * 60 * 1000;
    case '7d':
      return now + 7 * 24 * 60 * 60 * 1000;
    case 'custom': {
      if (!customExpiry) return null;
      const parsed = new Date(customExpiry).getTime();
      return Number.isNaN(parsed) ? null : parsed;
    }
    default:
      return null;
  }
}

export function isExpired(expiresAt: number | null, now = Date.now()): boolean {
  return typeof expiresAt === 'number' && now > expiresAt;
}

export async function encodeGiftPayload(
  payload: GiftPayload,
  options: { baseUrl?: string; limit?: number } = {}
): Promise<PayloadEncodeResult> {
  const json = JSON.stringify(payload);
  const limit = options.limit ?? DEFAULT_PAYLOAD_LIMIT;
  let token = '';
  let compressed = false;

  if (supportsCompression()) {
    try {
      const packed = await compressString(json);
      token = `${PAYLOAD_SCHEMA_VERSION}.${ENCODING_COMPRESSED}.${bytesToBase64Url(packed)}`;
      compressed = true;
    } catch {
      token = '';
    }
  }

  if (!token) {
    token = `${PAYLOAD_SCHEMA_VERSION}.${ENCODING_RAW}.${bytesToBase64Url(
      new TextEncoder().encode(json)
    )}`;
  }

  const base = options.baseUrl ?? getShareBaseUrl();
  const url = `${base}#${FRAGMENT_PREFIX}${token}`;

  return {
    token,
    url,
    characters: url.length,
    compressed,
    withinLimit: token.length <= limit,
    limit,
  };
}

/** Current page URL without any fragment or query string. */
export function getShareBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const { origin, pathname } = window.location;
  return `${origin}${pathname}`;
}

/** Read a gift token from a full URL or bare fragment string. */
export function extractGiftToken(hashOrUrl: string): string | null {
  if (!hashOrUrl) return null;
  const hashIndex = hashOrUrl.indexOf('#');
  const fragment = hashIndex >= 0 ? hashOrUrl.slice(hashIndex + 1) : hashOrUrl;
  if (!fragment.startsWith(FRAGMENT_PREFIX)) return null;
  const token = fragment.slice(FRAGMENT_PREFIX.length).trim();
  return token.length > 0 ? token : null;
}

export async function decodeGiftPayload(
  token: string,
  options: { limit?: number } = {}
): Promise<PayloadDecodeResult> {
  const limit = options.limit ?? DEFAULT_PAYLOAD_LIMIT;
  if (!token) {
    return { ok: false, code: 'missing-payload', message: 'This link does not contain a gift.' };
  }
  if (token.length > limit * 4) {
    return {
      ok: false,
      code: 'too-large',
      message: 'This gift link is larger than this app supports.',
    };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return {
      ok: false,
      code: 'malformed',
      message: 'This gift link is incomplete or damaged.',
    };
  }

  const [versionPart, encoding, body] = parts;
  const version = Number(versionPart);
  if (!Number.isFinite(version)) {
    return { ok: false, code: 'malformed', message: 'This gift link is not valid.' };
  }
  if (version !== PAYLOAD_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'unsupported-version',
      message: `This gift was created with a different version (v${version}) and cannot be opened here.`,
    };
  }

  let json: string;
  try {
    const bytes = base64UrlToBytes(body);
    if (bytes.byteLength > MAX_DECODED_BYTES) {
      return {
        ok: false,
        code: 'too-large',
        message: 'This gift is too large to open in the browser.',
      };
    }
    json = encoding === ENCODING_COMPRESSED ? await decompressString(bytes) : new TextDecoder().decode(bytes);
  } catch {
    return {
      ok: false,
      code: 'malformed',
      message: 'This gift link could not be decoded. It may have been shortened or edited.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, code: 'malformed', message: 'This gift payload is not valid JSON.' };
  }

  const payload = validatePayload(parsed);
  if (!payload) {
    return {
      ok: false,
      code: 'malformed',
      message: 'This gift payload is missing required fields.',
    };
  }

  return { ok: true, payload, compressed: encoding === ENCODING_COMPRESSED };
}

/* -------------------------------------------------------------- validation */

const TEMPLATE_IDS: GiftTemplateId[] = [
  'proposal',
  'anniversary',
  'birthday',
  'envelopes',
  'mixtape',
  'apology',
];

const THEME_IDS: GiftThemeId[] = [
  'romantic-rose',
  'midnight-love',
  'luxury-gold',
  'birthday-celebration',
  'minimal-elegance',
  'aurora-dream',
  'vintage-memories',
  'custom',
];

function str(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function bool(value: unknown): boolean {
  return value === true;
}

function dataUrlOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('data:') ? value : null;
}

function mediaList(value: unknown): GiftMedia[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 6).flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const item = raw as Record<string, unknown>;
    const dataUrl = dataUrlOrNull(item.dataUrl);
    if (!dataUrl) return [];
    const kind = item.kind === 'audio' ? 'audio' : 'photo';
    return [
      {
        id: str(item.id, 64) || `media-${Math.random().toString(36).slice(2, 10)}`,
        kind: kind as GiftMedia['kind'],
        name: str(item.name, 200),
        mimeType: str(item.mimeType, 100),
        dataUrl,
        byteSize: num(item.byteSize),
        width: typeof item.width === 'number' ? item.width : undefined,
        height: typeof item.height === 'number' ? item.height : undefined,
        durationMs: typeof item.durationMs === 'number' ? item.durationMs : undefined,
        createdAt: num(item.createdAt, Date.now()),
      },
    ];
  });
}

function envelopeList(value: unknown): GiftEnvelope[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 8).map((raw, index) => {
    const item = (raw ?? {}) as Record<string, unknown>;
    return {
      id: str(item.id, 64) || `env-${index}`,
      title: str(item.title, 120),
      body: str(item.body, 2000),
      photoDataUrl: dataUrlOrNull(item.photoDataUrl),
      audioDataUrl: dataUrlOrNull(item.audioDataUrl),
      availableFrom: typeof item.availableFrom === 'string' ? str(item.availableFrom, 40) : null,
    };
  });
}

function songList(value: unknown): GiftSong[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).map((raw, index) => {
    const item = (raw ?? {}) as Record<string, unknown>;
    return {
      id: str(item.id, 64) || `song-${index}`,
      title: str(item.title, 160),
      artist: str(item.artist, 160),
      note: str(item.note, 600),
      audioDataUrl: dataUrlOrNull(item.audioDataUrl),
      photoDataUrl: dataUrlOrNull(item.photoDataUrl),
    };
  });
}

/**
 * Validate and normalise an untrusted project object.
 * Unknown fields are dropped and every string is clamped, so a hand-edited
 * payload cannot inject markup or blow up rendering.
 */
export function validatePayload(raw: unknown): GiftPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const payload = raw as Record<string, unknown>;
  if (num(payload.v) !== PAYLOAD_SCHEMA_VERSION) return null;

  const projectRaw = payload.project;
  if (!projectRaw || typeof projectRaw !== 'object') return null;
  const p = projectRaw as Record<string, unknown>;

  const templateId = TEMPLATE_IDS.includes(p.templateId as GiftTemplateId)
    ? (p.templateId as GiftTemplateId)
    : 'proposal';
  const themeId = THEME_IDS.includes(p.themeId as GiftThemeId)
    ? (p.themeId as GiftThemeId)
    : 'romantic-rose';

  const privacyRaw = (p.privacy ?? {}) as Record<string, unknown>;
  const brandingRaw = (p.branding ?? {}) as Record<string, unknown>;
  const optionsRaw = (p.options ?? {}) as Record<string, unknown>;
  const voucherRaw = (p.voucher ?? {}) as Record<string, unknown>;

  const project: GiftProject = {
    id: str(p.id, 64) || `gift-${Math.random().toString(36).slice(2, 10)}`,
    title: str(p.title, 160) || 'A Special Gift',
    templateId,
    themeId,
    customTheme:
      p.customTheme && typeof p.customTheme === 'object'
        ? {
            background: str((p.customTheme as Record<string, unknown>).background, 32),
            surface: str((p.customTheme as Record<string, unknown>).surface, 32),
            primary: str((p.customTheme as Record<string, unknown>).primary, 32),
            secondary: str((p.customTheme as Record<string, unknown>).secondary, 32),
            text: str((p.customTheme as Record<string, unknown>).text, 32),
          }
        : null,
    recipientName: str(p.recipientName, 80),
    senderName: str(p.senderName, 80),
    specialDate: str(p.specialDate, 40),
    customTitle: str(p.customTitle, 160),
    loveNote: str(p.loveNote, 4000),
    secretMessage: str(p.secretMessage, 4000),
    photos: mediaList(p.photos),
    voiceNote: (() => {
      const list = mediaList(p.voiceNote ? [p.voiceNote] : []);
      return list[0] ?? null;
    })(),
    envelopes: envelopeList(p.envelopes),
    songs: songList(p.songs),
    clues: Array.isArray(p.clues)
      ? p.clues.slice(0, 3).map((raw, index) => {
          const item = (raw ?? {}) as Record<string, unknown>;
          return {
            id: str(item.id, 64) || `clue-${index}`,
            clue: str(item.clue, 300),
            reveal: str(item.reveal, 600),
          };
        })
      : [],
    privacy: {
      passcodeEnabled: bool(privacyRaw.passcodeEnabled),
      oneView: bool(privacyRaw.oneView),
      oneViewSeconds:
        typeof privacyRaw.oneViewSeconds === 'number' && privacyRaw.oneViewSeconds > 0
          ? Math.min(3600, Math.round(privacyRaw.oneViewSeconds))
          : null,
      expiry: (['never', '24h', '3d', '7d', 'custom'] as const).includes(
        privacyRaw.expiry as GiftProject['privacy']['expiry']
      )
        ? (privacyRaw.expiry as GiftProject['privacy']['expiry'])
        : 'never',
      customExpiry:
        typeof privacyRaw.customExpiry === 'string' ? str(privacyRaw.customExpiry, 40) : null,
    },
    branding: {
      watermark: brandingRaw.watermark !== false,
      creatorName: str(brandingRaw.creatorName, 120),
      logoDataUrl: dataUrlOrNull(brandingRaw.logoDataUrl),
      footer: str(brandingRaw.footer, 240),
    },
    voucher: {
      enabled: bool(voucherRaw.enabled),
      title: str(voucherRaw.title, 120),
      code: str(voucherRaw.code, 40),
      note: str(voucherRaw.note, 200),
    },
    options: {
      holdToUnlock: bool(optionsRaw.holdToUnlock),
      scratchCard: bool(optionsRaw.scratchCard),
      treasureHunt: bool(optionsRaw.treasureHunt),
    },
    tags: Array.isArray(p.tags) ? p.tags.slice(0, 12).map((t) => str(t, 40)) : [],
    collection: str(p.collection, 60),
    collectionId: str(p.collectionId, 64),
    isFavorite: bool(p.isFavorite),
    createdAt: num(p.createdAt, Date.now()),
    updatedAt: num(p.updatedAt, Date.now()),
    lastSharedAt: typeof p.lastSharedAt === 'number' ? p.lastSharedAt : null,
    sharedCount: num(p.sharedCount),
    // Export and preview history is device-local bookkeeping and never travels
    // inside a shared gift payload.
    exportHistory: [],
    lastPreviewedAt: null,
    schemaVersion: GIFT_SCHEMA_VERSION,
  };

  return {
    v: PAYLOAD_SCHEMA_VERSION,
    id: str(payload.id, 64) || project.id,
    createdAt: num(payload.createdAt, Date.now()),
    expiresAt: typeof payload.expiresAt === 'number' ? payload.expiresAt : null,
    oneView: bool(payload.oneView),
    oneViewSeconds:
      typeof payload.oneViewSeconds === 'number' ? payload.oneViewSeconds : null,
    project,
  };
}
