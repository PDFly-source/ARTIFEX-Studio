'use client';

import React, { useMemo, useState } from 'react';
import { Database, FileCode2, FolderKanban, GitBranch, Tag } from 'lucide-react';
import { Button, EmptyState } from '@/components/shared/ui';
import { detectDuplicateGroups } from '@/lib/storage/workspaceService';
import type { Artifact, ArtifactVersion, Collection, TagRecord } from '@/types';

export function RelationshipMapView({
  artifacts,
  collections,
  tags,
  versions,
  onOpenDetail,
  onCreateNew,
}: {
  artifacts: Artifact[];
  collections: Collection[];
  tags: TagRecord[];
  versions: ArtifactVersion[];
  onOpenDetail: (artifact: Artifact) => void;
  onCreateNew: () => void;
}) {
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);

  const selected =
    artifacts.find((a) => a.id === selectedArtifactId) || artifacts[0] || null;

  const relatedArtifacts = useMemo(() => {
    if (!selected) return [];
    return artifacts
      .filter((a) => a.id !== selected.id)
      .map((other) => {
        const sharedTags = other.tags.filter((t) => selected.tags.includes(t));
        const sameCollection =
          Boolean(selected.collectionId) &&
          other.collectionId === selected.collectionId;
        const sameFingerprint =
          other.metadata.sourceFingerprint === selected.metadata.sourceFingerprint;
        const score =
          sharedTags.length * 2 + (sameCollection ? 3 : 0) + (sameFingerprint ? 5 : 0);
        return { artifact: other, sharedTags, sameCollection, sameFingerprint, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [artifacts, selected]);

  const duplicateGroups = useMemo(
    () => detectDuplicateGroups(artifacts),
    [artifacts]
  );

  if (artifacts.length === 0) {
    return (
      <EmptyState
        icon={Database}
        title="No artifact relationships to map yet"
        description="Save artifacts and organize them with collections or tags to visualize how your local workspace connects."
        action={
          <Button variant="primary" onClick={onCreateNew}>
            Create Artifact
          </Button>
        }
      />
    );
  }

  const colMap = new Map(collections.map((c) => [c.id, c]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Artifact Relationship Map
        </h1>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Explore real local links across collections, shared tags, version histories, and identical source fingerprints.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Node Selector Column */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b border-[var(--border-subtle)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)]">
            Artifacts ({artifacts.length})
          </div>
          <div className="max-h-[480px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {artifacts.map((art) => {
              const verCount = versions.filter((v) => v.artifactId === art.id).length;
              const isSelected = selected?.id === art.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSelectedArtifactId(art.id)}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent-primary)]/15'
                      : 'hover:bg-[var(--bg-elevated)]/50'
                  }`}
                >
                  <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                    {art.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {verCount} version{verCount === 1 ? '' : 's'} · {art.tags.length} tag{art.tags.length === 1 ? '' : 's'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Visual Connection Diagram for Selected Node */}
        <div className="lg:col-span-2 space-y-4">
          {selected && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <div className="text-xs text-[var(--accent-secondary)] font-medium">
                    Focused Artifact Node
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                    {selected.title}
                  </h2>
                </div>
                <Button size="sm" variant="primary" onClick={() => onOpenDetail(selected)}>
                  Open Artifact
                </Button>
              </div>

              {/* Direct Edges */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                  <div className="flex items-center gap-1.5 text-[var(--text-secondary)] mb-1">
                    <FolderKanban className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    Collection
                  </div>
                  <div className="font-medium text-[var(--text-primary)]">
                    {selected.collectionId
                      ? colMap.get(selected.collectionId)?.name || 'Uncategorized'
                      : 'Uncategorized'}
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                  <div className="flex items-center gap-1.5 text-[var(--text-secondary)] mb-1">
                    <Tag className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                    Connected Tags
                  </div>
                  <div className="font-medium text-[var(--text-primary)]">
                    {selected.tags.length > 0
                      ? selected.tags.map((t) => `#${t}`).join(' / ')
                      : 'None'}
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                  <div className="flex items-center gap-1.5 text-[var(--text-secondary)] mb-1">
                    <GitBranch className="h-3.5 w-3.5 text-[var(--status-success)]" />
                    Version Chain
                  </div>
                  <div className="font-medium text-[var(--text-primary)] tabular-nums">
                    {versions.filter((v) => v.artifactId === selected.id).length} local snapshots
                  </div>
                </div>
              </div>

              {/* Related Artifacts */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Related Artifacts ({relatedArtifacts.length})
                </h3>
                {relatedArtifacts.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    No other artifacts currently share a collection, tag, or source fingerprint with this artifact.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)]">
                    {relatedArtifacts.map((rel) => (
                      <div
                        key={rel.artifact.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] truncate">
                            {rel.artifact.title}
                          </div>
                          <div className="text-[var(--text-secondary)] mt-0.5">
                            {[
                              rel.sameFingerprint ? 'Identical HTML fingerprint' : null,
                              rel.sameCollection ? 'Same collection' : null,
                              rel.sharedTags.length > 0
                                ? `Shared tags: ${rel.sharedTags.map((t) => `#${t}`).join(', ')}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onOpenDetail(rel.artifact)}
                        >
                          Open
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Workspace Topology Summary */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--text-secondary)]">
            <span className="tabular-nums">
              {collections.length} collections · {tags.length} tags · {duplicateGroups.length} duplicate cluster{duplicateGroups.length === 1 ? '' : 's'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
              <FileCode2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Computed 100% locally from IndexedDB
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
