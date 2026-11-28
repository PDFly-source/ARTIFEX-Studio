'use client';

import React, { useMemo, useRef } from 'react';
import {
  Archive, ArrowUpRight, Clock3, Code2, FileCode2, FolderKanban,
  Heart, History, Layers3, Plus, Search, ShieldCheck, Sparkles, Upload,
  AlertCircle, MonitorSmartphone, Wrench, Database, HardDrive,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, EmptyState } from '@/components/shared/ui';
import { importHtmlFiles } from '@/lib/backup/backupService';
import { formatBytes, formatRelativeTime } from '@/lib/search/searchEngine';
import type { ActivityEvent, Artifact, Collection, WorkspaceScreen, WorkspaceSettings } from '@/types';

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
  onOpenGlobalSearch: () => void;
}

export function DashboardView({
  artifacts, collections, versionCount, activities, settings,
  onNavigate, onCreateNew, onOpenInStudio, onOpenDetail, onExportBackup, onOpenGlobalSearch,
}: DashboardViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const totalBytes = useMemo(() => artifacts.reduce((sum, a) => sum + (a.metadata.byteSize || 0), 0), [artifacts]);
  const favoriteCount = useMemo(() => artifacts.filter((a) => a.isFavorite).length, [artifacts]);
  const recentArtifacts = useMemo(() => [...artifacts].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  }).slice(0, 6), [artifacts]);
  const [nowTs] = React.useState(() => Date.now());
  const backupDue = useMemo(() => {
    if (artifacts.length === 0) return false;
    if (!settings.lastBackupAt) return true;
    return (nowTs - settings.lastBackupAt) / 86400000 >= settings.backupReminderDays;
  }, [artifacts.length, nowTs, settings.backupReminderDays, settings.lastBackupAt]);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    try {
      const created = await importHtmlFiles(files);
      if (!created.length) toast.error('No valid .html files found to import.');
      else {
        toast.success(`Imported ${created.length} HTML artifact${created.length > 1 ? 's' : ''}.`);
        onOpenInStudio(created[0]);
      }
    } catch { toast.error('Failed to import HTML file.'); }
    e.target.value = '';
  };

  const metrics = [
    { label: 'Saved artifacts', value: artifacts.length, detail: `${formatBytes(totalBytes)} source stored`, icon: FileCode2, action: () => onNavigate('library') },
    { label: 'Collections', value: collections.length, detail: `${favoriteCount} favourites`, icon: FolderKanban, action: () => onNavigate('collections') },
    { label: 'Version snapshots', value: versionCount, detail: 'Local history preserved', icon: History, action: () => onNavigate('versions') },
    { label: 'Preview isolation', value: settings.defaultScriptPermission === 'safe-static' ? 'Safe static' : 'Sandboxed JS', detail: 'Private browser workspace', icon: ShieldCheck, action: () => onNavigate('privacy') },
  ];

  const quickTools = [
    { label: 'Multi-device lab', icon: MonitorSmartphone, screen: 'multidevice' as WorkspaceScreen },
    { label: 'HTML inspectors', icon: Wrench, screen: 'inspectors' as WorkspaceScreen },
    { label: 'Relationship map', icon: Database, screen: 'relationships' as WorkspaceScreen },
    { label: 'Storage manager', icon: HardDrive, screen: 'storage' as WorkspaceScreen },
  ];

  return (
    <div className="artifex-dashboard mx-auto w-full max-w-[1440px] space-y-7 pb-4">
      <input ref={fileInputRef} type="file" accept=".html,.htm,.xhtml" multiple onChange={handleImport} className="hidden" />

      <button type="button" onClick={onOpenGlobalSearch} className="group flex min-h-14 w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-left shadow-sm transition-all hover:border-[var(--accent-primary)]/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]" aria-label="Open global search and command center">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] group-hover:text-[var(--accent-primary)]"><Search className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-[var(--text-primary)]">Search your workspace</span><span className="block truncate text-xs text-[var(--text-secondary)]">Artifacts, screens, collections and commands</span></span>
        <kbd className="hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--text-secondary)] sm:inline-flex">Ctrl K</kbd>
        <Search className="h-4 w-4 text-[var(--text-secondary)] sm:hidden" />
      </button>

      <section className="artifex-gradient relative overflow-hidden rounded-[1.6rem] border border-[var(--border-subtle)] px-5 py-7 shadow-[var(--shadow-soft)] sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border border-[var(--accent-primary)]/15" />
        <div className="pointer-events-none absolute -right-4 -top-12 h-52 w-52 rounded-full border border-[var(--accent-primary)]/15" />
        <div className="relative z-10 flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
          <div className="max-w-2xl space-y-3">
            <div className="artifex-kicker flex items-center gap-2"><Sparkles className="h-3.5 w-3.5" /> Your creative workspace</div>
            <h1 className="text-3xl font-semibold tracking-[-0.045em] text-[var(--text-primary)] sm:text-4xl lg:text-[2.8rem]">Make something<br className="hidden sm:block" /> remarkable.</h1>
            <p className="max-w-xl text-sm leading-6 text-[var(--text-secondary)] sm:text-[15px]">
              Design, build and manage your HTML creations in one private workspace. Your files stay on this device.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 px-3 py-1.5"><span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" /> Local-first workspace</span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 px-3 py-1.5">No account required</span>
            </div>
          </div>
          <div className="relative flex flex-wrap gap-2">
            <Button variant="primary" size="lg" onClick={onCreateNew}><Plus className="h-4 w-4" /> Create project</Button>
            <Button variant="secondary" size="lg" onClick={() => fileInputRef.current?.click()}><Upload className="h-4 w-4" /> Import HTML</Button>
          </div>
        </div>
      </section>

      {backupDue && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[var(--status-warning)]/30 bg-[var(--bg-surface)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="rounded-xl bg-[var(--status-warning)]/10 p-2 text-[var(--status-warning)]"><AlertCircle className="h-4 w-4" /></span>
            <div><p className="text-sm font-semibold text-[var(--text-primary)]">Protect your workspace</p>
              <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{settings.lastBackupAt ? `Your last backup was ${formatRelativeTime(settings.lastBackupAt)}.` : 'You have not exported a workspace backup yet.'} Browser storage can be cleared, so keep a local copy.</p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2"><Button size="sm" variant="primary" onClick={onExportBackup}><Archive className="h-3.5 w-3.5" /> Export backup</Button><Button size="sm" variant="ghost" onClick={() => onNavigate('backups')}>Manage</Button></div>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(({ label, value, detail, icon: Icon, action }) => (
          <button key={label} type="button" onClick={action} className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left shadow-[var(--shadow-soft)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent-primary)]/45 hover:shadow-[var(--shadow-elevated)] sm:p-5">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span><span className="rounded-xl bg-[var(--bg-elevated)] p-2 text-[var(--accent-primary)]"><Icon className="h-4 w-4" /></span></div>
            <div className="mt-4 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[1.8rem]">{value}</div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">{detail}</div>
          </button>
        ))}
      </section>

      {artifacts.length === 0 ? (
        <section className="artifex-panel px-4 py-10 sm:px-8">
          <EmptyState icon={Code2} title="Your creative space starts here" description="Create your first HTML artifact in the editor or import an existing file. Your work stays in your browser." action={<Button variant="primary" size="lg" onClick={onCreateNew}><Plus className="h-4 w-4" /> Create first project</Button>} secondaryAction={<Button variant="secondary" size="lg" onClick={() => fileInputRef.current?.click()}><Upload className="h-4 w-4" /> Import HTML</Button>} />
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-6 2xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,.8fr)]">
          <div className="space-y-4">
            <div className="flex items-end justify-between gap-3"><div><p className="artifex-kicker">Your work</p><h2 className="mt-1 text-lg font-semibold tracking-tight">Recently updated</h2></div><button type="button" onClick={() => onNavigate('library')} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline">View library <ArrowUpRight className="h-3.5 w-3.5" /></button></div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {recentArtifacts.map((art) => (
                <article key={art.id} className="group overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-soft)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-elevated)]">
                  <button type="button" onClick={() => onOpenDetail(art)} className="relative block aspect-[16/9] w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-left">
                    {art.thumbnail ? <img src={art.thumbnail} alt={art.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.025]" referrerPolicy="no-referrer" /> : <div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_50%_35%,color-mix(in_srgb,var(--accent-primary)_17%,transparent),transparent_60%)]"><Layers3 className="h-9 w-9 text-[var(--accent-primary)]/65" /></div>}
                    <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur">{art.isPinned ? 'Pinned' : 'HTML artifact'}</span>
                  </button>
                  <div className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2"><div className="min-w-0"><button type="button" onClick={() => onOpenDetail(art)} className="block max-w-full truncate text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)]">{art.title}</button>{art.description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-[var(--text-secondary)]">{art.description}</p>}</div>{art.isFavorite && <Heart className="h-4 w-4 shrink-0 fill-[var(--status-error)] text-[var(--status-error)]" />}</div>
                    <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3"><span className="truncate text-[11px] text-[var(--text-secondary)]">{formatRelativeTime(art.updatedAt)} · {art.metadata.lineCount} lines</span><Button size="sm" variant="ghost" className="h-8 px-3 text-xs" onClick={() => onOpenInStudio(art)}>Open editor <ArrowUpRight className="ml-1 h-3 w-3" /></Button></div>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <aside className="space-y-5">
            <section className="artifex-panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-4"><div><p className="artifex-kicker">Workspace pulse</p><h2 className="mt-1 text-sm font-semibold">Recent activity</h2></div><span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-1 text-[10px] text-[var(--text-secondary)]">{activities.length} events</span></div>
              {activities.length === 0 ? <p className="px-4 py-7 text-center text-xs leading-5 text-[var(--text-secondary)]">Your recent edits, saves and workspace events will appear here.</p> : <div className="divide-y divide-[var(--border-subtle)]">{activities.slice(0, 8).map((act) => <div key={act.id} className="flex gap-3 px-4 py-3"><span className="mt-0.5 rounded-lg bg-[var(--bg-elevated)] p-1.5 text-[var(--accent-primary)]"><Clock3 className="h-3.5 w-3.5" /></span><div className="min-w-0 flex-1"><p className="text-xs leading-5 text-[var(--text-primary)]">{act.summary}</p><p className="mt-1 text-[10px] text-[var(--text-secondary)]">{formatRelativeTime(act.createdAt)} · {act.type}</p></div></div>)}</div>}
            </section>
            <section className="artifex-panel p-4"><div className="mb-3 flex items-center gap-2"><span className="rounded-lg bg-[var(--accent-primary)]/10 p-2 text-[var(--accent-primary)]"><Sparkles className="h-4 w-4" /></span><div><h3 className="text-sm font-semibold">Studio tools</h3><p className="text-[11px] text-[var(--text-secondary)]">Go deeper with your workspace</p></div></div><div className="grid grid-cols-2 gap-2">{quickTools.map(({ label, icon: Icon, screen }) => <button key={screen} type="button" onClick={() => onNavigate(screen)} className="flex min-h-16 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-left text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)]/45 hover:text-[var(--text-primary)]"><Icon className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" /><span>{label}</span></button>)}</div></section>
            <section className="rounded-2xl border border-[var(--accent-primary)]/20 bg-[var(--accent-primary)]/[.055] p-4"><div className="flex items-center gap-2 text-[var(--accent-primary)]"><ShieldCheck className="h-4 w-4" /><span className="text-xs font-semibold">Private by design</span></div><p className="mt-2 text-xs leading-5 text-[var(--text-secondary)]">Your HTML source and workspace records remain in local browser storage. Export a backup whenever you need a portable copy.</p><button type="button" onClick={() => onNavigate('privacy')} className="mt-3 text-xs font-semibold text-[var(--accent-primary)] hover:underline">Privacy settings <ArrowUpRight className="inline h-3 w-3" /></button></section>
          </aside>
        </section>
      )}
    </div>
  );
}
