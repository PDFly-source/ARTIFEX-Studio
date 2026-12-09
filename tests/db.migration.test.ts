/**
 * Real IndexedDB migration test for the Gift & Surprise Studio v4 schema.
 *
 * Runs the app's actual Dexie database class against fake-indexeddb:
 *  1. builds the database the way the previous release left it (schema v3,
 *     no giftCollections table, gift records without the v4 fields),
 *  2. writes an existing HTML5 artifact, a version row and a gift project,
 *  3. opens the current `ArtifexDatabase` and lets Dexie run the upgrade,
 *  4. asserts the gift record was backfilled and nothing else was touched.
 *
 * Run: npx esbuild tests/db.migration.test.ts --bundle --platform=node \
 *        --format=esm --outfile=/tmp/db.migration.mjs && node /tmp/db.migration.mjs
 */

import 'fake-indexeddb/auto';
import Dexie from 'dexie';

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

const DB_NAME = 'ArtifexStudioDB';

async function run() {
  console.log('\n== IndexedDB v3 -> v4 migration ==');
  await Dexie.delete(DB_NAME);

  // --- 1. Recreate the previous release's database (schema version 3) --------
  const legacyDb = new Dexie(DB_NAME);
  legacyDb.version(1).stores({
    artifacts: 'id, title, collectionId, isFavorite, isPinned, createdAt, updatedAt, *tags',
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
  legacyDb.version(2).stores({ recoverySnapshots: 'id, createdAt' });
  legacyDb.version(3).stores({
    giftProjects: 'id, title, templateId, updatedAt, isFavorite, collection, *tags',
  });
  await legacyDb.open();
  check('legacy database opened at version 3', legacyDb.verno === 3);

  await legacyDb.table('artifacts').put({
    id: 'art_existing',
    title: 'Existing artifact',
    description: 'Must survive the migration',
    source: '<h1>hello</h1>',
    isFavorite: true,
    tags: ['keep'],
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  });
  await legacyDb.table('versions').put({
    id: 'ver_1',
    artifactId: 'art_existing',
    versionNumber: 1,
    createdAt: 1700000000000,
  });
  await legacyDb.table('giftProjects').put({
    id: 'gift_legacy',
    title: 'Legacy gift',
    templateId: 'proposal',
    themeId: 'romantic-rose',
    recipientName: 'Aria',
    senderName: 'Rohan',
    loveNote: 'Keep me',
    tags: ['keepsake'],
    collection: 'Riya',
    isFavorite: false,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    lastSharedAt: null,
    sharedCount: 2,
    privacy: {
      passcodeEnabled: false,
      oneView: false,
      oneViewSeconds: null,
      expiry: 'never',
      customExpiry: null,
    },
  });
  legacyDb.close();

  // --- 2. Open the current app database and let Dexie upgrade --------------
  const { ArtifexDatabase } = await import('@/lib/db/database');
  const { GIFT_SCHEMA_VERSION } = await import('@/types/gift');

  const db = new ArtifexDatabase();
  await db.open();
  // v8 adds per-artifact splash settings without rewriting saved HTML.
  check('database upgraded to version 9', db.verno === 9);
  check('giftCollections table exists after upgrade', Boolean(db.tables.find((t) => t.name === 'giftCollections')));
  check('anonymous device credential table exists after upgrade', Boolean(db.tables.find((t) => t.name === 'deviceCredentials')));

  const gift = await db.giftProjects.get('gift_legacy');
  check('legacy gift project survived the migration', Boolean(gift));
  check('gift content preserved', gift?.title === 'Legacy gift' && gift?.loveNote === 'Keep me');
  check('gift recipient preserved', gift?.recipientName === 'Aria');
  check('gift collection name preserved', gift?.collection === 'Riya');
  check('gift tags preserved', Array.isArray(gift?.tags) && gift?.tags?.[0] === 'keepsake');
  check('gift sharedCount preserved', gift?.sharedCount === 2);
  check('exportHistory backfilled to an empty list', Array.isArray(gift?.exportHistory) && gift?.exportHistory?.length === 0);
  check('collectionId backfilled empty', gift?.collectionId === '');
  check('lastPreviewedAt backfilled null', gift?.lastPreviewedAt === null);
  check('schemaVersion stamped', gift?.schemaVersion === GIFT_SCHEMA_VERSION);

  const artifact = await db.artifacts.get('art_existing');
  check('existing artifact untouched', artifact?.title === 'Existing artifact' && artifact?.source === '<h1>hello</h1>');
  check('existing artifact favorite flag untouched', artifact?.isFavorite === true);
  check('legacy artifact splash setting backfilled to null', artifact?.splashScreen === null);
  check('legacy artifact source remains unchanged', artifact?.source === '<h1>hello</h1>');
  const version = await db.versions.get('ver_1');
  check('existing artifact version untouched', version?.versionNumber === 1);

  // --- 3. New collections work on the upgraded database --------------------
  await db.giftCollections.put({
    id: 'col_test',
    name: 'Riya',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  const collection = await db.giftCollections.get('col_test');
  check('gift collection can be written after upgrade', collection?.name === 'Riya');

  const artifactCount = await db.artifacts.count();
  check('artifact table still holds its rows', artifactCount === 1);
  check('gift table still holds its rows', (await db.giftProjects.count()) === 1);

  db.close();

  // --- 4. Re-open: the upgrade must not run twice or lose data -------------
  const reopened = new ArtifexDatabase();
  await reopened.open();
  check('reopening keeps version 9', reopened.verno === 9);
  check('reopening keeps the gift record', Boolean(await reopened.giftProjects.get('gift_legacy')));
  check('reopening keeps the collection', Boolean(await reopened.giftCollections.get('col_test')));
  reopened.close();

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log('Failures:', failures.join(' | '));
    process.exit(1);
  }
}

run().catch((error) => {
  console.error('Migration test crashed:', error);
  process.exit(1);
});
