/**
 * Gift & Surprise Studio self-test.
 *
 * Pure-logic coverage that can run in Node: payload encoding/decoding,
 * encryption, template rendering, escaping, expiry and one-view bookkeeping.
 * Browser-only interactions (microphone, canvas scratching, QR scanning) are
 * exercised separately against the deployed build.
 *
 * Run: npx esbuild tests/gift.selftest.ts --bundle --platform=node \
 *        --format=esm --outfile=/tmp/gift.selftest.mjs && node /tmp/gift.selftest.mjs
 */

import {
  DEFAULT_PAYLOAD_LIMIT,
  createGiftPayload,
  decodeGiftPayload,
  encodeGiftPayload,
  computeExpiresAt,
  isExpired,
  extractGiftToken,
} from '@/lib/gift/payload';
import { decryptGiftPayload, encryptGiftPayload, isEncryptedToken } from '@/lib/gift/crypto';
import { escapeHtml, renderVariables, buildVariableMap, validateGiftProject } from '@/lib/gift/variables';
import { GIFT_TEMPLATES, getTemplateMeta } from '@/lib/gift/templates';
import { renderGiftDocument } from '@/lib/gift/render';
import { createEmptyGiftProject } from '@/lib/gift/giftService';
import { backfillGiftProjectRecord, needsGiftBackfill } from '@/lib/gift/migrations';
import { GIFT_SCHEMA_VERSION } from '@/types/gift';
import type { GiftProject, GiftTemplateId } from '@/types/gift';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function sampleProject(templateId: GiftTemplateId = 'proposal'): GiftProject {
  const project = createEmptyGiftProject(templateId);
  project.title = 'For Aria';
  project.recipientName = 'Aria <script>alert(1)</script>';
  project.senderName = 'Rohan "the sender"';
  project.customTitle = 'Will you be mine?';
  project.loveNote = 'Every day with you is my favourite day.';
  project.secretMessage = 'I have loved you since the first coffee.';
  project.specialDate = '2024-02-14';
  project.tags = ['anniversary'];
  project.privacy.oneView = true;
  project.privacy.oneViewSeconds = 60;
  return project;
}

