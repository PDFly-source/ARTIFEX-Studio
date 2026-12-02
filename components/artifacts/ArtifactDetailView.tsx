'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  Edit3,
  Heart,
  History,
  Pin,
  RefreshCw,
  Save,
  Share2,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { SandboxedPreview } from '@/components/preview/SandboxedPreview';
import { SmartUpdateDialog } from '@/components/merge/SmartUpdateDialog';
import { CheckpointsDialog } from '@/components/safety/CheckpointsDialog';
import { FeatureToggles } from '@/components/safety/FeatureToggles';
import {
  Button,
  ConfirmDialog,
  Input,
  Textarea,
} from '@/components/shared/ui';
import { formatBytes, formatRelativeTime } from '@/lib/search/searchEngine';
import { exportSingleArtifactHtml } from '@/lib/backup/backupService';
import {
  duplicateArtifact,
  softDeleteArtifacts,
  updateArtifact,
} from '@/lib/storage/workspaceService';
import {
  analyzeHtmlDocument,
  generateArtifactThumbnail,
} from '@/lib/utils/htmlAnalysis';
import type {
  Artifact,
  ArtifactSplashConfig,
  Collection,
  ScriptPermissionMode,
  WorkspaceSettings,
} from '@/types';

interface ArtifactDetailViewProps {
  artifact: Artifact;
  collections: Collection[];
  versionCount: number;
  settings: WorkspaceSettings;
  onBack: () => void;
  onOpenInStudio: (artifact: Artifact) => void;
  onOpenVersions: (artifactId: string) => void;
  onOpenInspectors: (artifactId: string) => void;
  onShare: (artifact: Artifact) => void;
  onDeleted: () => void;
}

