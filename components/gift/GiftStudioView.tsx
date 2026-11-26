'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarHeart,
  Clock,
  Copy,
  Download,
  FileCode2,
  FolderPlus,
  Gift,
  Heart,
  Import,
  Info,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Share2,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GiftCollection, GiftProject, GiftTemplateId } from '@/types/gift';
import { Button, ConfirmDialog, Input, ModalDialog } from '@/components/shared/ui';
import { GiftProjectDetail } from '@/components/gift/GiftProjectDetail';
import {
  GIFT_TEMPLATES,
  formatDateLabel,
  getTemplateMeta,
} from '@/lib/gift/templates';
import {
  createEmptyGiftProject,
  createGiftCollection,
  deleteGiftCollection,
  deleteGiftProject,
  duplicateGiftProject,
  listGiftCollections,
  listGiftProjects,
  recordGiftExport,
  renameGiftCollection,
  saveGiftProject,
  toggleGiftFavorite,
} from '@/lib/gift/giftService';
import { giftFileSlug } from '@/lib/gift/render';
import { downloadGiftBundle, downloadGiftZip, exportGiftHtml, importGiftProjects } from '@/lib/gift/export';

const FAVORITE_TEMPLATES_KEY = 'artifex.gift.favoriteTemplates.v1';

type Filter =
  | 'all'
  | 'favorites'
  | 'shared'
  | 'exported'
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
  { id: 'exported', label: 'Exported Packages' },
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
  focusTemplateVault = false,
}: {
  focusTemplateVault?: boolean;
  onCreate: (templateId: GiftTemplateId) => void;
  onEdit: (project: GiftProject) => void;
  onShare: (project: GiftProject) => void;
  onOpenInStudio: (project: GiftProject) => void;
}) {
  const liveProjects = useLiveQuery(() => listGiftProjects(), [], [] as GiftProject[]);
  const liveCollections = useLiveQuery(() => listGiftCollections(), [], [] as GiftCollection[]);
  const projects = useMemo(() => liveProjects ?? [], [liveProjects]);
  const collections = useMemo(() => liveCollections ?? [], [liveCollections]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [collectionFilter, setCollectionFilter] = useState<string>('');
  const [sort, setSort] = useState<'updated' | 'created' | 'title'>('updated');
  const [vaultFavoritesOnly, setVaultFavoritesOnly] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GiftProject | null>(null);
  const [detailTarget, setDetailTarget] = useState<GiftProject | null>(null);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [collectionDraft, setCollectionDraft] = useState('');
  const [renamingCollection, setRenamingCollection] = useState<{ id: string; name: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [favoriteTemplates, setFavoriteTemplates] = useState<string[]>(() => readFavoriteTemplates());
  const importRef = useRef<HTMLInputElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const recentRef = useRef<HTMLDivElement | null>(null);
  const exportsRef = useRef<HTMLDivElement | null>(null);
  const vaultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (focusTemplateVault) {
      const frame = window.requestAnimationFrame(() => vaultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      return () => window.cancelAnimationFrame(frame);
    }
  }, [focusTemplateVault]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    let rows = projects.filter((project) => {
      if (filter === 'favorites' && !project.isFavorite) return false;
      if (filter === 'shared' && project.sharedCount === 0) return false;
      if (filter === 'exported' && (project.exportHistory?.length ?? 0) === 0) return false;
      if (filter === 'capsules' && !(project.privacy.passcodeEnabled || project.privacy.oneView)) return false;
      if (TEMPLATE_BY_CATEGORY[filter] && !TEMPLATE_BY_CATEGORY[filter].includes(project.templateId)) return false;
      if (collectionFilter === '__unfiled__' && project.collectionId) return false;
      if (collectionFilter && collectionFilter !== '__unfiled__' && project.collectionId !== collectionFilter)
        return false;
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
  }, [collectionFilter, filter, projects, query, sort]);

  const recentlyEdited = useMemo(() => projects.slice(0, 3), [projects]);
  const sharedProjects = useMemo(() => projects.filter((p) => p.sharedCount > 0), [projects]);
  const favorites = useMemo(() => projects.filter((p) => p.isFavorite), [projects]);
  const exportedProjects = useMemo(
    () =>
      projects
        .filter((project) => (project.exportHistory?.length ?? 0) > 0)
        .sort((a, b) => {
          const aAt = a.exportHistory?.[0]?.at ?? 0;
          const bAt = b.exportHistory?.[0]?.at ?? 0;
          return bAt - aAt;
        }),
    [projects]
  );
  const collectionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const project of projects) {
      if (!project.collectionId) continue;
      counts.set(project.collectionId, (counts.get(project.collectionId) ?? 0) + 1);
    }
    return counts;
  }, [projects]);
  const unfiledCount = useMemo(() => projects.filter((p) => !p.collectionId).length, [projects]);

  // The detail view follows the live record, so renames, tags, collections and
  // export history update the open dialog without closing it.
  const detailProject = useMemo(() => {
    if (!detailTarget) return null;
    return projects.find((project) => project.id === detailTarget.id) ?? detailTarget;
  }, [detailTarget, projects]);

  const vaultTemplates = useMemo(
    () =>
      vaultFavoritesOnly
        ? GIFT_TEMPLATES.filter((template) => favoriteTemplates.includes(template.id))
        : GIFT_TEMPLATES,
    [favoriteTemplates, vaultFavoritesOnly]
  );

  const focusSearch = useCallback(() => {
    searchRef.current?.focus();
    searchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const applyFilter = useCallback((next: Filter) => {
    setFilter(next);
    setCollectionFilter('');
  }, []);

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

  const trackExport = useCallback(
    async (project: GiftProject, kind: 'html' | 'zip' | 'bundle') => {
      const extension = kind === 'html' ? 'html' : 'zip';
      await recordGiftExport(project.id, kind, `${giftFileSlug(project)}.${extension}`, null);
    },
    []
  );

  const handleExportHtml = useCallback(
    async (project: GiftProject) => {
      try {
        exportGiftHtml(project);
        await trackExport(project, 'html');
        toast.success('Standalone HTML gift downloaded.');
      } catch {
        toast.error('The HTML export failed.');
      }
    },
    [trackExport]
  );

  const handleExportZip = useCallback(
    async (project: GiftProject) => {
      setBusyId(project.id);
      try {
        await downloadGiftZip(project);
        await trackExport(project, 'zip');
        toast.success('Gift package downloaded.');
      } catch {
        toast.error('ZIP export failed.');
      } finally {
        setBusyId(null);
      }
    },
    [trackExport]
  );

  const handleBundleExport = useCallback(
    async (rows: GiftProject[]) => {
      try {
        await downloadGiftBundle(rows);
        await Promise.all(rows.map((project) => trackExport(project, 'bundle')));
        toast.success(`${rows.length} gift package${rows.length === 1 ? '' : 's'} exported.`);
      } catch {
        toast.error('Bundle export failed.');
      }
    },
    [trackExport]
  );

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
    if (detailTarget?.id === deleteTarget.id) setDetailTarget(null);
    setDeleteTarget(null);
    toast.success('Gift project deleted from this device.');
  }, [deleteTarget, detailTarget]);

  const handleImport = useCallback(async (file: File) => {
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
  }, []);

  const handleCreateCollection = useCallback(async () => {
    const created = await createGiftCollection(collectionDraft);
    if (!created) {
      toast.error('Give the collection a name first.');
      return;
    }
    setCollectionDraft('');
    toast.success(`Collection “${created.name}” ready.`);
  }, [collectionDraft]);

  const handleRenameCollection = useCallback(async () => {
    if (!renamingCollection) return;
    await renameGiftCollection(renamingCollection.id, renamingCollection.name);
    setRenamingCollection(null);
    toast.success('Collection renamed.');
  }, [renamingCollection]);

  const handleDeleteCollection = useCallback(
    async (collection: GiftCollection) => {
      await deleteGiftCollection(collection.id);
      if (collectionFilter === collection.id) setCollectionFilter('');
      toast.success(`Collection “${collection.name}” removed. Projects were kept.`);
    },
    [collectionFilter]
  );

  return (
    <div className="artifex-gifts mx-auto max-w-7xl space-y-4 pb-5 sm:space-y-5">
      {/* Hero */}
      <section className="relative isolate overflow-hidden rounded-[1.5rem] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[0_18px_55px_-38px_var(--accent-primary)] sm:p-6"><div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 -z-10 h-56 w-56 rounded-full bg-[var(--accent-primary)]/15 blur-3xl" />
        <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--accent-secondary)]">
              <Gift className="h-3.5 w-3.5" />
              Gift &amp; Surprise Studio
            </p>
            <h1 className="mt-2 max-w-2xl text-[1.45rem] font-bold leading-[1.16] tracking-[-0.035em] text-[var(--text-primary)] sm:text-3xl">
              Create a memory. Personalize a surprise. Share the moment.
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--text-secondary)]">
              Six original interactive gifts, a no-code personalizer, encrypted links and offline exports. Everything
              runs in this browser — no server, no account, no uploads.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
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

        <div className="mt-5 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
            <Input
              ref={searchRef}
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

      {/* Dashboard destinations */}
      <section aria-label="Gift Studio destinations">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          <DashTile
            icon={Plus}
            label="Create a New Surprise"
            hint="Start from a template"
            onClick={() => onCreate('proposal')}
            accent
          />
          <DashTile
            icon={Gift}
            label="My Gift Projects"
            hint={`${projects.length} saved`}
            onClick={() => applyFilter('all')}
            active={filter === 'all' && !collectionFilter}
          />
          <DashTile
            icon={Heart}
            label="Romantic Templates"
            hint={`${countByCategory(projects, 'romantic')} projects`}
            onClick={() => applyFilter('romantic')}
            active={filter === 'romantic'}
          />
          <DashTile
            icon={Sparkles}
            label="Birthday Templates"
            hint={`${countByCategory(projects, 'birthday')} projects`}
            onClick={() => applyFilter('birthday')}
            active={filter === 'birthday'}
          />
          <DashTile
            icon={CalendarHeart}
            label="Anniversary Templates"
            hint={`${countByCategory(projects, 'anniversary')} projects`}
            onClick={() => applyFilter('anniversary')}
            active={filter === 'anniversary'}
          />
          <DashTile
            icon={Share2}
            label="Friendship Templates"
            hint={`${countByCategory(projects, 'friendship')} projects`}
            onClick={() => applyFilter('friendship')}
            active={filter === 'friendship'}
          />
          <DashTile
            icon={Package}
            label="Long-Distance Gifts"
            hint={`${countByCategory(projects, 'long-distance')} projects`}
            onClick={() => applyFilter('long-distance')}
            active={filter === 'long-distance'}
          />
          <DashTile
            icon={Clock}
            label="Secret Message Capsules"
            hint={`${projects.filter((p) => p.privacy.passcodeEnabled || p.privacy.oneView).length} sealed`}
            onClick={() => applyFilter('capsules')}
            active={filter === 'capsules'}
          />
          <DashTile
            icon={Pencil}
            label="Recently Edited Gifts"
            hint={recentlyEdited[0] ? recentlyEdited[0].title : 'Nothing yet'}
            onClick={() => {
              applyFilter('all');
              setSort('updated');
              recentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          />
          <DashTile
            icon={Share2}
            label="Shared Gift Previews"
            hint={`${sharedProjects.length} shared`}
            onClick={() => applyFilter('shared')}
            active={filter === 'shared'}
          />
          <DashTile
            icon={Download}
            label="Exported Gift Packages"
            hint={`${exportedProjects.length} exported`}
            onClick={() => {
              applyFilter('exported');
              exportsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            active={filter === 'exported'}
          />
          <DashTile
            icon={Search}
            label="Gift Project Search"
            hint={query ? `“${query}”` : 'Find by title, tag or recipient'}
            onClick={focusSearch}
          />
          <DashTile
            icon={Star}
            label="Favorite Templates"
            hint={`${favoriteTemplates.length} starred`}
            onClick={() => {
              setVaultFavoritesOnly(true);
              vaultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            active={vaultFavoritesOnly}
          />
        </div>
      </section>

      {/* Quick stats */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard icon={Gift} label="Gift projects" value={String(projects.length)} />
        <StatCard icon={Star} label="Favorites" value={String(favorites.length)} />
        <StatCard icon={Share2} label="Shared gifts" value={String(sharedProjects.length)} />
        <StatCard icon={Download} label="Exports logged" value={String(exportedProjects.length)} />
      </div>

      {/* Collections */}
      <section
        aria-label="Gift collections"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Gift collections</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Group gifts by person or occasion. Collections live on this device.
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setCollectionsOpen(true)}>
            <FolderPlus className="h-3.5 w-3.5" />
            Manage
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <CollectionChip
            label={`All gifts (${projects.length})`}
            active={!collectionFilter}
            onClick={() => setCollectionFilter('')}
          />
          {collections.map((collection) => (
            <CollectionChip
              key={collection.id}
              label={`${collection.name} (${collectionCounts.get(collection.id) ?? 0})`}
              active={collectionFilter === collection.id}
              onClick={() => setCollectionFilter(collectionFilter === collection.id ? '' : collection.id)}
            />
          ))}
          {unfiledCount > 0 && (
            <CollectionChip
              label={`Unfiled (${unfiledCount})`}
              active={collectionFilter === '__unfiled__'}
              onClick={() =>
                setCollectionFilter(collectionFilter === '__unfiled__' ? '' : '__unfiled__')
              }
            />
          )}
          {collections.length === 0 && (
            <span className="text-[11px] text-[var(--text-secondary)]">
              No collections yet — create one with Manage.
            </span>
          )}
        </div>
      </section>

      {/* Filter chips */}
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => applyFilter(item.id)}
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
      <section ref={vaultRef}>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {vaultFavoritesOnly ? 'Favorite templates' : 'Template vault'}
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Tap a template to start. Star the ones you use most.
            </p>
          </div>
          <Button
            size="sm"
            variant={vaultFavoritesOnly ? 'primary' : 'ghost'}
            onClick={() => setVaultFavoritesOnly((value) => !value)}
            aria-pressed={vaultFavoritesOnly}
          >
            <Star className={`h-3.5 w-3.5 ${vaultFavoritesOnly ? 'fill-current' : ''}`} />
            Favorites only
          </Button>
        </div>
        {vaultTemplates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-secondary)]">
            No favorite templates yet. Star a template below to pin it here.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {vaultTemplates.map((template) => {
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
                        aria-label={
                          isFav
                            ? `Remove ${template.name} from favorite templates`
                            : `Favorite ${template.name}`
                        }
                        aria-pressed={isFav}
                        className="rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${isFav ? 'fill-current text-[var(--accent-primary)]' : ''}`}
                        />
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
        )}
      </section>

      {/* Recently edited */}
      {recentlyEdited.length > 0 && (
        <section ref={recentRef}>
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

      {/* Exported gift packages */}
      <section ref={exportsRef}>
        <div className="mb-2 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Exported gift packages</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Exports are logged locally. Files themselves are wherever your browser saved them.
            </p>
          </div>
        </div>
        {exportedProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-secondary)]">
            No exports yet. Use the HTML or ZIP buttons on any gift to create a shareable file.
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {exportedProjects.slice(0, 6).map((project) => {
              const latest = project.exportHistory?.[0];
              return (
                <div
                  key={project.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{project.title}</p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                    {project.exportHistory?.length ?? 0} export
                    {(project.exportHistory?.length ?? 0) === 1 ? '' : 's'}
                    {latest ? ` · last ${new Date(latest.at).toLocaleDateString()}` : ''}
                  </p>
                  {latest && (
                    <p className="mt-1 truncate font-mono text-[10px] text-[var(--text-secondary)]">
                      {latest.filename}
                    </p>
                  )}
                  <div className="mt-2 flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => handleExportHtml(project)}>
                      <FileCode2 className="h-3.5 w-3.5" />
                      HTML
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleExportZip(project)}>
                      <Download className="h-3.5 w-3.5" />
                      ZIP
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDetailTarget(project)}>
                      <Info className="h-3.5 w-3.5" />
                      Details
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Projects list */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {collectionFilter
              ? collectionFilter === '__unfiled__'
                ? 'Unfiled gifts'
                : collections.find((c) => c.id === collectionFilter)?.name ?? 'Collection'
              : FILTERS.find((f) => f.id === filter)?.label}
            <span className="ml-1.5 font-mono text-[11px] text-[var(--text-secondary)]">{visible.length}</span>
          </h2>
          {visible.length > 1 && (
            <Button size="sm" variant="ghost" onClick={() => handleBundleExport(visible)}>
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
                        {(project.exportHistory?.length ?? 0) > 0 && (
                          <Badge>{project.exportHistory.length} exports</Badge>
                        )}
                        {project.tags.map((tag) => (
                          <Badge key={tag}>{tag}</Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => onEdit(project)}
                        aria-label={`Edit gift project ${project.title}`}
                      >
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
                        onClick={() => setDetailTarget(project)}
                        aria-label={`Open details for ${project.title}`}
                      >
                        <Info className="h-3.5 w-3.5" />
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
                        onClick={() => handleExportHtml(project)}
                        aria-label="Export standalone HTML"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleExportZip(project)}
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

      <GiftProjectDetail
        open={Boolean(detailTarget)}
        project={detailProject}
        collections={collections}
        onOpenChange={(open) => !open && setDetailTarget(null)}
        onEdit={(project) => {
          setDetailTarget(null);
          onEdit(project);
        }}
        onShare={(project) => {
          setDetailTarget(null);
          onShare(project);
        }}
        onOpenInStudio={(project) => {
          setDetailTarget(null);
          onOpenInStudio(project);
        }}
        onDuplicate={(project) => handleDuplicate(project)}
        onDelete={(project) => setDeleteTarget(project)}
        onExported={(project, kind) => {
          trackExport(project, kind).catch(() => undefined);
        }}
      />

      <ModalDialog
        open={collectionsOpen}
        onOpenChange={setCollectionsOpen}
        title="Gift collections"
        description="Collections group gift projects. They never touch your HTML artifacts."
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={collectionDraft}
              onChange={(event) => setCollectionDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleCreateCollection();
                }
              }}
              placeholder="New collection name"
              maxLength={60}
              aria-label="New collection name"
            />
            <Button variant="primary" onClick={handleCreateCollection} disabled={!collectionDraft.trim()}>
              <FolderPlus className="h-3.5 w-3.5" />
              Create
            </Button>
          </div>

          {collections.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No collections yet. Create one, then assign projects from a project&apos;s detail view.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {collections.map((collection) => (
                <li
                  key={collection.id}
                  className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-2"
                >
                  {renamingCollection?.id === collection.id ? (
                    <>
                      <Input
                        value={renamingCollection.name}
                        onChange={(event) =>
                          setRenamingCollection({ id: collection.id, name: event.target.value })
                        }
                        aria-label={`Rename ${collection.name}`}
                      />
                      <Button size="sm" variant="primary" onClick={handleRenameCollection}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setRenamingCollection(null)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-primary)]">
                        {collection.name}
                        <span className="ml-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
                          {collectionCounts.get(collection.id) ?? 0}
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setRenamingCollection({ id: collection.id, name: collection.name })}
                        aria-label={`Rename collection ${collection.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteCollection(collection)}
                        aria-label={`Delete collection ${collection.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">
            Deleting a collection keeps its projects and moves them to Unfiled.
          </p>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this gift project?"
        description={`“${deleteTarget?.title ?? ''}” will be removed from this device. Exported files are not affected.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}

function countByCategory(projects: GiftProject[], category: string): number {
  const ids = TEMPLATE_BY_CATEGORY[category] ?? [];
  return projects.filter((project) => ids.includes(project.templateId)).length;
}

function readFavoriteTemplates(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITE_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

function DashTile({
  icon: Icon,
  label,
  hint,
  onClick,
  active = false,
  accent = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint: string;
  onClick: () => void;
  active?: boolean;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group flex min-h-[92px] flex-col justify-between rounded-2xl border p-3.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 sm:min-h-[104px] sm:p-4 ${
        active
          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12'
          : accent
            ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/10 hover:bg-[var(--accent-primary)]/15'
            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)]/50'
      }`}
    >
      <span className="flex items-center gap-2 text-xs font-semibold leading-snug text-[var(--text-primary)] sm:text-sm">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-secondary)] transition-colors group-hover:bg-[var(--accent-primary)]/15"><Icon className="h-4 w-4" /></span>
        <span className="truncate">{label}</span>
      </span>
      <span className="mt-2 truncate pl-10 text-[11px] font-medium text-[var(--text-secondary)]">{hint}</span>
    </button>
  );
}

function CollectionChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
        active
          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
          : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
      }`}
    >
      {label}
    </button>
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
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-sm sm:p-4">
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
    <span className="rounded-full border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
      {children}
    </span>
  );
}
