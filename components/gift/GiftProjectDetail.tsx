'use client';

import React, { useCallback, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  FileCode2,
  Package,
  Pencil,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GiftCollection, GiftProject } from '@/types/gift';
import { Button, Input, ModalDialog } from '@/components/shared/ui';
import { getTemplateMeta } from '@/lib/gift/templates';
import { GIFT_THEMES } from '@/lib/gift/themes';
import {
  assignGiftCollection,
  renameGiftProject,
  updateGiftTags,
} from '@/lib/gift/giftService';
import { downloadGiftZip, exportGiftHtml } from '@/lib/gift/export';

/**
 * Gift project detail view.
 *
 * The single place where one project's metadata, tags, collection and export
 * history live. Every control here writes to IndexedDB through giftService, so
 * the studio list updates live through Dexie's liveQuery.
 */
export function GiftProjectDetail({
  open,
  project,
  collections,
  onOpenChange,
  onEdit,
  onShare,
  onOpenInStudio,
  onDuplicate,
  onDelete,
  onExported,
}: {
  open: boolean;
  project: GiftProject | null;
  collections: GiftCollection[];
  onOpenChange: (open: boolean) => void;
  onEdit: (project: GiftProject) => void;
  onShare: (project: GiftProject) => void;
  onOpenInStudio: (project: GiftProject) => void;
  onDuplicate: (project: GiftProject) => void;
  onDelete: (project: GiftProject) => void;
  onExported?: (project: GiftProject, kind: 'html' | 'zip') => void;
}) {
  const [titleDraft, setTitleDraft] = useState(project?.title ?? '');
  const [tagDraft, setTagDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [draftProjectId, setDraftProjectId] = useState(project?.id ?? '');

  // Reset the editable drafts when a different project is opened. Adjusting
  // state during render is the documented alternative to a reset effect here.
  if (project && draftProjectId !== project.id) {
    setDraftProjectId(project.id);
    setTitleDraft(project.title);
    setTagDraft('');
  }

  const template = project ? getTemplateMeta(project.templateId) : null;
  const theme = project ? GIFT_THEMES[project.themeId] ?? GIFT_THEMES['romantic-rose'] : null;

  const exportHistory = useMemo(
    () => (project?.exportHistory ?? []).slice().sort((a, b) => b.at - a.at),
    [project?.exportHistory]
  );

  const handleRename = useCallback(async () => {
    if (!project) return;
    const clean = titleDraft.trim();
    if (!clean || clean === project.title) return;
    await renameGiftProject(project.id, clean);
    toast.success('Gift project renamed.');
  }, [project, titleDraft]);

  const handleAddTag = useCallback(async () => {
    if (!project) return;
    const clean = tagDraft.trim();
    if (!clean) return;
    await updateGiftTags(project.id, [...project.tags, clean]);
    setTagDraft('');
  }, [project, tagDraft]);

  const handleRemoveTag = useCallback(
    async (tag: string) => {
      if (!project) return;
      await updateGiftTags(
        project.id,
        project.tags.filter((item) => item !== tag)
      );
    },
    [project]
  );

  const handleExportHtml = useCallback(async () => {
    if (!project) return;
    setBusy(true);
    try {
      exportGiftHtml(project);
      onExported?.(project, 'html');
      toast.success('Standalone HTML gift downloaded.');
    } catch {
      toast.error('The HTML export failed.');
    } finally {
      setBusy(false);
    }
  }, [onExported, project]);

  const handleExportZip = useCallback(async () => {
    if (!project) return;
    setBusy(true);
    try {
      await downloadGiftZip(project);
      onExported?.(project, 'zip');
      toast.success('Gift package downloaded.');
    } catch {
      toast.error('The ZIP export failed.');
    } finally {
      setBusy(false);
    }
  }, [onExported, project]);

  if (!project || !template || !theme) return null;

  return (
    <>
      <ModalDialog
        open={open}
        onOpenChange={onOpenChange}
        title={project.title}
        description={`${template.name} · ${template.category} · saved on this device only`}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {/* Meta */}
          <div className="grid gap-2 sm:grid-cols-2">
            <DetailRow label="Recipient" value={project.recipientName || 'Not set'} />
            <DetailRow label="Sender" value={project.senderName || 'Not set'} />
            <DetailRow
              label="Special date"
              value={project.specialDate || 'Not set'}
            />
            <DetailRow label="Theme" value={theme.name} />
            <DetailRow
              label="Created"
              value={new Date(project.createdAt).toLocaleString()}
            />
            <DetailRow
              label="Last edited"
              value={new Date(project.updatedAt).toLocaleString()}
            />
            <DetailRow
              label="Last previewed"
              value={
                project.lastPreviewedAt
                  ? new Date(project.lastPreviewedAt).toLocaleString()
                  : 'Not previewed yet'
              }
            />
            <DetailRow
              label="Shared"
              value={
                project.sharedCount > 0
                  ? `${project.sharedCount}× · last ${new Date(project.lastSharedAt ?? project.updatedAt).toLocaleDateString()}`
                  : 'Not shared yet'
              }
            />
          </div>

          {/* Rename */}
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Project name
            </label>
            <div className="mt-1 flex gap-2">
              <Input
                value={titleDraft}
                onChange={(event) => setTitleDraft(event.target.value)}
                maxLength={160}
                aria-label="Gift project name"
              />
              <Button
                variant="secondary"
                onClick={handleRename}
                disabled={!titleDraft.trim() || titleDraft.trim() === project.title}
              >
                <Check className="h-3.5 w-3.5" />
                Rename
              </Button>
            </div>
          </div>

          {/* Collection + tags */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Collection
              </label>
              <select
                value={project.collectionId}
                onChange={(event) => assignGiftCollection(project.id, event.target.value)}
                aria-label="Assign collection"
                className="mt-1 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
              >
                <option value="">No collection</option>
                {collections.map((collection) => (
                  <option key={collection.id} value={collection.id}>
                    {collection.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Tags
              </label>
              <div className="mt-1 flex gap-2">
                <Input
                  value={tagDraft}
                  onChange={(event) => setTagDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder="Add a tag"
                  maxLength={40}
                  aria-label="Add tag"
                />
                <Button variant="secondary" onClick={handleAddTag} disabled={!tagDraft.trim()}>
                  <Tag className="h-3.5 w-3.5" />
                  Add
                </Button>
              </div>
            </div>
          </div>

          {project.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {project.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={`Remove tag ${tag}`}
                    className="rounded-full p-0.5 hover:text-[var(--status-error)]"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Privacy + content summary */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">
              {project.photos.length} photo{project.photos.length === 1 ? '' : 's'}
              {project.voiceNote ? ' · voice note' : ''}
              {project.songs.length > 0 ? ` · ${project.songs.length} tracks` : ''}
              {project.envelopes.length > 0 ? ` · ${project.envelopes.length} envelopes` : ''}
            </p>
            <p className="mt-1">
              {project.privacy.passcodeEnabled ? 'Passphrase encrypted' : 'No passphrase'}
              {project.privacy.oneView ? ' · one-view' : ''}
              {project.privacy.expiry !== 'never' ? ` · expires (${project.privacy.expiry})` : ' · no expiry'}
            </p>
          </div>

          {/* Export history */}
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              <Package className="h-3.5 w-3.5" />
              Export history
            </p>
            {exportHistory.length === 0 ? (
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                No exports yet. HTML and ZIP exports are logged here, on this device.
              </p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {exportHistory.slice(0, 6).map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-secondary)]">
                      {entry.kind === 'html' ? (
                        <FileCode2 className="h-3 w-3 shrink-0" />
                      ) : (
                        <Download className="h-3 w-3 shrink-0" />
                      )}
                      <span className="truncate font-mono">{entry.filename}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-[10px] text-[var(--text-secondary)]">
                      <Clock className="h-2.5 w-2.5" />
                      {new Date(entry.at).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
            <Button variant="primary" size="sm" onClick={() => onEdit(project)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onShare(project)}>
              <Share2 className="h-3.5 w-3.5" />
              Share
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onOpenInStudio(project)}>
              <Sparkles className="h-3.5 w-3.5" />
              Open in editor
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onDuplicate(project)}>
              <Copy className="h-3.5 w-3.5" />
              Duplicate
            </Button>
            <Button variant="ghost" size="sm" onClick={handleExportHtml} disabled={busy}>
              <FileCode2 className="h-3.5 w-3.5" />
              HTML
            </Button>
            <Button variant="ghost" size="sm" onClick={handleExportZip} disabled={busy}>
              <Package className="h-3.5 w-3.5" />
              ZIP
            </Button>
            <span className="flex-1" />
            <Button variant="danger" size="sm" onClick={() => onDelete(project)}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          </div>
        </div>
      </ModalDialog>
    </>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-1.5">
      <p className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">{label}</p>
      <p className="truncate text-[11px] font-medium text-[var(--text-primary)]">{value}</p>
    </div>
  );
}
