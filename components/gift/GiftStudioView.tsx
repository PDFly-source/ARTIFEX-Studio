'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarHeart,
  Copy,
  Download,
  FileCode2,
  Gift,
  Heart,
  Import,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Share2,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GiftProject, GiftTemplateId } from '@/types/gift';
import { Button, ConfirmDialog, Input } from '@/components/shared/ui';
import {
  GIFT_TEMPLATES,
  formatDateLabel,
  getTemplateMeta,
} from '@/lib/gift/templates';
import {
  createEmptyGiftProject,
  deleteGiftProject,
  duplicateGiftProject,
  listGiftProjects,
  saveGiftProject,
  toggleGiftFavorite,
} from '@/lib/gift/giftService';
import { downloadGiftBundle, downloadGiftZip, exportGiftHtml, importGiftProjects } from '@/lib/gift/export';

const FAVORITE_TEMPLATES_KEY = 'artifex.gift.favoriteTemplates.v1';

type Filter =
  | 'all'
  | 'favorites'
  | 'shared'
  | 'capsules'
  | 'romantic'
  | 'birthday'
  | 'anniversary'
  | 'friendship'
  | 'long-distance'
  | 'apology';

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'My Gift Projects' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'romantic', label: 'Romantic' },
  { id: 'birthday', label: 'Birthday' },
  { id: 'anniversary', label: 'Anniversary' },
  { id: 'friendship', label: 'Friendship' },
  { id: 'long-distance', label: 'Long-Distance' },
  { id: 'apology', label: 'Apology' },
  { id: 'capsules', label: 'Secret Capsules' },
  { id: 'shared', label: 'Shared Previews' },
];

const TEMPLATE_BY_CATEGORY: Record<string, GiftTemplateId[]> = {
  romantic: ['proposal'],
  birthday: ['birthday'],
  anniversary: ['anniversary'],
  friendship: ['mixtape'],
  'long-distance': ['envelopes'],
  apology: ['apology'],
};

