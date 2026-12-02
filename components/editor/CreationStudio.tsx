'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Download,
  Columns2,
  Eraser,
  FileCode2,
  GitCommitHorizontal,
  Maximize2,
  Minimize2,
  Plus,
  Rows2,
  Save,
  Search,
  Sparkles,
  Upload,
  X,
  AlertTriangle,
  Eye,
  Code2,
  History,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CodeMirrorEditor,
  type CodeMirrorEditorHandle,
} from '@/components/editor/CodeMirrorEditor';
import { SandboxedPreview } from '@/components/preview/SandboxedPreview';
import { QuickSymbolBar } from '@/components/editor/QuickSymbolBar';
import { InspectorQuickEdit } from '@/components/editor/InspectorQuickEdit';
import type { InspectedElement } from '@/lib/preview/inspector';
import {
  buildSourceIndex,
  findSourceElement,
  type SourceMatch,
} from '@/lib/preview/sourceMap';
import { QuickStartGallery } from '@/components/onboarding/QuickStartGallery';
import { completeOnboarding, markOnboardingSeen, readOnboarding } from '@/lib/utils/onboarding';
import type { QuickStartTemplate } from '@/lib/utils/quickStartTemplates';
import { HTML5_STARTER_SOURCE } from '@/lib/utils/starterTemplate';
import {
  Button,
  ConfirmDialog,
  Input,
  ModalDialog,
  Textarea,
} from '@/components/shared/ui';
import {
  analyzeHtmlDocument,
  computeTextStats,
  formatHtmlSource,
  generateArtifactThumbnail,
} from '@/lib/utils/htmlAnalysis';
import { formatBytes } from '@/lib/search/searchEngine';
import {
  createArtifact,
  createManualSnapshot,
  updateArtifact,
} from '@/lib/storage/workspaceService';
import {
  sanitizeFilename,
  triggerFileDownload,
} from '@/lib/backup/backupService';
import type {
  Artifact,
  ArtifactSplashConfig,
  Collection,
  ScriptPermissionMode,
  SessionDraft,
  StudioLayoutMode,
  WorkspaceSettings,
  WorkspaceTab,
} from '@/types';

interface CreationStudioProps {
  tabs: WorkspaceTab[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onCloseTab: (tabId: string) => void;
  onUpdateTab: (tabId: string, patch: Partial<WorkspaceTab>) => void;
  collections: Collection[];
  settings: WorkspaceSettings;
  resolvedDark: boolean;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  onArtifactSaved: (tabId: string, artifact: Artifact) => void;
  recoveredDrafts: SessionDraft[];
  onRestoreDraft: (draft: SessionDraft) => void;
  onDismissDraft: (draftId: string) => void;
  onOpenInspectors: () => void;
}

export function CreationStudio({
  tabs,
  activeTabId,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onUpdateTab,
  collections,
  settings,
  resolvedDark,
  onUpdateSettings,
  onArtifactSaved,
  recoveredDrafts,
  onRestoreDraft,
  onDismissDraft,
  onOpenInspectors,
}: CreationStudioProps) {
  const activeTab = tabs.find((t) => t.tabId === activeTabId) || tabs[0];
  const editorRef = useRef<CodeMirrorEditorHandle>(null);
  // Mobile keeps both panes mounted (so CodeMirror keeps its cursor and scroll)
  // and only toggles which one is visible.
  const [mobilePane, setMobilePane] = useState<'editor' | 'preview'>('editor');
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryFirstRun, setGalleryFirstRun] = useState(false);
  const swipeRef = useRef<{ x: number; y: number; edge: boolean } | null>(null);
  const [inspected, setInspected] = useState<InspectedElement | null>(null);
  const [inspectMatch, setInspectMatch] = useState<SourceMatch | null>(null);
  const pendingTemplateRef = useRef<QuickStartTemplate | null>(null);

  // First launch: offer the gallery once. The flag is written immediately, so a
  // reload never repeats it, and the gallery stays reachable from the editor.
  useEffect(() => {
    if (readOnboarding().completed) return;
    markOnboardingSeen();
    // Deferred so the effect does not cascade a render synchronously.
    queueMicrotask(() => {
      setGalleryFirstRun(true);
      setGalleryOpen(true);
    });
  }, []);

