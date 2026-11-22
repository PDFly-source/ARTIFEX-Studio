'use client';

import React, { useState } from 'react';
import { Edit2, Plus, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalDialog,
} from '@/components/shared/ui';
import { createTag, deleteTag, renameTag } from '@/lib/storage/workspaceService';
import type { Artifact, TagRecord } from '@/types';

const TAG_COLORS = ['#7657FF', '#28D7E5', '#25C58A', '#F5B94C', '#F16C7A', '#60A5FA'];

export function TagsView({
  tags,
  artifacts,
}: {
  tags: TagRecord[];
  artifacts: Artifact[];
}) {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(TAG_COLORS[0]);
  const [editingTag, setEditingTag] = useState<TagRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(TAG_COLORS[0]);
  const [deleteTarget, setDeleteTarget] = useState<TagRecord | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createTag(newName, newColor);
      toast.success(`Created tag "#${newName.trim()}".`);
      setNewName('');
    } catch (err) {
      toast.error((err as Error).message || 'Could not create tag.');
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTag) return;
    try {
      await renameTag(editingTag.id, editName, editColor);
      toast.success(`Updated tag to "#${editName.trim()}".`);
      setEditingTag(null);
    } catch (err) {
      toast.error((err as Error).message || 'Could not rename tag.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Tags Management
        </h1>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Create, rename, and remove tags across all local artifacts in IndexedDB.
        </p>
      </div>

      {/* Create Tag Bar */}
      <form
        onSubmit={handleCreate}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New tag name (e.g. interactive, form, svg)..."
          className="flex-1"
        />
        <div className="flex items-center gap-1.5">
          {TAG_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setNewColor(c)}
              className={`h-7 w-7 rounded-md cursor-pointer ${
                newColor === c ? 'ring-2 ring-white' : ''
              }`}
              style={{ backgroundColor: c }}
              aria-label={`Select color ${c}`}
            />
          ))}
        </div>
        <Button type="submit" variant="primary">
          <Plus className="h-4 w-4" />
          Add Tag
        </Button>
      </form>

      {tags.length === 0 ? (
        <EmptyState
          icon={Tag}
          title="No tags yet"
          description="Tags are created here or automatically when you tag an artifact in the Creation Studio."
        />
      ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
          {tags.map((tag) => {
            const usageCount = artifacts.filter((a) =>
              a.tags.includes(tag.name)
            ).length;
            return (
              <div
                key={tag.id}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-3 w-3 rounded-sm shrink-0"
                    style={{ backgroundColor: tag.color }}
                  />
                  <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                    #{tag.name}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                    {usageCount} artifact{usageCount === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    onClick={() => {
                      setEditingTag(tag);
                      setEditName(tag.name);
                      setEditColor(tag.color);
                    }}
                    aria-label={`Edit tag ${tag.name}`}
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 hover:text-[var(--status-error)]"
                    onClick={() => setDeleteTarget(tag)}
                    aria-label={`Delete tag ${tag.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={Boolean(editingTag)}
        onOpenChange={(o) => !o && setEditingTag(null)}
        title="Rename Tag"
        description="Renaming propagates automatically across all artifacts using this tag."
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleRename} className="space-y-4">
          <Input
            required
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            autoFocus
          />
          <div className="flex items-center gap-2">
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setEditColor(c)}
                className={`h-7 w-7 rounded-md cursor-pointer ${
                  editColor === c ? 'ring-2 ring-white' : ''
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Select color ${c}`}
              />
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditingTag(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete tag "#${deleteTarget?.name}"?`}
        description="This removes the tag from your workspace and detaches it from any tagged artifacts."
        confirmLabel="Delete Tag"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteTag(deleteTarget.id);
          toast.success(`Deleted tag "#${deleteTarget.name}".`);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