export function GiftStudioView({
  onCreate,
  onEdit,
  onShare,
  onOpenInStudio,
}: {
  onCreate: (templateId: GiftTemplateId) => void;
  onEdit: (project: GiftProject) => void;
  onShare: (project: GiftProject) => void;
  onOpenInStudio: (project: GiftProject) => void;
}) {
  const liveProjects = useLiveQuery(() => listGiftProjects(), [], [] as GiftProject[]);
  const projects = useMemo(() => liveProjects ?? [], [liveProjects]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<'updated' | 'created' | 'title'>('updated');
  const [deleteTarget, setDeleteTarget] = useState<GiftProject | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [favoriteTemplates, setFavoriteTemplates] = useState<string[]>(() => readFavoriteTemplates());
  const importRef = useRef<HTMLInputElement | null>(null);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    let rows = projects.filter((project) => {
      if (filter === 'favorites' && !project.isFavorite) return false;
      if (filter === 'shared' && project.sharedCount === 0) return false;
      if (filter === 'capsules' && !(project.privacy.passcodeEnabled || project.privacy.oneView)) return false;
      if (TEMPLATE_BY_CATEGORY[filter] && !TEMPLATE_BY_CATEGORY[filter].includes(project.templateId)) return false;
      if (!needle) return true;
      return [project.title, project.recipientName, project.senderName, project.collection, ...project.tags]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
    rows = [...rows].sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title);
      if (sort === 'created') return b.createdAt - a.createdAt;
      return b.updatedAt - a.updatedAt;
    });
    return rows;
  }, [filter, projects, query, sort]);

  const recentlyEdited = useMemo(() => projects.slice(0, 3), [projects]);
  const sharedProjects = useMemo(() => projects.filter((p) => p.sharedCount > 0).slice(0, 4), [projects]);
  const favorites = useMemo(() => projects.filter((p) => p.isFavorite), [projects]);

  const toggleTemplateFavorite = (id: string) => {
    const next = favoriteTemplates.includes(id)
      ? favoriteTemplates.filter((t) => t !== id)
      : [...favoriteTemplates, id];
    setFavoriteTemplates(next);
    try {
      window.localStorage.setItem(FAVORITE_TEMPLATES_KEY, JSON.stringify(next));
    } catch {
      // Preference only; ignore storage failures.
    }
  };

  const handleDuplicate = useCallback(async (project: GiftProject) => {
    setBusyId(project.id);
    const copy = await duplicateGiftProject(project.id);
    setBusyId(null);
    if (copy) toast.success('Gift project duplicated.');
    else toast.error('Could not duplicate that project.');
  }, []);

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    await deleteGiftProject(deleteTarget.id);
    setDeleteTarget(null);
    toast.success('Gift project deleted from this device.');
  }, [deleteTarget]);

  const handleImport = useCallback(
    async (file: File) => {
      const result = await importGiftProjects(file);
      if (result.projects.length === 0) {
        toast.error(result.errors[0] ?? 'No gift project found in that file.');
        return;
      }
      for (const project of result.projects) {
        await saveGiftProject({ ...project, id: createEmptyGiftProject(project.templateId).id });
      }
      toast.success(
        `${result.projects.length} gift project${result.projects.length === 1 ? '' : 's'} imported.`
      );
    },
    []
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Hero */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-gradient-to-br from-[var(--accent-primary)]/15 via-[var(--bg-surface)] to-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--accent-secondary)]">
              <Gift className="h-3.5 w-3.5" />
              Gift &amp; Surprise Studio
            </p>
            <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Create a memory. Personalize a surprise. Share the moment.
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)]">
              Six original interactive gifts, a no-code personalizer, encrypted links and offline exports. Everything
              runs in this browser — no server, no account, no uploads.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => onCreate('proposal')}>
              <Plus className="h-4 w-4" />
              Create a New Surprise
            </Button>
            <Button variant="secondary" onClick={() => importRef.current?.click()}>
              <Import className="h-4 w-4" />
              Import
            </Button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) handleImport(file);
              }}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search gifts, recipients, tags…"
              className="pl-9"
              aria-label="Search gift projects"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            aria-label="Sort gift projects"
          >
            <option value="updated">Recently edited</option>
            <option value="created">Newest</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>
      </section>

      {/* Quick stats */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard icon={Gift} label="Gift projects" value={String(projects.length)} />
        <StatCard icon={Star} label="Favorites" value={String(favorites.length)} />
        <StatCard icon={Share2} label="Shared gifts" value={String(sharedProjects.length)} />
        <StatCard
          icon={Sparkles}
          label="Templates"
          value={`${GIFT_TEMPLATES.length}`}
        />
      </div>

      {/* Filter chips */}
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            aria-pressed={filter === item.id}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors ${
              filter === item.id
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Template vault */}
      <section>
        <div className="mb-2 flex items-end justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Template vault</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Tap a template to start. Star the ones you use most.
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {GIFT_TEMPLATES.map((template) => {
            const isFav = favoriteTemplates.includes(template.id);
            return (
              <div
                key={template.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)]">{template.name}</p>
                      <p className="text-[11px] italic text-[var(--text-secondary)]">{template.tagline}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleTemplateFavorite(template.id)}
                      aria-label={isFav ? `Remove ${template.name} from favorite templates` : `Favorite ${template.name}`}
                      aria-pressed={isFav}
                      className="rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
                    >
                      <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current text-[var(--accent-primary)]' : ''}`} />
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {template.description}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                    style={{ backgroundColor: `${template.accent}22`, color: template.accent }}
                  >
                    {template.category}
                  </span>
                  <Button size="sm" variant="secondary" onClick={() => onCreate(template.id)}>
                    Use template
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recently edited */}
      {recentlyEdited.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Recently edited gifts</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {recentlyEdited.map((project) => (
              <button
                key={project.id}
                type="button"
                onClick={() => onEdit(project)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left hover:border-[var(--accent-primary)]/60"
              >
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{project.title}</p>
                <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                  {getTemplateMeta(project.templateId).name}
                  {project.recipientName ? ` · for ${project.recipientName}` : ''}
                </p>
                <p className="mt-1 text-[10px] text-[var(--text-secondary)]">
                  {new Date(project.updatedAt).toLocaleString()}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Projects list */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {FILTERS.find((f) => f.id === filter)?.label}
            <span className="ml-1.5 font-mono text-[11px] text-[var(--text-secondary)]">{visible.length}</span>
          </h2>
          {visible.length > 1 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => downloadGiftBundle(visible).catch(() => toast.error('Bundle export failed.'))}
            >
              <Package className="h-3.5 w-3.5" />
              Export all as ZIP
            </Button>
          )}
        </div>

        {visible.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
            <Gift className="mx-auto h-6 w-6 text-[var(--text-secondary)]" />
            <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">No gift projects here yet.</p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Start from a template — everything you make is stored on this device.
            </p>
            <Button className="mt-3" variant="primary" onClick={() => onCreate('proposal')}>
              <Plus className="h-4 w-4" />
              Create a New Surprise
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {visible.map((project) => {
              const meta = getTemplateMeta(project.templateId);
              return (
                <div
                  key={project.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {project.isFavorite && <Heart className="h-3 w-3 fill-current text-[var(--status-error)]" />}
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{project.title}</p>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                        {meta.name}
                        {project.recipientName ? ` · for ${project.recipientName}` : ''}
                        {project.collection ? ` · ${project.collection}` : ''}
                        {' · edited '}
                        {new Date(project.updatedAt).toLocaleDateString()}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {project.privacy.passcodeEnabled && <Badge>Encrypted</Badge>}
                        {project.privacy.oneView && <Badge>One-view</Badge>}
                        {project.privacy.expiry !== 'never' && <Badge>{project.privacy.expiry} expiry</Badge>}
                        {project.specialDate && <Badge>{formatDateLabel(project.specialDate)}</Badge>}
                        {project.tags.map((tag) => (
                          <Badge key={tag}>{tag}</Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button size="sm" variant="primary" onClick={() => onEdit(project)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => onShare(project)}>
                        <Share2 className="h-3.5 w-3.5" />
                        Share
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => toggleGiftFavorite(project.id)}
                        aria-label={project.isFavorite ? 'Remove favorite' : 'Mark favorite'}
                      >
                        <Heart className={`h-3.5 w-3.5 ${project.isFavorite ? 'fill-current' : ''}`} />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDuplicate(project)}
                        aria-label="Duplicate gift project"
                      >
                        {busyId === project.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => exportGiftHtml(project)}
                        aria-label="Export standalone HTML"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => downloadGiftZip(project).catch(() => toast.error('ZIP export failed.'))}
                        aria-label="Export ZIP package"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onOpenInStudio(project)}
                        aria-label="Open in ARTIFEX editor"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDeleteTarget(project)}
                        aria-label="Delete gift project"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        <p className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
          <CalendarHeart className="h-3.5 w-3.5" />
          Honest limits
        </p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>Gift projects live in this browser. Clearing site data removes them — export a backup you care about.</li>
          <li>Share links carry the gift in the URL fragment; very large media is exported as a file instead.</li>
          <li>Expiry, one-view and the passphrase gate are client-side. They are not tamper-proof.</li>
        </ul>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this gift project?"
        description={`“${deleteTarget?.title ?? ''}” will be removed from this device. Exported files are not affected.`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
      />
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">
        <Icon className="h-3 w-3" />
        {label}
      </div>
      <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--text-primary)]">{value}</p>
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
      {children}
    </span>
  );
}

function readFavoriteTemplates(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITE_TEMPLATES_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}
