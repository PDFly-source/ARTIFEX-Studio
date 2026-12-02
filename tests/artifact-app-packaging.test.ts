import JSZip from 'jszip';
import {
  buildArtifactAppKitZip,
  buildArtifactHtmlWithSplash,
  createArtifactLiveUrl,
  decodeLiveArtifactPayload,
} from '@/lib/artifacts/appPackaging';
import type { Artifact } from '@/types';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean, detail = '') {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name + (detail ? ' — ' + detail : '')); }
}

async function run() {
  const browser = {
    location: { origin: 'https://artifex.example.test' },
    CompressionStream: globalThis.CompressionStream,
    DecompressionStream: globalThis.DecompressionStream,
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  const source = '<!doctype html><html lang="en"><head><title>Demo</title></head><body><h1>Hello app</h1></body></html>';
  const splash = { enabled: true, imageDataUrl: 'data:image/png;base64,aGVsbG8=', backgroundColor: '#102030', durationMs: 2200 };
  const artifact = {
    id: 'art_test', title: 'Demo App', description: 'Test artifact', source,
    splashScreen: splash, appIconDataUrl: 'data:image/png;base64,aWNvbg==', thumbnail: null, collectionId: null, tags: [],
    isFavorite: false, isPinned: false, createdAt: 1, updatedAt: 1,
    currentVersionId: null, metadata: { byteSize: source.length, lineCount: 1, wordCount: 1, charCount: source.length, sourceFingerprint: 'x', hasExternalResources: false, externalResourceCount: 0, hasInlineScripts: false },
  } as Artifact;

  const html = buildArtifactHtmlWithSplash(artifact);
  check('splash overlay included in standalone HTML', html.includes('artifex-launch-splash') && html.includes(splash.imageDataUrl));
  check('splash background and duration applied', html.includes('#102030') && html.includes('2200'));
  check('original source content preserved', html.includes('<h1>Hello app</h1>'));
  check('disabled splash leaves source unchanged', buildArtifactHtmlWithSplash({ ...artifact, splashScreen: { ...splash, enabled: false } }) === source);

  const liveUrl = await createArtifactLiveUrl(artifact);
  const parsed = new URL(liveUrl);
  check('live URL uses static /live/ route', parsed.pathname.endsWith('/live/'));
  check('live payload stays in URL fragment', parsed.hash.includes('data=') && !parsed.search);
  const params = new URLSearchParams(parsed.hash.slice(1));
  const decoded = await decodeLiveArtifactPayload(params.get('data') || '', params.get('compression') || 'plain');
  check('live payload round-trips title and source', decoded.title === artifact.title && decoded.source === source);
  check('live payload preserves per-artifact splash', decoded.splashScreen?.imageDataUrl === splash.imageDataUrl);

  const zipBlob = await buildArtifactAppKitZip(artifact);
  const zip = await JSZip.loadAsync(zipBlob);
  const index = await zip.file('www/index.html')?.async('string');
  const manifest = await zip.file('www/manifest.webmanifest')?.async('string');
  const worker = await zip.file('www/service-worker.js')?.async('string');
  const nativeConfig = await zip.file('capacitor.config.ts')?.async('string');
  const readme = await zip.file('README.md')?.async('string');
  const nativeSplash = await zip.file('www/resources/splash.png')?.async('base64');
  const nativeIcon = await zip.file('www/resources/icon.png')?.async('base64');
  const splashCopyScript = await zip.file('scripts/copy-android-splash.mjs')?.async('string');
  const releaseBuildScript = await zip.file('scripts/build-release.mjs')?.async('string');
  const packageJson = JSON.parse((await zip.file('package.json')!.async('string')));
  check('app package contains standalone HTML', Boolean(index?.includes('<h1>Hello app</h1>')));
  check('app HTML links manifest and service worker', Boolean(index?.includes('manifest.webmanifest') && index.includes('register-service-worker.js')));
  check('app package includes installable web manifest', Boolean(manifest && JSON.parse(manifest).display === 'standalone'));
  check('app package includes offline service worker', Boolean(worker?.includes('caches.open')));
  check('Capacitor Android config contains app id and splash options', Boolean(nativeConfig?.includes('com.artifex.apps.demoapp') && nativeConfig.includes('launchShowDuration')));
  check('uploaded app icon is included in native asset resources', nativeIcon === 'aWNvbg==');
  const nativeIconSource = await zip.file('assets/icon-only.png')?.async('base64');
  check('Capacitor assets receives the documented icon-only source file', nativeIconSource === 'aWNvbg==');
  check('uploaded splash image is included as an Android drawable resource', nativeSplash === 'aGVsbG8=' && Boolean(nativeConfig?.includes("androidSplashResourceName: 'splash'")));
  check('Android setup automatically installs the uploaded splash resource', Boolean(splashCopyScript?.includes('drawable-nodpi') && packageJson.scripts['android:prepare']?.includes('copy-android-splash.mjs')));
  check('README explains APK build and signing requirements', Boolean(readme?.includes('Android Studio') && readme.includes('signing key')));
  check('release APK script requires a private keystore and passwords', Boolean(releaseBuildScript?.includes('ARTIFEX_KEYSTORE_PATH') && releaseBuildScript.includes('ARTIFEX_STORE_PASSWORD') && releaseBuildScript.includes('ARTIFEX_KEY_PASSWORD')));
  check('release APK script fails closed unless apksigner verifies the APK', Boolean(releaseBuildScript?.includes('apksigner') && releaseBuildScript.includes('refusing to publish an unverified APK')));
  check('release APK script creates an assembleRelease build and checksum', Boolean(releaseBuildScript?.includes('assembleRelease') && releaseBuildScript.includes('SHA-256')));
  check('release APK script supports Termux native aapt2 override', Boolean(releaseBuildScript?.includes('TERMUX_VERSION') && releaseBuildScript.includes('android.aapt2FromMavenOverride')));
  check('release APK script prefers Termux apksigner on Android phones', Boolean(releaseBuildScript?.includes("if (process.env.TERMUX_VERSION)") && releaseBuildScript.includes("spawnSync('which', ['apksigner']")));

  console.log('\\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
}
run().catch((error) => { console.error(error); process.exit(1); });
