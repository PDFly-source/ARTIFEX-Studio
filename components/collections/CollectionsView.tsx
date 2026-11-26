'use client';

import React, { useState } from 'react';
import {
  Edit2,
  Filter,
  FolderKanban,
  FolderPlus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalDialog,
  Textarea,
} from '@/components/shared/ui';
import { evaluateSmartRule } from '@/lib/search/searchEngine';
import {
  createCollection,
  createSmartRule,
  deleteCollection,
  deleteSmartRule,
  updateCollection,
} from '@/lib/storage/workspaceService';
import type { Artifact, Collection, SmartCollectionRule } from '@/types';

const COLORS = ['#7657FF', '#28D7E5', '#25C58A', '#F5B94C', '#F16C7A', '#60A5FA'];

export function CollectionsView({
  collections,
  smartRules,
  artifacts,
  onOpenCollectionInLibrary,
  onOpenArtifact,
}: {
  collections: Collection[];
  smartRules: SmartCollectionRule[];
  artifacts: Artifact[];
  onOpenCollectionInLibrary: (collectionId: string) => void;
  onOpenArtifact: (artifact: Artifact) => void;
}) {
  const [colModalOpen, setColModalOpen] = useState(false);
  const [editingCol, setEditingCol] = useState<Collection | null>(null);
  const [colName, setColName] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [colColor, setColColor] = useState(COLORS[0]);
  const [deleteTarget, setDeleteTarget] = useState<Collection | null>(null);

  // Smart Collection Rule modal (Feature 20)
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleTag, setRuleTag] = useState('');
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleFavOnly, setRuleFavOnly] = useState(false);
  const [ruleDays, setRuleDays] = useState('');
  const [activeSmartRuleId, setActiveSmartRuleId] = useState<string | null>(null);

  const openCreateCol = () => {
    setEditingCol(null);
    setColName('');
    setColDesc('');
    setColColor(COLORS[collections.length % COLORS.length]);
    setColModalOpen(true);
  };

  const openEditCol = (col: Collection) => {
    setEditingCol(col);
    setColName(col.name);
    setColDesc(col.description);
    setColColor(col.color);
    setColModalOpen(true);
  };

  const handleSaveCol = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingCol) {
        await updateCollection(editingCol.id, {
          name: colName,
          description: colDesc,
          color: colColor,
        });
        toast.success(`Updated collection "${colName}".`);
      } else {
        await createCollection({
          name: colName,
          description: colDesc,
          color: colColor,
        });
        toast.success(`Created collection "${colName}".`);
      }
      setColModalOpen(false);
    } catch (err) {
      toast.error((err as Error).message || 'Could not save collection.');
    }
  };

  const handleSaveSmartRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) {
      toast.error('Rule name is required.');
      return;
    }
    const daysNum = ruleDays ? Number(ruleDays) : null;
    await createSmartRule({
      name: ruleName.trim(),
      description: [
        ruleTag ? `tag includes "${ruleTag}"` : null,
        ruleTitle ? `title includes "${ruleTitle}"` : null,
        ruleFavOnly ? 'favorites only' : null,
        daysNum ? `modified within ${daysNum}d` : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'All local artifacts',
      conditions: {
        tagIncludes: ruleTag.trim() || undefined,
        titleContains: ruleTitle.trim() || undefined,
        onlyFavorites: ruleFavOnly || undefined,
        modifiedWithinDays: daysNum && daysNum > 0 ? daysNum : null,
      },
    });
    toast.success(`Created smart collection rule "${ruleName.trim()}".`);
    setRuleName('');
    setRuleTag('');
    setRuleTitle('');
    setRuleFavOnly(false);
    setRuleDays('');
    setRuleModalOpen(false);
  };

  const activeRule = smartRules.find((r) => r.id === activeSmartRuleId) || null;
  const activeRuleMatches = activeRule ? evaluateSmartRule(artifacts, activeRule) : [];

  return (
    <div className="space-y-8">
      {/* Manual Collections */}
      <div className="artifex-collections space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Collections
            </h1>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Group HTML artifacts into local folders or dynamic locally evaluated smart collection rules.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setRuleModalOpen(true)}>
              <Sparkles className="h-4 w-4" />
              New Smart Rule
            </Button>
            <Button variant="primary" onClick={openCreateCol}>
              <FolderPlus className="h-4 w-4" />
              New Collection
            </Button>
          </div>
        </div>

        {collections.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="No collections created yet"
            description="Create collections to organize your HTML components, landing pages, prototypes, and utilities locally."
            action={
              <Button variant="primary" onClick={openCreateCol}>
                <Plus className="h-4 w-4" />
                Create Collection
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {collections.map((col) => {
              const count = artifacts.filter((a) => a.collectionId === col.id).length;
              return (
                <div
                  key={col.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-4 hover:border-[var(--accent-primary)]/50 transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenCollectionInLibrary(col.id)}
                        className="flex items-center gap-2.5 text-left cursor-pointer group"
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-sm shrink-0"
                          style={{ backgroundColor: col.color }}
                        />
                        <span className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                          {col.name}
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => openEditCol(col)}
                          aria-label={`Edit ${col.name}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 hover:text-[var(--status-error)]"
                          onClick={() => setDeleteTarget(col)}
                          aria-label={`Delete ${col.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    {col.description && (
                      <p className="mt-2 text-xs text-[var(--text-secondary)]">
                        {col.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]/70 text-xs">
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {count} artifact{count === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenCollectionInLibrary(col.id)}
                      className="font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                    >
                      Browse
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Smart Collection Rules (Feature 20) */}
      <div className="space-y-4 pt-4 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Smart Collection Rules
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Dynamic filters evaluated live against your local IndexedDB library.
            </p>
          </div>
        </div>

        {smartRules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
            No smart rules defined yet. Click &ldquo;New Smart Rule&rdquo; to automatically group artifacts by tag, title keyword, favorite status, or recency.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {smartRules.map((rule) => {
              const matches = evaluateSmartRule(artifacts, rule);
              const selected = activeSmartRuleId === rule.id;
              return (
                <div
                  key={rule.id}
                  className={`rounded-xl border p-4 bg-[var(--bg-surface)] flex flex-col justify-between gap-3 ${
                    selected
                      ? 'border-[var(--accent-secondary)]'
                      : 'border-[var(--border-subtle)]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSmartRuleId(selected ? null : rule.id)
                        }
                        className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-secondary)] cursor-pointer text-left"
                      >
                        <Filter className="h-3.5 w-3.5 text-[var(--accent-secondary)] shrink-0" />
                        <span>{rule.name}</span>
                      </button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 hover:text-[var(--status-error)]"
                        onClick={async () => {
                          await deleteSmartRule(rule.id);
                          if (activeSmartRuleId === rule.id) setActiveSmartRuleId(null);
                          toast.success('Smart rule deleted.');
                        }}
                        aria-label={`Delete rule ${rule.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                      {rule.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border-subtle)]/70">
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {matches.length} matching artifact{matches.length === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveSmartRuleId(selected ? null : rule.id)
                      }
                      className="text-[var(--accent-secondary)] font-medium hover:underline cursor-pointer"
                    >
                      {selected ? 'Hide Matches' : 'View Matches'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeRule && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Matches for &ldquo;{activeRule.name}&rdquo; ({activeRuleMatches.length})
            </h3>
            {activeRuleMatches.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No artifacts currently satisfy this smart rule.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {activeRuleMatches.map((art) => (
                  <div
                    key={art.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {art.title}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] truncate">
                        {art.tags.map((t) => `#${t}`).join(' / ') || 'No tags'}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => onOpenArtifact(art)}>
                      Open
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Rename Collection Modal */}
      <ModalDialog
        open={colModalOpen}
        onOpenChange={setColModalOpen}
        title={editingCol ? 'Edit Collection' : 'Create Collection'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveCol} className="space-y-4">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Collection Name *
            </label>
            <Input
              required
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="e.g. Landing Pages"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Description
            </label>
            <Textarea
              rows={2}
              value={colDesc}
              onChange={(e) => setColDesc(e.target.value)}
              placeholder="Optional description..."
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
              Accent Marker
            </label>
            <div className="flex items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColColor(c)}
                  className={`h-7 w-7 rounded-lg cursor-pointer transition-transform ${
                    colColor === c ? 'ring-2 ring-white scale-110' : ''
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setColModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              {editingCol ? 'Save Changes' : 'Create'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Create Smart Rule Modal */}
      <ModalDialog
        open={ruleModalOpen}
        onOpenChange={setRuleModalOpen}
        title="Create Smart Collection Rule"
        description="Matches artifacts locally without duplicating files."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveSmartRule} className="space-y-4">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Rule Name *
            </label>
            <Input
              required
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="e.g. Recent Favorites"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Tag includes
            </label>
            <Input
              value={ruleTag}
              onChange={(e) => setRuleTag(e.target.value)}
              placeholder="e.g. component"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Title contains
            </label>
            <Input
              value={ruleTitle}
              onChange={(e) => setRuleTitle(e.target.value)}
              placeholder="e.g. dashboard"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Modified within last N days
            </label>
            <Input
              type="number"
              min={1}
              max={365}
              value={ruleDays}
              onChange={(e) => setRuleDays(e.target.value)}
              placeholder="e.g. 7"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={ruleFavOnly}
              onChange={(e) => setRuleFavOnly(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
            Require Favorite flag
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRuleModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create Rule
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete collection "${deleteTarget?.name}"?`}
        description="Artifacts inside this collection will not be deleted; they will become Uncategorized."
        confirmLabel="Delete Collection"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteCollection(deleteTarget.id);
          toast.success(`Deleted collection "${deleteTarget.name}".`);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
