'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CopyCheck,
  Database,
  Globe,
  HardDrive,
  RotateCcw,
  Shield,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ToggleSwitch,
} from '@/components/shared/ui';
import { formatBytes, formatRelativeTime } from '@/lib/search/searchEngine';
import {
  detectDuplicateGroups,
  emptyTrash,
  getStorageMetrics,
  permanentlyDeleteTrashItem,
  requestPersistentStorage,
  restoreFromTrash,
  softDeleteArtifacts,
} from '@/lib/storage/workspaceService';
import type {
  Artifact,
  ArtifactVersion,
  BackupRecord,
  TrashItem,
  WorkspaceSettings,
} from '@/types';

/* ============================================================
   SMART STORAGE MANAGER + DUPLICATE DETECTOR (Features 13 & 14)
   ============================================================ */
export function StorageManagerView({
  artifacts,
  versions,
  backups,
  trash,
  onOpenDetail,
  onExportBackup,
}: {
  artifacts: Artifact[];
  versions: ArtifactVersion[];
  backups: BackupRecord[];
  trash: TrashItem[];
  onOpenDetail: (artifact: Artifact) => void;
  onExportBackup: () => void;
}) {
  const [metrics, setMetrics] = useState<{
    supported: boolean;
    usageBytes: number | null;
    quotaBytes: number | null;
    persisted: boolean | null;
  }>({ supported: false, usageBytes: null, quotaBytes: null, persisted: null });

  const refreshMetrics = async () => {
    const res = await getStorageMetrics();
    setMetrics(res);
  };

  useEffect(() => {
    let cancelled = false;
    getStorageMetrics().then((res) => {
      if (!cancelled) setMetrics(res);
    });
    return () => {
      cancelled = true;
    };
  }, [artifacts.length, versions.length, trash.length]);

  const artifactBytes = useMemo(
    () => artifacts.reduce((acc, a) => acc + (a.metadata.byteSize || 0), 0),
    [artifacts]
  );
  const versionBytes = useMemo(
    () => versions.reduce((acc, v) => acc + (v.byteSize || 0), 0),
    [versions]
  );
  const backupBytes = useMemo(
    () => backups.reduce((acc, b) => acc + (b.byteSize || 0), 0),
    [backups]
  );
  const duplicateGroups = useMemo(
    () => detectDuplicateGroups(artifacts),
    [artifacts]
  );

  const usagePercent =
    metrics.usageBytes !== null && metrics.quotaBytes && metrics.quotaBytes > 0
      ? Math.min(100, (metrics.usageBytes / metrics.quotaBytes) * 100)
      : null;

  const handleRequestPersist = async () => {
    const res = await requestPersistentStorage();
    if (!res.supported) {
      toast.error('Persistent storage API is not supported by this browser.');
      return;
    }
    if (res.granted) {
      toast.success('Browser granted persistent storage for this origin.');
    } else {
      toast.error(
        'Browser declined persistent storage (some browsers require installing the PWA or bookmarking first).'
      );
    }
    refreshMetrics();
  };

  return (
    <div className="artifex-storage space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Smart Storage Manager &amp; Duplicate Detector
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Monitor browser IndexedDB storage estimates, request persistent storage, and clean up duplicate HTML artifacts.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={onExportBackup}>
          Export Local Backup
        </Button>
      </div>

      {/* Browser Storage Volatility Warning */}
      <div className="rounded-xl border border-[var(--status-warning)]/40 bg-[var(--bg-surface)] p-4 flex items-start gap-3 text-xs">
        <AlertTriangle className="h-4 w-4 text-[var(--status-warning)] shrink-0 mt-0.5" />
        <div className="text-[var(--text-secondary)] leading-relaxed">
          <span className="font-semibold text-[var(--text-primary)]">
            Browser storage is local and not guaranteed permanent.
          </span>{' '}
          Clearing site data, using private/incognito sessions, or low device disk space can evict IndexedDB data. Export regular JSON backups to keep permanent copies on your device.
        </div>
      </div>

      {/* Quota Estimate Card */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <HardDrive className="h-4 w-4 text-[var(--accent-primary)]" />
            Origin Storage Quota Estimate
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--text-secondary)]">
              Persistence:{' '}
              <strong className="text-[var(--text-primary)]">
                {metrics.persisted === null
                  ? 'Unsupported'
                  : metrics.persisted
                    ? 'Persistent'
                    : 'Best-Effort'}
              </strong>
            </span>
            {metrics.supported && metrics.persisted === false && (
              <Button size="sm" variant="secondary" onClick={handleRequestPersist}>
                Request Persistent Storage
              </Button>
            )}
          </div>
        </div>

        {metrics.supported && metrics.usageBytes !== null && metrics.quotaBytes !== null ? (
          <div className="space-y-2">
            <div className="h-2.5 w-full rounded-full bg-[var(--bg-main)] overflow-hidden border border-[var(--border-subtle)]">
              <div
                className="h-full bg-[var(--accent-primary)] transition-all"
                style={{ width: `${Math.max(usagePercent || 0, 1)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[var(--text-secondary)]">
              <span>Used: {formatBytes(metrics.usageBytes)}</span>
              <span>
                Quota: {formatBytes(metrics.quotaBytes)} (
                {(usagePercent || 0).toFixed(2)}%)
              </span>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            This browser does not expose <span className="font-mono">navigator.storage.estimate()</span>. Computed local record totals are shown below.
          </p>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Artifacts ({artifacts.length})</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {formatBytes(artifactBytes)}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Versions ({versions.length})</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {formatBytes(versionBytes)}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Trash Items</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {trash.length}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Exported Backups ({backups.length})</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {formatBytes(backupBytes)}
            </div>
          </div>
        </div>
      </div>

      {/* Artifact Duplicate Detector (Feature 13) */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
          <CopyCheck className="h-4 w-4 text-[var(--accent-secondary)]" />
          Artifact Duplicate Detector ({duplicateGroups.length} cluster{duplicateGroups.length === 1 ? '' : 's'})
        </div>
        {duplicateGroups.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--status-success)]">
            No duplicate artifacts detected across normalized HTML source fingerprints.
          </div>
        ) : (
          <div className="space-y-3">
            {duplicateGroups.map((group) => (
              <div
                key={group.fingerprint}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
              >
                <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-4 py-2 text-xs font-mono text-[var(--text-secondary)]">
                  Normalized Fingerprint: {group.fingerprint} · {group.items.length} matching artifacts
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {group.items.map((art) => (
                    <div
                      key={art.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)] truncate">
                          {art.title}
                        </div>
                        <div className="text-[var(--text-secondary)] tabular-nums">
                          Updated {formatRelativeTime(art.updatedAt)} · {formatBytes(art.metadata.byteSize)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button size="sm" variant="ghost" onClick={() => onOpenDetail(art)}>
                          Inspect
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            await softDeleteArtifacts([art.id]);
                            toast.success(`Moved duplicate "${art.title}" to Trash.`);
                          }}
                        >
                          Move to Trash
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   PRIVACY PERMISSION CENTER & LOCAL PRIVACY AUDIT (Features 12 & 26)
   ============================================================ */
export function PrivacyCenterView({
  artifacts,
  settings,
  onUpdateSettings,
  onOpenDetail,
}: {
  artifacts: Artifact[];
  settings: WorkspaceSettings;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  onOpenDetail: (artifact: Artifact) => void;
}) {
  const artifactsWithExternal = useMemo(
    () => artifacts.filter((a) => a.metadata.hasExternalResources),
    [artifacts]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Privacy Permission Center &amp; Local Audit
        </h1>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Control sandbox isolation policies, external network blocking, and audit exactly what is stored on this device. Zero external telemetry.
        </p>
      </div>

      {/* Preview Permission Controls */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
        <div className="p-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-[var(--text-primary)]">
              Default Preview Script Execution Policy
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Safe Static disables JavaScript in preview iframes by default. Even when enabled, previews run in an opaque origin without IndexedDB access.
            </p>
          </div>
          <select
            value={settings.defaultScriptPermission}
            onChange={(e) =>
              onUpdateSettings({
                defaultScriptPermission: e.target
                  .value as WorkspaceSettings['defaultScriptPermission'],
              })
            }
            className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
          >
            <option value="safe-static">Safe Static (Recommended)</option>
            <option value="sandboxed-scripts">Sandboxed Scripts (Opaque Origin)</option>
          </select>
        </div>

        <div className="p-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-[var(--text-primary)]">
              Block External Resources in Preview (Strict CSP)
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Injects a strict Content-Security-Policy into preview iframes so untrusted HTML cannot fetch external scripts, stylesheets, fonts, or tracking pixels.
            </p>
          </div>
          <ToggleSwitch
            checked={settings.blockExternalResources}
            onCheckedChange={(v) => onUpdateSettings({ blockExternalResources: v })}
            ariaLabel="Block external resources in preview"
          />
        </div>

        <div className="p-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-[var(--text-primary)]">
              Show External Resource Warnings
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Displays a banner whenever an HTML artifact references remote HTTP/HTTPS URLs.
            </p>
          </div>
          <ToggleSwitch
            checked={settings.warnExternalResources}
            onCheckedChange={(v) => onUpdateSettings({ warnExternalResources: v })}
            ariaLabel="Warn on external resources"
          />
        </div>
      </div>

      {/* Local Privacy Audit (Feature 26) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b border-[var(--border-subtle)] px-4 py-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Database className="h-4 w-4 text-[var(--accent-primary)]" />
            Local Data Storage Inventory
          </div>
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {[
              ['HTML Artifacts & Metadata', 'IndexedDB (ArtifexStudioDB.artifacts)', 'Local device only'],
              ['Version History Snapshots', 'IndexedDB (ArtifexStudioDB.versions)', 'Local device only'],
              ['Collections, Smart Rules & Tags', 'IndexedDB (collections, tags, smartRules)', 'Local device only'],
              ['Unsaved Session Drafts', 'IndexedDB (ArtifexStudioDB.sessionDrafts)', 'Local device only'],
              ['Workspace Preferences', 'IndexedDB (ArtifexStudioDB.settings)', 'Local device only'],
              ['App Shell Assets', 'Cache Storage (Service Worker)', 'Same-origin static assets only'],
              ['Cloud Telemetry / Analytics', 'None', 'Disabled — zero external uploads'],
            ].map(([cat, store, scope]) => (
              <div key={cat} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-[var(--text-primary)]">{cat}</div>
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">{store}</div>
                </div>
                <span className="text-[var(--status-success)] shrink-0">{scope}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b border-[var(--border-subtle)] px-4 py-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Globe className="h-4 w-4 text-[var(--accent-secondary)]" />
            Artifacts Referencing External URLs ({artifactsWithExternal.length})
          </div>
          {artifactsWithExternal.length === 0 ? (
            <div className="p-5 flex items-center gap-2 text-xs text-[var(--status-success)]">
              <ShieldCheck className="h-4 w-4" />
              All saved artifacts are 100% self-contained with zero external URL references.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {artifactsWithExternal.map((art) => (
                <div
                  key={art.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)] truncate">
                      {art.title}
                    </div>
                    <div className="text-[var(--status-warning)] tabular-nums">
                      {art.metadata.externalResourceCount} external URL{art.metadata.externalResourceCount === 1 ? '' : 's'}
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => onOpenDetail(art)}>
                    Review
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sandbox Architecture Guarantee */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex items-start gap-3 text-xs text-[var(--text-secondary)]">
        <Shield className="h-4 w-4 text-[var(--status-success)] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[var(--text-primary)]">Sandbox Isolation Guarantee:</strong>{' '}
          ARTIFEX Studio never renders imported HTML inside the main application DOM and never combines <span className="font-mono">allow-scripts</span> with <span className="font-mono">allow-same-origin</span> on preview iframes. Preview console messages are filtered through a per-render nonce token and verified against the iframe window reference.
        </p>
      </div>
    </div>
  );
}

/* ============================================================
   TRASH & RECOVERY VIEW
   ============================================================ */
export function TrashView({ trash }: { trash: TrashItem[] }) {
  const [emptyConfirm, setEmptyConfirm] = useState(false);
  const [permDeleteTarget, setPermDeleteTarget] = useState<TrashItem | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Trash &amp; Recovery
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Restore soft-deleted artifacts along with their version history, or permanently erase them from IndexedDB.
          </p>
        </div>
        {trash.length > 0 && (
          <Button variant="danger" size="sm" onClick={() => setEmptyConfirm(true)}>
            <Trash2 className="h-3.5 w-3.5" />
            Empty Trash ({trash.length})
          </Button>
        )}
      </div>

      {trash.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title="Trash is empty"
          description="Soft-deleted artifacts appear here before permanent removal so accidental deletions can always be recovered."
        />
      ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
          {trash.map((item) => (
            <div
              key={item.id}
              className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {item.artifact.title}
                </div>
                <div className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                  Deleted {formatRelativeTime(item.deletedAt)} · {item.versions.length} version{item.versions.length === 1 ? '' : 's'} · {formatBytes(item.artifact.metadata.byteSize)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await restoreFromTrash(item.id);
                    toast.success(`Restored "${item.artifact.title}" to Library.`);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setPermDeleteTarget(item)}
                >
                  Delete Permanently
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(permDeleteTarget)}
        onOpenChange={(o) => !o && setPermDeleteTarget(null)}
        title={`Permanently delete "${permDeleteTarget?.artifact.title}"?`}
        description="This action cannot be undone. The artifact and its version history will be permanently removed from this browser."
        confirmLabel="Delete Permanently"
        destructive
        onConfirm={async () => {
          if (!permDeleteTarget) return;
          await permanentlyDeleteTrashItem(permDeleteTarget.id);
          toast.success('Artifact permanently deleted.');
          setPermDeleteTarget(null);
        }}
      />

      <ConfirmDialog
        open={emptyConfirm}
        onOpenChange={setEmptyConfirm}
        title={`Permanently delete all ${trash.length} items in Trash?`}
        description="This cannot be undone unless you have a previously exported JSON workspace backup."
        confirmLabel="Empty Trash"
        destructive
        onConfirm={async () => {
          const count = await emptyTrash();
          toast.success(`Permanently removed ${count} item(s).`);
        }}
      />
    </div>
  );
}