async function run() {
  console.log('\n== A. Personalization + safe rendering ==');
  const project = sampleProject();
  const vars = buildVariableMap(project);
  check('recipient name is HTML-escaped', escapeHtml('<b>x</b>') === '&lt;b&gt;x&lt;/b&gt;');
  const rendered = renderVariables('Hello {{PARTNER_NAME}}!', vars);
  check('escaped value inserted, no live markup', rendered === 'Hello Aria &lt;script&gt;alert(1)&lt;/script&gt;!', rendered);
  check('quotes escaped in attributes', escapeHtml('a"b\'c') === 'a&quot;b&#39;c');
  check('unknown tokens are removed', renderVariables('x{{NOPE}}y', vars) === 'xy');
  check(
    'fallback syntax works',
    renderVariables('{{CUSTOM_TITLE|Default}}', { ...vars, CUSTOM_TITLE: '' }) === 'Default'
  );
  const validation = validateGiftProject(project);
  check('valid project has no blocking errors', Object.keys(validation).length === 0, JSON.stringify(validation));
  const invalid = validateGiftProject({ ...project, recipientName: '', title: '' });
  check('missing required fields are reported', Boolean(invalid.recipientName && invalid.title));
  const optionalSender = validateGiftProject({ ...project, senderName: '' });
  check('optional fields may stay empty', Object.keys(optionalSender).length === 0);

  const doc = renderGiftDocument(project, { standalone: true });
  check('document is a full HTML page', doc.startsWith('<!doctype html>'));
  check('no raw script tag from user text', !doc.includes('<script>alert(1)</script>'));
  check('escaped payload appears', doc.includes('Aria &lt;script&gt;'));
  check('sandbox runtime is embedded', doc.includes('artifex-gift') || doc.includes('g-data'));

  console.log('\n== B. Six templates ==');
  const templateIds: GiftTemplateId[] = ['proposal', 'anniversary', 'birthday', 'envelopes', 'mixtape', 'apology'];
  for (const id of templateIds) {
    const p = sampleProject(id);
    const html = renderGiftDocument(p, { standalone: true });
    const meta = getTemplateMeta(id);
    check(`${id}: document renders (${html.length} bytes)`, html.length > 2000);
    check(`${id}: template name present`, GIFT_TEMPLATES.some((t) => t.id === id) && Boolean(meta.name));
    check(`${id}: has interactive screens`, (html.match(/data-screen=/g) || []).length >= 2);
  }
  const proposal = renderGiftDocument(sampleProject('proposal'), { standalone: true });
  check('proposal: decline path exists', /data-next="decline"|Decline|not right now|Not right now/i.test(proposal));
  check('proposal: scratch canvas present', proposal.includes('g-scratch') || proposal.includes('data-scratch'));
  const birthday = renderGiftDocument(sampleProject('birthday'), { standalone: true });
  check('birthday: microphone button present', birthday.includes('data-candle-mic'));
  check('birthday: tap fallback present', birthday.includes('data-candle-tap'));
  const anniversary = renderGiftDocument(sampleProject('anniversary'), { standalone: true });
  check('anniversary: live elapsed timer hook', anniversary.includes('data-elapsed'));
  const envelopes = renderGiftDocument(sampleProject('envelopes'), { standalone: true });
  check('envelopes: envelope interactions', (envelopes.match(/data-envelope/g) || []).length >= 3);
  const mixtape = renderGiftDocument(sampleProject('mixtape'), { standalone: true });
  check('mixtape: audio elements', mixtape.includes('<audio') || mixtape.includes('data-play'));
  const apology = renderGiftDocument(sampleProject('apology'), { standalone: true });
  check('apology: no obligation wording', !/must forgive/i.test(apology));

  console.log('\n== C. Magic link round trip ==');
  const payload = createGiftPayload(project);
  const encoded = await encodeGiftPayload(payload);
  check('token is URL-fragment safe', /^[A-Za-z0-9._~-]+$/.test(encoded.token), encoded.token.slice(0, 40));
  check('url carries payload in fragment', encoded.url.includes('#gift='));
  const hash = encoded.url.slice(encoded.url.indexOf('#'));
  const tokenFromHash = extractGiftToken(hash);
  check('token extracted from hash', tokenFromHash === encoded.token);
  const decoded = await decodeGiftPayload(tokenFromHash ?? '');
  check('decode succeeds', decoded.ok, decoded.ok ? '' : decoded.message);
  if (decoded.ok) {
    check('recipient survives round trip', decoded.payload.project.recipientName === project.recipientName);
    check('template survives round trip', decoded.payload.project.templateId === 'proposal');
    check('payload version is versioned', decoded.payload.v === 2);
  }
  const corrupt = await decodeGiftPayload('2.r.not-valid-base64!!');
  check('corrupt payload rejected', !corrupt.ok && corrupt.code === 'malformed', corrupt.ok ? 'accepted' : corrupt.code);
  const unknown = await decodeGiftPayload('99.r.abc');
  check('unknown version rejected', !unknown.ok && unknown.code === 'unsupported-version');
  const empty = await decodeGiftPayload('');
  check('empty payload rejected', !empty.ok);
  check('default payload limit is configured', DEFAULT_PAYLOAD_LIMIT > 2000 && DEFAULT_PAYLOAD_LIMIT < 100000);

  console.log('\n== D. Encryption ==');
  const encrypted = await encryptGiftPayload(payload, 'correct horse battery');
  check('encrypted token flagged', isEncryptedToken(encrypted.token));
  check('ciphertext hides recipient', !encrypted.token.includes('Aria'));
  const good = await decryptGiftPayload(encrypted.token, 'correct horse battery');
  check('correct passphrase unlocks', good.ok && good.payload.project.recipientName === project.recipientName);
  const wrong = await decryptGiftPayload(encrypted.token, 'wrong passphrase');
  check('wrong passphrase fails safely', !wrong.ok && wrong.code === 'wrong-passphrase');
  const tampered = encrypted.token.slice(0, -6) + 'AAAAAA';
  const tamper = await decryptGiftPayload(tampered, 'correct horse battery');
  check('corrupted ciphertext rejected', !tamper.ok);
  const shortPass = await encryptGiftPayload(payload, 'abc').catch((error) => error);
  check('short passphrase refused', shortPass instanceof Error);

  console.log('\n== E. Expiry ==');
  const now = Date.now();
  check('no expiry means null', computeExpiresAt('never', null) === null);
  const day = computeExpiresAt('24h', null);
  check('24h expiry is ~1 day ahead', day !== null && Math.abs(day - (now + 86400000)) < 5000);
  const three = computeExpiresAt('3d', null);
  check('3d expiry is ~3 days ahead', three !== null && Math.abs(three - (now + 3 * 86400000)) < 5000);
  const seven = computeExpiresAt('7d', null);
  check('7d expiry is ~7 days ahead', seven !== null && Math.abs(seven - (now + 7 * 86400000)) < 5000);
  const custom = computeExpiresAt('custom', '2027-01-01T00:00:00.000Z');
  check('custom expiry parses', custom === Date.parse('2027-01-01T00:00:00.000Z'));
  check('past date is expired', isExpired(now - 1000));
  check('future date is not expired', !isExpired(now + 60000));
  check('null expiry is not expired', !isExpired(null));

  console.log('\n== F. One-view bookkeeping (device local) ==');
  const store = new Map<string, string>();
  const storageStub = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  (globalThis as unknown as { localStorage: Storage }).localStorage = storageStub;
  (globalThis as unknown as { window: { localStorage: Storage } }).window = {
    localStorage: storageStub,
  };
  const { getGiftViewRecord, markGiftViewed, isGiftSealedLocally } = await import('@/lib/gift/giftService');
  check('no record before viewing', getGiftViewRecord('gift-a') === null);
  markGiftViewed('gift-a', null);
  check('record written after viewing', getGiftViewRecord('gift-a')?.viewCount === 1);
  check('sealed for one-view without countdown', isGiftSealedLocally(getGiftViewRecord('gift-a')));
  markGiftViewed('gift-b', 30);
  check('countdown record keeps view count', getGiftViewRecord('gift-b')?.viewCount === 1);
  check('countdown gift not sealed immediately', !isGiftSealedLocally(getGiftViewRecord('gift-b')));
  check('other gift unaffected', getGiftViewRecord('gift-c') === null);

  console.log('\n== G. Gift record shape + v4 migration ==');
  const fresh = createEmptyGiftProject('birthday');
  check('new project carries a schema version', fresh.schemaVersion === GIFT_SCHEMA_VERSION);
  check('new project starts with an empty export history', Array.isArray(fresh.exportHistory) && fresh.exportHistory.length === 0);
  check('new project starts unfiled', fresh.collectionId === '');
  check('new project has no preview timestamp', fresh.lastPreviewedAt === null);

  // A record written before v4: no exportHistory / collectionId / schemaVersion.
  const legacy = {
    id: 'gift_legacy',
    title: 'Legacy gift',
    templateId: 'proposal',
    themeId: 'romantic-rose',
    recipientName: 'Aria',
    loveNote: 'Keep me',
    tags: ['keepsake'],
    collection: 'Riya',
    photos: [],
    privacy: { passcodeEnabled: false, oneView: false, oneViewSeconds: null, expiry: 'never', customExpiry: null },
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    sharedCount: 3,
    customField: 'kept as-is',
  } as unknown as Record<string, unknown>;

  check('legacy record is detected as needing backfill', needsGiftBackfill(legacy as never));
  const migrated = backfillGiftProjectRecord({ ...legacy });
  check('migration adds an empty export history', Array.isArray(migrated.exportHistory) && (migrated.exportHistory as unknown[]).length === 0);
  check('migration adds collectionId without inventing one', migrated.collectionId === '');
  check('migration keeps the collection name', migrated.collection === 'Riya');
  check('migration sets schemaVersion', migrated.schemaVersion === GIFT_SCHEMA_VERSION);
  check('migration keeps the preview timestamp null', migrated.lastPreviewedAt === null);
  check('migration preserves content', migrated.title === 'Legacy gift' && migrated.loveNote === 'Keep me');
  check('migration preserves tags', Array.isArray(migrated.tags) && (migrated.tags as string[])[0] === 'keepsake');
  check('migration preserves sharedCount', migrated.sharedCount === 3);
  check('migration preserves unknown future fields', migrated.customField === 'kept as-is');
  check('migration is idempotent', JSON.stringify(backfillGiftProjectRecord({ ...migrated })) === JSON.stringify(migrated));
  check('migrated record no longer needs backfill', !needsGiftBackfill(migrated as never));

  const withHistory = backfillGiftProjectRecord({
    id: 'gift_h',
    exportHistory: [
      { id: 'e1', kind: 'html', at: 1700000000001, filename: 'a.html', byteSize: null },
      { id: 'bad' },
    ],
  } as unknown as Record<string, unknown>);
  check('migration keeps valid export history rows', (withHistory.exportHistory as unknown[]).length === 1);
  check('migration drops malformed export history rows', (withHistory.exportHistory as Array<{ id: string }>)[0].id === 'e1');

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.log('Failures:', failures.join(' | '));
    process.exit(1);
  }
}

run().catch((error) => {
  console.error('Self-test crashed:', error);
  process.exit(1);
});
