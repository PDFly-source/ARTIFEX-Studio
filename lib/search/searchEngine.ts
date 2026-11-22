import type { Artifact, SmartCollectionRule } from '@/types';

export type SortOption =
  | 'updated-desc'
  | 'created-desc'
  | 'opened-desc'
  | 'oldest-first'
  | 'title-asc'
  | 'title-desc';

export interface SearchFilterState {
  query: string;
  collectionId: string | 'all' | 'uncategorized';
  tag: string | 'all';
  onlyFavorites: boolean;
  onlyPinned: boolean;
  dateFilter: 'all' | 'today' | '7d' | '30d';
  sortBy: SortOption;
}

export function evaluateSmartRule(
  artifacts: Artifact[],
  rule: SmartCollectionRule
): Artifact[] {
  const now = Date.now();
  return artifacts.filter((art) => {
    const c = rule.conditions;
    if (c.onlyFavorites && !art.isFavorite) return false;
    if (c.onlyPinned && !art.isPinned) return false;
    if (
      c.tagIncludes &&
      !art.tags.some((t) => t.toLowerCase().includes(c.tagIncludes!.toLowerCase()))
    ) {
      return false;
    }
    if (
      c.titleContains &&
      !art.title.toLowerCase().includes(c.titleContains.toLowerCase())
    ) {
      return false;
    }
    if (typeof c.modifiedWithinDays === 'number' && c.modifiedWithinDays > 0) {
      const cutoff = now - c.modifiedWithinDays * 24 * 60 * 60 * 1000;
      if (art.updatedAt < cutoff) return false;
    }
    if (typeof c.hasExternalResources === 'boolean') {
      if (art.metadata.hasExternalResources !== c.hasExternalResources) return false;
    }
    return true;
  });
}

export function filterAndSortArtifacts(
  artifacts: Artifact[],
  filter: SearchFilterState
): Artifact[] {
  const q = filter.query.trim().toLowerCase();
  const now = Date.now();

  const filtered = artifacts.filter((art) => {
    if (filter.onlyFavorites && !art.isFavorite) return false;
    if (filter.onlyPinned && !art.isPinned) return false;

    if (filter.collectionId === 'uncategorized') {
      if (art.collectionId !== null) return false;
    } else if (filter.collectionId !== 'all') {
      if (art.collectionId !== filter.collectionId) return false;
    }

    if (filter.tag !== 'all') {
      if (!art.tags.some((t) => t.toLowerCase() === filter.tag.toLowerCase())) {
        return false;
      }
    }

    if (filter.dateFilter !== 'all') {
      const days =
        filter.dateFilter === 'today' ? 1 : filter.dateFilter === '7d' ? 7 : 30;
      const cutoff = now - days * 24 * 60 * 60 * 1000;
      if (art.updatedAt < cutoff) return false;
    }

    if (q) {
      const titleHit = art.title.toLowerCase().includes(q);
      const descHit = art.description.toLowerCase().includes(q);
      const tagHit = art.tags.some((t) => t.toLowerCase().includes(q));
      const labelHit = (art.metadata.customLabels || []).some((l) =>
        l.toLowerCase().includes(q)
      );
      const noteHit = (art.metadata.notes || '').toLowerCase().includes(q);
      if (!titleHit && !descHit && !tagHit && !labelHit && !noteHit) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    // Keep pinned artifacts surfaced first when sorting by default recency
    if (filter.sortBy === 'updated-desc' && a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }
    switch (filter.sortBy) {
      case 'updated-desc':
        return b.updatedAt - a.updatedAt;
      case 'created-desc':
        return b.createdAt - a.createdAt;
      case 'opened-desc':
        return (b.metadata.lastOpenedAt || 0) - (a.metadata.lastOpenedAt || 0);
      case 'oldest-first':
        return a.createdAt - b.createdAt;
      case 'title-asc':
        return a.title.localeCompare(b.title);
      case 'title-desc':
        return b.title.localeCompare(a.title);
      default:
        return b.updatedAt - a.updatedAt;
    }
  });
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const sec = Math.floor(diff / 1000);
  if (sec < 45) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
