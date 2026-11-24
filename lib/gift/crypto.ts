import type { GiftEnvelopePayload, GiftPayload } from '@/types/gift';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  compressString,
  decompressString,
  PAYLOAD_SCHEMA_VERSION,
  supportsCompression,
  validatePayload,
} from '@/lib/gift/payload';

/**
 * Real payload encryption for private gifts.
 *
 * PBKDF2-SHA256 (210k iterations) derives an AES-GCM-256 key from the
 * passphrase; a fresh random salt and IV are generated for every export. The
 * passphrase is never stored and never placed in the share URL — the recipient
 * types it, and decryption happens locally.
 *
 * This protects the payload itself. It cannot stop a recipient from copying
 * content after they unlock it, and it is not a substitute for HTTPS.
 *
 * Phase 3 compresses the plaintext before encrypting it (deflate-raw), so an
 * encrypted link carries roughly the same data as an unencrypted one. The
 * envelope records that with `z`, and links created before Phase 3 still open
 * because the flag is optional.
 */

export const PBKDF2_ITERATIONS = 210_000;
export const MIN_PASSPHRASE_LENGTH = 8;
const ENCODING_ENCRYPTED = 'e';

function getCrypto(): Crypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto is unavailable in this browser.');
  }
  return crypto;
}

export function isCryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle && typeof crypto.subtle.importKey === 'function';
}

function toBase64(bytes: Uint8Array): string {
  return bytesToBase64Url(bytes);
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  const material = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      // Copy into a plain ArrayBuffer for the Web Crypto BufferSource types.
      salt: new Uint8Array(salt) as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface EncryptResult {
  envelope: GiftEnvelopePayload;
  token: string;
  characters: number;
}

export async function encryptGiftPayload(
  payload: GiftPayload,
  passphrase: string
): Promise<EncryptResult> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  const cryptoApi = getCrypto();
  const salt = cryptoApi.getRandomValues(new Uint8Array(16));
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);

  const json = JSON.stringify(payload);
  let plaintext: Uint8Array = new TextEncoder().encode(json);
  let compressed = false;
  if (supportsCompression()) {
    try {
      plaintext = await compressString(json);
      compressed = true;
    } catch {
      // Compression is an optimisation: fall back to raw UTF-8 bytes.
      plaintext = new TextEncoder().encode(json);
      compressed = false;
    }
  }

  const cipher = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    plaintext as unknown as BufferSource
  );

  const envelope: GiftEnvelopePayload = {
    v: PAYLOAD_SCHEMA_VERSION,
    alg: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(cipher)),
    ...(compressed ? { z: true } : {}),
  };

  const token = `${PAYLOAD_SCHEMA_VERSION}.${ENCODING_ENCRYPTED}.${toBase64(
    new TextEncoder().encode(JSON.stringify(envelope))
  )}`;

  return { envelope, token, characters: token.length };
}

export function isEncryptedToken(token: string): boolean {
  const parts = token.split('.');
  return parts.length === 3 && parts[1] === ENCODING_ENCRYPTED;
}

export function parseEncryptedEnvelope(token: string): GiftEnvelopePayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[1] !== ENCODING_ENCRYPTED) return null;
    const json = new TextDecoder().decode(base64UrlToBytes(parts[2]));
    const parsed = JSON.parse(json) as Partial<GiftEnvelopePayload>;
    if (
      parsed.alg !== 'AES-GCM' ||
      parsed.kdf !== 'PBKDF2-SHA256' ||
      typeof parsed.iter !== 'number' ||
      typeof parsed.salt !== 'string' ||
      typeof parsed.iv !== 'string' ||
      typeof parsed.ct !== 'string'
    ) {
      return null;
    }
    const envelope: GiftEnvelopePayload = {
      v: PAYLOAD_SCHEMA_VERSION,
      alg: 'AES-GCM',
      kdf: 'PBKDF2-SHA256',
      iter: Math.min(1_000_000, Math.max(10_000, Math.round(parsed.iter))),
      salt: parsed.salt,
      iv: parsed.iv,
      ct: parsed.ct,
      ...(parsed.z === true ? { z: true } : {}),
    };
    // Structural check before any key derivation: a wrong salt/IV length or a
    // ciphertext shorter than the GCM tag cannot be a valid envelope, so the
    // receiver reports "damaged" instead of blaming the passphrase.
    const salt = base64UrlToBytes(envelope.salt);
    const iv = base64UrlToBytes(envelope.iv);
    const ct = base64UrlToBytes(envelope.ct);
    if (salt.byteLength !== 16 || iv.byteLength !== 12 || ct.byteLength < 17) return null;
    return envelope;
  } catch {
    return null;
  }
}

export type DecryptResult =
  | { ok: true; payload: GiftPayload }
  | { ok: false; code: 'wrong-passphrase' | 'malformed' | 'unsupported-browser'; message: string };

export async function decryptGiftPayload(
  token: string,
  passphrase: string
): Promise<DecryptResult> {
  if (!isCryptoAvailable()) {
    return {
      ok: false,
      code: 'unsupported-browser',
      message: 'This browser does not support the encryption used by this gift.',
    };
  }
  const envelope = parseEncryptedEnvelope(token);
  if (!envelope) {
    return { ok: false, code: 'malformed', message: 'This encrypted gift is damaged or incomplete.' };
  }

  try {
    const key = await deriveKey(passphrase, base64UrlToBytes(envelope.salt), envelope.iter);
    const plaintext = await getCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64UrlToBytes(envelope.iv) as unknown as BufferSource,
      },
      key,
      base64UrlToBytes(envelope.ct) as unknown as BufferSource
    );
    const bytes = new Uint8Array(plaintext);
    const json = envelope.z ? await decompressString(bytes) : new TextDecoder().decode(bytes);
    const payload = validatePayload(JSON.parse(json));
    if (!payload) {
      return {
        ok: false,
        code: 'malformed',
        message: 'The gift decrypted but its contents could not be validated.',
      };
    }
    return { ok: true, payload };
  } catch {
    // AES-GCM authentication failure is indistinguishable from a bad key by design.
    return {
      ok: false,
      code: 'wrong-passphrase',
      message: 'That passphrase did not unlock this gift. Check it and try again.',
    };
  }
}

/** Strength hint used by the personalizer (not a security guarantee). */
export function passphraseStrength(passphrase: string): {
  score: 0 | 1 | 2 | 3;
  label: string;
} {
  if (!passphrase) return { score: 0, label: 'Empty' };
  let score = 0;
  if (passphrase.length >= MIN_PASSPHRASE_LENGTH) score += 1;
  if (passphrase.length >= 14) score += 1;
  if (/[^a-zA-Z0-9]/.test(passphrase) || /\d/.test(passphrase)) score += 1;
  const clamped = Math.min(3, score) as 0 | 1 | 2 | 3;
  return {
    score: clamped,
    label: ['Too short', 'Weak', 'Good', 'Strong'][clamped],
  };
}
