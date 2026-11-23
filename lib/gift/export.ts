import JSZip from 'jszip';
import type { GiftProject } from '@/types/gift';
import { giftFileSlug, renderGiftDocument } from '@/lib/gift/render';
import { validatePayload } from '@/lib/gift/payload';

/**
 * Export pipeline. Every export is produced locally from the project record —
 * nothing is uploaded, and large media is never truncated: if a project is too
 * big for a URL, the user is offered the file-based route instead.
 */

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke after the browser has had a chance to start the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(filename: string, text: string, mime = 'text/html'): void {
  downloadBlob(filename, new Blob([text], { type: `${mime};charset=utf-8` }));
}

export function exportGiftHtml(project: GiftProject): string {
  const html = renderGiftDocument(project, { standalone: true });
  downloadText(`${giftFileSlug(project)}.html`, html);
  return html;
}

function extensionForMime(mime: string, fallback: string): string {
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('wav')) return 'wav';
  return fallback;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Standalone HTML plus the original media and project JSON, in one ZIP. */
export async function exportGiftZip(project: GiftProject): Promise<Blob> {
  const zip = new JSZip();
  const slug = giftFileSlug(project);

  zip.file(`${slug}.html`, renderGiftDocument(project, { standalone: true }));
  zip.file(`${slug}.project.json`, JSON.stringify({ format: 'artifex-gift-project', version: 2, project }, null, 2));

  const media = zip.folder('media');
  if (media) {
    project.photos.forEach((photo, index) => {
      const ext = extensionForMime(photo.mimeType, 'png');
      media.file(`photo-${index + 1}.${ext}`, dataUrlToBytes(photo.dataUrl));
    });
    if (project.voiceNote) {
      const ext = extensionForMime(project.voiceNote.mimeType, 'webm');
      media.file(`voice-note.${ext}`, dataUrlToBytes(project.voiceNote.dataUrl));
    }
    project.songs.forEach((song, index) => {
      if (!song.audioDataUrl) return;
      const ext = extensionForMime(song.audioDataUrl.slice(5, song.audioDataUrl.indexOf(';')), 'webm');
      media.file(`song-${index + 1}.${ext}`, dataUrlToBytes(song.audioDataUrl));
    });
  }

  zip.file(
    'README.txt',
    [
      'ARTIFEX Studio — Gift & Surprise Studio export',
      '',
      `Gift: ${project.title}`,
      `Recipient: ${project.recipientName || '(not set)'}`,
      `Template: ${project.templateId}`,
      `Exported: ${new Date().toISOString()}`,
      '',
      'Open the .html file in any modern browser. It works offline and makes no network requests.',
      'The project JSON can be imported back into Gift Studio to keep editing.',
      'Media files in /media are the originals as they were stored in the project.',
    ].join('\n')
  );

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export async function downloadGiftZip(project: GiftProject): Promise<void> {
  const blob = await exportGiftZip(project);
  downloadBlob(`${giftFileSlug(project)}.zip`, blob);
}

/** Batch export: one folder per gift inside a single ZIP. */
export async function downloadGiftBundle(projects: GiftProject[]): Promise<void> {
  const zip = new JSZip();
  const used = new Set<string>();
  for (const project of projects) {
    let slug = giftFileSlug(project);
    let suffix = 2;
    while (used.has(slug)) {
      slug = `${giftFileSlug(project)}-${suffix}`;
      suffix += 1;
    }
    used.add(slug);
    zip.file(`${slug}/${slug}.html`, renderGiftDocument(project, { standalone: true }));
    zip.file(
      `${slug}/${slug}.project.json`,
      JSON.stringify({ format: 'artifex-gift-project', version: 2, project }, null, 2)
    );
  }
  zip.file(
    'README.txt',
    `ARTIFEX Studio gift bundle\n${projects.length} gift(s)\nExported ${new Date().toISOString()}\n`
  );
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  downloadBlob(`artifex-gifts-${new Date().toISOString().slice(0, 10)}.zip`, blob);
}

export interface GiftImportResult {
  projects: GiftProject[];
  skipped: number;
  errors: string[];
}

/** Import one or more gift projects from JSON (single project, payload, or bundle). */
export async function importGiftProjects(file: File): Promise<GiftImportResult> {
  const result: GiftImportResult = { projects: [], skipped: 0, errors: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return { projects: [], skipped: 0, errors: ['That file is not valid JSON.'] };
  }

  const candidates: unknown[] = [];
  const root = raw as Record<string, unknown>;
  if (root && typeof root === 'object') {
    if (root.format === 'artifex-gift-project' && root.project) candidates.push(root.project);
    else if (root.projects && Array.isArray(root.projects)) candidates.push(...root.projects);
    else if (root.payload) candidates.push(root.payload);
    else if (root.v === 2 && root.project) candidates.push(root);
    else candidates.push(root);
  }

  for (const candidate of candidates) {
    const normalised = normaliseImport(candidate);
    if (normalised) result.projects.push(normalised);
    else {
      result.skipped += 1;
      result.errors.push('One entry was not a valid gift project.');
    }
  }

  if (candidates.length === 0) result.errors.push('No gift project found in that file.');
  return result;
}

function normaliseImport(candidate: unknown): GiftProject | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const obj = candidate as Record<string, unknown>;
  // Accept a raw project, a payload wrapper, or a payload with v/project.
  const payloadLike = obj.project ? obj : { v: 2, project: obj };
  const payload = validatePayload({ ...payloadLike, v: 2 });
  return payload ? payload.project : null;
}
