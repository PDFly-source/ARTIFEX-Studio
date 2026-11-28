import 'fake-indexeddb/auto';

import { getDb } from '@/lib/db/database';
import {
  buildWorkspaceBackupPayload,
  listRecoverySnapshots,
  restoreWorkspaceBackup,
  validateAndPreviewWorkspaceBackup,
} from '@/lib/backup/backupService';
import { createArtifact } from '@/lib/storage/workspaceService';

// The storage/restore tests run in Node. Provide a deliberately minimal parser
// surface so metadata generation can execute without pretending to test HTML parsing.
class MinimalDOMParser {
  parseFromString() {
    return {
      documentElement: { getAttribute: () => null },
      querySelector: () => null,
      querySelectorAll: () => [],
    };
  }
}
Object.defineProperty(globalThis, 'DOMParser', {
  configurable: true,
  value: MinimalDOMParser,
});

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}`);
  }
}

async function clearWorkspace() {
  const db = getDb();
  await db.transaction(
    'rw',
    [
      db.artifacts,
      db.versions,
      db.collections,
      db.tags,
      db.smartRules,
      db.settings,
      db.activities,
      db.recoverySnapshots,
    ],
    async () => {
      await db.artifacts.clear();
      await db.versions.clear();
      await db.collections.clear();
      await db.tags.clear();
      await db.smartRules.clear();
      await db.settings.clear();
      await db.activities.clear();
      await db.recoverySnapshots.clear();
    }
  );
}

async function main() {
  const db = getDb();
  await clearWorkspace();

  console.log('\\n== Non-empty backup round-trip ==');
  const source = '<!doctype html><html><head><title>Round Trip</title></head><body><h1>Backup survives</h1></body></html>';
  const original = await createArtifact({
    title: 'Round Trip Artifact',
    description: 'Disposable automated backup regression fixture',
    source,
    collectionId: null,
    tags: ['round-trip', 'qa'],
  });
  const payload = await buildWorkspaceBackupPayload();
  const preview = await validateAndPreviewWorkspaceBackup(JSON.stringify(payload));

  check('non-empty backup preview is valid', preview.valid);
  check('non-empty backup checksum is verified', preview.checksumVerified);
  check('preview counts one artifact and one initial version', preview.artifactCount === 1 && preview.versionCount === 1);
  check('preview retains tags', preview.tagCount === 2);

  await clearWorkspace();
  const mergeResult = await restoreWorkspaceBackup(payload, { mode: 'merge' });
  const mergedArtifact = await db.artifacts.get(original.id);
  const mergedVersions = await db.versions.where('artifactId').equals(original.id).toArray();

  check('merge imports one artifact', mergeResult.imported === 1);
  check('merge preserves exact HTML source', mergedArtifact?.source === source);
  check('merge preserves initial version source', mergedVersions.length === 1 && mergedVersions[0].source === source);
  check('merge preserves artifact tags', mergedArtifact?.tags.includes('round-trip') === true && mergedArtifact.tags.includes('qa'));

  console.log('\\n== Replace recovery snapshot and rollback ==');
  const localOnly = await createArtifact({
    title: 'Local Only Artifact',
    description: 'Must return after rollback',
    source: '<!doctype html><html><body><h1>Local only</h1></body></html>',
    collectionId: null,
    tags: ['local-only'],
  });

  const replaceResult = await restoreWorkspaceBackup(payload, { mode: 'replace' });
  const afterReplace = await db.artifacts.toArray();
  const snapshots = await listRecoverySnapshots();
  const recovery = snapshots.find((item) => item.id === replaceResult.recoverySnapshotId);

  check('replace creates a recovery snapshot before writing', Boolean(recovery));
  check('replace leaves exactly the imported artifact', afterReplace.length === 1 && afterReplace[0].id === original.id);
  check('replace result reports one removed local artifact', replaceResult.removed === 2);

  let recoveryValid = false;
  if (recovery) {
    const recoveryPreview = await validateAndPreviewWorkspaceBackup(recovery.payloadJson);
    recoveryValid = recoveryPreview.valid && recoveryPreview.checksumVerified &&
      recoveryPreview.artifactCount === 2 && recoveryPreview.versionCount === 2;
    check('recovery snapshot is checksummed and contains pre-replace workspace', recoveryValid);

    const recoveredPayload = JSON.parse(recovery.payloadJson);
    const rollbackResult = await restoreWorkspaceBackup(recoveredPayload, {
      mode: 'replace',
      createRecoverySnapshot: false,
    });
    const restored = await db.artifacts.toArray();
    const restoredIds = new Set(restored.map((item) => item.id));
    const restoredLocal = await db.artifacts.get(localOnly.id);
    const restoredVersions = await db.versions.where('artifactId').equals(localOnly.id).toArray();

    check('rollback restores both pre-replace artifacts', restored.length === 2 && restoredIds.has(original.id) && restoredIds.has(localOnly.id));
    check('rollback restores local-only artifact source', restoredLocal?.source.includes('Local only') === true);
    check('rollback restores local-only version history', restoredVersions.length === 1 && restoredVersions[0].source === localOnly.source);
    check('rollback does not create an additional recovery snapshot', rollbackResult.recoverySnapshotId === undefined && (await listRecoverySnapshots()).length === snapshots.length);
  } else {
    check('recovery snapshot is checksummed and contains pre-replace workspace', false);
    check('rollback restores both pre-replace artifacts', false);
    check('rollback restores local-only artifact source', false);
    check('rollback restores local-only version history', false);
    check('rollback does not create an additional recovery snapshot', false);
  }

  console.log(`\\nBackup round-trip/recovery tests: ${passed} passed, ${failures.length} failed.`);
  await clearWorkspace();
  if (failures.length) process.exitCode = 1;
}

void main();
