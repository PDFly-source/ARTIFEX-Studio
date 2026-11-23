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

/* ------------------------------------------------------- export validation */

/** Bytes above this produce a warning; above the hard limit they block export. */
export const LARGE_EXPORT_WARNING_BYTES = 4 * 1024 * 1024;
export const MAX_EXPORT_BYTES = 24 * 1024 * 1024;

export interface GiftExportValidation {
  /** False only when the document cannot be shipped at all. */
  ok: boolean;
  /** Blocking problems — the export must not be produced. */
  errors: string[];
  /** Non-blocking problems the creator should see before downloading. */
  warnings: string[];
  /** Size of the generated standalone document in bytes. */
  bytes: number;
  /** Size of the embedded media alone. */
  mediaBytes: number;
  /** Number of embedded data-URL media items. */
  mediaCount: number;
  /** True when the document exceeds the "large package" threshold. */
  isLarge: boolean;
}

function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).length;
  return value.length;
}

/**
 * Inspect the generated standalone document before it is handed to the user.
 *
 * This is a real check of the artefact that gets downloaded, not of the project
 * record: unresolved placeholders, network references and absurd sizes are
 * caught here so a broken gift is never exported silently.
 */
export function validateGiftExport(project: GiftProject): GiftExportValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  let html = '';

  try {
    html = renderGiftDocument(project, { standalone: true });
  } catch (error) {
    return {
      ok: false,
      errors: [`The gift could not be rendered: ${(error as Error).message}`],
      warnings,
      bytes: 0,
      mediaBytes: 0,
      mediaCount: 0,
      isLarge: false,
    };
  }

  const bytes = utf8ByteLength(html);
  const mediaMatches = html.match(/data:(?:image|audio)\/[a-z0-9.+-]+;base64,/gi) ?? [];
  const mediaCount = mediaMatches.length;
  const mediaBytes = project.photos.reduce((sum, photo) => sum + photo.byteSize, 0)
    + (project.voiceNote?.byteSize ?? 0)
    + project.songs.reduce((sum, song) => sum + (song.audioDataUrl ? song.audioDataUrl.length : 0), 0);

  if (!/^<!doctype html>/i.test(html.trimStart())) errors.push('The export is missing a doctype.');
  if (!html.includes('<style>')) errors.push('The export has no inline styles, so it would render unstyled.');
  if (!html.includes('data-gift-template=')) errors.push('The export lost its template marker.');
  // CSS closes nested blocks with `}}`, so the check has to match the
  // placeholder grammar rather than the raw braces.
  if (/\{\{[A-Z0-9_]+(?:\|[^}]*)?\}\}/.test(html)) {
    errors.push('The export still contains unresolved {{VARIABLE}} placeholders.');
  }
  if (!project.recipientName.trim()) {
    warnings.push('No recipient name is set, so the gift reads generically.');
  }

  // Only data: URLs and the SVG namespace are allowed; anything else would be
  // a network request from a gift that promises to work offline.
  const withoutData = html.replace(/data:[^"')\s]+/g, '');
  const remote = withoutData.match(/https?:\/\/(?!www\.w3\.org)[^\s"'<>]+/gi);
  if (remote && remote.length > 0) {
    errors.push(`The export references ${remote.length} external URL(s); gifts must work offline.`);
  }

  if (html.includes('src=\"\"')) {
    // A template may legitimately omit a block; an empty src is the real smell.
    warnings.push('Some media slots are empty, so the gift will show its text-only layout.');
  }

  if (bytes > MAX_EXPORT_BYTES) {
    errors.push(
      `The gift is ${(bytes / (1024 * 1024)).toFixed(1)} MB, over the ${(MAX_EXPORT_BYTES / (1024 * 1024)).toFixed(0)} MB single-file limit. Remove a photo or export without the voice note.`
    );
  } else if (bytes > LARGE_EXPORT_WARNING_BYTES) {
    warnings.push(
      `This gift is ${(bytes / (1024 * 1024)).toFixed(1)} MB. It will open fine, but sharing the file may be slow.`
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    bytes,
    mediaBytes,
    mediaCount,
    isLarge: bytes > LARGE_EXPORT_WARNING_BYTES,
  };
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
