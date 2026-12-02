'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FolderInput,
  Heart,
  LayoutGrid,
  List,
  Pin,
  Plus,
  Search,
  Share2,
  Square,
  Tag,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  HighlightText,
  Input,
  ModalDialog,
} from '@/components/shared/ui';
import {
  exportArtifactsAsZip,
  exportSingleArtifactHtml,
} from '@/lib/backup/backupService';
import {
  filterAndSortArtifacts,
  formatBytes,
  formatRelativeTime,
  type SearchFilterState,
  type SortOption,
} from '@/lib/search/searchEngine';
import {
  bulkAddTag,
  bulkAssignCollection,
  duplicateArtifact,
  softDeleteArtifacts,
  updateArtifact,
} from '@/lib/storage/workspaceService';
import { ArtifactThumbnail } from '@/components/artifacts/ArtifactThumbnail';
import { SmartUpdateDialog } from '@/components/merge/SmartUpdateDialog';
import { buildAndDownloadArtifactApk } from '@/lib/artifacts/apkBuildService';
import type { Artifact, Collection, TagRecord } from '@/types';

interface ArtifactLibraryViewProps {
  mode: 'library' | 'favorites' | 'search';
  artifacts: Artifact[];
  collections: Collection[];
  tags: TagRecord[];
  initialCollectionId?: string | 'all';
  onCreateNew: () => void;
  onOpenInStudio: (artifact: Artifact) => void;
  onOpenDetail: (artifact: Artifact) => void;
  onShareArtifact: (artifact: Artifact) => void;
}

