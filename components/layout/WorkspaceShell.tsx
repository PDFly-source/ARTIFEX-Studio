'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Toaster, toast } from 'sonner';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Code2,
  Command,
  Database,
  Download,
  FileCode2,
  FolderKanban,
  Gift,
  LayoutTemplate,
  HardDrive,
  Heart,
  History,
  Home,
  LayoutDashboard,
  Menu,
  MonitorSmartphone,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  ShoppingBag,
  Sun,
  Tag,
  Trash2,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { AdvancedWorkbench } from '@/components/advanced/AdvancedWorkbench';
import { ApkBuilderView } from '@/components/apk-builder/ApkBuilderView';
import { ArtifactDetailView } from '@/components/artifacts/ArtifactDetailView';
import { ArtifactLibraryView } from '@/components/artifacts/ArtifactLibraryView';
import { BackupRestoreView } from '@/components/backups/BackupRestoreView';
import { CollectionsView } from '@/components/collections/CollectionsView';
import { TagsView } from '@/components/collections/TagsView';
import { DashboardView } from '@/components/dashboard/DashboardView';
import { CreationStudio } from '@/components/editor/CreationStudio';
import { InspectorsView } from '@/components/inspectors/InspectorsView';
import { RelationshipMapView } from '@/components/inspectors/RelationshipMapView';
import { MultiDevicePreviewLab } from '@/components/preview/MultiDevicePreviewLab';
import { SettingsView } from '@/components/settings/SettingsView';
import { StoreView } from '@/components/store/StoreView';
import {
  PrivacyCenterView,
  StorageManagerView,
  TrashView,
} from '@/components/settings/StoragePrivacyTrashViews';
import { CommandPalette } from '@/components/shared/CommandPalette';
import { ShareArtifactModal } from '@/components/shared/ShareArtifactModal';
import {
  Button,
  ModalDialog,
  WorkspaceErrorBoundary,
} from '@/components/shared/ui';
import { GiftPersonalizer } from '@/components/gift/GiftPersonalizer';
import { GiftShareModal } from '@/components/gift/GiftShareModal';
import { GiftStudioView } from '@/components/gift/GiftStudioView';
import { TemplateVaultView } from '@/components/templates/TemplateVaultView';
import { StoreView } from '@/components/store/StoreView';
import type { QuickStartTemplate } from '@/lib/utils/quickStartTemplates';
import { VersionHistoryView } from '@/components/versions/VersionHistoryView';
import { usePWA } from '@/hooks/usePWA';
import { withBasePath } from '@/lib/basePath';
import { HTML5_STARTER_SOURCE } from '@/lib/utils/starterTemplate';
import { exportFullWorkspaceBackup } from '@/lib/backup/backupService';
import { DEFAULT_SETTINGS, getDb } from '@/lib/db/database';
import { renderGiftDocument } from '@/lib/gift/render';
import { createEmptyGiftProject, listGiftProjects } from '@/lib/gift/giftService';
import {
  clearSessionDraft,
  createArtifact,
  createId,
  getAllSessionDrafts,
  getSettings,
  markArtifactOpened,
  saveSessionDraft,
  updateSettings,
} from '@/lib/storage/workspaceService';
import { writeLocalPrefs } from '@/lib/preferences/localPrefs';
import { downloadPlatformProjectSource } from '@/lib/platform/client';
import type { GiftProject, GiftTemplateId } from '@/types/gift';
import type {
  Artifact,
  SessionDraft,
  WorkspaceScreen,
  WorkspaceSettings,
  WorkspaceTab,
} from '@/types';

function makeBlankTab(): WorkspaceTab {
  return {
    tabId: createId('tab'),
    artifactId: null,
    title: 'Untitled Artifact',
    description: '',
    source: HTML5_STARTER_SOURCE,
    savedSource: HTML5_STARTER_SOURCE,
    collectionId: null,
    tags: [],
    notes: '',
    customLabels: [],
    isDirty: false,
  };
}


