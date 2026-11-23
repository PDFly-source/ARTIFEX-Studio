import type { GiftMedia } from '@/types/gift';

/**
 * Client-side media pipeline.
 *
 * Photos are decoded, resized and re-encoded in the browser; recordings are
 * captured with MediaRecorder. Nothing is uploaded, the originals on disk are
 * never modified, and every result is a data URL the project can carry offline.
 */

export const MAX_IMAGE_INPUT_BYTES = 12 * 1024 * 1024;
export const MAX_AUDIO_INPUT_BYTES = 4 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 1600;
export const MIN_IMAGE_DIMENSION = 64;
export const MAX_PHOTOS = 3;
export const DEFAULT_MAX_RECORDING_MS = 15_000;

export function newMediaId(prefix = 'media'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function dataUrlByteSize(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const base64 = dataUrl.slice(comma + 1);
  return Math.floor((base64.length * 3) / 4);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface ImageProcessResult {
  media: GiftMedia | null;
  error?: string;
  warning?: string;
}

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('That image could not be read.'));
      image.src = url;
    });
    return image;
  } finally {
    // The element keeps the decoded bitmap; revoking the URL is safe afterwards.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Resize + re-encode a photo. WebP is preferred, JPEG is the fallback. */
export async function processImageFile(file: File): Promise<ImageProcessResult> {
  if (!file.type.startsWith('image/')) {
    return { media: null, error: 'That file is not an image.' };
  }
  if (file.size > MAX_IMAGE_INPUT_BYTES) {
    return {
      media: null,
      error: `That image is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_IMAGE_INPUT_BYTES)}.`,
    };
  }

  let image: HTMLImageElement;
  try {
    image = await loadImage(file);
  } catch (error) {
    return { media: null, error: (error as Error).message };
  }

  const { naturalWidth: width, naturalHeight: height } = image;
  if (width < MIN_IMAGE_DIMENSION || height < MIN_IMAGE_DIMENSION) {
    return { media: null, error: 'That image is too small to use.' };
  }
  if (width > 8000 || height > 8000) {
    return { media: null, error: 'That image is too large to process in the browser.' };
  }

  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { media: null, error: 'This browser cannot process images.' };
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, targetWidth, targetHeight);

  let dataUrl = '';
  let mimeType = 'image/webp';
  try {
    dataUrl = canvas.toDataURL('image/webp', 0.82);
    if (!dataUrl.startsWith('data:image/webp')) {
      mimeType = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    }
  } catch {
    mimeType = 'image/jpeg';
    dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  }

  if (!dataUrl || dataUrl === 'data:,') {
    return { media: null, error: 'This image could not be encoded.' };
  }

  const byteSize = dataUrlByteSize(dataUrl);
  return {
    media: {
      id: newMediaId('photo'),
      kind: 'photo',
      name: file.name.slice(0, 200),
      mimeType,
      dataUrl,
      byteSize,
      width: targetWidth,
      height: targetHeight,
      createdAt: Date.now(),
    },
    warning:
      byteSize > 1.5 * 1024 * 1024
        ? 'This photo is large after compression. Consider exporting a ZIP so the gift keeps its quality.'
        : undefined,
  };
}

/* ------------------------------------------------------------------- audio */

export function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

export function isRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The recording could not be read.'));
    reader.readAsDataURL(blob);
  });
}

export interface RecordingHandle {
  stop: () => Promise<GiftMedia | null>;
  cancel: () => void;
  maxDurationMs: number;
}

/**
 * Start a local recording. Microphone permission is requested only when this
 * function is called from an explicit user action, and every track is stopped
 * as soon as recording ends.
 */
export async function startVoiceRecording(
  options: { maxDurationMs?: number; onTick?: (elapsedMs: number) => void; onAutoStop?: () => void } = {}
): Promise<RecordingHandle> {
  if (!isRecordingSupported()) {
    throw new Error('Voice recording is not supported in this browser.');
  }
  const maxDurationMs = options.maxDurationMs ?? DEFAULT_MAX_RECORDING_MS;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickAudioMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  const startedAt = Date.now();
  let tickTimer = 0;
  let autoStopTimer = 0;
  let stopped = false;

  const stopTracks = () => {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // already stopped
      }
    });
  };

  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });

  recorder.start(250);

  if (options.onTick) {
    tickTimer = window.setInterval(() => {
      options.onTick?.(Date.now() - startedAt);
    }, 200);
  }
  if (options.onAutoStop) {
    autoStopTimer = window.setTimeout(() => options.onAutoStop?.(), maxDurationMs);
  }

  const cleanup = () => {
    window.clearInterval(tickTimer);
    window.clearTimeout(autoStopTimer);
    stopTracks();
  };

  return {
    maxDurationMs,
    cancel: () => {
      if (stopped) return;
      stopped = true;
      cleanup();
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    },
    stop: async () => {
      if (stopped) return null;
      stopped = true;
      const durationMs = Math.min(maxDurationMs, Date.now() - startedAt);
      cleanup();
      await new Promise<void>((resolve) => {
        recorder.addEventListener('stop', () => resolve(), { once: true });
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
      if (chunks.length === 0) return null;
      const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
      if (blob.size > MAX_AUDIO_INPUT_BYTES) {
        throw new Error(
          `That recording is ${formatBytes(blob.size)}, over the ${formatBytes(MAX_AUDIO_INPUT_BYTES)} limit.`
        );
      }
      const dataUrl = await blobToDataUrl(blob);
      return {
        id: newMediaId('voice'),
        kind: 'audio',
        name: 'voice-note',
        mimeType: blob.type || 'audio/webm',
        dataUrl,
        byteSize: blob.size,
        durationMs,
        createdAt: Date.now(),
      };
    },
  };
}

/** Read a user-selected audio file (no re-encoding, no upload). */
export async function processAudioFile(file: File): Promise<{ media: GiftMedia | null; error?: string }> {
  if (!file.type.startsWith('audio/')) {
    return { media: null, error: 'That file is not audio.' };
  }
  if (file.size > MAX_AUDIO_INPUT_BYTES) {
    return {
      media: null,
      error: `That audio file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_AUDIO_INPUT_BYTES)}.`,
    };
  }
  const dataUrl = await blobToDataUrl(file);
  return {
    media: {
      id: newMediaId('audio'),
      kind: 'audio',
      name: file.name.slice(0, 200),
      mimeType: file.type,
      dataUrl,
      byteSize: file.size,
      createdAt: Date.now(),
    },
  };
}
