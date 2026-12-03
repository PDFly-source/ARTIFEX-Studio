import type { Artifact } from '@/types';
import { buildArtifactAppKitZip } from '@/lib/artifacts/appPackaging';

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

export async function buildAndDownloadApkPackage(
  zip: Blob,
  appName: string,
  onStatus?: (message: string) => void,
  options: { buildType?: "debug" | "release"; ownerToken?: string; keyAlias?: string } = {}
): Promise<void> {
  onStatus?.('Preparing your Android app package…');
  if (zip.size > 20 * 1024 * 1024) {
    throw new Error('This artifact package is larger than the 20 MiB cloud-build limit.');
  }

  onStatus?.('Uploading this artifact securely for a temporary build…');
  const buildType = options.buildType || "debug";
  if (buildType === "release" && (!options.ownerToken?.trim() || !options.keyAlias?.trim())) throw new Error("Owner token and configured key alias are required for signed release builds.");
  const query = new URLSearchParams({type: buildType});
  if (options.keyAlias) query.set("alias", options.keyAlias.trim());
  const submitted = await fetch(BUILDER_URL + '/jobs?' + query.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip', ...(buildType === 'release' ? { 'X-Owner-Build-Token': options.ownerToken!.trim() } : {}) },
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
      // KV writes can become visible on different edges at slightly different times.
      // Retry a short-lived 404 after the status endpoint has reported the result ready.
      let download: Response | null = null;
      for (let attempt = 0; attempt < 7; attempt += 1) {
        download = await fetch(BUILDER_URL + '/jobs/' + encodeURIComponent(job.jobId) + '/download', {
          cache: 'no-store',
          headers: { 'X-Job-Token': job.jobToken },
        });
        if (download.ok) break;
        if (download.status !== 404 && download.status < 500) {
          const detail = await download.clone().text().catch(() => '');
          throw new Error(detail.slice(0, 240) || `APK download request failed (HTTP ${download.status}).`);
        }
        if (attempt < 6) await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
      if (!download?.ok) {
        const detail = await download?.clone().text().catch(() => '') || '';
        throw new Error(detail.slice(0, 240) || 'APK result is still syncing. Please retry the download in a moment.');
      }
      const apk = await download.blob();
      if (apk.size < 1024 || apk.type !== 'application/vnd.android.package-archive') {
        throw new Error('The build returned an invalid APK file.');
      }
      const url = URL.createObjectURL(apk);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) + (buildType === 'release' ? '-release' : '-debug') + '.apk';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      onStatus?.('APK downloaded.');
      return;
    }
    onStatus?.('Android build running… this can take several minutes.');
  }
  throw new Error('The Android build timed out. The temporary job will expire automatically.');
}

export async function buildAndDownloadArtifactApk(artifact: Artifact, onStatus?: (message: string) => void): Promise<void> {
  onStatus?.('Preparing your selected artifact…');
  const zip = await buildArtifactAppKitZip(artifact);
  return buildAndDownloadApkPackage(zip, artifact.title, onStatus);
}