export function ArtifactDetailView({
  artifact,
  collections,
  versionCount,
  settings,
  onBack,
  onOpenInStudio,
  onOpenVersions,
  onOpenInspectors,
  onShare,
  onDeleted,
}: ArtifactDetailViewProps) {
  const [smartUpdateOpen, setSmartUpdateOpen] = useState(false);
  const [checkpointsOpen, setCheckpointsOpen] = useState(false);
  const [title, setTitle] = useState(artifact.title);
  const [description, setDescription] = useState(artifact.description);
  const [collectionId, setCollectionId] = useState(artifact.collectionId || '');
  const [tagsText, setTagsText] = useState(artifact.tags.join(', '));
  const [notes, setNotes] = useState(artifact.metadata.notes || '');
  const [labelsText, setLabelsText] = useState(
    (artifact.metadata.customLabels || []).join(', ')
  );
  const [scriptMode, setScriptMode] = useState<ScriptPermissionMode>(
    settings.defaultScriptPermission
  );
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [appIconDataUrl, setAppIconDataUrl] = useState(artifact.appIconDataUrl || '');
  const [splashImage, setSplashImage] = useState(artifact.splashScreen?.imageDataUrl || '');
  const [splashEnabled, setSplashEnabled] = useState(artifact.splashScreen?.enabled ?? false);
  const [splashColor, setSplashColor] = useState(artifact.splashScreen?.backgroundColor || '#080B18');
  const [splashDuration, setSplashDuration] = useState(artifact.splashScreen?.durationMs || 1800);

  const analysis = useMemo(
    () => analyzeHtmlDocument(artifact.source),
    [artifact.source]
  );
  const externalCount = analysis.dependencies.filter(
    (d) => d.scope === 'external'
  ).length;

  const handleDownload = async () => {
    try {
      await exportSingleArtifactHtml(artifact);
      toast.success('Downloaded standalone HTML.');
    } catch {
      toast.error('Download failed. Your browser may be blocking file downloads.');
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Artifact title is required.');
      return;
    }
    setSaving(true);
    try {
      await updateArtifact(artifact.id, {
        title: title.trim(),
        description: description.trim(),
        collectionId: collectionId || null,
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        notes,
        customLabels: labelsText
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean),
        appIconDataUrl: appIconDataUrl || null,
        splashScreen: splashImage ? { enabled: splashEnabled, imageDataUrl: splashImage, backgroundColor: splashColor, durationMs: splashDuration } as ArtifactSplashConfig : null,
      });
      toast.success('Artifact metadata saved.');
    } catch (err) {
      toast.error((err as Error).message || 'Could not save metadata.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateThumbnail = async () => {
    const thumb = generateArtifactThumbnail(title || artifact.title, artifact.source);
    await updateArtifact(artifact.id, { thumbnail: thumb });
    toast.success('Thumbnail regenerated from current HTML structure.');
  };

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to library">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-[var(--text-primary)] truncate">
              {artifact.title}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              Updated {formatRelativeTime(artifact.updatedAt)} · {formatBytes(artifact.metadata.byteSize)} · {artifact.metadata.lineCount} lines · {versionCount} version{versionCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" onClick={() => onOpenInStudio(artifact)}>
            <Edit3 className="h-3.5 w-3.5" />
            Edit in Studio
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setSmartUpdateOpen(true)} title="Merge a new feature into this artifact">
            <Sparkles className="h-3.5 w-3.5" />
            Smart Update
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setCheckpointsOpen(true)} title="Checkpoints and instant revert">
            <History className="h-3.5 w-3.5" />
            Instant Revert
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenVersions(artifact.id)}>
            <History className="h-3.5 w-3.5" />
            Versions ({versionCount})
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenInspectors(artifact.id)}>
            <Wrench className="h-3.5 w-3.5" />
            Inspect
          </Button>
          <Button variant="secondary" size="sm" onClick={handleDownload} title="Download standalone HTML">
            <Download className="h-3.5 w-3.5" />
            Download
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onShare(artifact)}>
            <Share2 className="h-3.5 w-3.5" />
            Share / Export
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => updateArtifact(artifact.id, { isFavorite: !artifact.isFavorite })}
            aria-label="Toggle favorite"
          >
            <Heart
              className={`h-4 w-4 ${
                artifact.isFavorite ? 'fill-[var(--status-error)] text-[var(--status-error)]' : ''
              }`}
            />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => updateArtifact(artifact.id, { isPinned: !artifact.isPinned })}
            aria-label="Toggle pin"
          >
            <Pin
              className={`h-4 w-4 ${
                artifact.isPinned ? 'text-[var(--accent-secondary)]' : ''
              }`}
            />
          </Button>
        </div>
      </div>

      {/* Main Split: Preview + Metadata Editor */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <div className="xl:col-span-3 rounded-xl border border-[var(--border-subtle)] overflow-hidden h-[560px]">
          <SandboxedPreview
            source={artifact.source}
            scriptMode={scriptMode}
            onScriptModeChange={setScriptMode}
            blockExternalResources={settings.blockExternalResources}
            warnExternalResources={settings.warnExternalResources}
            externalResourceCount={externalCount}
            title={artifact.title}
            onDownload={handleDownload}
          />
        </div>

        <form
          onSubmit={handleSaveMeta}
          className="xl:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4 h-fit"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Metadata &amp; Organization
            </h2>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleRegenerateThumbnail}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regen Thumb
            </Button>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Title
            </label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Description
            </label>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Collection
            </label>
            <select
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              className="w-full h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="">Uncategorized</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Tags (comma-separated)
              </label>
              <Input
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="ui, form, offline"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Custom Labels
              </label>
              <Input
                value={labelsText}
                onChange={(e) => setLabelsText(e.target.value)}
                placeholder="v2-ready, client-review"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Artifact Notes
            </label>
            <Textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add personal documentation or reminders..."
            />
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] p-3 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Native app branding</h3>
            <label className="block text-xs text-[var(--text-secondary)]">Launcher icon <input type="file" accept="image/png" onChange={(e)=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;if(f.type!=="image/png" || f.size>2*1024*1024){toast.error('Icon must be a PNG under 2 MB.');return;}const r=new FileReader();r.onload=()=>{if(typeof r.result==='string')setAppIconDataUrl(r.result);};r.readAsDataURL(f);}} className="block w-full mt-1" /></label>
            {appIconDataUrl && <img src={appIconDataUrl} alt="Launcher icon preview" className="h-12 w-12 rounded-xl object-cover" />}
            <label className="block text-xs text-[var(--text-secondary)]">Splash image <input type="file" accept="image/png" onChange={(e)=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;if(f.type!=="image/png" || f.size>4*1024*1024){toast.error('Splash image must be a PNG under 4 MB.');return;}const r=new FileReader();r.onload=()=>{if(typeof r.result==='string'){setSplashImage(r.result);setSplashEnabled(true);}};r.readAsDataURL(f);}} className="block w-full mt-1" /></label>
            {splashImage && <img src={splashImage} alt="Splash preview" className="h-16 w-full object-contain rounded-lg" />}
            <div className="flex flex-wrap gap-3 items-center text-xs"><label><input type="checkbox" checked={splashEnabled} onChange={(e)=>setSplashEnabled(e.target.checked)} /> Enable splash</label><label>Background <input type="color" value={splashColor} onChange={(e)=>setSplashColor(e.target.value)} /></label><label>Duration <select value={splashDuration} onChange={(e)=>setSplashDuration(Number(e.target.value))}><option value={1000}>1 sec</option><option value={1800}>1.8 sec</option><option value={3000}>3 sec</option><option value={4500}>4.5 sec</option><option value={6000}>6 sec</option></select></label></div>
          </div>
          <div className="text-[11px] font-mono text-[var(--text-secondary)] border-t border-[var(--border-subtle)] pt-3 space-y-1">
            <div>Fingerprint: {artifact.metadata.sourceFingerprint}</div>
            <div>
              Created: {new Date(artifact.createdAt).toLocaleString()}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const dup = await duplicateArtifact(artifact.id);
                  toast.success(`Duplicated as "${dup.title}".`);
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicate
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Trash
              </Button>
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Metadata'}
            </Button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Move "${artifact.title}" to Trash?`}
        description="You can restore it anytime from Trash & Recovery."
        confirmLabel="Move to Trash"
        destructive
        onConfirm={async () => {
          await softDeleteArtifacts([artifact.id]);
          toast.success(`Moved "${artifact.title}" to Trash.`);
          onDeleted();
        }}
      />

      <SmartUpdateDialog
        artifact={artifact}
        open={smartUpdateOpen}
        onOpenChange={setSmartUpdateOpen}
      />

      <CheckpointsDialog
        artifact={artifact}
        open={checkpointsOpen}
        onOpenChange={setCheckpointsOpen}
      />

      <FeatureToggles artifact={artifact} />
    </div>
  );
}
