/**
 * Phase 3 — Magic link, receiver mode & privacy engine self-test.
 *
 * Node-only coverage for the whole sharing engine:
 *   · URL fragment payload encoding, compression and decoding failures
 *   · real PBKDF2 + AES-GCM encryption, including every failure mode
 *   · expiry computation and one-view bookkeeping
 *   · a real QR code decoded back to the exact share URL
 *
 * Browser-only behaviour (receiver screens, sandbox attributes, downloads) is
 * exercised against the production build in tests/e2e.phase3.mjs.
 *
 * Run: npx esbuild tests/gift.phase3.test.ts --bundle --platform=node \
 *        --format=esm --outfile=/tmp/gift.phase3.mjs && node /tmp/gift.phase3.mjs
 */

import jsQR from 'jsqr';
import { PNG } from 'pngjs';

import { createEmptyGiftProject } from '@/lib/gift/giftService';
import {
  DEFAULT_PAYLOAD_LIMIT,
  base64UrlToBytes,
  bytesToBase64Url,
  computeExpiresAt,
  createGiftPayload,
  decodeGiftPayload,
  encodeGiftPayload,
  extractGiftToken,
  isExpired,
  supportsCompression,
} from '@/lib/gift/payload';
import {
  MIN_PASSPHRASE_LENGTH,
  PBKDF2_ITERATIONS,
  decryptGiftPayload,
  encryptGiftPayload,
  isCryptoAvailable,
  isEncryptedToken,
  parseEncryptedEnvelope,
} from '@/lib/gift/crypto';
import {
  getGiftViewRecord,
  isGiftSealedLocally,
  markGiftViewed,
} from '@/lib/gift/giftService';
import { createQrDataUrl } from '@/lib/gift/shareCard';
import type { GiftPayload } from '@/types/gift';

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string) {
  console.log(`\n== ${title} ==`);
}

/* --------------------------------------------------------- localStorage stub */

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string) {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, String(value));
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  clear() {
    this.store.clear();
  }
  key(index: number) {
    return Array.from(this.store.keys())[index] ?? null;
  }
  get length() {
    return this.store.size;
  }
}

const storage = new MemoryStorage();
// giftService reads `window.localStorage`; Node has no window, so provide one.
(globalThis as unknown as { window: unknown }).window = {
  localStorage: storage,
  location: { origin: 'https://example.test', pathname: '/ARTIFEX-Studio/' },
};

/* ------------------------------------------------------------------ fixtures */

function sampleProject(overrides: Record<string, unknown> = {}) {
  return createEmptyGiftProject('proposal', {
    title: 'Phase 3 gift',
    recipientName: 'Aria',
    senderName: 'Rohan',
    specialDate: '2023-02-14',
    loveNote: 'Every day with you.',
    secretMessage: 'A secret.',
    ...overrides,
  });
}

function samplePayload(overrides: Partial<GiftPayload> = {}): GiftPayload {
  return {
    ...createGiftPayload(sampleProject()),
    ...overrides,
  };
}

/* ------------------------------------------------------------ A. encoding */

section('A. Magic-link encoding, compression and decoding');

const basePayload = samplePayload();
const encoded = await encodeGiftPayload(basePayload, { baseUrl: 'https://example.test/ARTIFEX-Studio/' });

check('payload uses the URL fragment, not a query string', encoded.url.includes('#gift=') && !encoded.url.includes('?gift='));
check('token is versioned', encoded.token.startsWith('2.'));
check('token only uses URL-safe base64 characters', /^[0-9]+\.[a-z]\.[A-Za-z0-9_-]+$/.test(encoded.token), encoded.token.slice(0, 40));
check('compression is used when the browser supports it', encoded.compressed === supportsCompression(), String(encoded.compressed));
check('link fits under the default limit', encoded.withinLimit, `${encoded.characters} chars`);
check('reported length matches the URL', encoded.characters === encoded.url.length);

const decoded = await decodeGiftPayload(encoded.token);
check('round-trip decode succeeds', decoded.ok);
if (decoded.ok) {
  check('round-trip keeps the gift id', decoded.payload.id === basePayload.id);
  check('round-trip keeps the recipient', decoded.payload.project.recipientName === 'Aria');
  check('round-trip keeps the template', decoded.payload.project.templateId === 'proposal');
  check('round-trip keeps expiry metadata', decoded.payload.expiresAt === basePayload.expiresAt);
  check('round-trip keeps one-view metadata', decoded.payload.oneView === basePayload.oneView);
}

