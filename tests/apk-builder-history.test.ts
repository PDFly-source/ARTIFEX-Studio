import 'fake-indexeddb/auto';
import { deleteApkBuild, listApkBuilds, saveApkBuild } from '../lib/apk-builder/buildHistory';

const assert = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
  console.log('PASS ' + message);
};

async function main() {
  const blob = new Blob(['PK\\u0003\\u0004test-apk-content'], { type: 'application/vnd.android.package-archive' });
  const record = {
    id: 'build-test-1',
    appName: 'History Test',
    packageId: 'com.example.historytest',
    versionName: '1.2.3',
    versionCode: 7,
    builtAt: '2026-12-03T05:00:00.000Z',
    size: blob.size,
    sha256: 'a'.repeat(64),
    fileName: 'history-test.apk',
    apk: blob,
  };
  assert(await saveApkBuild(record), 'saves APK build to IndexedDB');
  const records = await listApkBuilds();
  assert(records.length === 1, 'lists stored APK builds');
  assert(records[0].id === record.id && records[0].versionCode === 7, 'preserves version and package metadata');
  assert(records[0].sha256 === record.sha256 && records[0].size === blob.size, 'preserves checksum and APK size');
  assert(!('apk' in records[0]), 'history listing omits APK binary from summary');
  await deleteApkBuild(record.id);
  assert((await listApkBuilds()).length === 0, 'deletes APK build record');
  console.log('All APK build history tests passed.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
