'use client';

import React, { useRef } from 'react';
import { ImagePlus, Music, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import type { GiftEnvelope, GiftProject, GiftSong } from '@/types/gift';
import { Button, Input, Textarea } from '@/components/shared/ui';
import { formatBytes, processAudioFile, processImageFile } from '@/lib/gift/media';

/**
 * Template-specific content editors: envelopes, mixtape tracks and treasure
 * hunt clues. Only the editor matching the selected template is rendered.
 */

export function GiftEnvelopeEditor({
  project,
  onChange,
}: {
  project: GiftProject;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  const update = (id: string, patch: Partial<GiftEnvelope>) => {
    onChange({
      envelopes: project.envelopes.map((env) => (env.id === id ? { ...env, ...patch } : env)),
    });
  };

  const add = () => {
    if (project.envelopes.length >= 8) {
      toast.error('Up to 8 envelopes per gift.');
      return;
    }
    onChange({
      envelopes: [
        ...project.envelopes,
        {
          id: `env-${Date.now().toString(36)}`,
          title: 'Open when…',
          body: '',
          photoDataUrl: null,
          audioDataUrl: null,
          availableFrom: null,
        },
      ],
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Envelopes</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Each envelope can hold a letter, a photo and an audio note. A date keeps it sealed until then.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={add}>
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      </div>

      <div className="space-y-3">
        {project.envelopes.map((env, index) => (
          <EnvelopeRow
            key={env.id}
            env={env}
            index={index}
            onChange={(patch) => update(env.id, patch)}
            onRemove={() =>
              onChange({ envelopes: project.envelopes.filter((e) => e.id !== env.id) })
            }
          />
        ))}
        {project.envelopes.length === 0 && (
          <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-4 text-xs text-[var(--text-secondary)]">
            No envelopes yet. Add one to give the gift something to open.
          </p>
        )}
      </div>
    </div>
  );
}

function EnvelopeRow({
  env,
  index,
  onChange,
  onRemove,
}: {
  env: GiftEnvelope;
  index: number;
  onChange: (patch: Partial<GiftEnvelope>) => void;
  onRemove: () => void;
}) {
  const photoRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">#{index + 1}</span>
        <Button size="sm" variant="ghost" onClick={onRemove} aria-label="Remove envelope">
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="mt-2 grid gap-2">
        <Input
          value={env.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="Open when you miss me"
          aria-label="Envelope title"
        />
        <Textarea
          rows={2}
          value={env.body}
          onChange={(e) => onChange({ body: e.target.value })}
          placeholder="The letter inside…"
          aria-label="Envelope letter"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            Opens on
            <input
              type="date"
              value={env.availableFrom ?? ''}
              onChange={(e) => onChange({ availableFrom: e.target.value || null })}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
            />
          </label>
          <Button size="sm" variant="ghost" onClick={() => photoRef.current?.click()}>
            <ImagePlus className="h-3.5 w-3.5" />
            {env.photoDataUrl ? 'Replace photo' : 'Photo'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => audioRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" />
            {env.audioDataUrl ? 'Replace audio' : 'Audio'}
          </Button>
          {env.photoDataUrl && (
            <button
              type="button"
              className="text-[11px] text-[var(--status-error)]"
              onClick={() => onChange({ photoDataUrl: null })}
            >
              Remove photo
            </button>
          )}
          {env.audioDataUrl && (
            <button
              type="button"
              className="text-[11px] text-[var(--status-error)]"
              onClick={() => onChange({ audioDataUrl: null })}
            >
              Remove audio
            </button>
          )}
        </div>
        {env.photoDataUrl && (
          <img src={env.photoDataUrl} alt="" className="h-20 w-full rounded-lg object-cover" />
        )}
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            const result = await processImageFile(file);
            if (result.error) toast.error(result.error);
            else if (result.media) onChange({ photoDataUrl: result.media.dataUrl });
          }}
        />
        <input
          ref={audioRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            const result = await processAudioFile(file);
            if (result.error) toast.error(result.error);
            else if (result.media) onChange({ audioDataUrl: result.media.dataUrl });
          }}
        />
      </div>
    </div>
  );
}

export function GiftMixtapeEditor({
  project,
  onChange,
}: {
  project: GiftProject;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  const update = (id: string, patch: Partial<GiftSong>) => {
    onChange({ songs: project.songs.map((song) => (song.id === id ? { ...song, ...patch } : song)) });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Tracklist</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Add songs with your own audio files. Do not embed commercial music you do not have rights to.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            onChange({
              songs: [
                ...project.songs,
                {
                  id: `song-${Date.now().toString(36)}`,
                  title: '',
                  artist: '',
                  note: '',
                  audioDataUrl: null,
                  photoDataUrl: null,
                },
              ],
            })
          }
        >
          <Plus className="h-3.5 w-3.5" />
          Add track
        </Button>
      </div>

      {project.songs.length === 0 && (
        <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-4 text-xs text-[var(--text-secondary)]">
          No tracks yet. Each track needs a title; audio is optional.
        </p>
      )}

      {project.songs.map((song, index) => (
        <SongRow
          key={song.id}
          song={song}
          index={index}
          onChange={(patch) => update(song.id, patch)}
          onRemove={() => onChange({ songs: project.songs.filter((s) => s.id !== song.id) })}
        />
      ))}
    </div>
  );
}

function SongRow({
  song,
  index,
  onChange,
  onRemove,
}: {
  song: GiftSong;
  index: number;
  onChange: (patch: Partial<GiftSong>) => void;
  onRemove: () => void;
}) {
  const audioRef = useRef<HTMLInputElement | null>(null);
  const coverRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">Track {index + 1}</span>
        <Button size="sm" variant="ghost" onClick={onRemove} aria-label="Remove track">
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Input
          value={song.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="Song title"
          aria-label="Song title"
        />
        <Input
          value={song.artist}
          onChange={(e) => onChange({ artist: e.target.value })}
          placeholder="Artist"
          aria-label="Artist"
        />
      </div>
      <Textarea
        className="mt-2"
        rows={2}
        value={song.note}
        onChange={(e) => onChange({ note: e.target.value })}
        placeholder="Why this song matters"
        aria-label="Song memory note"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => audioRef.current?.click()}>
          <Music className="h-3.5 w-3.5" />
          {song.audioDataUrl ? 'Replace audio' : 'Add audio'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => coverRef.current?.click()}>
          <ImagePlus className="h-3.5 w-3.5" />
          {song.photoDataUrl ? 'Replace cover' : 'Cover'}
        </Button>
        {song.audioDataUrl && (
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            {formatBytes(Math.floor((song.audioDataUrl.length * 3) / 4))}
          </span>
        )}
      </div>
      {song.audioDataUrl && <audio className="mt-2 w-full" controls src={song.audioDataUrl} />}
      <input
        ref={audioRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const result = await processAudioFile(file);
          if (result.error) toast.error(result.error);
          else if (result.media) onChange({ audioDataUrl: result.media.dataUrl });
        }}
      />
      <input
        ref={coverRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const result = await processImageFile(file);
          if (result.error) toast.error(result.error);
          else if (result.media) onChange({ photoDataUrl: result.media.dataUrl });
        }}
      />
    </div>
  );
}

export function GiftClueEditor({
  project,
  onChange,
}: {
  project: GiftProject;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Treasure hunt clues</h3>
        <p className="text-xs text-[var(--text-secondary)]">
          Three hidden clues. The hint is the label, the reveal is what appears when it is found.
        </p>
      </div>
      {project.clues.map((clue, index) => (
        <div key={clue.id} className="grid gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 sm:grid-cols-2">
          <Input
            value={clue.clue}
            onChange={(e) =>
              onChange({
                clues: project.clues.map((c) => (c.id === clue.id ? { ...c, clue: e.target.value } : c)),
              })
            }
            placeholder={`Hint ${index + 1} (used by "Give me a hint")`}
            aria-label={`Clue ${index + 1} hint`}
          />
          <Input
            value={clue.reveal}
            onChange={(e) =>
              onChange({
                clues: project.clues.map((c) => (c.id === clue.id ? { ...c, reveal: e.target.value } : c)),
              })
            }
            placeholder={`Reveal ${index + 1}`}
            aria-label={`Clue ${index + 1} reveal`}
          />
        </div>
      ))}
    </div>
  );
}