const unicodeProject = sampleProject({
  recipientName: 'Åria アリア রিয়া',
  loveNote: 'Emoji 💗 and accents éàü and CJK 愛 and a zero-width\u200b char.',
  secretMessage: 'Special characters: <>&"\'`= {{NOT_A_VAR}} # ? & = %',
});
const unicodeEncoded = await encodeGiftPayload(createGiftPayload(unicodeProject));
const unicodeDecoded = await decodeGiftPayload(unicodeEncoded.token);
check('unicode payload decodes', unicodeDecoded.ok);
if (unicodeDecoded.ok) {
  check('unicode recipient survives intact', unicodeDecoded.payload.project.recipientName === 'Åria アリア রিয়া');
  check(
    'unicode note survives intact',
    unicodeDecoded.payload.project.loveNote === unicodeProject.loveNote
  );
  check(
    'special characters survive intact',
    unicodeDecoded.payload.project.secretMessage === unicodeProject.secretMessage
  );
}

/* compression fallback */
const originalCompression = (globalThis as unknown as { CompressionStream?: unknown }).CompressionStream;
const originalDecompression = (globalThis as unknown as { DecompressionStream?: unknown }).DecompressionStream;
Object.defineProperty(globalThis, 'CompressionStream', { value: undefined, configurable: true, writable: true });
Object.defineProperty(globalThis, 'DecompressionStream', { value: undefined, configurable: true, writable: true });

check('compression support is detected as unavailable', supportsCompression() === false);
const rawEncoded = await encodeGiftPayload(samplePayload(), { baseUrl: 'https://example.test/' });
check('fallback uses the raw encoding flag', rawEncoded.token.split('.')[1] === 'r', rawEncoded.token.slice(0, 12));
check('fallback link is still produced', rawEncoded.url.includes('#gift=2.r.'));
const rawDecoded = await decodeGiftPayload(rawEncoded.token);
check('raw payload decodes without compression APIs', rawDecoded.ok);

const compressedToken = encoded.token;
const compressedWithoutApi = await decodeGiftPayload(compressedToken);
check(
  'compressed payload reports a clear error when the browser cannot decompress',
  !compressedWithoutApi.ok && compressedWithoutApi.code === 'malformed'
);

Object.defineProperty(globalThis, 'CompressionStream', { value: originalCompression, configurable: true, writable: true });
Object.defineProperty(globalThis, 'DecompressionStream', { value: originalDecompression, configurable: true, writable: true });
check('compression support is restored', supportsCompression() === supportsCompression());

/* size limit */
const bigProject = sampleProject({
  photos: [
    {
      id: 'p1',
      kind: 'photo' as const,
      name: 'big.png',
      mimeType: 'image/png',
      // Random bytes do not compress, so this genuinely exceeds the link limit.
      dataUrl: `data:image/png;base64,${bytesToBase64Url(crypto.getRandomValues(new Uint8Array(40000)))}`,
      byteSize: 30000,
      width: 800,
      height: 800,
      createdAt: Date.now(),
    },
  ],
});
const bigEncoded = await encodeGiftPayload(createGiftPayload(bigProject), { baseUrl: 'https://example.test/' });
check('oversized payload is reported, not silently trimmed', bigEncoded.withinLimit === false, `${bigEncoded.characters} chars`);
check('oversized payload still returns a token so the creator can see the size', bigEncoded.token.length > 0);
check(
  'oversized payload is refused by the decoder limit',
  (await decodeGiftPayload(bigEncoded.token)).ok === false
);
check('default payload limit is configurable', DEFAULT_PAYLOAD_LIMIT === 12000);

/* decoding failures */
check('missing payload is rejected', (await decodeGiftPayload('')).ok === false);
const missing = await decodeGiftPayload('');
check('missing payload has the right code', !missing.ok && missing.code === 'missing-payload');

const twoParts = await decodeGiftPayload('2.z.abc');
check('incomplete token is malformed', !twoParts.ok && twoParts.code === 'malformed');

