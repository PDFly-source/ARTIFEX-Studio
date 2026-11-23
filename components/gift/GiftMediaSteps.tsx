'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, Mic, Square, Trash2, Upload, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import type { GiftMedia, GiftProject } from '@/types/gift';
import { Button } from '@/components/shared/ui';
import {
  DEFAULT_MAX_RECORDING_MS,
  MAX_IMAGE_DIMENSION,
  MAX_PHOTOS,
  formatBytes,
  isRecordingSupported,
  processAudioFile,
  processImageFile,
  startVoiceRecording,
  type RecordingHandle,
} from '@/lib/gift/media';

/** Step 6 & 7 — photos and voice note. All processing stays in the browser. */
export function GiftPhotoStep({
  project,
  onChange,
}: {
  project: GiftProject;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const replaceRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);

  const totalBytes = project.photos.reduce((sum, photo) => sum + photo.byteSize, 0);

  const handleFiles = useCallback(
    async (files: FileList | null, targetIndex: number | null = null) => {
      if (!files || files.length === 0) return;
      const remaining = targetIndex === null ? MAX_PHOTOS - project.photos.length : 1;
      if (remaining <= 0) {
        toast.error(`Only ${MAX_PHOTOS} photographs can be embedded in one gift.`);
        return;
      }
      setBusy(true);
      const next: GiftMedia[] = [];
      for (const file of Array.from(files).slice(0, remaining)) {
        const result = await processImageFile(file);
        if (result.error) toast.error(`${file.name}: ${result.error}`);
        else if (result.media) {
          next.push(result.media);
          if (result.warning) toast.warning(result.warning);
        }
      }
      if (next.length > 0) {
        if (targetIndex === null) {
          onChange({ photos: [...project.photos, ...next] });
        } else {
          // Replace in place so the slot the recipient sees does not move.
          onChange({
            photos: project.photos.map((photo, index) => (index === targetIndex ? next[0] : photo)),
          });
          toast.success('Photograph replaced. The original file on your device is untouched.');
        }
      }
      setBusy(false);
      setReplaceIndex(null);
      if (inputRef.current) inputRef.current.value = '';
      if (replaceRef.current) replaceRef.current.value = '';
    },
    [onChange, project.photos]
  );

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Photographs</h3>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Up to {MAX_PHOTOS} photos. Images are resized to {MAX_IMAGE_DIMENSION}px and re-encoded in your browser
          (WebP where supported, JPEG otherwise), then stored as data URLs. Nothing is uploaded.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {project.photos.map((photo, index) => (
          <div
            key={photo.id}
            className="group relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            data-photo-slot={index + 1}
          >
            <img src={photo.dataUrl} alt={`Photograph ${index + 1}`} className="h-36 w-full object-cover" />
            <div className="px-2 py-1.5 text-[11px] text-[var(--text-secondary)]">
              <div className="truncate">{photo.name || `Photo ${index + 1}`}</div>
              <div className="mt-0.5 flex items-center justify-between gap-2 font-mono">
                <span>
                  {photo.width && photo.height ? `${photo.width}×${photo.height}` : photo.mimeType}
                </span>
                <span>{formatBytes(photo.byteSize)}</span>
              </div>
            </div>
            <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <button
                type="button"
                onClick={() => {
                  setReplaceIndex(index);
                  replaceRef.current?.click();
                }}
                className="rounded-lg bg-black/60 p-1.5 text-white"
                aria-label={`Replace photograph ${index + 1}`}
              >
                <ImagePlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onChange({ photos: project.photos.filter((p) => p.id !== photo.id) })}
                className="rounded-lg bg-black/60 p-1.5 text-white"
                aria-label={`Remove photograph ${index + 1}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}

        {project.photos.length < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="flex h-[172px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-main)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <ImagePlus className="h-5 w-5" />
            {busy ? 'Processing…' : 'Add photographs'}
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={replaceRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files, replaceIndex)}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
        <span>
          {project.photos.length} of {MAX_PHOTOS} photos · {formatBytes(totalBytes)} embedded
        </span>
        {project.photos.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              onChange({ photos: [] });
              toast.success('All photographs removed from this project.');
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove all
          </Button>
        )}
      </div>

      <p className="text-[11px] text-[var(--text-secondary)]">
        Large media can make a share link too long. Gift Studio warns you before exporting an oversized file and
        never drops your photos silently.
      </p>
    </div>
  );
}

export function GiftVoiceStep({
  project,
  onChange,
}: {
  project: GiftProject;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  const [recording, setRecording] = useState<RecordingHandle | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const supported = isRecordingSupported();

  useEffect(() => {
    return () => {
      recording?.cancel();
    };
  }, [recording]);

  const begin = useCallback(async () => {
    setError(null);
    setElapsed(0);
    try {
      const handle = await startVoiceRecording({
        maxDurationMs: DEFAULT_MAX_RECORDING_MS,
        onTick: setElapsed,
        onAutoStop: () => {
          // Auto-stop at the limit; the user still confirms by pressing stop.
          setError('Maximum length reached — press stop to keep this recording.');
        },
      });
      setRecording(handle);
    } catch (err) {
      setError(
        (err as Error).message ||
          'Microphone permission was not granted. You can upload an audio file instead.'
      );
    }
  }, []);

  const finish = useCallback(async () => {
    if (!recording) return;
    try {
      const media = await recording.stop();
      setRecording(null);
      setElapsed(0);
      if (media) {
        onChange({ voiceNote: media });
        toast.success('Voice note recorded locally.');
      }
    } catch (err) {
      setRecording(null);
      setError((err as Error).message);
    }
  }, [onChange, recording]);

  const cancel = useCallback(() => {
    recording?.cancel();
    setRecording(null);
    setElapsed(0);
  }, [recording]);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Voice note (optional)</h3>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Up to {Math.round(DEFAULT_MAX_RECORDING_MS / 1000)} seconds. The microphone is requested only when you
          press record, the recording stays on this device and is embedded into the gift package.
        </p>
      </div>

      {project.voiceNote ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span className="flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5" />
              {project.voiceNote.durationMs
                ? `${Math.round(project.voiceNote.durationMs / 1000)}s recording`
                : 'Audio attached'}
              <span className="font-mono">· {formatBytes(project.voiceNote.byteSize)}</span>
            </span>
            <Button size="sm" variant="ghost" onClick={() => onChange({ voiceNote: null })}>
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </Button>
          </div>
          <audio className="mt-2 w-full" controls src={project.voiceNote.dataUrl} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {!recording ? (
            <Button variant="primary" onClick={begin} disabled={!supported}>
              <Mic className="h-4 w-4" />
              Record voice note
            </Button>
          ) : (
            <>
              <Button variant="danger" onClick={finish}>
                <Square className="h-4 w-4" />
                Stop and keep
              </Button>
              <Button variant="ghost" onClick={cancel}>
                Cancel
              </Button>
              <span className="font-mono text-xs text-[var(--text-secondary)]">
                {(elapsed / 1000).toFixed(1)}s / {Math.round(DEFAULT_MAX_RECORDING_MS / 1000)}s
              </span>
            </>
          )}
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" />
            Upload audio
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              const result = await processAudioFile(file);
              if (result.error) setError(result.error);
              else if (result.media) onChange({ voiceNote: result.media });
            }}
          />
        </div>
      )}

      {!supported && (
        <p className="text-[11px] text-[var(--status-warning)]">
          This browser does not expose MediaRecorder here, so recording is unavailable. Uploading an audio file
          still works.
        </p>
      )}
      {error && <p className="text-[11px] text-[var(--status-error)]">{error}</p>}
      <p className="text-[11px] text-[var(--text-secondary)]">
        Microphone access needs a secure (https) page. No audio is ever uploaded or analysed elsewhere.
      </p>
    </div>
  );
}
