import 'fake-indexeddb/auto';

import { getDb } from '@/lib/db/database';
import {
  computeSha256Hex,
} from '@/lib/utils/htmlAnalysis';
import {
  restoreWorkspaceBackup,
  validateAndPreviewWorkspaceBackup,
} from '@/lib/backup/backupService';
import type { WorkspaceBackupPayload } from '@/types';

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function makePayload(): Promise<WorkspaceBackupPayload> {
  const data: WorkspaceBackupPayload['data'] = {
    artifacts: [],
    versions: [],
    collections: [],
    tags: [],
    smartRules: [],
  };
  return {
    schema: 'artifex-studio-backup',
    schemaVersion: 1,
    exportedAt: Date.now(),
    appVersion: '1.2.0',
    checksum: await computeSha256Hex(JSON.stringify(data)),
    data,
  };
}

async function main() {
  const db = getDb();
  await db.artifacts.clear();
  await db.versions.clear();
  await db.collections.clear();
  await db.tags.clear();
  await db.smartRules.clear();

  console.log('\n== Backup checksum validation ==');
  const payload = await makePayload();
  const valid = await validateAndPreviewWorkspaceBackup(JSON.stringify(payload));
  check('valid checksummed backup is accepted', valid.valid);
  check('valid checksum is verified', valid.checksumVerified);
  check('preview reports exact artifact count', valid.artifactCount === 0);

  const tampered = {
    ...payload,
    data: { ...payload.data, artifacts: [{ id: 'tampered', title: 'Tampered', source: '<p>changed</p>', tags: [] }] },
  };
  const tamperedPreview = await validateAndPreviewWorkspaceBackup(JSON.stringify(tampered));
  check('tampered backup is invalid at preview', !tamperedPreview.valid);
  check('tampered checksum is not verified', !tamperedPreview.checksumVerified);
  check('tampered preview explains integrity failure', /checksum verification failed/i.test(tamperedPreview.error ?? ''));

  const missingChecksum = await validateAndPreviewWorkspaceBackup(JSON.stringify({ ...payload, checksum: '' }));
  check('missing checksum is rejected', !missingChecksum.valid);

  const malformed = await validateAndPreviewWorkspaceBackup('{not-json');
  check('malformed JSON is rejected', !malformed.valid);
  check('malformed JSON returns a useful error', /invalid json/i.test(malformed.error ?? ''));

  const missingSchema = await validateAndPreviewWorkspaceBackup(JSON.stringify({ data: payload.data }));
  check('missing schema marker is rejected', !missingSchema.valid);

  console.log('\n== Restore write-boundary protection ==');
  let rejected = false;
  try {
    await restoreWorkspaceBackup(tampered as unknown as WorkspaceBackupPayload, { mode: 'merge' });
  } catch (error) {
    rejected = /checksum verification failed/i.test(String(error));
  }
  check('tampered payload is rejected again at restore boundary', rejected);
  check('rejected restore writes no artifacts', (await db.artifacts.count()) === 0);
  check('rejected restore writes no versions', (await db.versions.count()) === 0);

  const duplicatePayload = {
    ...payload,
    data: {
      ...payload.data,
      artifacts: [
        { id: 'duplicate-id', title: 'First', source: '<p>one</p>', tags: [] },
        { id: 'duplicate-id', title: 'Second', source: '<p>two</p>', tags: [] },
      ],
    },
  };
  duplicatePayload.checksum = await computeSha256Hex(JSON.stringify(duplicatePayload.data));
  const duplicatePreview = await validateAndPreviewWorkspaceBackup(JSON.stringify(duplicatePayload));
  check('duplicate artifact IDs are surfaced in preview', duplicatePreview.valid && duplicatePreview.internalDuplicateIds?.includes('duplicate-id') === true);
  let duplicateRejected = false;
  try {
    await restoreWorkspaceBackup(duplicatePayload as unknown as WorkspaceBackupPayload, { mode: 'merge' });
  } catch (error) {
    duplicateRejected = /duplicate record IDs/i.test(String(error));
  }
  check('duplicate artifact IDs are rejected at restore boundary', duplicateRejected);
  check('duplicate-ID rejection writes no artifacts', (await db.artifacts.count()) === 0);

  const orphanPayload = {
    ...payload,
    data: {
      ...payload.data,
      artifacts: [{ id: 'parent-artifact', title: 'Parent', source: '<p>parent</p>', tags: [] }],
      versions: [{ id: 'orphan-version', artifactId: 'missing-artifact', source: '<p>old</p>', versionNumber: 1 }],
    },
  };
  orphanPayload.checksum = await computeSha256Hex(JSON.stringify(orphanPayload.data));
  const orphanPreview = await validateAndPreviewWorkspaceBackup(JSON.stringify(orphanPayload));
  check('orphan versions are surfaced in preview', orphanPreview.valid && orphanPreview.orphanVersionIds?.includes('orphan-version') === true);
  let orphanRejected = false;
  try {
    await restoreWorkspaceBackup(orphanPayload as unknown as WorkspaceBackupPayload, { mode: 'merge' });
  } catch (error) {
    orphanRejected = /orphan version records/i.test(String(error));
  }
  check('orphan versions are rejected at restore boundary', orphanRejected);
  check('orphan-version rejection writes no artifacts', (await db.artifacts.count()) === 0);

  console.log(`\nBackup checksum tests: ${passed} passed, ${failures.length} failed.`);
  if (failures.length) process.exitCode = 1;
}

void main();