export function ArtifactLibraryView({
  mode,
  artifacts,
  collections,
  tags,
  initialCollectionId = 'all',
  onCreateNew,
  onOpenInStudio,
  onOpenDetail,
  onShareArtifact,
}: ArtifactLibraryViewProps) {
  const [smartUpdateArtifact, setSmartUpdateArtifact] = useState<Artifact | null>(null);
  const [apkBuildId, setApkBuildId] = useState<string | null>(null);
  const [apkBuildStatus, setApkBuildStatus] = useState('');
  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [collectionId, setCollectionId] = useState<string | 'all' | 'uncategorized'>(
    initialCollectionId
  );
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(mode === 'favorites');
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [dateFilter, setDateFilter] = useState<SearchFilterState['dateFilter']>('all');
  const [sortBy, setSortBy] = useState<SortOption>('updated-desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [singleDeleteTarget, setSingleDeleteTarget] = useState<Artifact | null>(null);
  const [bulkTagDialog, setBulkTagDialog] = useState(false);
  const [bulkTagInput, setBulkTagInput] = useState('');
  const [bulkMoveDialog, setBulkMoveDialog] = useState(false);
  const [bulkMoveCol, setBulkMoveCol] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(rawQuery), 160);
    return () => clearTimeout(t);
  }, [rawQuery]);

  const colNameMap = useMemo(
    () => new Map(collections.map((c) => [c.id, c.name])),
    [collections]
  );

  const filtered = useMemo(
    () =>
      filterAndSortArtifacts(artifacts, {
        query: debouncedQuery,
        collectionId,
        tag: tagFilter,
        onlyFavorites,
        onlyPinned,
        dateFilter,
        sortBy,
      }),
    [artifacts, debouncedQuery, collectionId, tagFilter, onlyFavorites, onlyPinned, dateFilter, sortBy]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length && filtered.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((a) => a.id)));
    }
  };

  const handleToggleFavorite = async (art: Artifact) => {
    await updateArtifact(art.id, { isFavorite: !art.isFavorite });
    toast.success(art.isFavorite ? 'Removed from favorites.' : 'Added to favorites.');
  };

  const handleTogglePin = async (art: Artifact) => {
    await updateArtifact(art.id, { isPinned: !art.isPinned });
    toast.success(art.isPinned ? 'Unpinned artifact.' : 'Pinned to top.');
  };

  const handleDuplicate = async (art: Artifact) => {
    try {
      const dup = await duplicateArtifact(art.id);
      toast.success(`Duplicated as "${dup.title}".`);
    } catch {
      toast.error('Failed to duplicate artifact.');
    }
  };

  const handleDownloadOne = async (art: Artifact) => {
    try {
      await exportSingleArtifactHtml(art);
      toast.success(`Downloaded "${art.title}" as standalone HTML.`);
    } catch {
      toast.error('Download failed. Your browser may be blocking file downloads.');
    }
  };

  const handleBuildApk = async (art: Artifact) => {
    if (apkBuildId) return;
    setApkBuildId(art.id);
    setApkBuildStatus('Preparing…');
    try {
      await buildAndDownloadArtifactApk(art, setApkBuildStatus);
      toast.success(`APK downloaded for "${art.title}". Keep Play Protect enabled when installing.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Android APK build failed.';
      toast.error(message);
      setApkBuildStatus('');
    } finally {
      setApkBuildId(null);
    }
  };

  const handleBulkExportZip = async () => {
    const chosen = artifacts.filter((a) => selectedIds.has(a.id));
    if (chosen.length === 0) return;
    try {
      await exportArtifactsAsZip(chosen);
      toast.success(`Exported ${chosen.length} artifact(s) as ZIP.`);
    } catch {
      toast.error('ZIP export failed.');
    }
  };

  const handleBulkTagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkTagInput.trim()) return;
    await bulkAddTag(Array.from(selectedIds), bulkTagInput.trim());
    toast.success(`Added tag "${bulkTagInput.trim()}" to ${selectedIds.size} artifact(s).`);
    setBulkTagInput('');
    setBulkTagDialog(false);
  };

  const handleBulkMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await bulkAssignCollection(Array.from(selectedIds), bulkMoveCol || null);
    toast.success(`Moved ${selectedIds.size} artifact(s).`);
    setBulkMoveDialog(false);
  };

  const pageTitle =
    mode === 'favorites'
      ? 'Favorites'
      : mode === 'search'
        ? 'Global Local Search'
        : 'Artifact Library';

  return (
    <div className="artifex-library space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {pageTitle}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)] tabular-nums">
            Showing {filtered.length} of {artifacts.length} local artifact{artifacts.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`flex h-11 w-11 items-center justify-center rounded-xl cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`flex h-11 w-11 items-center justify-center rounded-xl cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
          <Button variant="primary" onClick={onCreateNew}>
            <Plus className="h-4 w-4" />
            New Artifact
          </Button>
        </div>
      </div>

      {/* Search & Multi-Facet Filter Bar */}
      <div className="artifex-panel rounded-xl p-3.5 space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)]" />
            <Input
              value={rawQuery}
              onChange={(e) => setRawQuery(e.target.value)}
              placeholder="Search by title, description, tag, label, or notes..."
              className="pl-9"
              autoFocus={mode === 'search'}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              aria-label="Filter by collection"
              className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Collections</option>
              <option value="uncategorized">Uncategorized</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              aria-label="Filter by tag"
              className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Tags</option>
              {tags.map((t) => (
                <option key={t.id} value={t.name}>
                  #{t.name}
                </option>
              ))}
            </select>

            <select
              value={dateFilter}
              onChange={(e) =>
                setDateFilter(e.target.value as SearchFilterState['dateFilter'])
              }
              aria-label="Filter by modified date"
              className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="all">Any Date</option>
              <option value="today">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort artifacts"
              className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="updated-desc">Recently Edited</option>
              <option value="opened-desc">Recently Opened</option>
              <option value="created-desc">Newest Created</option>
              <option value="oldest-first">Oldest First</option>
              <option value="title-asc">Title (A–Z)</option>
              <option value="title-desc">Title (Z–A)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {mode !== 'favorites' && (
              <button
                type="button"
                onClick={() => setOnlyFavorites((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                  onlyFavorites
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Heart className="h-3.5 w-3.5" />
                Favorites Only
              </button>
            )}
            <button
              type="button"
              onClick={() => setOnlyPinned((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                onlyPinned
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
              Pinned Only
            </button>

            {filtered.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {selectedIds.size === filtered.length ? (
                  <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                ) : (
                  <Square className="h-3.5 w-3.5" />
                )}
                {selectedIds.size > 0 ? `${selectedIds.size} selected` : 'Select All'}
              </button>
            )}
          </div>

          {(rawQuery || collectionId !== 'all' || tagFilter !== 'all' || onlyPinned || dateFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setRawQuery('');
                setCollectionId('all');
                setTagFilter('all');
                setOnlyPinned(false);
                if (mode !== 'favorites') setOnlyFavorites(false);
                setDateFilter('all');
              }}
              className="text-[var(--accent-secondary)] hover:underline cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 px-4 py-2.5">
          <span className="text-sm font-medium text-[var(--text-primary)] tabular-nums">
            {selectedIds.size} artifact{selectedIds.size === 1 ? '' : 's'} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handleBulkExportZip}>
              <Download className="h-3.5 w-3.5" />
              Export ZIP
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setBulkTagDialog(true)}>
              <Tag className="h-3.5 w-3.5" />
              Add Tag
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setBulkMoveDialog(true)}>
              <FolderInput className="h-3.5 w-3.5" />
              Move Collection
            </Button>
            <Button size="sm" variant="danger" onClick={() => setBulkDeleteConfirm(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              Move to Trash
            </Button>
          </div>
        </div>
      )}

      {/* Results Area */}
      {artifacts.length === 0 ? (
        <EmptyState
          icon={FileCode2}
          title={mode === 'favorites' ? 'No favorite artifacts yet' : 'No artifacts saved yet'}
          description="Create an HTML artifact in the studio or import existing .html files to build your offline library."
          action={
            <Button variant="primary" onClick={onCreateNew}>
              <Plus className="h-4 w-4" />
              Create Artifact
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title={mode === 'favorites' ? 'No matching favorites' : 'No artifacts match your filters'}
          description="Try broadening your search query, changing the collection filter, or clearing active tag/date filters."
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((art) => {
            const isSelected = selectedIds.has(art.id);
            const colName = art.collectionId ? colNameMap.get(art.collectionId) : null;
            return (
              <div
                key={art.id}
                className={`rounded-xl border bg-[var(--bg-surface)] overflow-hidden flex flex-col transition-colors ${
                  isSelected
                    ? 'border-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/45'
                }`}
              >
                <div className="relative aspect-[16/9] bg-[var(--bg-main)] border-b border-[var(--border-subtle)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onOpenDetail(art)}
                    className="block h-full w-full cursor-pointer"
                    aria-label={`Open details for ${art.title}`}
                  >
                    {art.thumbnail ? (
                       
                      <img
                        src={art.thumbnail}
                        alt={art.title}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <ArtifactThumbnail artifactId={art.id} source={art.source} alt={art.title} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSelect(art.id)}
                    aria-label={`Select ${art.title}`}
                    className="absolute left-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-[var(--accent-primary)]" />
                    ) : (
                      <Square className="h-4 w-4 text-[var(--text-secondary)]" />
                    )}
                  </button>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(art)}
                        className="text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)] text-left line-clamp-1 cursor-pointer"
                      >
                        <HighlightText text={art.title} query={debouncedQuery} />
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(art)}
                          title={art.isPinned ? 'Unpin' : 'Pin'}
                          aria-label={art.isPinned ? 'Unpin' : 'Pin'}
                          className="p-1 text-[var(--text-secondary)] hover:text-[var(--accent-secondary)] cursor-pointer"
                        >
                          <Pin
                            className={`h-3.5 w-3.5 ${
                              art.isPinned ? 'text-[var(--accent-secondary)] fill-[var(--accent-secondary)]/30' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(art)}
                          title={art.isFavorite ? 'Remove favorite' : 'Favorite'}
                          aria-label={art.isFavorite ? 'Remove favorite' : 'Favorite'}
                          className="p-1 text-[var(--text-secondary)] hover:text-[var(--status-error)] cursor-pointer"
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${
                              art.isFavorite ? 'fill-[var(--status-error)] text-[var(--status-error)]' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {art.description && (
                      <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                        <HighlightText text={art.description} query={debouncedQuery} />
                      </p>
                    )}

                    {/* Clean Unboxed Metadata */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
                      <span>{formatRelativeTime(art.updatedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(art.metadata.byteSize)}</span>
                      {colName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--accent-secondary)]">{colName}</span>
                        </>
                      )}
                    </div>

                    {art.tags.length > 0 && (
                      <div className="mt-1.5 text-[11px] text-[var(--text-secondary)] truncate">
                        {art.tags.map((t, idx) => (
                          <React.Fragment key={t}>
                            {idx > 0 && <span className="mx-1.5 opacity-50">/</span>}
                            <span>
                              #<HighlightText text={t} query={debouncedQuery} />
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Artifact Quick Action Widget (Feature 19) */}
                  <div className="flex items-center justify-between gap-1 pt-2.5 border-t border-[var(--border-subtle)]/70">
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onOpenInStudio(art)}>
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onOpenDetail(art)}>
                        <Eye className="h-3.5 w-3.5" />
                        Open
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-7 px-2 text-xs"
                        onClick={() => handleBuildApk(art)}
                        disabled={Boolean(apkBuildId)}
                        title="Build an installable Android APK for this artifact"
                      >
                        {apkBuildId === art.id ? apkBuildStatus : 'Build APK'}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => handleDownloadOne(art)}
                        title="Download standalone HTML"
                        aria-label={`Download ${art.title} as HTML`}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => setSmartUpdateArtifact(art)}
                        title="Smart Update / Evolve"
                        aria-label={`Smart update ${art.title}`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => handleDuplicate(art)}
                        title="Duplicate artifact"
                        aria-label="Duplicate artifact"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => onShareArtifact(art)}
                        title="Share or export"
                        aria-label="Share or export"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 hover:text-[var(--status-error)]"
                        onClick={() => setSingleDeleteTarget(art)}
                        title="Move to trash"
                        aria-label="Move to trash"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Compact Data List View */
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                <th className="py-2.5 pl-4 pr-2 w-10">
                  <button type="button" onClick={toggleSelectAll} aria-label="Select all" className="cursor-pointer">
                    {selectedIds.size === filtered.length ? (
                      <CheckSquare className="h-4 w-4 text-[var(--accent-primary)]" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                </th>
                <th className="py-2.5 px-3 font-medium">Artifact</th>
                <th className="py-2.5 px-3 font-medium hidden md:table-cell">Collection</th>
                <th className="py-2.5 px-3 font-medium hidden lg:table-cell">Tags</th>
                <th className="py-2.5 px-3 font-medium text-right tabular-nums">Size</th>
                <th className="py-2.5 px-3 font-medium text-right tabular-nums hidden sm:table-cell">Updated</th>
                <th className="py-2.5 pl-3 pr-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.map((art) => {
                const isSelected = selectedIds.has(art.id);
                return (
                  <tr key={art.id} className="hover:bg-[var(--bg-elevated)]/40 transition-colors">
                    <td className="py-2.5 pl-4 pr-2">
                      <button type="button" onClick={() => toggleSelect(art.id)} aria-label={`Select ${art.title}`} className="cursor-pointer">
                        {isSelected ? (
                          <CheckSquare className="h-4 w-4 text-[var(--accent-primary)]" />
                        ) : (
                          <Square className="h-4 w-4 text-[var(--text-secondary)]" />
                        )}
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(art)}
                        className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] text-left cursor-pointer"
                      >
                        <HighlightText text={art.title} query={debouncedQuery} />
                      </button>
                      {art.description && (
                        <div className="text-xs text-[var(--text-secondary)] line-clamp-1">
                          <HighlightText text={art.description} query={debouncedQuery} />
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)] hidden md:table-cell">
                      {art.collectionId ? colNameMap.get(art.collectionId) || '—' : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)] hidden lg:table-cell">
                      {art.tags.length > 0 ? art.tags.map((t) => `#${t}`).join(' / ') : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)] text-right font-mono tabular-nums">
                      {formatBytes(art.metadata.byteSize)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)] text-right tabular-nums hidden sm:table-cell">
                      {formatRelativeTime(art.updatedAt)}
                    </td>
                    <td className="py-2.5 pl-3 pr-4">
                      <div className="flex items-center justify-end gap-1">
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onOpenInStudio(art)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="secondary" className="h-7 px-2 text-xs" onClick={() => handleBuildApk(art)} disabled={Boolean(apkBuildId)} title="Build an installable Android APK for this artifact">
                          {apkBuildId === art.id ? 'Building…' : 'APK'}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => handleDownloadOne(art)}
                          title="Download standalone HTML"
                          aria-label={`Download ${art.title} as HTML`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onShareArtifact(art)} title="Share">
                          <Share2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setSingleDeleteTarget(art)} title="Delete">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Dialogs */}
      <ConfirmDialog
        open={Boolean(singleDeleteTarget)}
        onOpenChange={(o) => !o && setSingleDeleteTarget(null)}
        title={`Move "${singleDeleteTarget?.title}" to Trash?`}
        description="The artifact and its version history will be moved to Trash where you can restore or permanently delete them."
        confirmLabel="Move to Trash"
        destructive
        onConfirm={async () => {
          if (!singleDeleteTarget) return;
          await softDeleteArtifacts([singleDeleteTarget.id]);
          toast.success(`Moved "${singleDeleteTarget.title}" to Trash.`);
          setSingleDeleteTarget(null);
        }}
      />

      <ConfirmDialog
        open={bulkDeleteConfirm}
        onOpenChange={setBulkDeleteConfirm}
        title={`Move ${selectedIds.size} artifacts to Trash?`}
        description="Selected artifacts will be soft-deleted and recoverable from Trash & Recovery."
        confirmLabel="Move to Trash"
        destructive
        onConfirm={async () => {
          const count = await softDeleteArtifacts(Array.from(selectedIds));
          setSelectedIds(new Set());
          toast.success(`Moved ${count} artifact(s) to Trash.`);
        }}
      />

      <ModalDialog
        open={bulkTagDialog}
        onOpenChange={setBulkTagDialog}
        title="Add Tag to Selected Artifacts"
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleBulkTagSubmit} className="space-y-4">
          <Input
            value={bulkTagInput}
            onChange={(e) => setBulkTagInput(e.target.value)}
            placeholder="Tag name..."
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBulkTagDialog(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Apply Tag
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={bulkMoveDialog}
        onOpenChange={setBulkMoveDialog}
        title="Move Selected Artifacts to Collection"
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleBulkMoveSubmit} className="space-y-4">
          <select
            value={bulkMoveCol}
            onChange={(e) => setBulkMoveCol(e.target.value)}
            className="w-full h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="">Uncategorized</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBulkMoveDialog(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Move
            </Button>
          </div>
        </form>
      </ModalDialog>

      {smartUpdateArtifact && (
        <SmartUpdateDialog
          artifact={smartUpdateArtifact}
          open={Boolean(smartUpdateArtifact)}
          onOpenChange={(next) => {
            if (!next) setSmartUpdateArtifact(null);
          }}
        />
      )}
    </div>
  );
}
