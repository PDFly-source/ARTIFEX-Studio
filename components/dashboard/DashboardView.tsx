'use client';

import React, { useMemo, useRef } from 'react';
import {
  Archive,
  Clock,
  Code2,
  FileCode2,
  FolderKanban,
  Heart,
  History,
  Pin,
  Plus,
  ShieldCheck,
  Upload,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, EmptyState } from '@/components/shared/ui';
import { importHtmlFiles } from '@/lib/backup/backupService';
import { formatBytes, formatRelativeTime } from '@/lib/search/searchEngine';
import type {
  ActivityEvent,
  Artifact,
  Collection,
  WorkspaceScreen,
  WorkspaceSettings,
} from '@/types';

interface DashboardViewProps {
  artifacts: Artifact[];
  collections: Collection[];
  versionCount: number;
  activities: ActivityEvent[];
  settings: WorkspaceSettings;
  onNavigate: (screen: WorkspaceScreen) => void;
  onCreateNew: () => void;
  onOpenInStudio: (artifact: Artifact) => void;
  onOpenDetail: (artifact: Artifact) => void;
  onExportBackup: () => void;
}

export function DashboardView({
  artifacts,
  collections,
  versionCount,
  activities,
  settings,
  onNavigate,
  onCreateNew,
  onOpenInStudio,
  onOpenDetail,
  onExportBackup,
}: DashboardViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalBytes = useMemo(
    () => artifacts.reduce((acc, a) => acc + (a.metadata.byteSize || 0), 0),
    [artifacts]
  );

  const favoriteCount = useMemo(
    () => artifacts.filter((a) => a.isFavorite).length,
    [artifacts]
  );

  const recentArtifacts = useMemo(
    () =>
      [...artifacts]
        .sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return b.updatedAt - a.updatedAt;
        })
        .slice(0, 6),
    [artifacts]
  );

  const [nowTs] = React.useState(() => Date.now());

  const backupDue = useMemo(() => {
    if (artifacts.length === 0) return false;
    if (!settings.lastBackupAt) return true;
    const elapsedDays = (nowTs - settings.lastBackupAt) / (1000 * 60 * 60 * 24);
    return elapsedDays >= settings.backupReminderDays;
  }, [artifacts.length, nowTs, settings.backupReminderDays, settings.lastBackupAt]);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      const created = await importHtmlFiles(files);
      if (created.length === 0) {
        toast.error('No valid .html files found to import.');
      } else {
        toast.success(`Imported ${created.length} HTML artifact${created.length > 1 ? 's' : ''}.`);
        onOpenInStudio(created[0]);
      }
    } catch {
      toast.error('Failed to import HTML file.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-8">
      <input
        ref={fileInputRef}
        type="file"
        accept=".html,.htm,.xhtml"
        multiple
        onChange={handleImport}
        className="hidden"
      />

      {/* Workspace Hero Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--accent-secondary)]">
            Create. Preview. Organize. Own.
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] text-balance">
            ARTIFEX Studio Workspace
          </h1>
          <p className="text-sm text-[var(--text-secondary)] max-w-2xl">
            Every HTML artifact, version snapshot, and collection lives exclusively in your browser&apos;s IndexedDB storage — zero accounts, zero cloud sync.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="primary" size="md" onClick={onCreateNew}>
            <Plus className="h-4 w-4" />
            Create Artifact
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            Import HTML
          </Button>
        </div>
      </div>

      {/* Smart Backup Assistant Reminder (Feature 05) */}
      {backupDue && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--bg-surface)] px-4 py-3.5">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-medium text-[var(--text-primary)]">
                Smart Backup Assistant — Local export recommended
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {settings.lastBackupAt
                  ? `Last workspace backup was ${formatRelativeTime(settings.lastBackupAt)}.`
                  : 'You have not exported a local backup yet.'}{' '}
                Clearing browser site data can remove IndexedDB storage, and backups only run when you initiate them.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="primary" onClick={onExportBackup}>
              <Archive className="h-3.5 w-3.5" />
              Export Backup
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onNavigate('backups')}>
              Manage
            </Button>
          </div>
        </div>
      )}

      {/* Real Calculated Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--accent-primary)]/50 transition-colors cursor-pointer"
        >
          <div className="text-xs text-[var(--text-secondary)]">Saved Artifacts</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
            {artifacts.length}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
            {formatBytes(totalBytes)} total source
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('collections')}
          className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--accent-primary)]/50 transition-colors cursor-pointer"
        >
          <div className="text-xs text-[var(--text-secondary)]">Collections</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
            {collections.length}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
            {favoriteCount} favorite{favoriteCount === 1 ? '' : 's'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('versions')}
          className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--accent-primary)]/50 transition-colors cursor-pointer"
        >
          <div className="text-xs text-[var(--text-secondary)]">Version Snapshots</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
            {versionCount}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Local history stored
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('privacy')}
          className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--accent-primary)]/50 transition-colors cursor-pointer"
        >
          <div className="text-xs text-[var(--text-secondary)]">Preview Isolation</div>
          <div className="mt-2 text-base font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[var(--status-success)] shrink-0" />
            <span>
              {settings.defaultScriptPermission === 'safe-static'
                ? 'Safe Static'
                : 'Sandboxed JS'}
            </span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Zero external uploads
          </div>
        </button>
      </div>

      {/* First-Time Empty State OR Populated Workspace */}
      {artifacts.length === 0 ? (
        <EmptyState
          icon={Code2}
          title="Your local HTML artifact library is empty"
          description="Create your first standalone HTML artifact in the sandboxed CodeMirror studio, or import an existing .html file from your device. No demo records are preloaded."
          action={
            <Button variant="primary" size="lg" onClick={onCreateNew}>
              <Plus className="h-4 w-4" />
              Create First Artifact
            </Button>
          }
          secondaryAction={
            <Button
              variant="secondary"
              size="lg"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              Import .html File
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Recent Artifacts */}
          <div className="xl:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Recent &amp; Pinned Artifacts
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
              >
                Open Library
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {recentArtifacts.map((art) => (
                <div
                  key={art.id}
                  className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden hover:border-[var(--accent-primary)]/50 transition-colors flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDetail(art)}
                    className="block w-full aspect-[16/9] bg-[var(--bg-main)] overflow-hidden border-b border-[var(--border-subtle)] cursor-pointer text-left"
                  >
                    {art.thumbnail ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={art.thumbnail}
                        alt={art.title}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-[var(--text-secondary)]">
                        <FileCode2 className="h-8 w-8" />
                      </div>
                    )}
                  </button>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenDetail(art)}
                          className="text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)] text-left line-clamp-1 cursor-pointer"
                        >
                          {art.title}
                        </button>
                        <div className="flex items-center gap-1 shrink-0 text-[var(--text-secondary)]">
                          {art.isPinned && (
                            <Pin className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                          )}
                          {art.isFavorite && (
                            <Heart className="h-3.5 w-3.5 fill-[var(--status-error)] text-[var(--status-error)]" />
                          )}
                        </div>
                      </div>
                      {art.description && (
                        <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                          {art.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]/70">
                      <span className="text-[11px] text-[var(--text-secondary)] tabular-nums truncate">
                        {formatRelativeTime(art.updatedAt)} · {art.metadata.lineCount} lines
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => onOpenInStudio(art)}
                      >
                        Edit
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Artifact Change Timeline (Feature 22 — real events only) */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Local Change Timeline
              </h2>
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                {activities.length} event{activities.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
              {activities.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                  Recorded creation, editing, versioning, and backup events appear here chronologically.
                </div>
              ) : (
                activities.slice(0, 12).map((act) => (
                  <div key={act.id} className="px-4 py-3 flex items-start gap-3">
                    <Clock className="h-3.5 w-3.5 text-[var(--accent-secondary)] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[var(--text-primary)] leading-snug">
                        {act.summary}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                        {formatRelativeTime(act.createdAt)} · {act.type}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Quick Workspace Tools */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Workspace Tools
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => onNavigate('multidevice')} className="justify-start">
                  Multi-Device Lab
                </Button>
                <Button size="sm" variant="outline" onClick={() => onNavigate('inspectors')} className="justify-start">
                  HTML Inspectors
                </Button>
                <Button size="sm" variant="outline" onClick={() => onNavigate('relationships')} className="justify-start">
                  Relation Map
                </Button>
                <Button size="sm" variant="outline" onClick={() => onNavigate('storage')} className="justify-start">
                  Storage Manager
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