  // A template that needed a fresh tab is applied once that tab exists.
  useEffect(() => {
    const pending = pendingTemplateRef.current;
    if (!pending) return;
    pendingTemplateRef.current = null;
    queueMicrotask(() => {
      onUpdateTab(activeTabId, {
        source: pending.source,
        title: pending.name,
        isDirty: true,
      });
    });
  }, [activeTabId, onUpdateTab]);

  const handleInspectElement = (element: InspectedElement) => {
    const index = buildSourceIndex(activeTab.source);
    const match = findSourceElement(index, element);
    setInspected(element);
    setInspectMatch(match);
    if (match.element) editorRef.current?.revealLine(match.element.line);
  };

  const clearInspection = () => {
    setInspected(null);
    setInspectMatch(null);
  };

  const applyInspectorEdit = (change: { from: number; to: number; insert: string }) => {
    editorRef.current?.applyChange(change);
  };

  const insertSymbol = (token: string) => {
    editorRef.current?.insertText(token);
  };

  const handleGallerySelect = (template: QuickStartTemplate) => {
    completeOnboarding();
    setGalleryOpen(false);
    setMobilePane('editor');
    const pristine =
      !activeTab.isDirty && activeTab.source.trim() === HTML5_STARTER_SOURCE.trim();
    if (pristine) {
      onUpdateTab(activeTab.tabId, {
        source: template.source,
        title: template.name,
        isDirty: true,
      });
      return;
    }
    // Never overwrite unsaved work: the template opens in its own tab instead.
    pendingTemplateRef.current = template;
    onAddTab();
  };

  const handleGalleryBlank = () => {
    completeOnboarding();
    setGalleryOpen(false);
    setMobilePane('editor');
    if (activeTab.isDirty || activeTab.source.trim() !== HTML5_STARTER_SOURCE.trim()) {
      onAddTab();
    }
  };

