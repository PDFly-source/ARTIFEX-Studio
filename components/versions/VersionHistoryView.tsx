'use client';

import React, { useMemo, useState } from 'react';
import {
  Code2,
  Eye,
  GitBranch,
  GitCommitHorizontal,
  History,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalDialog,
} from '@/components/shared/ui';
import { buildSandboxedSrcDoc, getSandboxAttribute } from '@/lib/preview/sandbox';
import { formatBytes, formatRelativeTime } from '@/lib/search/searchEngine';
import {
  createManualSnapshot,
  deleteVersion,
  restoreVersion,
} from '@/lib/storage/workspaceService';
import { computeSideBySideDiff } from '@/lib/utils/diffEngine';
import type { Artifact, ArtifactVersion, WorkspaceSettings } from '@/types';

interface VersionHistoryViewProps {
  initialMode: 'history' | 'compare';
  artifacts: Artifact[];
  versions: ArtifactVersion[];
  selectedArtifactId: string | null;
  onSelectArtifactId: (id: string) => void;
  settings: WorkspaceSettings;
  onOpenInStudio: (artifact: Artifact) => void;
}

export function VersionHistoryView({
  initialMode,
  artifacts,
  versions,
  selectedArtifactId,
  onSelectArtifactId,
  settings,
  onOpenInStudio,
}: VersionHistoryViewProps) {
  const [mode, setMode] = useState<'history' | 'compare'>(initialMode);
  const [compareDisplay, setCompareDisplay] = useState<'code' | 'visual'>('code');
  const [leftVersionOverride, setLeftVersionOverride] = useState<string>('');
  const [rightVersionOverride, setRightVersionOverride] = useState<string>('');
  const [inspectVersion, setInspectVersion] = useState<ArtifactVersion | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<ArtifactVersion | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArtifactVersion | null>(null);
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');

  const activeArtifactId = selectedArtifactId || artifacts[0]?.id || '';
  const activeArtifact = artifacts.find((a) => a.id === activeArtifactId) || null;

  const artifactVersions = useMemo(
    () =>
      versions
        .filter((v) => v.artifactId === activeArtifactId)
        .sort((a, b) => b.versionNumber - a.versionNumber),
    [versions, activeArtifactId]
  );

  const rightVersionId =
    artifactVersions.some((v) => v.id === rightVersionOverride)
      ? rightVersionOverride
      : artifactVersions[0]?.id || '';

  const leftVersionId =
    artifactVersions.some((v) => v.id === leftVersionOverride)
      ? leftVersionOverride
      : artifactVersions[1]?.id || artifactVersions[0]?.id || '';

  const setLeftVersionId = setLeftVersionOverride;
  const setRightVersionId = setRightVersionOverride;

  const leftVer = artifactVersions.find((v) => v.id === leftVersionId) || null;
  const rightVer = artifactVersions.find((v) => v.id === rightVersionId) || null;

  const diffSummary = useMemo(() => {
    if (!leftVer || !rightVer) return null;
    return computeSideBySideDiff(leftVer.source, rightVer.source);
  }, [leftVer, rightVer]);

  const handleRestore = async () => {
    if (!activeArtifact || !restoreTarget) return;
    try {
      const { artifact, recoveryCreated } = await restoreVersion(
        activeArtifact.id,
        restoreTarget.id
      );
      toast.success(
        recoveryCreated
          ? `Restored v${restoreTarget.versionNumber} (recovery snapshot saved first).`
          : `Restored "${artifact.title}" to v${restoreTarget.versionNumber}.`
      );
      setRestoreTarget(null);
    } catch (err) {
      toast.error((err as Error).message || 'Could not restore version.');
    }
  };

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArtifact) return;
    try {
      const ver = await createManualSnapshot(
        activeArtifact.id,
        snapshotLabel || 'Manual snapshot'
      );
      toast.success(`Created v${ver.versionNumber}: "${ver.label}"`);
      setSnapshotLabel('');
      setSnapshotOpen(false);
    } catch (err) {
      toast.error((err as Error).message || 'Snapshot could not be created.');
    }
  };

  if (artifacts.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="No version history yet"
        description="Version snapshots are recorded automatically when you create and edit HTML artifacts."
      />
    );
  }

  return (
    <div className="artifex-versions space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {mode === 'compare' ? 'Visual & Code Version Diff' : 'Version History'}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Inspect local snapshots, compare line-by-line or rendered visual changes, and safely restore older versions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeArtifactId}
            onChange={(e) => onSelectArtifactId(e.target.value)}
            aria-label="Select artifact"
            className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          >
            {artifacts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>

          <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setMode('history')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'history'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Timeline
            </button>
            <button
              type="button"
              onClick={() => setMode('compare')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'compare'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Compare Diff
            </button>
          </div>

          {activeArtifact && (
            <Button size="sm" variant="primary" onClick={() => setSnapshotOpen(true)}>
              <GitCommitHorizontal className="h-3.5 w-3.5" />
              New Snapshot
            </Button>
          )}
        </div>
      </div>

      {mode === 'history' ? (
        artifactVersions.length === 0 ? (
          <EmptyState
            icon={History}
            title="No snapshots recorded for this artifact"
            description="Edit and save this artifact, or create a manual snapshot."
          />
        ) : (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
            {artifactVersions.map((ver) => {
              const isCurrent = activeArtifact?.currentVersionId === ver.id;
              return (
                <div
                  key={ver.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-mono font-semibold text-[var(--accent-primary)] tabular-nums">
                        v{ver.versionNumber}
                      </span>
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {ver.label}
                      </span>
                      {isCurrent && (
                        <span className="text-xs font-medium text-[var(--status-success)]">
                          · Current
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                      {new Date(ver.createdAt).toLocaleString()} ({formatRelativeTime(ver.createdAt)}) · {ver.kind} · {ver.lineCount} lines · {formatBytes(ver.byteSize)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setInspectVersion(ver)}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      Source
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setLeftVersionId(ver.id);
                        if (artifactVersions[0]) setRightVersionId(artifactVersions[0].id);
                        setMode('compare');
                      }}
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      Diff
                    </Button>
                    {!isCurrent && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setRestoreTarget(ver)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </Button>
                    )}
                    {artifactVersions.length > 1 && !isCurrent && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 hover:text-[var(--status-error)]"
                        onClick={() => setDeleteTarget(ver)}
                        aria-label={`Delete version v${ver.versionNumber}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Compare Mode: Side-by-Side Code Diff + Visual Preview Diff (Feature 01) */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[var(--text-secondary)]">Base (Left):</span>
                <select
                  value={leftVersionId}
                  onChange={(e) => setLeftVersionId(e.target.value)}
                  className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 text-xs text-[var(--text-primary)]"
                >
                  {artifactVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.versionNumber} — {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[var(--text-secondary)]">Compare (Right):</span>
                <select
                  value={rightVersionId}
                  onChange={(e) => setRightVersionId(e.target.value)}
                  className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 text-xs text-[var(--text-primary)]"
                >
                  {artifactVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.versionNumber} — {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {diffSummary && (
                <span className="text-xs font-mono tabular-nums">
                  <span className="text-[var(--status-success)]">
                    +{diffSummary.addedLines}
                  </span>{' '}
                  <span className="text-[var(--status-error)]">
                    -{diffSummary.removedLines}
                  </span>{' '}
                  <span className="text-[var(--text-secondary)]">
                    ({diffSummary.unchangedLines} unchanged)
                  </span>
                </span>
              )}
              <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-0.5">
                <button
                  type="button"
                  onClick={() => setCompareDisplay('code')}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    compareDisplay === 'code'
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Code Diff
                </button>
                <button
                  type="button"
                  onClick={() => setCompareDisplay('visual')}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    compareDisplay === 'visual'
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Visual Diff
                </button>
              </div>
            </div>
          </div>

          {!leftVer || !rightVer ? (
            <EmptyState
              icon={GitBranch}
              title="Select two versions to compare"
              description="Save at least one update to compare changes between versions."
            />
          ) : compareDisplay === 'code' && diffSummary ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
              <div className="min-w-[720px] font-mono text-xs">
                <div className="grid grid-cols-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)]">
                  <div className="px-3 py-2 border-r border-[var(--border-subtle)]">
                    v{leftVer.versionNumber} · {leftVer.label}
                  </div>
                  <div className="px-3 py-2">
                    v{rightVer.versionNumber} · {rightVer.label}
                  </div>
                </div>
                <div className="max-h-[560px] overflow-y-auto divide-y divide-[var(--border-subtle)]/30">
                  {diffSummary.rows.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-2">
                      <div
                        className={`flex border-r border-[var(--border-subtle)] ${
                          row.type === 'removed' || row.type === 'modified'
                            ? 'bg-[var(--status-error)]/12 text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="w-10 shrink-0 select-none px-2 py-0.5 text-right opacity-50 tabular-nums">
                          {row.leftLineNumber ?? ''}
                        </span>
                        <pre className="flex-1 whitespace-pre-wrap break-all px-2 py-0.5">
                          {row.leftText}
                        </pre>
                      </div>
                      <div
                        className={`flex ${
                          row.type === 'added' || row.type === 'modified'
                            ? 'bg-[var(--status-success)]/12 text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="w-10 shrink-0 select-none px-2 py-0.5 text-right opacity-50 tabular-nums">
                          {row.rightLineNumber ?? ''}
                        </span>
                        <pre className="flex-1 whitespace-pre-wrap break-all px-2 py-0.5">
                          {row.rightText}
                        </pre>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[
                { label: `v${leftVer.versionNumber} — ${leftVer.label}`, ver: leftVer },
                { label: `v${rightVer.versionNumber} — ${rightVer.label}`, ver: rightVer },
              ].map((pane) => (
                <div
                  key={pane.ver.id + pane.label}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
                >
                  <div className="border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]">
                    {pane.label} (Safe Static Sandbox)
                  </div>
                  <iframe
                    title={`Visual diff ${pane.label}`}
                    sandbox={getSandboxAttribute('safe-static')}
                    referrerPolicy="no-referrer"
                    srcDoc={buildSandboxedSrcDoc({
                      source: pane.ver.source,
                      scriptMode: 'safe-static',
                      blockExternalResources: settings.blockExternalResources,
                      nonceToken: `diff_${pane.ver.id}`,
                    })}
                    className="h-[480px] w-full border-0 bg-white"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inspect Historical Source Modal */}
      <ModalDialog
        open={Boolean(inspectVersion)}
        onOpenChange={(o) => !o && setInspectVersion(null)}
        title={
          inspectVersion
            ? `v${inspectVersion.versionNumber} — ${inspectVersion.label}`
            : 'Version Source'
        }
        maxWidth="max-w-3xl"
      >
        {inspectVersion && (
          <div className="space-y-4">
            <pre className="max-h-[60vh] overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 font-mono text-xs text-[var(--text-primary)] whitespace-pre-wrap">
              {inspectVersion.source}
            </pre>
            <div className="flex justify-end gap-2">
              {activeArtifact && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    onOpenInStudio(activeArtifact);
                    setInspectVersion(null);
                  }}
                >
                  Open Current in Studio
                </Button>
              )}
              <Button variant="primary" onClick={() => setInspectVersion(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Manual Snapshot Modal */}
      <ModalDialog
        open={snapshotOpen}
        onOpenChange={setSnapshotOpen}
        title="Create Manual Version Snapshot"
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleCreateSnapshot} className="space-y-4">
          <Input
            value={snapshotLabel}
            onChange={(e) => setSnapshotLabel(e.target.value)}
            placeholder="Snapshot label..."
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSnapshotOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save Snapshot
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(o) => !o && setRestoreTarget(null)}
        title={`Restore v${restoreTarget?.versionNumber}?`}
        description="Before restoring, ARTIFEX Studio will automatically create a recovery snapshot if your current version has unsaved changes so no work is lost."
        confirmLabel="Restore Version"
        onConfirm={handleRestore}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete snapshot v${deleteTarget?.versionNumber}?`}
        description="This permanently removes this historical snapshot from IndexedDB."
        confirmLabel="Delete Snapshot"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteVersion(deleteTarget.id);
            toast.success(`Deleted v${deleteTarget.versionNumber}.`);
          } catch (err) {
            toast.error((err as Error).message || 'Could not delete snapshot.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
