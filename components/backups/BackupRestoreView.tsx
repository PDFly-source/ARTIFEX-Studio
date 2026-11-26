'use client';

import React, { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileArchive,
  FileCode2,
  FileJson,
  History,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, EmptyState } from '@/components/shared/ui';
import {
  deleteRecoverySnapshot,
  downloadRecoverySnapshot,
  exportArtifactsAsZip,
  exportFullWorkspaceBackup,
  exportSingleArtifactHtml,
  importHtmlFiles,
  importZipArchive,
  listRecoverySnapshots,
  parseBackupFile,
  restoreWorkspaceBackup,
} from '@/lib/backup/backupService';
import { formatBytes, formatRelativeTime } from '@/lib/search/searchEngine';
import type {
  Artifact,
  BackupImportPreview,
  BackupRecord,
  ConflictStrategy,
  RecoverySnapshot,
  RestoreMode,
  WorkspaceSettings,
} from '@/types';

export function BackupRestoreView({
  artifacts,
  backups,
  settings,
  onUpdateSettings,
}: {
  artifacts: Artifact[];
  backups: BackupRecord[];
  settings: WorkspaceSettings;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
}) {
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const htmlInputRef = useRef<HTMLInputElement>(null);

  const [includeSettings, setIncludeSettings] = useState(true);
  const [zipProgress, setZipProgress] = useState<number | null>(null);
  const [selectedSingleId, setSelectedSingleId] = useState<string>('');
  const [importPreview, setImportPreview] = useState<BackupImportPreview | null>(null);
  const [conflictStrategy, setConflictStrategy] = useState<ConflictStrategy>('skip');
  const [restoreSettingsFlag, setRestoreSettingsFlag] = useState(false);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [checksumAcknowledged, setChecksumAcknowledged] = useState(false);
  const [replaceAcknowledged, setReplaceAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);

  // Live from IndexedDB, so a new snapshot appears without manual refreshing.
  const snapshots = useLiveQuery(
    () => listRecoverySnapshots(),
    [],
    [] as RecoverySnapshot[]
  );

  const handleExportWorkspace = async () => {
    setBusy(true);
    try {
      await exportFullWorkspaceBackup({ includeSettings });
      toast.success('Complete checksummed JSON workspace backup exported.');
    } catch {
      toast.error('Failed to export workspace backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportAllZip = async () => {
    if (artifacts.length === 0) {
      toast.error('No artifacts in library to export.');
      return;
    }
    setBusy(true);
    setZipProgress(5);
    try {
      await exportArtifactsAsZip(artifacts, (pct) => setZipProgress(pct));
      toast.success(`Exported ${artifacts.length} artifact(s) into a ZIP archive.`);
    } catch (err) {
      toast.error((err as Error).message || 'ZIP export failed.');
    } finally {
      setBusy(false);
      setTimeout(() => setZipProgress(null), 900);
    }
  };

  const handleExportSingle = async () => {
    const target = artifacts.find((a) => a.id === (selectedSingleId || artifacts[0]?.id));
    if (!target) {
      toast.error('No artifact selected.');
      return;
    }
    try {
      await exportSingleArtifactHtml(target);
      toast.success(`Downloaded "${target.title}" as standalone HTML.`);
    } catch {
      toast.error('Standalone HTML export failed.');
    }
  };

  const handleSelectBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setChecksumAcknowledged(false);
    setReplaceAcknowledged(false);
    setRestoreMode('merge');
    setConflictStrategy('skip');
    setRestoreSettingsFlag(false);
    setImportPreview(null);
    setBusy(true);
    try {
      const preview = await parseBackupFile(file);
      setImportPreview(preview);
      if (!preview.valid) {
        toast.error(preview.error || 'This file is not a valid ARTIFEX Studio backup.');
      } else {
        toast.success(
          `Backup validated: ${preview.artifactCount} artifact(s), ${preview.versionCount} version(s), ${preview.collectionCount} collection(s).`
        );
      }
    } catch (err) {
      toast.error((err as Error).message || 'Could not read that backup file.');
    } finally {
      setBusy(false);
    }
  };

  const canRestore = Boolean(
    importPreview?.valid &&
      importPreview.payload &&
      (importPreview.checksumVerified || checksumAcknowledged) &&
      (restoreMode === 'merge' || replaceAcknowledged)
  );

  const handleConfirmRestore = async () => {
    if (!importPreview?.valid || !importPreview.payload || !canRestore) return;
    setBusy(true);
    try {
      const res = await restoreWorkspaceBackup(importPreview.payload, {
        mode: restoreMode,
        conflictStrategy,
        restoreSettings: restoreSettingsFlag,
      });
      const summary =
        res.mode === 'replace'
          ? `Workspace replaced: ${res.imported} artifact(s) restored, ${res.removed} previous record(s) removed.`
          : `Merge complete: ${res.imported} imported, ${res.replaced} replaced, ${res.skipped} skipped.`;
      toast.success(
        res.recoverySnapshotId
          ? `${summary} A recovery snapshot of your previous workspace was saved.`
          : summary
      );
      setImportPreview(null);
      setReplaceAcknowledged(false);
      setChecksumAcknowledged(false);
    } catch (err) {
      toast.error(
        (err as Error).message ||
          'Restore failed. The transaction rolled back, so your existing workspace is unchanged.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSnapshot = async (snapshotId: string) => {
    try {
      await downloadRecoverySnapshot(snapshotId);
      toast.success('Recovery snapshot downloaded.');
    } catch (err) {
      toast.error((err as Error).message || 'Could not download that snapshot.');
    }
  };

  const handleRestoreSnapshot = async (snapshot: RecoverySnapshot) => {
    try {
      const preview = await parseBackupFile(
        new File([snapshot.payloadJson], `recovery-${snapshot.id}.json`, {
          type: 'application/json',
        })
      );
      if (!preview.valid) {
        toast.error(preview.error || 'That recovery snapshot could not be read.');
        return;
      }
      setImportPreview(preview);
      setRestoreMode('replace');
      setChecksumAcknowledged(!preview.checksumVerified);
      setReplaceAcknowledged(false);
      toast.success('Recovery snapshot loaded into the restore panel.');
    } catch {
      toast.error('Could not load that recovery snapshot.');
    }
  };

  const handleDeleteSnapshot = async (snapshotId: string) => {
    try {
      await deleteRecoverySnapshot(snapshotId);
      toast.success('Recovery snapshot deleted.');
    } catch {
      toast.error('Could not delete that snapshot.');
    }
  };

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const created = await importZipArchive(file);
      toast.success(`Imported ${created.length} HTML artifact(s) from ZIP.`);
    } catch (err) {
      toast.error((err as Error).message || 'ZIP import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportHtml = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const created = await importHtmlFiles(files);
      if (created.length === 0) {
        toast.error('No valid .html files selected.');
      } else {
        toast.success(`Imported ${created.length} standalone HTML file(s).`);
      }
    } catch {
      toast.error('HTML import failed.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  return (
    <div className="artifex-backups space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Backup &amp; Restore
        </h1>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Export structured checksummed JSON backups, ZIP bundles, or standalone HTML files. Validate and merge imports safely with conflict control.
        </p>
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleSelectBackupJson}
        className="hidden"
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        onChange={handleImportZip}
        className="hidden"
      />
      <input
        ref={htmlInputRef}
        type="file"
        accept=".html,.htm,.xhtml"
        multiple
        onChange={handleImportHtml}
        className="hidden"
      />

      {/* Smart Backup Assistant Settings */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Smart Backup Assistant
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {settings.lastBackupAt
              ? `Last local export: ${new Date(settings.lastBackupAt).toLocaleString()} (${formatRelativeTime(settings.lastBackupAt)}).`
              : 'No local backup exported yet.'}{' '}
            Browser storage is not permanent; back up manually on a regular schedule.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs shrink-0">
          <span className="text-[var(--text-secondary)]">Remind every:</span>
          <select
            value={settings.backupReminderDays}
            onChange={(e) =>
              onUpdateSettings({ backupReminderDays: Number(e.target.value) })
            }
            className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 text-xs text-[var(--text-primary)]"
          >
            <option value={1}>1 day</option>
            <option value={3}>3 days</option>
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
          </select>
        </div>
      </div>

      {/* Export & Import Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Export Panel */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
            <Download className="h-4 w-4 text-[var(--accent-primary)]" />
            Export Workspace &amp; Artifacts
          </div>

          <div className="space-y-3">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-[var(--text-primary)]">
                    Complete Workspace Backup (.json)
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    Includes all artifacts, version histories, collections, tags, smart rules, and SHA-256 integrity checksum.
                  </div>
                </div>
                <FileJson className="h-5 w-5 text-[var(--accent-primary)] shrink-0" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSettings}
                    onChange={(e) => setIncludeSettings(e.target.checked)}
                    className="accent-[var(--accent-primary)]"
                  />
                  Include workspace settings
                </label>
                <Button size="sm" variant="primary" onClick={handleExportWorkspace} disabled={busy}>
                  Export JSON Backup
                </Button>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-[var(--text-primary)]">
                    All Artifacts ZIP Bundle (.zip)
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    Organized into folders by collection with a manifest file.
                  </div>
                </div>
                <FileArchive className="h-5 w-5 text-[var(--accent-secondary)] shrink-0" />
              </div>
              {zipProgress !== null && (
                <div className="h-1.5 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-secondary)] transition-all"
                    style={{ width: `${zipProgress}%` }}
                  />
                </div>
              )}
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleExportAllZip}
                  disabled={busy || artifacts.length === 0}
                >
                  Export {artifacts.length} as ZIP
                </Button>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3.5 space-y-2.5">
              <div className="text-sm font-medium text-[var(--text-primary)]">
                Single Standalone HTML (.html)
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={selectedSingleId || artifacts[0]?.id || ''}
                  onChange={(e) => setSelectedSingleId(e.target.value)}
                  disabled={artifacts.length === 0}
                  className="flex-1 h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                >
                  {artifacts.length === 0 ? (
                    <option value="">No artifacts available</option>
                  ) : (
                    artifacts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))
                  )}
                </select>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleExportSingle}
                  disabled={artifacts.length === 0}
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  Download HTML
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Import & Integrity Verification Panel */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
            <Upload className="h-4 w-4 text-[var(--accent-secondary)]" />
            Import &amp; Integrity Recovery
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <Button variant="primary" onClick={() => jsonInputRef.current?.click()} disabled={busy}>
              <FileJson className="h-4 w-4" />
              Import Backup (.json)
            </Button>
            <Button variant="secondary" onClick={() => zipInputRef.current?.click()} disabled={busy}>
              <FileArchive className="h-4 w-4" />
              Import ZIP
            </Button>
            <Button variant="secondary" onClick={() => htmlInputRef.current?.click()} disabled={busy}>
              <FileCode2 className="h-4 w-4" />
              Import HTML
            </Button>
          </div>

          {/* Integrity Validation & Conflict Resolution Preview */}
          {importPreview && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 space-y-3">
              {!importPreview.valid ? (
                <div className="flex items-start gap-2.5 text-xs text-[var(--status-error)]">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Backup rejected</p>
                    <p className="mt-1 text-[var(--text-secondary)]">{importPreview.error}</p>
                    <p className="mt-1.5 text-[var(--text-secondary)]">
                      Nothing was imported. Your existing workspace is unchanged.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
                        Backup Structure Validated
                      </div>
                      <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                        {importPreview.fileName || 'backup.json'}
                        {importPreview.fileSizeBytes !== undefined
                          ? ` · ${formatBytes(importPreview.fileSizeBytes)}`
                          : ''}
                        {importPreview.exportedAt
                          ? ` · exported ${new Date(importPreview.exportedAt).toLocaleString()}`
                          : ''}
                        {importPreview.appVersion ? ` · app v${importPreview.appVersion}` : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-right text-xs font-medium ${
                        importPreview.checksumVerified
                          ? 'text-[var(--status-success)]'
                          : 'text-[var(--status-warning)]'
                      }`}
                    >
                      {importPreview.checksumVerified
                        ? 'SHA-256 checksum verified'
                        : 'Checksum mismatch'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs tabular-nums">
                    {(
                      [
                        ['Artifacts', importPreview.artifactCount],
                        ['Versions', importPreview.versionCount],
                        ['Collections', importPreview.collectionCount],
                        ['Tags', importPreview.tagCount],
                        ['Smart rules', importPreview.smartRuleCount ?? 0],
                        ['Settings', importPreview.settingsIncluded ? 'Yes' : 'No'],
                      ] as const
                    ).map(([label, value]) => (
                      <div
                        key={label}
                        className="rounded-lg bg-[var(--bg-surface)] p-2 border border-[var(--border-subtle)]"
                      >
                        <div className="text-[var(--text-secondary)]">{label}</div>
                        <div className="text-base font-semibold text-[var(--text-primary)]">
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>

                  {!importPreview.checksumVerified && (
                    <div className="rounded-lg border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 p-3 space-y-2 text-xs">
                      <p className="font-semibold text-[var(--status-warning)]">
                        Checksum does not match this file
                      </p>
                      <p className="break-all font-mono text-[10px] text-[var(--text-secondary)]">
                        expected {importPreview.checksumExpected?.slice(0, 16) || '(none)'}…
                        {' · '}
                        actual {importPreview.checksumActual?.slice(0, 16)}…
                      </p>
                      <label className="inline-flex items-start gap-2 cursor-pointer text-[var(--text-primary)]">
                        <input
                          type="checkbox"
                          checked={checksumAcknowledged}
                          onChange={(e) => setChecksumAcknowledged(e.target.checked)}
                          className="mt-0.5 accent-[var(--accent-primary)]"
                        />
                        I understand this file was edited or damaged and want to restore it anyway.
                      </label>
                    </div>
                  )}

                  {(importPreview.warnings?.length ?? 0) > 0 && (
                    <ul className="space-y-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-secondary)]">
                      {importPreview.warnings?.map((warning) => (
                        <li key={warning} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[var(--status-warning)]" />
                          <span>{warning}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {importPreview.estimatedBytes !== undefined &&
                    importPreview.quotaAvailableBytes !== undefined &&
                    importPreview.quotaAvailableBytes < importPreview.estimatedBytes && (
                      <p className="rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-3 text-xs text-[var(--status-error)]">
                        Not enough browser storage: this backup needs about{' '}
                        {formatBytes(importPreview.estimatedBytes)} but only{' '}
                        {formatBytes(importPreview.quotaAvailableBytes)} is free. Free space by
                        deleting artifacts or exporting, then try again.
                      </p>
                    )}

                  {/* Restore mode */}
                  <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      How should this backup be applied?
                    </div>
                    <label className="flex cursor-pointer items-start gap-2 text-xs text-[var(--text-primary)]">
                      <input
                        type="radio"
                        name="restore-mode"
                        checked={restoreMode === 'merge'}
                        onChange={() => setRestoreMode('merge')}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <span>
                        <span className="font-medium">Merge into current workspace</span>
                        <span className="block text-[var(--text-secondary)]">
                          Keeps your existing artifacts. Collections and tags are matched by id or
                          name, versions follow their artifact, and nothing is deleted.
                        </span>
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-start gap-2 text-xs text-[var(--text-primary)]">
                      <input
                        type="radio"
                        name="restore-mode"
                        checked={restoreMode === 'replace'}
                        onChange={() => setRestoreMode('replace')}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <span>
                        <span className="font-medium">Replace existing workspace</span>
                        <span className="block text-[var(--text-secondary)]">
                          Removes the {artifacts.length} artifact(s) currently stored here and
                          restores the backup instead. A recovery snapshot of the current workspace
                          is saved first so you can go back.
                        </span>
                      </span>
                    </label>
                  </div>

                  {restoreMode === 'merge' && importPreview.duplicateIds.length > 0 && (
                    <div className="rounded-lg border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 p-3 space-y-2 text-xs">
                      <p className="font-semibold text-[var(--status-warning)]">
                        {importPreview.duplicateIds.length} artifact id(s) already exist here
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        Existing artifacts are never silently overwritten. Choose how to resolve
                        them:
                      </p>
                      <div className="flex flex-wrap gap-3 text-[var(--text-primary)]">
                        {(
                          [
                            ['skip', 'Skip existing'],
                            ['duplicate', 'Import as copy'],
                            ['replace', 'Replace existing'],
                          ] as const
                        ).map(([val, label]) => (
                          <label
                            key={val}
                            className="inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <input
                              type="radio"
                              name="conflict-strategy"
                              checked={conflictStrategy === val}
                              onChange={() => setConflictStrategy(val)}
                              className="accent-[var(--accent-primary)]"
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {importPreview.settingsIncluded && (
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restoreSettingsFlag}
                        onChange={(e) => setRestoreSettingsFlag(e.target.checked)}
                        className="accent-[var(--accent-primary)]"
                      />
                      Also restore workspace appearance &amp; editor settings
                    </label>
                  )}

                  {restoreMode === 'replace' && (
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-3 text-xs text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={replaceAcknowledged}
                        onChange={(e) => setReplaceAcknowledged(e.target.checked)}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      I understand every artifact, version, collection and tag currently in this
                      browser will be replaced by the backup.
                    </label>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setImportPreview(null);
                        setChecksumAcknowledged(false);
                        setReplaceAcknowledged(false);
                      }}
                      disabled={busy}
                    >
                      Cancel restore
                    </Button>
                    <Button
                      size="sm"
                      variant={restoreMode === 'replace' ? 'danger' : 'primary'}
                      onClick={handleConfirmRestore}
                      disabled={busy || !canRestore}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {restoreMode === 'replace' ? 'Replace & Restore' : 'Confirm Restore'}
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}

          {!importPreview && (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
              Pick a workspace backup <span className="font-mono">.json</span> file to preview its contents, verify the SHA-256 checksum, and choose between merging into or replacing this workspace before anything is written.
            </div>
          )}
        </div>
      </div>

      {/* Recovery Snapshots */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Recovery Snapshots
          </h2>
          <span className="text-xs text-[var(--text-secondary)]">
            Automatic pre-restore copies of this workspace, kept locally (max 5)
          </span>
        </div>
        {snapshots.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-5 text-center text-xs text-[var(--text-secondary)]">
            No recovery snapshots yet. One is captured automatically before every
            <span className="font-medium text-[var(--text-primary)]"> Replace </span>
            restore, and you can download or restore it at any time.
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
            {snapshots.map((snapshot) => (
              <div
                key={snapshot.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <History className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-secondary)]" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {snapshot.label}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {new Date(snapshot.createdAt).toLocaleString()} ({formatRelativeTime(snapshot.createdAt)}) ·{' '}
                      {snapshot.artifactCount} artifact(s) · {snapshot.versionCount} version(s) ·{' '}
                      {formatBytes(snapshot.byteSize)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleDownloadSnapshot(snapshot.id)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleRestoreSnapshot(snapshot)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Load
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteSnapshot(snapshot.id)}
                    aria-label={`Delete recovery snapshot ${snapshot.label}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Backup History Table */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Recorded Local Exports &amp; Backups
        </h2>
        {backups.length === 0 ? (
          <EmptyState
            icon={Archive}
            title="No backups recorded yet"
            description="Every JSON workspace backup, ZIP export, or standalone HTML download you create will be logged here with its size and checksum."
          />
        ) : (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-4 font-medium">File Name</th>
                  <th className="py-2.5 px-3 font-medium">Format</th>
                  <th className="py-2.5 px-3 font-medium text-right tabular-nums">Artifacts</th>
                  <th className="py-2.5 px-3 font-medium text-right tabular-nums">Size</th>
                  <th className="py-2.5 px-3 font-medium hidden md:table-cell">Checksum</th>
                  <th className="py-2.5 px-4 font-medium text-right tabular-nums">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {backups.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">
                      {b.name}
                    </td>
                    <td className="py-2.5 px-3 uppercase font-mono text-[var(--accent-secondary)]">
                      {b.format}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                      {b.artifactCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                      {formatBytes(b.byteSize)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[var(--text-secondary)] hidden md:table-cell">
                      {b.checksum.slice(0, 14)}…
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[var(--text-secondary)]">
                      {formatRelativeTime(b.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