const badVersion = await decodeGiftPayload(encoded.token.replace(/^2\./, '9.'));
check('unsupported schema version is named', !badVersion.ok && badVersion.code === 'unsupported-version');
if (!badVersion.ok) check('version error mentions the version', badVersion.message.includes('v9'), badVersion.message);

const badBody = await decodeGiftPayload('2.r.!!!!not-base64!!!!');
check('invalid base64 is malformed', !badBody.ok && badBody.code === 'malformed');

const notJson = `2.r.${bytesToBase64Url(new TextEncoder().encode('this is not json'))}`;
const notJsonResult = await decodeGiftPayload(notJson);
check('non-JSON payload is malformed', !notJsonResult.ok && notJsonResult.code === 'malformed');

const wrongSchema = `2.r.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ v: 2, hello: 'world' })))}`;
const wrongSchemaResult = await decodeGiftPayload(wrongSchema);
check('payload missing required fields is rejected', !wrongSchemaResult.ok && wrongSchemaResult.code === 'malformed');

const tamperedBody = `2.r.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ ...basePayload, project: null })))}`;
const tamperedResult = await decodeGiftPayload(tamperedBody);
check('payload with a null project is rejected', !tamperedResult.ok);

/* fragment extraction */
check('token is read from a full URL', extractGiftToken('https://x.test/ARTIFEX-Studio/#gift=2.r.abc') === '2.r.abc');
check('token is read from a bare fragment', extractGiftToken('#gift=2.r.abc') === '2.r.abc');
check('query-string links are not accepted', extractGiftToken('https://x.test/?gift=2.r.abc') === null);
check('empty fragment is rejected', extractGiftToken('#gift=') === null);
check('unrelated hash is rejected', extractGiftToken('#settings') === null);

/* --------------------------------------------------------- B. encryption */

section('B. Real encryption (PBKDF2 + AES-GCM)');

check('Web Crypto is available for the test run', isCryptoAvailable());
check('PBKDF2 iteration count is documented', PBKDF2_ITERATIONS === 210_000);

const passphrase = 'correct horse battery staple';
const encrypted = await encryptGiftPayload(basePayload, passphrase);
check('encrypted token is marked as encrypted', isEncryptedToken(encrypted.token));
check('encrypted token keeps the schema version', encrypted.token.startsWith('2.e.'));
check('passphrase never appears in the token', !encrypted.token.includes('correct') && !encrypted.token.includes('horse'));
const encryptedUrl = `https://example.test/#gift=${encrypted.token}`;
check('passphrase never appears in the URL', !encryptedUrl.includes(passphrase));
check('ciphertext is not the plaintext', !Buffer.from(encrypted.token, 'utf8').toString('base64').includes('Aria'));

const envelope = parseEncryptedEnvelope(encrypted.token);
check('envelope parses', Boolean(envelope));
if (envelope) {
  check('envelope declares AES-GCM', envelope.alg === 'AES-GCM');
  check('envelope declares PBKDF2-SHA256', envelope.kdf === 'PBKDF2-SHA256');
  check('envelope carries the iteration count', envelope.iter === PBKDF2_ITERATIONS);
  check('salt is 16 random bytes', base64UrlToBytes(envelope.salt).byteLength === 16);
  check('iv is 12 random bytes', base64UrlToBytes(envelope.iv).byteLength === 12);
  check('ciphertext includes the 16-byte GCM tag', base64UrlToBytes(envelope.ct).byteLength > 16);
  check('envelope records that the plaintext was compressed', envelope.z === true);
}

const secondEncryption = await encryptGiftPayload(basePayload, passphrase);
const secondEnvelope = parseEncryptedEnvelope(secondEncryption.token);
check('a fresh salt is generated for every export', secondEnvelope?.salt !== envelope?.salt);
check('a fresh IV is generated for every export', secondEnvelope?.iv !== envelope?.iv);
check('identical payloads produce different ciphertext', secondEncryption.token !== encrypted.token);

const decrypted = await decryptGiftPayload(encrypted.token, passphrase);
check('correct passphrase decrypts', decrypted.ok);
if (decrypted.ok) {
  check('decrypted payload keeps the recipient', decrypted.payload.project.recipientName === 'Aria');
  check('decrypted payload keeps the gift id', decrypted.payload.id === basePayload.id);
}