  const handleTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    if (!touch) return;
    const width = window.innerWidth;
    swipeRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      // Only an edge swipe navigates, so text selection is never hijacked.
      edge: touch.clientX < 28 || touch.clientX > width - 28,
    };
  };

  const handleTouchEnd = (event: React.TouchEvent) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch || !start.edge) return;
    const dx = touch.clientX - start.x;
    const dy = Math.abs(touch.clientY - start.y);
    if (Math.abs(dx) < 60 || dy > 48) return;
    setMobilePane(dx < 0 ? 'preview' : 'editor');
  };
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [scriptMode, setScriptMode] = useState<ScriptPermissionMode>(
    settings.defaultScriptPermission
  );
  const [editorFullscreen, setEditorFullscreen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [snapshotDialogOpen, setSnapshotDialogOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [closeConfirmTabId, setCloseConfirmTabId] = useState<string | null>(null);
  const [snapshotLabel, setSnapshotLabel] = useState('');

  // Save Artifact Dialog form state
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCollection, setFormCollection] = useState<string>('');
  const [formTags, setFormTags] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formCustomThumb, setFormCustomThumb] = useState<string | null>(null);
  const [formAppIcon, setFormAppIcon] = useState<string | null>(null);
  const [formSplashImage, setFormSplashImage] = useState<string | null>(null);
  const [formSplashEnabled, setFormSplashEnabled] = useState(false);
  const [formSplashColor, setFormSplashColor] = useState('#080B18');
  const [formSplashDuration, setFormSplashDuration] = useState(1800);
  const [saving, setSaving] = useState(false);

  const activeSource = activeTab?.source || '';

  const stats = useMemo(
    () => computeTextStats(activeSource),
    [activeSource]
  );

  const analysis = useMemo(
    () => analyzeHtmlDocument(activeSource),
    [activeSource]
  );

  const externalCount = useMemo(
    () => analysis.dependencies.filter((d) => d.scope === 'external').length,
    [analysis.dependencies]
  );

  const totalIssues =
    analysis.qualityIssues.length +
    analysis.accessibilityIssues.length +
    analysis.css.issues.length +
    analysis.js.issues.length;

  const editorDark =
    settings.editorTheme === 'auto'
      ? resolvedDark
      : settings.editorTheme === 'one-dark';

  const openSaveDialog = () => {
    if (!activeTab) return;
    if (!activeTab.source.trim()) {
      toast.error('Write or paste HTML code before saving an artifact.');
      return;
    }
    setFormTitle(
      activeTab.title !== 'Untitled Artifact'
        ? activeTab.title
        : analysis.detectedTitle || ''
    );
    setFormDesc(activeTab.description || '');
    setFormCollection(activeTab.collectionId || '');
    setFormTags(activeTab.tags.join(', '));
    setFormNotes(activeTab.notes || '');
    setFormCustomThumb(null);
    const saved = tabs.find((tab) => tab.tabId === activeTabId)?.artifactId;
    const existingArtifact = saved ? undefined : undefined;
    setFormAppIcon(null);
    setFormSplashImage(null);
    setFormSplashEnabled(false);
    setFormSplashColor('#080B18');
    setFormSplashDuration(1800);
    setSaveDialogOpen(true);
  };

  /**
   * Downloads exactly what is currently in the editor, saved or not.
   * The source string is written to the Blob verbatim - no formatting,
   * rewriting, or stripping ever happens on export.
   */
  const handleDownloadCurrent = () => {
    if (!activeTab || !activeTab.source.trim()) {
      toast.error('There is no HTML source to download yet.');
      return;
    }
    const filename = sanitizeFilename(
      activeTab.title && activeTab.title !== 'Untitled Artifact'
        ? activeTab.title
        : analysis.detectedTitle || 'artifact',
      'html'
    );
    try {
      triggerFileDownload(
        new Blob([activeTab.source], { type: 'text/html;charset=utf-8' }),
        filename
      );
      toast.success(`Downloaded ${filename}`);
    } catch {
      toast.error('Download failed. Your browser may be blocking file downloads.');
    }
  };

  const handleQuickSave = async () => {
    if (!activeTab) return;
    if (!activeTab.source.trim()) {
      toast.error('HTML source cannot be empty.');
      return;
    }
    if (!activeTab.artifactId) {
      openSaveDialog();
      return;
    }
    setSaving(true);
    try {
      const { artifact, createdVersion } = await updateArtifact(
        activeTab.artifactId,
        {
          title: activeTab.title,
          description: activeTab.description,
          source: activeTab.source,
          collectionId: activeTab.collectionId,
          tags: activeTab.tags,
          notes: activeTab.notes,
        },
        {
          createVersionSnapshot: settings.autoSnapshotOnSave,
          versionKind: 'auto',
        }
      );
      onArtifactSaved(activeTab.tabId, artifact);
      toast.success(
        createdVersion
          ? `Saved "${artifact.title}" and recorded v${createdVersion.versionNumber}.`
          : `Saved "${artifact.title}".`
      );
    } catch (err) {
      toast.error((err as Error).message || 'Failed to save artifact.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmSaveDialog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab) return;
    if (!formTitle.trim()) {
      toast.error('Please enter an artifact title.');
      return;
    }
    if (!activeTab.source.trim()) {
      toast.error('HTML source cannot be empty.');
      return;
    }

    const parsedTags = formTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      if (activeTab.artifactId) {
        const { artifact } = await updateArtifact(
          activeTab.artifactId,
          {
            title: formTitle.trim(),
            description: formDesc.trim(),
            source: activeTab.source,
            collectionId: formCollection || null,
            tags: parsedTags,
            notes: formNotes,
            ...(formCustomThumb ? { thumbnail: formCustomThumb } : {}),
            ...(formAppIcon ? { appIconDataUrl: formAppIcon } : {}),
            ...(formSplashImage ? { splashScreen: { enabled: formSplashEnabled, imageDataUrl: formSplashImage, backgroundColor: formSplashColor, durationMs: formSplashDuration } as ArtifactSplashConfig } : {}),
          },
          {
            createVersionSnapshot: settings.autoSnapshotOnSave,
            versionKind: 'auto',
          }
        );
        onArtifactSaved(activeTab.tabId, artifact);
        toast.success(`Updated "${artifact.title}".`);
      } else {
        const artifact = await createArtifact({
          title: formTitle.trim(),
          description: formDesc.trim(),
          source: activeTab.source,
          collectionId: formCollection || null,
          tags: parsedTags,
          notes: formNotes,
          thumbnail:
            formCustomThumb ?? generateArtifactThumbnail(formTitle.trim(), activeTab.source),
          appIconDataUrl: formAppIcon,
          splashScreen: formSplashImage ? { enabled: formSplashEnabled, imageDataUrl: formSplashImage, backgroundColor: formSplashColor, durationMs: formSplashDuration } : null,
        });
        onArtifactSaved(activeTab.tabId, artifact);
        toast.success(`Created "${artifact.title}" in your local library.`);
      }
      setSaveDialogOpen(false);
    } catch (err) {
      toast.error((err as Error).message || 'Could not save artifact.');
    } finally {
      setSaving(false);
    }
  };

  const handleManualSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab?.artifactId) return;
    try {
      const ver = await createManualSnapshot(
        activeTab.artifactId,
        snapshotLabel || 'Manual snapshot',
        activeTab.source
      );
      onUpdateTab(activeTab.tabId, {
        savedSource: activeTab.source,
        isDirty: false,
      });
      setSnapshotLabel('');
      setSnapshotDialogOpen(false);
      toast.success(`Saved snapshot v${ver.versionNumber}: "${ver.label}"`);
    } catch (err) {
      toast.error((err as Error).message || 'Could not create snapshot.');
    }
  };

  const handlePasteHtml = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip) {
        toast.error('Clipboard is empty.');
        return;
      }
      onUpdateTab(activeTab.tabId, {
        source: clip,
        isDirty: clip !== activeTab.savedSource,
      });
      toast.success('Pasted HTML from clipboard.');
    } catch {
      toast.error('Clipboard read permission was denied. Use Ctrl/Cmd+V directly in the editor.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      if (!text.trim()) {
        toast.error('Selected file is empty.');
        return;
      }
      const cleanName = file.name.replace(/\.(html?|xhtml)$/i, '').replace(/[-_]+/g, ' ').trim();
      onUpdateTab(activeTab.tabId, {
        title: activeTab.artifactId ? activeTab.title : cleanName || activeTab.title,
        source: text,
        isDirty: text !== activeTab.savedSource,
      });
      toast.success(`Loaded "${file.name}" into editor.`);
    } catch {
      toast.error('Failed to read selected HTML file.');
    }
  };

  const handleFormat = () => {
    if (!activeTab.source.trim()) return;
    const formatted = formatHtmlSource(activeTab.source, settings.editorTabSize);
    onUpdateTab(activeTab.tabId, {
      source: formatted,
      isDirty: formatted !== activeTab.savedSource,
    });
    toast.success('HTML formatted.');
  };

  const handleThumbUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please pick a valid image file for the thumbnail.');
      return;
    }
    if (file.size > 1024 * 1024) {
      toast.error('Thumbnail image should be under 1 MB to conserve local storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormCustomThumb(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const requestCloseTab = (tab: WorkspaceTab) => {
    if (tab.isDirty) {
      setCloseConfirmTabId(tab.tabId);
    } else {
      onCloseTab(tab.tabId);
    }
  };

  const layoutMode = settings.studioLayout;
  const setLayoutMode = (studioLayout: StudioLayoutMode) =>
    onUpdateSettings({ studioLayout });

  if (!activeTab) return null;

  return (
    <div className="artifex-editor flex h-[calc(100dvh-3.75rem)] min-h-0 flex-col overflow-hidden bg-[var(--bg-main)] lg:h-[calc(100vh-3.75rem)]">
      {/* Session Recovery Banner (Feature 21) */}
      {recoveredDrafts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary)]/10 px-4 py-2 text-xs">
          <div className="flex items-center gap-2 text-[var(--text-primary)]">
            <History className="h-4 w-4 text-[var(--accent-secondary)] shrink-0" />
            <span>
              Recovered {recoveredDrafts.length} unsaved draft{recoveredDrafts.length > 1 ? 's' : ''} from your previous browser session ({recoveredDrafts[0].title || 'Untitled'}).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => onRestoreDraft(recoveredDrafts[0])}
            >
              Restore Draft
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onDismissDraft(recoveredDrafts[0].id)}
            >
              Discard
            </Button>
          </div>
        </div>
      )}

      {/* Multi-Artifact Tab Bar (Feature 11) */}
      <div className="artifex-editor-tabs flex min-h-12 items-end gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 pt-2">
        {tabs.map((tab) => {
          const active = tab.tabId === activeTab.tabId;
          return (
            <div
              key={tab.tabId}
              className={`group flex items-center gap-2 rounded-t-lg border-x border-t px-3 py-1.5 text-xs font-medium transition-colors max-w-[200px] shrink-0 ${
                active
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/50 hover:text-[var(--text-primary)]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectTab(tab.tabId)}
                className="flex items-center gap-1.5 truncate cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                <span className="truncate">{tab.title || 'Untitled Artifact'}</span>
                {tab.isDirty && (
                  <span
                    className="text-[var(--status-warning)] font-bold"
                    title="Unsaved changes"
                    aria-label="Unsaved changes"
                  >
                    *
                  </span>
                )}
              </button>
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={() => requestCloseTab(tab)}
                  aria-label={`Close ${tab.title}`}
                  className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={onAddTab}
          title="New blank artifact tab"
          aria-label="New blank artifact tab"
          className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Studio Contextual Action Toolbar */}
      <div className="artifex-editor-toolbar flex flex-col items-stretch gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".html,.htm,.xhtml,text/html"
            onChange={handleImportFile}
            className="hidden"
          />
          <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" />
            <span>Import HTML</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={handlePasteHtml}>
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Paste</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={handleFormat} disabled={!activeTab.source.trim()}>
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Format</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => editorRef.current?.openSearch()}
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Find &amp; Replace</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setClearConfirmOpen(true)}
            disabled={!activeTab.source}
          >
            <Eraser className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Clear</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Layout Switcher (Feature 23) */}
          <div className="hidden sm:flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-0.5">
            {(
              [
                ['split-horizontal', Columns2, 'Split side-by-side'],
                ['split-vertical', Rows2, 'Split top/bottom'],
                ['editor-only', Code2, 'Editor only'],
                ['preview-only', Eye, 'Preview only'],
              ] as const
            ).map(([mode, Icon, tip]) => (
              <button
                key={mode}
                type="button"
                title={tip}
                onClick={() => setLayoutMode(mode)}
                className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  layoutMode === mode
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          {activeTab.artifactId && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSnapshotDialogOpen(true)}
              title="Create a labeled version snapshot"
            >
              <GitCommitHorizontal className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Snapshot</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="secondary"
            onClick={handleDownloadCurrent}
            title="Download the current source as a standalone .html file"
            aria-label="Download current source as standalone HTML"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Download</span>
          </Button>

          <Button size="sm" variant="primary" onClick={handleQuickSave} disabled={saving}>
            <Save className="h-3.5 w-3.5" />
            <span>{activeTab.artifactId ? 'Save' : 'Save Artifact'}</span>
          </Button>

          {activeTab.artifactId && (
            <Button size="sm" variant="ghost" onClick={openSaveDialog}>
              Details
            </Button>
          )}
        </div>
      </div>

      {layoutMode !== 'editor-only' && layoutMode !== 'preview-only' && (
        <div
          className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 lg:hidden"
          role="tablist"
          aria-label="Editor and preview"
        >
          {(['editor', 'preview'] as const).map((pane) => (
            <button
              key={pane}
              type="button"
              role="tab"
              aria-selected={mobilePane === pane}
              onClick={() => setMobilePane(pane)}
              className={`flex-1 min-h-10 rounded-xl px-3 py-2 text-sm font-semibold transition-all cursor-pointer ${
                mobilePane === pane
                  ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {pane === 'editor' ? 'Editor' : 'Preview'}
            </button>
          ))}
        </div>
      )}

      {/* Main Split Workspace */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`flex-1 min-h-0 flex ${
          layoutMode === 'split-vertical'
            ? 'flex-col'
            : 'flex-col lg:flex-row'
        }`}
      >
        {/* Editor Pane */}
        {layoutMode !== 'preview-only' && (
          <div
            className={
              editorFullscreen
                ? 'fixed inset-0 z-50 flex flex-col bg-[var(--bg-main)]'
                : `flex flex-col min-h-[260px] min-w-0 ${
                    layoutMode === 'editor-only'
                      ? 'flex-1'
                      : layoutMode === 'split-vertical'
                        ? 'h-1/2 border-b border-[var(--border-subtle)]'
                        : `flex-1 lg:w-1/2 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] ${
                            mobilePane === 'preview' ? 'hidden lg:flex' : ''
                          }`
                  }`
            }
          >
            <div className="artifex-pane-header flex min-h-12 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs sm:px-4">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-[var(--text-primary)] truncate">
                  HTML Source
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setGalleryFirstRun(false);
                    setGalleryOpen(true);
                  }}
                  className="shrink-0 rounded-md border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Open quick start gallery"
                >
                  Quick start
                </button>
                <span className="text-[var(--text-secondary)]">·</span>
                <button
                  type="button"
                  onClick={onOpenInspectors}
                  className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {analysis.isValidSyntax && totalIssues === 0 ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
                      <span>Valid</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5 text-[var(--status-warning)]" />
                      <span className="tabular-nums">{totalIssues} checks</span>
                    </>
                  )}
                </button>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={() => setEditorFullscreen((f) => !f)}
                title={editorFullscreen ? 'Exit fullscreen editor' : 'Fullscreen editor'}
              >
                {editorFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>

            <div className="flex-1 min-h-0">
              <CodeMirrorEditor
                ref={editorRef}
                value={activeTab.source}
                onChange={(next) =>
                  onUpdateTab(activeTab.tabId, {
                    source: next,
                    isDirty: next !== activeTab.savedSource,
                  })
                }
                onCursorChange={setCursor}
                darkTheme={editorDark}
                fontSize={settings.editorFontSize}
                fontFamily={settings.editorFontFamily}
                lineWrap={settings.editorLineWrap}
                tabSize={settings.editorTabSize}
                onSaveShortcut={handleQuickSave}
              />
            </div>

            {/* Quiet Editor Footer Metrics */}
            <div className="artifex-editor-status flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[10px] text-[var(--text-secondary)] font-mono tabular-nums sm:px-4">
              <div className="flex items-center gap-3">
                <span>
                  Ln {cursor.line}, Col {cursor.col}
                </span>
                <span>{stats.lineCount} lines</span>
                <span>{stats.wordCount} words</span>
                <span>{stats.charCount} chars</span>
              </div>
              <div className="flex items-center gap-3">
                <span>{formatBytes(stats.byteSize)}</span>
                <span>{activeTab.isDirty ? 'Unsaved changes' : 'Saved locally'}</span>
              </div>
            </div>
            <QuickSymbolBar onInsert={insertSymbol} className="lg:hidden" />
          </div>
        )}

        {/* Sandboxed Live Preview Pane */}
        {layoutMode !== 'editor-only' && (
          <div
            className={`relative min-h-[280px] min-w-0 ${
              layoutMode === 'preview-only'
                ? 'flex-1'
                : layoutMode === 'split-vertical'
                  ? 'h-1/2'
                  : `flex-1 lg:w-1/2 ${mobilePane === 'editor' ? 'hidden lg:block' : ''}`
            }`}
          >
            {inspected && (
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
                <span className="truncate font-mono text-[var(--text-primary)]" title={inspectMatch?.element?.path}>
                  {inspectMatch?.element?.path ?? `<${inspected.tag}>`}
                </span>
                {inspectMatch?.element ? (
                  <span className="shrink-0">line {inspectMatch.element.line}</span>
                ) : (
                  <span className="shrink-0 text-[var(--status-warning)]">no source match</span>
                )}
                <button
                  type="button"
                  onClick={clearInspection}
                  className="ml-auto shrink-0 rounded px-1.5 py-0.5 hover:bg-[var(--bg-elevated)]"
                  aria-label="Clear inspected element"
                >
                  Clear
                </button>
              </div>
            )}
            <SandboxedPreview
              source={activeTab.source}
              scriptMode={scriptMode}
              onScriptModeChange={setScriptMode}
              blockExternalResources={settings.blockExternalResources}
              warnExternalResources={settings.warnExternalResources}
              externalResourceCount={externalCount}
              title={activeTab.title || 'Live Preview'}
              onDownload={handleDownloadCurrent}
              onInspect={handleInspectElement}
            />
            {inspected && (
              <InspectorQuickEdit
                inspected={inspected}
                element={inspectMatch?.element ?? null}
                source={activeTab.source}
                mappingWarning={inspectMatch?.reason}
                onApply={applyInspectorEdit}
                onClose={clearInspection}
              />
            )}
          </div>
        )}
      </div>

      {/* Save / Create Artifact Dialog */}
      <ModalDialog
        open={saveDialogOpen}
        onOpenChange={setSaveDialogOpen}
        title={activeTab.artifactId ? 'Edit Artifact Metadata & Save' : 'Create Local HTML Artifact'}
        description="Persists your HTML source, metadata, and initial version snapshot directly into IndexedDB."
      >
        <form onSubmit={handleConfirmSaveDialog} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Artifact Title *
            </label>
            <Input
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. Interactive Pricing Calculator"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Description
            </label>
            <Textarea
              rows={2}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="Brief summary of what this HTML artifact does..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Collection
              </label>
              <select
                value={formCollection}
                onChange={(e) => setFormCollection(e.target.value)}
                className="w-full h-10 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">Uncategorized</option>
                {collections.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Tags (comma separated)
              </label>
              <Input
                value={formTags}
                onChange={(e) => setFormTags(e.target.value)}
                placeholder="landing, utility, css-grid"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Personal Notes
            </label>
            <Textarea
              rows={2}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Implementation notes, browser compatibility reminders..."
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Optional Custom Thumbnail (auto-generated if omitted)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={handleThumbUpload}
              className="block w-full text-xs text-[var(--text-secondary)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--bg-elevated)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--text-primary)]"
            />
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] p-3 space-y-3">
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">Native app branding</p>
              <p className="text-xs text-[var(--text-secondary)]">Set a launcher icon and an optional launch splash for this artifact&apos;s APK.</p>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">App icon (square PNG/JPG/WebP, max 2 MB)</label>
              <input type="file" accept="image/png" onChange={(e) => { const file=e.target.files?.[0]; e.target.value=''; if(!file)return; if(file.type!=="image/png" || file.size>2*1024*1024){toast.error('App icon must be a PNG under 2 MB.');return;} const reader=new FileReader(); reader.onload=()=>{if(typeof reader.result==='string')setFormAppIcon(reader.result);}; reader.readAsDataURL(file); }} className="block w-full text-xs text-[var(--text-secondary)]" />
              {formAppIcon && <img src={formAppIcon} alt="App icon preview" className="h-14 w-14 rounded-xl object-cover border border-[var(--border-subtle)]" />}
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Splash screen image (PNG/JPG/WebP, max 4 MB)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file=e.target.files?.[0]; e.target.value=''; if(!file)return; if(file.size>4*1024*1024){toast.error('Splash image must be under 4 MB.');return;} const reader=new FileReader(); reader.onload=()=>{if(typeof reader.result==='string'){setFormSplashImage(reader.result);setFormSplashEnabled(true);}}; reader.readAsDataURL(file); }} className="block w-full text-xs text-[var(--text-secondary)]" />
              {formSplashImage && <img src={formSplashImage} alt="Splash preview" className="h-20 w-full rounded-lg object-contain border border-[var(--border-subtle)]" />}
              <div className="flex flex-wrap items-center gap-3 mt-2">
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]"><input type="checkbox" checked={formSplashEnabled} onChange={(e)=>setFormSplashEnabled(e.target.checked)} /> Enable splash</label>
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">Background <input type="color" value={formSplashColor} onChange={(e)=>setFormSplashColor(e.target.value)} className="h-7 w-10 rounded" /></label>
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">Duration <select value={formSplashDuration} onChange={(e)=>setFormSplashDuration(Number(e.target.value))} className="h-8 rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] px-2"><option value={1000}>1 sec</option><option value={1800}>1.8 sec</option><option value={3000}>3 sec</option><option value={4500}>4.5 sec</option><option value={6000}>6 sec</option></select></label>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setSaveDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : activeTab.artifactId ? 'Save Changes' : 'Create Artifact'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Manual Version Snapshot Dialog */}
      <ModalDialog
        open={snapshotDialogOpen}
        onOpenChange={setSnapshotDialogOpen}
        title="Create Manual Version Snapshot"
        description="Save a labeled point-in-time snapshot in local Version History."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleManualSnapshot} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Version Label
            </label>
            <Input
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
              placeholder="e.g. Before responsive refactor"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSnapshotDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save Snapshot
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title="Clear HTML Editor?"
        description="This clears the current editor buffer. Saved versions in IndexedDB are untouched until you save."
        confirmLabel="Clear Editor"
        destructive
        onConfirm={() => {
          onUpdateTab(activeTab.tabId, {
            source: '',
            isDirty: activeTab.savedSource !== '',
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(closeConfirmTabId)}
        onOpenChange={(o) => !o && setCloseConfirmTabId(null)}
        title="Discard Unsaved Changes?"
        description="This tab has unsaved edits. Closing it will discard unsaved changes."
        confirmLabel="Close Tab"
        destructive
        onConfirm={() => {
          if (closeConfirmTabId) onCloseTab(closeConfirmTabId);
          setCloseConfirmTabId(null);
        }}
      />
      <QuickStartGallery
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        onSelectTemplate={handleGallerySelect}
        onBlank={handleGalleryBlank}
        firstRun={galleryFirstRun}
      />
    </div>
  );
}