type StoreBundleFile = { content: string; encoding: 'utf8' | 'base64' };
function bundleDataUrl(file: StoreBundleFile, mime: string): string {
  if (file.encoding === 'base64') return 'data:' + mime + ';base64,' + file.content;
  const bytes = new TextEncoder().encode(file.content);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:' + mime + ';base64,' + btoa(binary);
}
function makeEditableStoreHtml(files: Record<string, StoreBundleFile>): string {
  const html = files['index.html'];
  if (!html || html.encoding !== 'utf8') throw new Error('The official package is missing a UTF-8 index.html.');
  const mimeFor = (path: string) => {
    const ext = path.split('.').pop()?.toLowerCase();
    return ({ css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', txt: 'text/plain', xml: 'application/xml' } as Record<string, string>)[ext || ''] || 'application/octet-stream';
  };
  const resolve = (path: string, base = '') => {
    const clean = path.split(/[?#]/, 1)[0].replace(/^\.\//, '');
    if (!clean || /^(?:[a-z]+:|\/|#)/i.test(clean)) return null;
    const parts = (base ? base.split('/').slice(0, -1) : []).concat(clean.split('/'));
    const out: string[] = [];
    for (const part of parts) { if (!part || part === '.') continue; if (part === '..') { if (!out.length) return null; out.pop(); } else out.push(part); }
    return out.join('/');
  };
  const urls: Record<string, string> = {};
  for (const [path, file] of Object.entries(files)) {
    if (path === 'index.html') continue;
    let content = file.content;
    const mime = mimeFor(path);
    if (mime === 'text/css' && file.encoding === 'utf8') {
      content = content.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (whole, quote, raw) => {
        const resolved = resolve(raw, path);
        return resolved && urls[resolved] ? 'url("' + urls[resolved] + '")' : whole;
      });
    }
    urls[path] = bundleDataUrl({ content, encoding: file.encoding }, mime);
  }
  const doc = new DOMParser().parseFromString(html.content, 'text/html');
  const rewriteCss = (css: string) => css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (whole, quote, raw) => {
    const resolved = resolve(raw);
    return resolved && urls[resolved] ? 'url("' + urls[resolved] + '")' : whole;
  });
  for (const element of Array.from(doc.querySelectorAll<HTMLElement>('[src], [href], [poster]'))) {
    for (const attr of ['src', 'href', 'poster']) {
      const raw = element.getAttribute(attr);
      if (!raw) continue;
      const resolved = resolve(raw);
      if (resolved && urls[resolved]) {
        if (element.tagName === 'LINK' && (element.getAttribute('rel') || '').toLowerCase() === 'stylesheet') {
          const style = doc.createElement('style');
          style.textContent = files[resolved]?.encoding === 'utf8' ? rewriteCss(files[resolved].content) : '';
          element.replaceWith(style);
        } else element.setAttribute(attr, urls[resolved]);
      }
    }
    const inlineStyle = element.getAttribute('style');
    if (inlineStyle) element.setAttribute('style', rewriteCss(inlineStyle));
  }
  for (const style of Array.from(doc.querySelectorAll('style'))) style.textContent = rewriteCss(style.textContent || '');
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function WorkspaceShell() {
  const pwa = usePWA();
  const [hydrated, setHydrated] = useState(false);
  const [screen, setScreen] = useState<WorkspaceScreen>('dashboard');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [iosInstallGuideOpen, setIosInstallGuideOpen] = useState(false);

  // Navigation context state
  const [detailArtifactId, setDetailArtifactId] = useState<string | null>(null);
  const [libraryCollectionFilter, setLibraryCollectionFilter] = useState<string | 'all'>('all');
  const [versionArtifactId, setVersionArtifactId] = useState<string | null>(null);
  const [inspectorArtifactId, setInspectorArtifactId] = useState<string | null>(null);
  const [shareArtifact, setShareArtifact] = useState<Artifact | null>(null);

  // Gift & Surprise Studio state
  const [giftMode, setGiftMode] = useState<'studio' | 'personalize'>('studio');
  const [activeGiftProject, setActiveGiftProject] = useState<GiftProject | null>(null);
  const [giftShareProject, setGiftShareProject] = useState<GiftProject | null>(null);

  // Multi-tab studio state
  const [tabs, setTabs] = useState<WorkspaceTab[]>(() => [makeBlankTab()]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [recoveredDrafts, setRecoveredDrafts] = useState<SessionDraft[]>([]);
  const [resolvedDark, setResolvedDark] = useState(true);

  useEffect(() => {
    Promise.resolve().then(() => {
      setHydrated(true);
      setActiveTabId((prev) => prev || tabs[0]?.tabId || '');
    });
    // Ensure default settings exist & check session drafts
    getSettings().catch(() => {});
    getAllSessionDrafts()
      .then((drafts) => {
        const meaningful = drafts.filter((d) => d.source.trim().length > 0);
        if (meaningful.length > 0) setRecoveredDrafts(meaningful);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reactive IndexedDB Queries
  const settings =
    useLiveQuery(async () => {
      if (typeof window === 'undefined') return DEFAULT_SETTINGS;
      const db = getDb();
      const s = await db.settings.get('default');
      return s ? { ...DEFAULT_SETTINGS, ...s } : DEFAULT_SETTINGS;
    }, [], DEFAULT_SETTINGS) || DEFAULT_SETTINGS;

  const artifacts =
    useLiveQuery(
      async () =>
        typeof window === 'undefined'
          ? []
          : getDb().artifacts.orderBy('updatedAt').reverse().toArray(),
      [],
      []
    ) || [];
  const versions =
    useLiveQuery(
      async () => (typeof window === 'undefined' ? [] : getDb().versions.toArray()),
      [],
      []
    ) || [];
  const collections =
    useLiveQuery(
      async () =>
        typeof window === 'undefined'
          ? []
          : getDb().collections.orderBy('name').toArray(),
      [],
      []
    ) || [];
  const smartRules =
    useLiveQuery(
      async () =>
        typeof window === 'undefined'
          ? []
          : getDb().smartRules.orderBy('createdAt').reverse().toArray(),
      [],
      []
    ) || [];
  const tags =
    useLiveQuery(
      async () =>
        typeof window === 'undefined' ? [] : getDb().tags.orderBy('name').toArray(),
      [],
      []
    ) || [];
  const backups =
    useLiveQuery(
      async () =>
        typeof window === 'undefined'
          ? []
          : getDb().backups.orderBy('createdAt').reverse().toArray(),
      [],
      []
    ) || [];
  const trash =
    useLiveQuery(
      async () =>
        typeof window === 'undefined'
          ? []
          : getDb().trash.orderBy('deletedAt').reverse().toArray(),
      [],
      []
    ) || [];
  const activities =
    useLiveQuery(
      async () =>
        typeof window === 'undefined'
          ? []
          : getDb().activities.orderBy('createdAt').reverse().limit(40).toArray(),
      [],
      []
    ) || [];

  const giftCount =
    useLiveQuery(
      async () => (typeof window === 'undefined' ? 0 : (await listGiftProjects()).length),
      [],
      0
    ) || 0;

  // Sync theme & accent to <html>
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const html = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark =
        settings.theme === 'dark' ||
        (settings.theme === 'system' && mq.matches);
      html.classList.toggle('dark', isDark);
      html.setAttribute('data-accent', settings.accent);
      Promise.resolve().then(() => setResolvedDark(isDark));
    };

    applyTheme();
    // Mirror the lightweight display preferences so the bootstrap script in the
    // document head can restore them synchronously on the next visit.
    writeLocalPrefs({
      theme: settings.theme,
      accent: settings.accent,
      density: settings.density,
      editorFontSize: settings.editorFontSize,
      editorLineWrap: settings.editorLineWrap,
      editorTabSize: settings.editorTabSize,
    });
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [
    settings.theme,
    settings.accent,
    settings.density,
    settings.editorFontSize,
    settings.editorLineWrap,
    settings.editorTabSize,
  ]);

  // Auto-save dirty studio tabs for Session Recovery (Feature 21)
  const activeTab = useMemo(
    () => tabs.find((t) => t.tabId === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  useEffect(() => {
    if (!hydrated || !settings.autoSaveDrafts || !activeTab) return;
    if (!activeTab.isDirty || !activeTab.source.trim()) return;

    const timer = setTimeout(() => {
      saveSessionDraft({
        id: activeTab.tabId,
        artifactId: activeTab.artifactId,
        title: activeTab.title,
        description: activeTab.description,
        source: activeTab.source,
        collectionId: activeTab.collectionId,
        tags: activeTab.tags,
        updatedAt: Date.now(),
      }).catch(() => {});
    }, 800);

    return () => clearTimeout(timer);
  }, [hydrated, settings.autoSaveDrafts, activeTab]);

  // Warn before closing browser if unsaved changes exist
  const hasAnyDirtyTab = tabs.some((t) => t.isDirty);
  useEffect(() => {
    if (!hasAnyDirtyTab) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasAnyDirtyTab]);

  // Global keyboard shortcuts (Feature 25)
  const handleCreateNew = useCallback(() => {
    const blank = makeBlankTab();
    setTabs((prev) => [...prev, blank]);
    setActiveTabId(blank.tabId);
    setScreen('studio');
    setMobileDrawerOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((o) => !o);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNew();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCreateNew]);

  const handleUpdateSettings = useCallback(
    async (patch: Partial<WorkspaceSettings>) => {
      await updateSettings(patch);
    },
    []
  );

  const handleOpenInStudio = useCallback((artifact: Artifact) => {
    markArtifactOpened(artifact.id).catch(() => {});
    setTabs((prev) => {
      const existing = prev.find((t) => t.artifactId === artifact.id);
      if (existing) {
        setActiveTabId(existing.tabId);
        return prev;
      }
      const nextTab: WorkspaceTab = {
        tabId: createId('tab'),
        artifactId: artifact.id,
        title: artifact.title,
        description: artifact.description,
        source: artifact.source,
        savedSource: artifact.source,
        collectionId: artifact.collectionId,
        tags: [...artifact.tags],
        notes: artifact.metadata.notes || '',
        customLabels: [...(artifact.metadata.customLabels || [])],
        isDirty: false,
      };
      // Replace pristine empty first tab if unused
      if (prev.length === 1 && !prev[0].artifactId && !prev[0].source.trim()) {
        setActiveTabId(nextTab.tabId);
        return [nextTab];
      }
      setActiveTabId(nextTab.tabId);
      return [...prev, nextTab];
    });
    setScreen('studio');
    setMobileDrawerOpen(false);
  }, []);

  const handleOpenDetail = useCallback((artifact: Artifact) => {
    markArtifactOpened(artifact.id).catch(() => {});
    setDetailArtifactId(artifact.id);
    setScreen('detail');
    setMobileDrawerOpen(false);
  }, []);

  const handleExportWorkspaceQuick = useCallback(async () => {
    try {
      await exportFullWorkspaceBackup();
      toast.success('Complete JSON workspace backup downloaded.');
    } catch {
      toast.error('Backup export failed.');
    }
  }, []);

  const handleUseArtifactTemplate = useCallback(async (template: QuickStartTemplate) => {
    try {
      const artifact = await createArtifact({
        title: template.name,
        description: template.description,
        source: template.source,
        collectionId: null,
        tags: ['template', template.category.toLowerCase()],
        kind: 'import',
      });
      handleOpenInStudio(artifact);
    } catch {
      toast.error('Could not create an artifact from this template.');
    }
  }, [handleOpenInStudio]);

  const handleCreateGift = useCallback((templateId: GiftTemplateId) => {
    setActiveGiftProject(createEmptyGiftProject(templateId));
    setGiftMode('personalize');
    setScreen('gifts');
    setMobileDrawerOpen(false);
  }, []);

  const handleEditGift = useCallback((project: GiftProject) => {
    setActiveGiftProject(project);
    setGiftMode('personalize');
    setScreen('gifts');
    setMobileDrawerOpen(false);
  }, []);

  const handleGiftSaved = useCallback((project: GiftProject) => {
    setActiveGiftProject(project);
  }, []);

  const handleGiftToStudio = useCallback(
    async (project: GiftProject) => {
      try {
        const artifact = await createArtifact({
          title: project.customTitle || project.title,
          description: `Gift experience (${project.templateId}) exported from Gift & Surprise Studio.`,
          source: renderGiftDocument(project, { standalone: true }),
          collectionId: null,
          tags: ['gift', project.templateId],
          kind: 'import',
        });
        handleOpenInStudio(artifact);
      } catch {
        // Surfaces through the toast system in the caller; keep the shell stable.
      }
    },
    [handleOpenInStudio]
  );

  const handleUpdateTab = useCallback(
    (tabId: string, patch: Partial<WorkspaceTab>) => {
      setTabs((prev) =>
        prev.map((t) => (t.tabId === tabId ? { ...t, ...patch } : t))
      );
    },
    []
  );

  const handleCloseTab = useCallback(
    (tabId: string) => {
      clearSessionDraft(tabId).catch(() => {});
      setTabs((prev) => {
        const remaining = prev.filter((t) => t.tabId !== tabId);
        if (remaining.length === 0) {
          const fresh = makeBlankTab();
          setActiveTabId(fresh.tabId);
          return [fresh];
        }
        if (activeTabId === tabId) {
          setActiveTabId(remaining[remaining.length - 1].tabId);
        }
        return remaining;
      });
    },
    [activeTabId]
  );

  const handleArtifactSaved = useCallback((tabId: string, artifact: Artifact) => {
    clearSessionDraft(tabId).catch(() => {});
    setTabs((prev) =>
      prev.map((t) =>
        t.tabId === tabId
          ? {
              ...t,
              artifactId: artifact.id,
              title: artifact.title,
              description: artifact.description,
              source: artifact.source,
              savedSource: artifact.source,
              collectionId: artifact.collectionId,
              tags: [...artifact.tags],
              notes: artifact.metadata.notes || '',
              isDirty: false,
            }
          : t
      )
    );
  }, []);

  const handleRestoreDraft = useCallback((draft: SessionDraft) => {
    const nextTab: WorkspaceTab = {
      tabId: draft.id,
      artifactId: draft.artifactId,
      title: draft.title || 'Recovered Draft',
      description: draft.description,
      source: draft.source,
      savedSource: '',
      collectionId: draft.collectionId,
      tags: draft.tags,
      notes: '',
      customLabels: [],
      isDirty: true,
    };
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(nextTab.tabId);
    setRecoveredDrafts((prev) => prev.filter((d) => d.id !== draft.id));
    setScreen('studio');
    toast.success('Unsaved session draft restored.');
  }, []);

  const handleDismissDraft = useCallback(async (draftId: string) => {
    await clearSessionDraft(draftId);
    setRecoveredDrafts((prev) => prev.filter((d) => d.id !== draftId));
  }, []);

  // Primary 9 Desktop Sidebar Items
  const primaryNav: Array<{
    id: WorkspaceScreen;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'studio', label: 'Create Artifact', icon: Code2 },
    { id: 'library', label: 'Artifact Library', icon: FileCode2, count: artifacts.length },
    { id: 'store', label: 'Official Store', icon: ShoppingBag },
    { id: 'gifts', label: 'Gift Studio', icon: Gift, count: giftCount },
    { id: 'favorites', label: 'Favorites', icon: Heart, count: artifacts.filter((a) => a.isFavorite).length },
    { id: 'collections', label: 'Collections', icon: FolderKanban, count: collections.length },
    { id: 'versions', label: 'Version History', icon: History },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'backups', label: 'Backup & Restore', icon: Archive },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  // Secondary Specialized Screens
  const toolsNav: Array<{
    id: WorkspaceScreen;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'templates', label: 'Template Vault', icon: LayoutTemplate },
    { id: 'tags', label: 'Tags', icon: Tag, count: tags.length },
    { id: 'multidevice', label: 'Multi-Device Lab', icon: MonitorSmartphone },
    { id: 'inspectors', label: 'Inspectors', icon: Wrench },
    { id: 'relationships', label: 'Relationship Map', icon: Database },
    { id: 'storage', label: 'Storage & Dupes', icon: HardDrive },
    { id: 'privacy', label: 'Privacy Center', icon: ShieldCheck },
    { id: 'trash', label: 'Trash', icon: Trash2, count: trash.length },
    { id: 'advanced', label: 'Free Advanced Studio', icon: Sparkles },
    { id: 'apk-builder', label: 'Android APK Builder', icon: Smartphone },
  ];

  const navigate = (next: WorkspaceScreen) => {
    if (next === 'library') setLibraryCollectionFilter('all');
    setScreen(next);
    setMobileDrawerOpen(false);
  };

  const detailArtifact = artifacts.find((a) => a.id === detailArtifactId) || null;
  const sidebarCollapsed = settings.sidebarCollapsed;
  const isStudioFullBleed = screen === 'studio';
  const mainPadding =
    settings.density === 'compact'
      ? 'p-4 md:p-5 pb-20 lg:pb-6'
      : 'p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10';

  const currentScreenTitle =
    [...primaryNav, ...toolsNav].find((n) => n.id === screen)?.label ||
    (screen === 'detail'
      ? detailArtifact?.title || 'Artifact Details'
      : screen === 'compare'
        ? 'Version Diff'
        : 'ARTIFEX Studio');

  const renderSidebarLinks = (collapsed: boolean) => (
    <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
      <nav aria-label="Primary Navigation" className="space-y-0.5">
        {primaryNav.map((item) => {
          const Icon = item.icon;
          const active =
            screen === item.id ||
            (screen === 'detail' && item.id === 'library') ||
            (screen === 'compare' && item.id === 'versions');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              title={collapsed ? item.label : undefined}
              className={`flex w-full items-center justify-between gap-2.5 artifex-nav-item rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-[var(--accent-primary)]' : ''
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && typeof item.count === 'number' && item.count > 0 && (
                <span className="font-mono text-[11px] tabular-nums opacity-70">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[var(--border-subtle)] pt-3">
        {!collapsed && (
          <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[var(--text-secondary)]/80">
            Workspace Tools
          </div>
        )}
        <nav aria-label="Workspace Tools" className="space-y-0.5">
          {toolsNav.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                title={collapsed ? item.label : undefined}
                className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[var(--accent-secondary)]' : ''
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-[11px] tabular-nums opacity-70">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );

  return (
    <div className="artifex-shell flex min-h-screen w-full bg-[var(--bg-main)] text-[var(--text-primary)]">
      <Toaster
        theme={resolvedDark ? 'dark' : 'light'}
        position="bottom-right"
        richColors
      />

      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`artifex-sidebar hidden lg:flex flex-col shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-[width] duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-[64px]' : 'w-[248px]'
        }`}
      >
        <div className="flex h-[60px] items-center justify-between border-b border-[var(--border-subtle)] px-3">
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            >
              { }
              <img
                src={withBasePath('/icon.svg')}
                alt="ARTIFEX Studio"
                className="h-7 w-7 rounded-lg shrink-0"
                referrerPolicy="no-referrer"
              />
              <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap truncate">
                ARTIFEX Studio
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              handleUpdateSettings({ sidebarCollapsed: !sidebarCollapsed })
            }
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] mx-auto lg:mx-0 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {renderSidebarLinks(sidebarCollapsed)}

        {/* Sidebar Footer: In-App PWA Install Prompt */}
        {!sidebarCollapsed && !pwa.isInstalled && (pwa.isInstallable || pwa.isIOS) && (
          <div className="border-t border-[var(--border-subtle)] p-3">
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={async () => {
                if (pwa.isInstallable) {
                  const ok = await pwa.installApp();
                  if (ok) toast.success('ARTIFEX Studio installed as an offline PWA.');
                } else if (pwa.isIOS) {
                  setIosInstallGuideOpen(true);
                }
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Install Offline App
            </Button>
          </div>
        )}
      </aside>

      {/* Mobile Collapsible Navigation Drawer */}
      {mobileDrawerOpen && (
        <div
          className="artifex-mobile-backdrop fixed inset-0 z-50 lg:hidden bg-black/60 backdrop-blur-xs"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <aside
            className="artifex-mobile-drawer flex h-full w-72 max-w-[85vw] flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
              <div className="flex items-center gap-2.5">
                { }
                <img
                  src={withBasePath('/icon.svg')}
                  alt="ARTIFEX Studio"
                  className="h-7 w-7 rounded-lg"
                  referrerPolicy="no-referrer"
                />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  ARTIFEX Studio
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderSidebarLinks(false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Header */}
        <header className="artifex-topbar sticky top-0 z-30 flex h-[60px] items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="flex lg:hidden h-10 w-10 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {currentScreenTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              aria-label="Open command palette"
            >
              <Command className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Command Palette</span>
              <kbd className="hidden md:inline font-mono text-[11px] opacity-75">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({ theme: resolvedDark ? 'light' : 'dark' })
              }
              aria-label="Toggle dark or light theme"
              title="Toggle theme"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {resolvedDark ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {screen !== 'studio' && (
              <Button size="sm" variant="primary" onClick={handleCreateNew}>
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New Artifact</span>
              </Button>
            )}
          </div>
        </header>

        {/* Honest Offline / SW Update Banners */}
        {!pwa.isOnline && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--status-warning)]/40 bg-[var(--status-warning)]/12 px-4 py-2 text-xs text-[var(--text-primary)]">
            <span className="flex items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 text-[var(--status-warning)] shrink-0" />
              Offline Mode — All local IndexedDB artifacts remain accessible.
              {pwa.shellCached
                ? ' App shell is cached.'
                : ' External URLs referenced inside artifacts cannot load offline.'}
            </span>
          </div>
        )}

        {pwa.hasUpdate && (
          <div className="flex items-center justify-between gap-3 border-b border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary)]/12 px-4 py-2 text-xs">
            <span className="text-[var(--text-primary)]">
              A newer version of ARTIFEX Studio is ready to activate.
            </span>
            <Button size="sm" variant="primary" onClick={pwa.applyUpdate}>
              <RefreshCw className="h-3.5 w-3.5" />
              Reload &amp; Update
            </Button>
          </div>
        )}

        {/* Active Screen Viewport */}
        <main className={isStudioFullBleed ? 'artifex-main flex-1 min-h-0' : `artifex-main flex-1 ${mainPadding}`}>
          <WorkspaceErrorBoundary label={currentScreenTitle}>
            {!hydrated ? (
              <div className="mx-auto max-w-6xl space-y-4 p-6">
                <div className="h-8 w-64 rounded-lg bg-[var(--bg-surface)] animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-24 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse"
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className={isStudioFullBleed ? 'h-full' : 'mx-auto max-w-7xl'}>
                {screen === 'dashboard' && (
                  <DashboardView
                    artifacts={artifacts}
                    collections={collections}
                    versionCount={versions.length}
                    activities={activities}
                    settings={settings}
                    onNavigate={navigate}
                    onCreateNew={handleCreateNew}
                    onOpenInStudio={handleOpenInStudio}
                    onOpenDetail={handleOpenDetail}
                    onExportBackup={handleExportWorkspaceQuick}
                    onOpenGlobalSearch={() => setCommandPaletteOpen(true)}
                  />
                )}

                {screen === 'advanced' && <AdvancedWorkbench />}

                {screen === 'apk-builder' && <ApkBuilderView />}

                {screen === 'templates' && (
                  <TemplateVaultView
                    onUseArtifact={handleUseArtifactTemplate}
                    onUseGift={handleCreateGift}
                  />
                )}

                {screen === 'studio' && (
                  <CreationStudio
                    tabs={tabs}
                    activeTabId={activeTabId || tabs[0]?.tabId || ''}
                    onSelectTab={setActiveTabId}
                    onAddTab={handleCreateNew}
                    onCloseTab={handleCloseTab}
                    onUpdateTab={handleUpdateTab}
                    collections={collections}
                    settings={settings}
                    resolvedDark={resolvedDark}
                    onUpdateSettings={handleUpdateSettings}
                    onArtifactSaved={handleArtifactSaved}
                    recoveredDrafts={recoveredDrafts}
                    onRestoreDraft={handleRestoreDraft}
                    onDismissDraft={handleDismissDraft}
                    onOpenInspectors={() => {
                      setInspectorArtifactId(null);
                      setScreen('inspectors');
                    }}
                  />
                )}

                {(screen === 'library' || screen === 'favorites' || screen === 'search') && (
                  <ArtifactLibraryView
                    key={`${screen}-${libraryCollectionFilter}`}
                    mode={screen}
                    artifacts={artifacts}
                    collections={collections}
                    tags={tags}
                    initialCollectionId={libraryCollectionFilter}
                    onCreateNew={handleCreateNew}
                    onOpenInStudio={handleOpenInStudio}
                    onOpenDetail={handleOpenDetail}
                    onShareArtifact={(art) => setShareArtifact(art)}
                  />
                )}

                {screen === 'detail' &&
                  (detailArtifact ? (
                    <ArtifactDetailView
                      key={detailArtifact.id}
                      artifact={detailArtifact}
                      collections={collections}
                      versionCount={
                        versions.filter((v) => v.artifactId === detailArtifact.id).length
                      }
                      settings={settings}
                      onBack={() => navigate('library')}
                      onOpenInStudio={handleOpenInStudio}
                      onOpenVersions={(id) => {
                        setVersionArtifactId(id);
                        setScreen('versions');
                      }}
                      onOpenInspectors={(id) => {
                        setInspectorArtifactId(id);
                        setScreen('inspectors');
                      }}
                      onShare={(art) => setShareArtifact(art)}
                      onDeleted={() => navigate('library')}
                    />
                  ) : (
                    <DashboardView
                      artifacts={artifacts}
                      collections={collections}
                      versionCount={versions.length}
                      activities={activities}
                      settings={settings}
                      onNavigate={navigate}
                      onCreateNew={handleCreateNew}
                      onOpenInStudio={handleOpenInStudio}
                      onOpenDetail={handleOpenDetail}
                      onExportBackup={handleExportWorkspaceQuick}
                      onOpenGlobalSearch={() => setCommandPaletteOpen(true)}
                    />
                  ))}

                {screen === 'collections' && (
                  <CollectionsView
                    collections={collections}
                    smartRules={smartRules}
                    artifacts={artifacts}
                    onOpenCollectionInLibrary={(colId) => {
                      setLibraryCollectionFilter(colId);
                      setScreen('library');
                    }}
                    onOpenArtifact={handleOpenDetail}
                  />
                )}

                {screen === 'tags' && <TagsView tags={tags} artifacts={artifacts} />}

                {(screen === 'versions' || screen === 'compare') && (
                  <VersionHistoryView
                    key={screen}
                    initialMode={screen === 'compare' ? 'compare' : 'history'}
                    artifacts={artifacts}
                    versions={versions}
                    selectedArtifactId={versionArtifactId}
                    onSelectArtifactId={setVersionArtifactId}
                    settings={settings}
                    onOpenInStudio={handleOpenInStudio}
                  />
                )}

                {screen === 'backups' && (
                  <BackupRestoreView
                    artifacts={artifacts}
                    backups={backups}
                    settings={settings}
                    onUpdateSettings={handleUpdateSettings}
                  />
                )}

                {screen === 'multidevice' && (
                  <MultiDevicePreviewLab
                    artifacts={artifacts}
                    activeSource={activeTab?.source || ''}
                    activeTitle={activeTab?.title || 'Untitled Artifact'}
                    settings={settings}
                    onCreateNew={() => setScreen('studio')}
                  />
                )}

                {screen === 'inspectors' && (
                  <InspectorsView
                    artifacts={artifacts}
                    activeStudioSource={activeTab?.source || ''}
                    activeStudioTitle={activeTab?.title || 'Untitled Artifact'}
                    initialArtifactId={inspectorArtifactId}
                    onCreateNew={() => setScreen('studio')}
                  />
                )}

                {screen === 'relationships' && (
                  <RelationshipMapView
                    artifacts={artifacts}
                    collections={collections}
                    tags={tags}
                    versions={versions}
                    onOpenDetail={handleOpenDetail}
                    onCreateNew={handleCreateNew}
                  />
                )}

                {screen === 'storage' && (
                  <StorageManagerView
                    artifacts={artifacts}
                    versions={versions}
                    backups={backups}
                    trash={trash}
                    onOpenDetail={handleOpenDetail}
                    onExportBackup={handleExportWorkspaceQuick}
                  />
                )}

                {screen === 'privacy' && (
                  <PrivacyCenterView
                    artifacts={artifacts}
                    settings={settings}
                    onUpdateSettings={handleUpdateSettings}
                    onOpenDetail={handleOpenDetail}
                  />
                )}

                {screen === 'trash' && <TrashView trash={trash} />}

                {screen === 'gifts' &&
                  (giftMode === 'personalize' && activeGiftProject ? (
                    <GiftPersonalizer
                      key={activeGiftProject.id}
                      project={activeGiftProject}
                      onCancel={() => {
                        setGiftMode('studio');
                        setActiveGiftProject(null);
                      }}
                      onSaved={handleGiftSaved}
                      onShare={(project) => setGiftShareProject(project)}
                      onOpenInStudio={handleGiftToStudio}
                    />
                  ) : (
                    <GiftStudioView
                      focusTemplateVault={false}
                      onCreate={handleCreateGift}
                      onEdit={handleEditGift}
                      onShare={(project) => setGiftShareProject(project)}
                      onOpenInStudio={handleGiftToStudio}
                    />
                  ))}

                {screen === 'templates' && (
                  <GiftStudioView
                    focusTemplateVault
                    onCreate={handleCreateGift}
                    onEdit={handleEditGift}
                    onShare={(project) => setGiftShareProject(project)}
                    onOpenInStudio={handleGiftToStudio}
                  />
                )}

                {screen === 'store' && (
                  <StoreView onCopyComplete={async (project) => {
                    const files = await downloadPlatformProjectSource(project.id);
                    const source = makeEditableStoreHtml(files);
                    const artifact = await createArtifact({
                      title: project.title,
                      description: 'Editable local copy of an official ARTIFEX Store release.',
                      source,
                      collectionId: null,
                      tags: ['official-store', 'buyer-copy'],
                      kind: 'import',
                    });
                    handleOpenInStudio(artifact);
                    toast.success('Official project imported to your local library and opened in Studio.');
                  }} />
                )}

                {screen === 'settings' && (
                  <SettingsView
                    settings={settings}
                    onUpdateSettings={handleUpdateSettings}
                    pwa={pwa}
                    onWorkspaceReset={() => {
                      const fresh = makeBlankTab();
                      setTabs([fresh]);
                      setActiveTabId(fresh.tabId);
                      setScreen('dashboard');
                    }}
                  />
                )}
              </div>
            )}
          </WorkspaceErrorBoundary>
        </main>

        {/* Mobile Bottom Navigation Bar (Home, Library, Gifts, Create, Settings) */}
        <nav
          aria-label="Mobile Navigation"
          className="artifex-mobile-nav fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md lg:hidden pb-safe"
        >
          {(
            [
              ['dashboard', 'Home', Home],
              ['library', 'Library', FileCode2],
              ['gifts', 'Gifts', Gift],
              ['studio', 'Create', Code2],
              ['settings', 'Settings', Settings],
            ] as Array<[WorkspaceScreen, string, React.ComponentType<{ className?: string }>]>
          ).map(([id, label, Icon]) => {
            const active = screen === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[54px] min-w-0 flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                  active
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Universal Command Palette */}
      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        artifacts={artifacts}
        onNavigate={navigate}
        onOpenArtifact={handleOpenDetail}
        onCreateNew={handleCreateNew}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: resolvedDark ? 'light' : 'dark' })
        }
        onExportWorkspace={handleExportWorkspaceQuick}
      />

      {/* Hybrid Offline Share Modal */}
      <ShareArtifactModal
        key={shareArtifact?.id || 'empty'}
        artifact={shareArtifact}
        open={Boolean(shareArtifact)}
        onOpenChange={(o) => !o && setShareArtifact(null)}
        onArtifactUpdated={(updated) => setShareArtifact(updated)}
      />

      {/* Gift share & capsule modal */}
      <GiftShareModal
        open={Boolean(giftShareProject)}
        onOpenChange={(o) => !o && setGiftShareProject(null)}
        project={giftShareProject}
      />

      {/* iOS Safari Install Guide */}
      <ModalDialog
        open={iosInstallGuideOpen}
        onOpenChange={setIosInstallGuideOpen}
        title="Install ARTIFEX Studio on iOS / iPadOS"
        maxWidth="max-w-sm"
      >
        <ol className="list-decimal list-inside space-y-2 text-sm text-[var(--text-secondary)]">
          <li>
            Tap the <strong className="text-[var(--text-primary)]">Share</strong> icon in Safari&apos;s toolbar.
          </li>
          <li>
            Scroll down and choose{' '}
            <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong className="text-[var(--text-primary)]">Add</strong> to launch ARTIFEX Studio as a standalone offline app.
          </li>
        </ol>
        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={() => setIosInstallGuideOpen(false)}>
            Got it
          </Button>
        </div>
      </ModalDialog>
    </div>
  );
}
