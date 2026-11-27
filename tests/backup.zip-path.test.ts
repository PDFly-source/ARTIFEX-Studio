import JSZip from 'jszip';
import { importZipArchive, isSafeZipEntryPath, validateZipImportLimits } from '@/lib/backup/backupService';

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean) {
  if (condition) {
    passed += 1;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name);
    console.log('  FAIL  ' + name);
  }
}

function rejects(fn: () => void) {
  try { fn(); return false; } catch { return true; }
}

function asNamedFile(blob: Blob, name: string): File {
  Object.defineProperty(blob, 'name', { value: name });
  return blob as File;
}

async function checkAsync(name: string, run: () => Promise<boolean>) {
  try {
    check(name, await run());
  } catch {
    check(name, false);
  }
}

async function main() {
  console.log('\\n== ZIP path safety ==');
  check('allows a simple HTML filename', isSafeZipEntryPath('page.html'));
  check('allows a nested relative HTML path', isSafeZipEntryPath('collection/page.html'));
  check('allows harmless double dots inside a filename', isSafeZipEntryPath('release..notes.html'));
  check('rejects parent traversal', !isSafeZipEntryPath('../outside.html'));
  check('rejects nested parent traversal', !isSafeZipEntryPath('assets/../../outside.html'));
  check('rejects Windows backslash traversal', !isSafeZipEntryPath('assets\\..\\outside.html'));
  check('rejects Unix absolute paths', !isSafeZipEntryPath('/etc/page.html'));
  check('rejects Windows drive paths', !isSafeZipEntryPath('C:\\temp\\page.html'));
  check('rejects UNC paths', !isSafeZipEntryPath('\\\\server\\share\\page.html'));
  check('rejects dot path segments', !isSafeZipEntryPath('./page.html'));
  check('rejects null bytes', !isSafeZipEntryPath('page\\0.html'));
  check('rejects macOS metadata folder', !isSafeZipEntryPath('__MACOSX/._page.html'));
  check('allows ordinary hidden-looking filename', isSafeZipEntryPath('.well-known/page.html'));

  console.log('\\n== ZIP archive resource limits ==');
  check('allows a small archive', !rejects(() => validateZipImportLimits(1024, [
    { uncompressedSize: 2048, isHtml: true },
  ])));
  check('rejects archives over 50 MB', rejects(() => validateZipImportLimits(50 * 1024 * 1024 + 1, [])));
  check('rejects more than 100 entries', rejects(() => validateZipImportLimits(1024,
    Array.from({ length: 101 }, () => ({ uncompressedSize: 1, isHtml: false }))
  )));
  check('rejects a single HTML file over 5 MB', rejects(() => validateZipImportLimits(1024, [
    { uncompressedSize: 5 * 1024 * 1024 + 1, isHtml: true },
  ])));
  check('rejects total HTML content over 25 MB', rejects(() => validateZipImportLimits(1024, [
    { uncompressedSize: 13 * 1024 * 1024, isHtml: true },
    { uncompressedSize: 13 * 1024 * 1024, isHtml: true },
  ])));
  check('rejects missing or invalid size metadata', rejects(() => validateZipImportLimits(1024, [
    { uncompressedSize: -1, isHtml: true },
  ])));

  console.log('\\n== ZIP import integration ==');
  await checkAsync('rejects a corrupted ZIP before touching workspace storage', async () => {
    const corrupt = asNamedFile(new Blob(['this is not a ZIP archive']), 'corrupt.zip');
    try {
      await importZipArchive(corrupt);
      return false;
    } catch (error) {
      return error instanceof Error;
    }
  });

  await checkAsync('rejects a valid ZIP with no HTML entries', async () => {
    const zip = new JSZip();
    zip.file('readme.txt', 'not an HTML artifact');
    const blob = await zip.generateAsync({ type: 'blob' });
    try {
      await importZipArchive(asNamedFile(blob, 'no-html.zip'));
      return false;
    } catch (error) {
      return error instanceof Error && error.message.includes('No .html files');
    }
  });

  console.log('\\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) {
    console.log('Failures: ' + failures.join(', '));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