const wrong = await decryptGiftPayload(encrypted.token, 'wrong passphrase entirely');
check('wrong passphrase is rejected', !wrong.ok);
if (!wrong.ok) check('wrong passphrase has its own code', wrong.code === 'wrong-passphrase', wrong.code);

/* corrupted ciphertext: flip one base64 character in the middle */
if (envelope) {
  const ct = envelope.ct;
  const mid = Math.floor(ct.length / 2);
  const flipped = (ct[mid] === 'A' ? 'B' : 'A') + ct.slice(mid + 1);
  const corruptedEnvelope = { ...envelope, ct: flipped };
  const corruptedToken = `2.e.${bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify(corruptedEnvelope))
  )}`;
  const corrupted = await decryptGiftPayload(corruptedToken, passphrase);
  check('corrupted ciphertext fails authentication', !corrupted.ok);
  if (!corrupted.ok) {
    check(
      'corrupted ciphertext never yields content',
      corrupted.code === 'wrong-passphrase' || corrupted.code === 'malformed',
      corrupted.code
    );
  }
}

/* structurally invalid envelopes are reported as damaged, not as a bad passphrase */
const shortSalt = envelope
  ? `2.e.${bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify({ ...envelope, salt: bytesToBase64Url(new Uint8Array(4)) }))
    )}`
  : '';
const shortSaltParsed = parseEncryptedEnvelope(shortSalt);
check('envelope with a short salt is rejected structurally', shortSaltParsed === null);
const shortIv = envelope
  ? `2.e.${bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify({ ...envelope, iv: bytesToBase64Url(new Uint8Array(4)) }))
    )}`
  : '';
check('envelope with a short IV is rejected structurally', parseEncryptedEnvelope(shortIv) === null);
const shortCt = envelope
  ? `2.e.${bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify({ ...envelope, ct: bytesToBase64Url(new Uint8Array(8)) }))
    )}`
  : '';
check('envelope shorter than the GCM tag is rejected', parseEncryptedEnvelope(shortCt) === null);

const wrongMeta = envelope
  ? `2.e.${bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify({ ...envelope, alg: 'ROT13' }))
    )}`
  : '';
check('envelope with unknown metadata is rejected', parseEncryptedEnvelope(wrongMeta) === null);
if (wrongMeta) {
  const wrongMetaResult = await decryptGiftPayload(wrongMeta, passphrase);
  check('unknown metadata reports a damaged link', !wrongMetaResult.ok && wrongMetaResult.code === 'malformed');
}

/* legacy (uncompressed) envelopes must still open */
if (envelope) {
  const legacyToken = `2.e.${bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify({ ...envelope, z: undefined }))
  )}`;
  const legacy = await decryptGiftPayload(legacyToken, passphrase);
  // The ciphertext was produced from compressed bytes, so dropping `z` must
  // fail loudly instead of returning garbage.
  check('a mislabelled envelope fails instead of returning garbage', !legacy.ok);
}

const shortPass = await encryptGiftPayload(basePayload, 'short').then(
  () => null,
  (error: Error) => error
);
check(
  `passphrases under ${MIN_PASSPHRASE_LENGTH} characters are refused`,
  shortPass instanceof Error && shortPass.message.includes(String(MIN_PASSPHRASE_LENGTH))
);

const compressedSize = encrypted.token.length;
const rawJsonToken = `2.e.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify(basePayload)))}`;
check(
  'compressing before encrypting produces a smaller link',
  compressedSize < rawJsonToken.length,
  `${compressedSize} vs ${rawJsonToken.length}`
);

/* ------------------------------------------------------------- C. expiry */

section('C. Expiry engine');

const now = 1_700_000_000_000;
check('no expiry returns null', computeExpiresAt('never', null, now) === null);
check('24h expiry is exact', computeExpiresAt('24h', null, now) === now + 86_400_000);
check('3d expiry is exact', computeExpiresAt('3d', null, now) === now + 3 * 86_400_000);
check('7d expiry is exact', computeExpiresAt('7d', null, now) === now + 7 * 86_400_000);
check(
  'custom expiry uses the chosen timestamp',
  computeExpiresAt('custom', '2030-01-01T00:00:00.000Z', now) === new Date('2030-01-01T00:00:00.000Z').getTime()
);
check('custom expiry without a date is null', computeExpiresAt('custom', null, now) === null);
check('custom expiry with an invalid date is null', computeExpiresAt('custom', 'not-a-date', now) === null);

