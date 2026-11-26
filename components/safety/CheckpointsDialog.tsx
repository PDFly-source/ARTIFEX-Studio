'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input, ModalDialog } from '@/components/shared/ui';
import type { Artifact, CheckpointRecord } from '@/types';
import {
  deleteCheckpoint,
  listCheckpoints,
  renameCheckpoint,
  restoreCheckpoint,
  verifyCheckpoint,
} from '@/lib/safety/checkpoints';
import { formatRelativeTime } from '@/lib/search/searchEngine';

interface Props {
  artifact: Artifact;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestored?: (artifact: Artifact) => void;
}

export function CheckpointsDialog({ artifact, open, onOpenChange, onRestored }: Props) {
  const [rows, setRows] = useState<CheckpointRecord[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRows(await listCheckpoints(artifact.id));
  }, [artifact.id]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    // Loading inside the effect without a synchronous setState keeps the first
    // paint free of a cascading render.
    void listCheckpoints(artifact.id).then((rows) => {
      if (active) setRows(rows);
    });
    return () => {
      active = false;
    };
  }, [open, artifact.id]);

  const restore = async (id: string) => {
    setBusy(true);
    try {
      const result = await restoreCheckpoint(id);
      if (!result.ok) {
        toast.error(result.error || 'The restore failed and nothing was changed.');
        return;
      }
      toast.success('Restored the checkpoint source.');
      if (result.artifact) onRestored?.(result.artifact);
      setPending(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Checkpoints & rollback"
      description={`Recovery points recorded before Smart Update merges into "${artifact.title}".`}
      maxWidth="max-w-2xl"
    >
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">
          No checkpoints yet. One is written automatically before a Smart Update is applied.
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    <History className="mr-1 inline h-3 w-3" />
                    {row.label}
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    {row.kind === 'verified-working' ? 'Verified Working Checkpoint' : 'Pre-Update Recovery Checkpoint'} ·{' '}
                    {formatRelativeTime(row.createdAt)} · {row.validation.errors} errors / {row.validation.warnings} warnings · smoke{' '}
                    {row.validation.smoke ?? 'not run'}
                  </p>
                  <p className="font-mono text-[10px] text-[var(--text-secondary)]">sha256 {row.sourceChecksum.slice(0, 16)}…</p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const ok = await verifyCheckpoint(row);
                      toast[ok ? 'success' : 'error'](ok ? 'Checksum matches the stored source.' : 'Checksum mismatch.');
                    }}
                  >
                    Verify
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setPending(row.id)}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Rename ${row.label}`}
                    onClick={() => {
                      setRenaming(row.id);
                      setLabel(row.label);
                    }}
                  >
                    ✎
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${row.label}`}
                    onClick={async () => {
                      await deleteCheckpoint(row.id);
                      await load();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {renaming === row.id && (
                <div className="mt-2 flex items-center gap-2">
                  <Input value={label} onChange={(event) => setLabel(event.target.value)} aria-label="Checkpoint label" />
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      try {
                        await renameCheckpoint(row.id, label);
                        setRenaming(null);
                        await load();
                      } catch (error) {
                        toast.error((error as Error).message);
                      }
                    }}
                  >
                    Save
                  </Button>
                </div>
              )}

              {pending === row.id && (
                <div className="mt-2 rounded-lg border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 p-2">
                  <p className="text-[var(--text-secondary)]">
                    Restore this exact source? The current source is recorded as a new version first, so nothing is lost.
                  </p>
                  <div className="mt-1.5 flex gap-2">
                    <Button size="sm" variant="primary" onClick={() => restore(row.id)} disabled={busy}>
                      {busy ? 'Restoring…' : 'Confirm restore'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setPending(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </ModalDialog>
  );
}
