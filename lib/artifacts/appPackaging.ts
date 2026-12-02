import JSZip from 'jszip';
import type { Artifact } from '@/types';
import { BASE_PATH } from '@/lib/basePath';

const MAX_LIVE_URL_LENGTH = 900_000;
function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
export async function createArtifactLiveUrl(artifact: Artifact): Promise<string> {
  const payload = JSON.stringify({ schema: 'artifex-live-artifact', version: 1, title: artifact.title, description: artifact.description, source: artifact.source, splashScreen: artifact.splashScreen ?? null });
  const bytes = new TextEncoder().encode(payload);
  let encoded: string;
  let compression = 'plain';
  if ('CompressionStream' in window) {
    try {
      const compressed = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
      encoded = bytesToBase64Url(new Uint8Array(compressed));
      compression = 'gzip';
    } catch { encoded = bytesToBase64Url(bytes); }
  } else encoded = bytesToBase64Url(bytes);
  const url = new URL(BASE_PATH + '/live/', window.location.origin);
  url.hash = 'v=1&compression=' + compression + '&data=' + encoded;
  if (url.toString().length > MAX_LIVE_URL_LENGTH) throw new Error('This artifact is too large for a portable live link. Download the standalone HTML or app package instead.');
  return url.toString();
}
function escapeAttribute(value: string): string { return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
export function buildArtifactHtmlWithSplash(artifact: Pick<Artifact, 'source' | 'splashScreen' | 'title'>): string {
  const splash = artifact.splashScreen;
  const image = splash?.enabled ? splash.imageDataUrl : null;
  if (!image || !/^data:image\/(?:png|jpeg|webp);base64,/i.test(image)) return artifact.source;
  const background = /^#[0-9a-f]{6}$/i.test(splash?.backgroundColor || '') ? splash!.backgroundColor : '#080B18';
  const duration = Math.min(6000, Math.max(600, Number(splash?.durationMs) || 1800));
  const overlay = [
    '<div id="artifex-launch-splash" role="status" aria-label="Launching ' + escapeAttribute(artifact.title) + '"><img src="' + escapeAttribute(image) + '" alt="" /></div>',
    '<style>#artifex-launch-splash{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:' + background + ';opacity:1;visibility:visible;transition:opacity .32s ease,visibility .32s ease}#artifex-launch-splash img{display:block;width:100%;height:100%;object-fit:contain}#artifex-launch-splash.is-hidden{opacity:0;visibility:hidden;pointer-events:none}@media(prefers-reduced-motion:reduce){#artifex-launch-splash{transition:none}}</style>',
    '<script>(()=>{const s=document.getElementById("artifex-launch-splash");if(!s)return;let h=false;const hide=()=>{if(h)return;h=true;s.classList.add("is-hidden");window.setTimeout(()=>s.remove(),400)};window.addEventListener("load",()=>window.setTimeout(hide,' + duration + '),{once:true});window.setTimeout(hide,' + (duration + 1800) + ')})();</script>',
  ].join('\\n');
  if (/<\/body\s*>/i.test(artifact.source)) return artifact.source.replace(/<\/body\s*>/i, overlay + '\\n</body>');
  return artifact.source + '\\n' + overlay;
}
function safeSlug(value: string): string { return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'artifact'; }
function safeDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function makeInstallableHtml(artifact: Artifact): string {
  let html = buildArtifactHtmlWithSplash(artifact);
  const requestedBackground = artifact.splashScreen?.backgroundColor || '#080B18';
  const bg = /^#[0-9a-f]{6}$/i.test(requestedBackground) ? requestedBackground : '#080B18';
  const manifestLink = '<link rel="manifest" href="./manifest.webmanifest"><meta name="theme-color" content="' + bg + '">';
  const headPattern = new RegExp('</head\\s*>', 'i');
  const bodyPattern = new RegExp('</body\\s*>', 'i');
  if (headPattern.test(html)) html = html.replace(headPattern, manifestLink + '\n</head>');
  else html = manifestLink + '\n' + html;
  const workerScript = '<script src="./register-service-worker.js"></script>';
  if (bodyPattern.test(html)) return html.replace(bodyPattern, workerScript + '\n</body>');
  return html + '\n' + workerScript;
}

export async function buildArtifactAppKitZip(artifact: Artifact): Promise<Blob> {
  const zip = new JSZip();
  const slug = safeSlug(artifact.title);
  const appId = 'com.artifex.apps.' + slug.replace(/-/g, '');
  const web = zip.folder('www');
  if (!web) throw new Error('Could not create the web app package.');
  const appHtml = makeInstallableHtml(artifact);
  web.file('index.html', appHtml);
  const requestedBackground = artifact.splashScreen?.backgroundColor || '#080B18';
  const bg = /^#[0-9a-f]{6}$/i.test(requestedBackground) ? requestedBackground : '#080B18';
  const appIconMatch = artifact.appIconDataUrl?.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  const appIconExtension = appIconMatch?.[1]?.toLowerCase() === 'jpeg' ? 'jpg' : appIconMatch?.[1]?.toLowerCase();
  const splashImageMatch = artifact.splashScreen?.imageDataUrl?.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  const splashExtension = splashImageMatch?.[1]?.toLowerCase() === 'jpeg' ? 'jpg' : splashImageMatch?.[1]?.toLowerCase();
  const manifest = {
    name: artifact.title,
    short_name: artifact.title.slice(0, 24),
    description: artifact.description || artifact.title,
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: bg,
    theme_color: bg,
    icons: appIconMatch ? [{ src: './resources/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] : [],
  };
  web.file('manifest.webmanifest', JSON.stringify(manifest, null, 2));
  web.file('service-worker.js', `const CACHE_NAME = 'artifex-${slug}-v1';
const APP_SHELL = ['./', './index.html', './manifest.webmanifest'];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)); }
    return response;
  }).catch(() => caches.match('./index.html'))));
});
`);
  web.file('register-service-worker.js', `if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch((error) => console.warn('Offline install unavailable:', error)));
}
`);
  if (appIconMatch && appIconExtension === 'png') {
    zip.file('assets/icon-only.png', appIconMatch[2], { base64: true });
    web.file('resources/icon.png', appIconMatch[2], { base64: true });
  }
  if (splashImageMatch && splashExtension === 'png') {
    zip.file('assets/splash.png', splashImageMatch[2], { base64: true });
    web.file('resources/splash.png', splashImageMatch[2], { base64: true });
  }
  zip.file('capacitor.config.ts', `import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: '${appId}',
  appName: ${JSON.stringify(artifact.title)},
  webDir: 'www',
  bundledWebRuntime: false,
  plugins: { SplashScreen: { launchShowDuration: ${artifact.splashScreen?.enabled ? Math.min(6000, Math.max(600, artifact.splashScreen.durationMs || 1800)) : 0}, launchAutoHide: true, backgroundColor: '${bg}', showSpinner: false, androidSplashResourceName: 'splash', androidScaleType: 'CENTER_INSIDE' } }
};
export default config;
`);
  zip.file('scripts/copy-android-splash.mjs', `import { access, copyFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const root = process.cwd();
const sourceDir = resolve(root, 'www/resources');
const targetDir = resolve(root, 'android/app/src/main/res/drawable-nodpi');
let copied = false;
for (const extension of ['png', 'jpg', 'webp']) {
  const source = resolve(sourceDir, 'splash.' + extension);
  try { await access(source); await mkdir(targetDir, { recursive: true }); await copyFile(source, resolve(targetDir, 'splash.' + extension)); console.log('Installed native splash resource: splash.' + extension); copied = true; break; }
  catch (error) { if (error?.code !== 'ENOENT') throw error; }
}
if (!copied) console.log('No custom splash image found; keeping the default Android splash.');
`);
  zip.file('.gitignore', `node_modules/
android/
dist/
*.jks
*.keystore
*.p12
*.pem
.env
.env.*
!.env.example
`);
  zip.file('package.json', JSON.stringify({ name: 'artifex-' + slug, version: '1.0.0', private: true, description: artifact.description || artifact.title + ' Android and installable web app', scripts: { android: 'npx cap sync android', 'android:open': 'npx cap open android', 'android:prepare': 'npx cap add android && npx cap sync android && npx capacitor-assets generate --android && node scripts/copy-android-splash.mjs', 'android:sync': 'npx cap sync android && npx capacitor-assets generate --android && node scripts/copy-android-splash.mjs', 'android:build': 'node scripts/copy-android-splash.mjs && cd android && ./gradlew assembleDebug', 'android:release': 'node scripts/build-release.mjs' }, dependencies: { '@capacitor/android': '^7.4.3', '@capacitor/core': '^7.4.3', '@capacitor/splash-screen': '^7.0.0' }, devDependencies: { '@capacitor/cli': '^7.4.3', '@capacitor/assets': '^3.0.5', typescript: '^5.9.3' } }, null, 2));
  zip.file('scripts/build-release.mjs', String.raw`import { existsSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const root = process.cwd();
const required = ['ARTIFEX_KEYSTORE_PATH', 'ARTIFEX_KEY_ALIAS', 'ARTIFEX_STORE_PASSWORD', 'ARTIFEX_KEY_PASSWORD'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  console.error('Missing signing environment variables: ' + missing.join(', '));
  console.error('See README.md → Secure release signing. Do not commit your keystore or passwords.');
  process.exit(1);
}
const keystore = resolve(process.env.ARTIFEX_KEYSTORE_PATH);
if (!existsSync(keystore)) {
  console.error('Keystore not found: ' + keystore);
  process.exit(1);
}
const androidDir = resolve(root, 'android');
if (!existsSync(resolve(androidDir, 'gradlew'))) {
  console.error('Android project missing. Run npm run android:prepare first.');
  process.exit(1);
}
const gradleFile = resolve(androidDir, 'app/build.gradle');
if (!existsSync(gradleFile)) {
  console.error('Android app Gradle file is missing.');
  process.exit(1);
}
let gradleSource = (await import('node:fs')).readFileSync(gradleFile, 'utf8');
if (process.env.TERMUX_VERSION && process.env.PREFIX) {
  const nativeAapt2 = resolve(process.env.PREFIX, 'bin/aapt2');
  if (!existsSync(nativeAapt2)) {
    console.error('Termux native aapt2 not found. Install the Termux android-sdk package before building.');
    process.exit(1);
  }
  const propertiesFile = resolve(androidDir, 'gradle.properties');
  const fs = await import('node:fs');
  const existingProperties = existsSync(propertiesFile) ? fs.readFileSync(propertiesFile, 'utf8') : '';
  if (!existingProperties.includes('android.aapt2FromMavenOverride=')) {
    fs.appendFileSync(propertiesFile, '\nandroid.aapt2FromMavenOverride=' + nativeAapt2 + '\n');
  }
}
const buildTypesIndex = gradleSource.indexOf('buildTypes {');
if (buildTypesIndex < 0) {
  console.error('Could not locate Android buildTypes block; refusing to create an unsigned release.');
  process.exit(1);
}
if (!gradleSource.includes('signingConfigs {')) {
  const signing = 'signingConfigs {\n        release {\n            storeFile file(System.getenv(\'ARTIFEX_KEYSTORE_PATH\'))\n            storePassword System.getenv(\'ARTIFEX_STORE_PASSWORD\')\n            keyAlias System.getenv(\'ARTIFEX_KEY_ALIAS\')\n            keyPassword System.getenv(\'ARTIFEX_KEY_PASSWORD\')\n        }\n    }\n    ';
  gradleSource = gradleSource.slice(0, buildTypesIndex) + signing + gradleSource.slice(buildTypesIndex);
} else if (!/signingConfigs\s*\{[\s\S]*?release\s*\{/.test(gradleSource)) {
  const signingStart = gradleSource.indexOf('signingConfigs {') + 'signingConfigs {'.length;
  const releaseSigning = '\n        release {\n            storeFile file(System.getenv(\'ARTIFEX_KEYSTORE_PATH\'))\n            storePassword System.getenv(\'ARTIFEX_STORE_PASSWORD\')\n            keyAlias System.getenv(\'ARTIFEX_KEY_ALIAS\')\n            keyPassword System.getenv(\'ARTIFEX_KEY_PASSWORD\')\n        }\n    ';
  gradleSource = gradleSource.slice(0, signingStart) + releaseSigning + gradleSource.slice(signingStart);
}
const currentBuildTypesIndex = gradleSource.indexOf('buildTypes {');
const releaseIndex = gradleSource.indexOf('release {', currentBuildTypesIndex);
if (releaseIndex < 0) {
  console.error('Could not locate release build type; refusing to create an unsigned release.');
  process.exit(1);
}
const releaseOpenBrace = gradleSource.indexOf('{', releaseIndex) + 1;
const releaseCloseBrace = gradleSource.indexOf('\n        }', releaseOpenBrace);
if (releaseCloseBrace < 0) {
  console.error('Could not safely locate release build type body.');
  process.exit(1);
}
const releaseBody = gradleSource.slice(releaseOpenBrace, releaseCloseBrace);
if (!releaseBody.includes('signingConfig signingConfigs.release')) {
  gradleSource = gradleSource.slice(0, releaseOpenBrace) + '\n            signingConfig signingConfigs.release' + gradleSource.slice(releaseOpenBrace);
}
  (await import('node:fs')).writeFileSync(gradleFile, gradleSource);
const env = { ...process.env, ARTIFEX_KEYSTORE_PATH: keystore };
const gradle = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const result = spawnSync(gradle, ['assembleRelease'], { cwd: androidDir, env, stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);
const apk = resolve(androidDir, 'app/build/outputs/apk/release/app-release.apk');
if (!existsSync(apk)) {
  console.error('Release APK was not created at the expected path.');
  process.exit(1);
}
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
let apksigner;
if (process.env.TERMUX_VERSION) {
  const lookup = spawnSync('which', ['apksigner'], { encoding: 'utf8' });
  if (lookup.status === 0 && lookup.stdout.trim()) apksigner = lookup.stdout.trim().split(/\r?\n/)[0];
}
if (!apksigner && sdk) {
  const buildTools = resolve(sdk, 'build-tools');
  if (existsSync(buildTools)) {
    const versions = readdirSync(buildTools).sort().reverse();
    for (const version of versions) {
      const candidate = resolve(buildTools, version, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner');
      if (existsSync(candidate)) { apksigner = candidate; break; }
    }
  }
}
if (!apksigner) {
  const lookup = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['apksigner'], { encoding: 'utf8' });
  if (lookup.status === 0 && lookup.stdout.trim()) apksigner = lookup.stdout.trim().split(/\r?
/)[0];
}
if (apksigner) {
  const verify = spawnSync(apksigner, ['verify', '--verbose', apk], { stdio: 'inherit' });
  if (verify.status !== 0) {
    console.error('APK signature verification failed; refusing to publish this APK.');
    process.exit(1);
  }
} else {
  console.error('Android SDK apksigner is required for release verification. Install Android SDK Build Tools; refusing to publish an unverified APK.');
  process.exit(1);
}
const outDir = resolve(root, 'dist');
mkdirSync(outDir, { recursive: true });
const out = resolve(outDir, basename(apk));
copyFileSync(apk, out);
const digest = createHash('sha256').update(await import('node:fs').then(({ readFileSync }) => readFileSync(out))).digest('hex');
console.log('Signed release APK: ' + out);
console.log('SHA-256: ' + digest);
`);
  zip.file('README.md', '# ' + artifact.title + '\n\nGenerated by ARTIFEX Studio.\n\nIncludes your standalone HTML5 app, configured launch splash, offline web manifest and Capacitor Android project starter.\n\n## Install as a web app\n1. Host the contents of the www/ folder on an HTTPS static host.\n2. Open the hosted URL in Chrome on Android.\n3. Use the browser menu to install the app or add it to the home screen.\n\n## Build an Android APK\nThis ZIP is an Android app kit, not a prebuilt APK. Compile and sign it with an Android build environment and your own private signing key.\n\n### Android phone (Termux)\n1. Install Termux from its official F-Droid page or official GitHub releases.\n2. Update packages and install Node.js, Java 21, Android SDK tools and apksigner using the official Termux package repository.\n3. Keep the project in Termux private home (not /sdcard), install npm dependencies, then run npm run android:prepare.\n4. Configure Android SDK platform/build-tools and verify the required executables support your phone architecture.\n5. Run npm run android:release with your own private keystore settings. If native tools or device limits prevent the build, retain the error log and stop; do not bypass signature or SDK checks.\n\n### PC (optional)\n1. Install Node.js 20+ and Android Studio with Android SDK.\n2. Run npm install, then npm run android:prepare.\n3. Run npm run android:open to build in Android Studio, or npm run android:build for a debug APK.\n4. Run npm run android:sync after changing splash artwork.\n\n## Secure release signing\nCreate and keep a private release keystore outside this project. Back it up securely. Never upload the keystore or passwords to GitHub or ARTIFEX Studio. Set ARTIFEX_KEYSTORE_PATH, ARTIFEX_KEY_ALIAS, ARTIFEX_STORE_PASSWORD and ARTIFEX_KEY_PASSWORD locally, then run npm run android:release. The release script verifies the APK signature with Android SDK apksigner before publishing it in dist/.\n\nAndroid 12+ may apply the system splash-screen icon treatment and limit custom full-screen artwork. Keep Google Play Protect enabled; this project does not bypass Android security protections.\n');
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export async function downloadArtifactAppKit(artifact: Artifact): Promise<void> {
  const blob = await buildArtifactAppKitZip(artifact);
  safeDownload(blob, safeSlug(artifact.title) + '-android-app-kit.zip');
}
export async function decodeLiveArtifactPayload(data: string, compression: string): Promise<{ title: string; description: string; source: string; splashScreen: Artifact['splashScreen'] }> {
  const bytes = base64UrlToBytes(data);
  let output = bytes;
  if (compression === 'gzip') {
    if (!('DecompressionStream' in window)) throw new Error('This browser cannot open compressed live artifact links. Please use a recent Chrome or Edge version.');
    output = new Uint8Array(await new Response(new Blob([new Uint8Array(bytes).buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  const payload = JSON.parse(new TextDecoder().decode(output)) as { schema?: string; version?: number; title?: string; description?: string; source?: string; splashScreen?: Artifact['splashScreen'] };
  if (payload.schema !== 'artifex-live-artifact' || payload.version !== 1 || typeof payload.source !== 'string' || !payload.source) throw new Error('This live artifact link is invalid or unsupported.');
  return { title: payload.title || 'ARTIFEX Artifact', description: payload.description || '', source: payload.source, splashScreen: payload.splashScreen ?? null };
}