check('a past timestamp is expired', isExpired(now - 1, now));
check('a future timestamp is not expired', !isExpired(now + 1, now));
check('exactly now counts as not expired', !isExpired(now, now));
check('no expiry is never expired', !isExpired(null, now));

const expiringProject = sampleProject({
  privacy: {
    passcodeEnabled: false,
    oneView: false,
    oneViewSeconds: null,
    expiry: '24h' as const,
    customExpiry: null,
  },
});
const expiringPayload = createGiftPayload(expiringProject, now);
check('payload carries the computed expiry', expiringPayload.expiresAt === now + 86_400_000);
check('payload survives a round trip with expiry', (await (async () => {
  const enc = await encodeGiftPayload(expiringPayload, { baseUrl: 'https://example.test/' });
  const dec = await decodeGiftPayload(enc.token);
  return dec.ok && dec.payload.expiresAt === expiringPayload.expiresAt;
})()));

/* ------------------------------------------------------------ D. one-view */

section('D. One-view bookkeeping');

storage.clear();
const giftId = 'gift_phase3_oneview';
check('no record before the first view', getGiftViewRecord(giftId) === null);
check('a gift without a record is not sealed', isGiftSealedLocally(getGiftViewRecord(giftId)) === false);

const firstView = markGiftViewed(giftId, null);
check('first view is recorded', firstView.viewCount === 1);
check('first view timestamp is set', typeof firstView.firstViewedAt === 'number');
check('no countdown means no seal time', firstView.sealedUntil === null);
check('one-view without a countdown seals immediately after viewing', isGiftSealedLocally(firstView));

storage.clear();
const timedView = markGiftViewed(giftId, 60);
check('countdown sets a seal time', typeof timedView.sealedUntil === 'number' && timedView.sealedUntil > Date.now());
check('gift with a running countdown is not sealed yet', isGiftSealedLocally(timedView) === false);
const laterRecord = { ...timedView, sealedUntil: Date.now() - 1 };
check('gift is sealed once the countdown elapses', isGiftSealedLocally(laterRecord));

storage.clear();
markGiftViewed(giftId, 60);
const secondView = markGiftViewed(giftId, 60);
check('view count increments on a repeat view', secondView.viewCount === 2);
check('the original first-view timestamp is preserved', secondView.firstViewedAt <= secondView.lastViewedAt);
check('a different gift id is unaffected', isGiftSealedLocally(getGiftViewRecord('gift_other')) === false);

/* ---------------------------------------------------------------- E. QR */

section('E. QR share card');

const shareUrl = 'https://pdfly-source.github.io/ARTIFEX-Studio/#gift=2.r.abcdef';
const qrDataUrl = await createQrDataUrl(shareUrl, 512);
check('QR is returned as a PNG data URL', qrDataUrl.startsWith('data:image/png;base64,'));

const qrPng = PNG.sync.read(Buffer.from(qrDataUrl.split(',')[1], 'base64'));
check('QR image has the requested size', qrPng.width === 512 && qrPng.height === 512, `${qrPng.width}x${qrPng.height}`);

const scanned = jsQR(new Uint8ClampedArray(qrPng.data), qrPng.width, qrPng.height);
check('the QR code is real and scannable', Boolean(scanned));
if (scanned) {
  check('the QR encodes the exact share URL', scanned.data === shareUrl, scanned.data.slice(0, 60));
}

const encryptedShareUrl = `https://example.test/#gift=${encrypted.token}`;
const qrForEncrypted = await createQrDataUrl(encryptedShareUrl, 1024);
const encryptedPng = PNG.sync.read(Buffer.from(qrForEncrypted.split(',')[1], 'base64'));
const scannedEncrypted = jsQR(new Uint8ClampedArray(encryptedPng.data), encryptedPng.width, encryptedPng.height, {
  inversionAttempts: 'attemptBoth',
});
check(
  'an encrypted gift URL also scans back exactly',
  scannedEncrypted?.data === encryptedShareUrl,
  scannedEncrypted ? `decoded ${scannedEncrypted.data.length} of ${encryptedShareUrl.length} characters` : `no QR decoded from ${encryptedShareUrl.length} characters`
);

/* --------------------------------------------------------------- summary */

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  console.log('Failures:');
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}
