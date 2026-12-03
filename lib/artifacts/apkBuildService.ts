import type { Artifact } from '@/types';
import JSZip from 'jszip';
import { buildArtifactAppKitZip } from '@/lib/artifacts/appPackaging';
import { saveApkBuild, type ApkBuildMetadata } from '@/lib/apk-builder/buildHistory';

const BUILDER_URL = 'https://artifex-apk-builder.sbn50088.workers.dev';
const POLL_INTERVAL_MS = 6000;
const BUILD_TIMEOUT_MS = 36 * 60 * 1000;

interface BuildJobResponse {
  jobId: string;
  status: string;
  jobToken: string;
  error?: string;
  githubStatus?: number;
  githubDetail?: string;
}

export interface ApkBuildResult extends ApkBuildMetadata {
  jobId: string;
  fileName: string;
  size: number;
  sha256: string;
  historySaved: boolean;
}

export async function buildAndDownloadApkPackage(
  zip: Blob,
  appName: string,
  onStatus?: (message: string) => void,
  metadata?: Partial<ApkBuildMetadata>
): Promise<ApkBuildResult> {
  onStatus?.('Preparing your Android app package…');
  if (zip.size > 20 * 1024 * 1024) {
    throw new Error('This artifact package is larger than the 20 MiB cloud-build limit.');
  }

  onStatus?.('Uploading this artifact securely for a temporary build…');
  const submitted = await fetch(BUILDER_URL + '/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: zip,
  });
  const job = (await submitted.json().catch(() => ({}))) as BuildJobResponse;
  if (!submitted.ok || !job.jobId || !job.jobToken) {
    const detail = [job.error, job.githubStatus ? `GitHub HTTP ${job.githubStatus}` : '', job.githubDetail || ''].filter(Boolean).join(' — ');
    throw new Error(detail || `Could not start the Android build (HTTP ${submitted.status}). Check the cloud builder configuration.`);
  }

  onStatus?.('Build queued. Compiling Android APK…');
  const startedAt = Date.now();
  while (Date.now() - startedAt < BUILD_TIMEOUT_MS) {
    await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
    const statusResponse = await fetch(BUILDER_URL + '/jobs/' + encodeURIComponent(job.jobId), {
      cache: 'no-store',
      headers: { 'X-Job-Token': job.jobToken },
    });
    const status = (await statusResponse.json().catch(() => ({}))) as {
      status?: string;
      resultReady?: boolean;
      error?: string;
    };
    if (statusResponse.status === 404) throw new Error('The temporary build job expired. Please start a new build.');
    if (status.status === 'failed') throw new Error(status.error || 'Android build failed. Open the GitHub Actions build log for details.');
    if (!statusResponse.ok) throw new Error(status.error || 'Could not check the Android build status.');
    if (status.resultReady || status.status === 'complete') {
      onStatus?.('APK ready. Downloading and verifying the file…');
      const download = await fetch(BUILDER_URL + '/jobs/' + encodeURIComponent(job.jobId) + '/download', {
        cache: 'no-store',
        headers: { 'X-Job-Token': job.jobToken },
      });
      if (!download.ok) throw new Error('The APK is not available for download yet.');
      const apk = await download.blob();
      const signature = new Uint8Array(await apk.slice(0, 4).arrayBuffer());
      const isZip = signature[0] === 0x50 && signature[1] === 0x4b && signature[2] === 0x03 && signature[3] === 0x04;
      if (apk.size < 1024 || !isZip || (apk.type && apk.type !== 'application/vnd.android.package-archive')) {
        throw new Error('The build returned an invalid APK file.');
      }
      onStatus?.('Inspecting Android package structure…');
      let apkArchive: JSZip;
      try {
        apkArchive = await JSZip.loadAsync(apk, { checkCRC32: true, createFolders: false });
      } catch {
        throw new Error('The downloaded APK ZIP archive is corrupt or incomplete.');
      }
      const apkEntries = Object.keys(apkArchive.files);
      if (!apkArchive.file('AndroidManifest.xml') || !apkEntries.some(path => /^classes(?:\\d+)?\\.dex$/.test(path))) {
        throw new Error('The downloaded file is a ZIP, but it is missing required Android APK manifest or DEX files.');
      }
      onStatus?.('APK structure verified. Calculating SHA-256 checksum…');
      const digest = await crypto.subtle.digest('SHA-256', await apk.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const fileName = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) + '.apk';
      const buildMetadata: ApkBuildMetadata = {
        appName,
        packageId: metadata?.packageId || 'unknown',
        versionName: metadata?.versionName || '1.0.0',
        versionCode: metadata?.versionCode || 1,
      };
      const historySaved = await saveApkBuild({
        id: job.jobId,
        ...buildMetadata,
        builtAt: new Date().toISOString(),
        size: apk.size,
        sha256,
        fileName,
        apk,
      });
      const url = URL.createObjectURL(apk);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      onStatus?.(historySaved ? 'APK downloaded and saved to local build history.' : 'APK downloaded; local history storage is unavailable.');
      return { jobId: job.jobId, ...buildMetadata, fileName, size: apk.size, sha256, historySaved };
    }
    onStatus?.('Android build running… this can take several minutes.');
  }
  throw new Error('The Android build timed out. The temporary job will expire automatically.');
}

export async function buildAndDownloadArtifactApk(artifact: Artifact, onStatus?: (message: string) => void): Promise<ApkBuildResult> {
  onStatus?.('Preparing your selected artifact…');
  const zip = await buildArtifactAppKitZip(artifact);
  return buildAndDownloadApkPackage(zip, artifact.title, onStatus, { packageId: 'unknown', versionName: '1.0.0', versionCode: 1 });
}
