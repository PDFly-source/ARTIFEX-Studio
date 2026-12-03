export interface ApkBuildMetadata {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
}

export interface ApkBuildRecord extends ApkBuildMetadata {
  id: string;
  builtAt: string;
  size: number;
  sha256: string;
  fileName: string;
  apk: Blob;
}

export type ApkBuildSummary = Omit<ApkBuildRecord, 'apk'>;

const DB_NAME = 'artifex-apk-build-history';
const STORE_NAME = 'builds';

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Local APK history is not available in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open APK history.'));
    request.onblocked = () => reject(new Error('APK history database is blocked by another tab.'));
  });
}

export async function saveApkBuild(record: ApkBuildRecord): Promise<boolean> {
  let db: IDBDatabase | undefined;
  try {
    db = await openHistoryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save APK build history.'));
      tx.onabort = () => reject(tx.error || new Error('APK build history save was aborted.'));
    });
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function listApkBuilds(): Promise<ApkBuildSummary[]> {
  const db = await openHistoryDb();
  try {
    const records = await new Promise<ApkBuildRecord[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result as ApkBuildRecord[]);
      request.onerror = () => reject(request.error || new Error('Could not read APK build history.'));
    });
    return records
      .sort((a, b) => b.builtAt.localeCompare(a.builtAt))
      .map(({ apk: _apk, ...summary }) => summary);
  } finally {
    db.close();
  }
}

export async function downloadStoredApk(id: string): Promise<boolean> {
  const db = await openHistoryDb();
  try {
    const record = await new Promise<ApkBuildRecord | undefined>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result as ApkBuildRecord | undefined);
      request.onerror = () => reject(request.error || new Error('Could not read saved APK.'));
    });
    if (!record?.apk) return false;
    const url = URL.createObjectURL(record.apk);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = record.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  } finally {
    db.close();
  }
}

export async function deleteApkBuild(id: string): Promise<void> {
  const db = await openHistoryDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not delete APK history item.'));
      tx.onabort = () => reject(tx.error || new Error('APK history deletion was aborted.'));
    });
  } finally {
    db.close();
  }
}
