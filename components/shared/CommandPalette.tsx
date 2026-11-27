'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Code2,
  Database,
  FileCode2,
  FolderKanban,
  GitBranch,
  HardDrive,
  Heart,
  History,
  LayoutDashboard,
  LayoutTemplate,
  MonitorSmartphone,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { Artifact, WorkspaceScreen } from '@/types';

interface CommandItem {
  id: string;
  group: 'Navigation' | 'Actions' | 'Artifacts';
  label: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  artifacts,
  onNavigate,
  onOpenArtifact,
  onCreateNew,
  onToggleTheme,
  onExportWorkspace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  artifacts: Artifact[];
  onNavigate: (screen: WorkspaceScreen) => void;
  onOpenArtifact: (artifact: Artifact) => void;
  onCreateNew: () => void;
  onToggleTheme: () => void;
  onExportWorkspace: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      Promise.resolve().then(() => {
        setQuery('');
        setSelectedIndex(0);
      });
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      onOpenChange(false);
      fn();
    };

    const nav: CommandItem[] = [
      { id: 'nav-dash', group: 'Navigation', label: 'Dashboard', subtitle: 'Workspace overview', icon: LayoutDashboard, onSelect: closeAnd(() => onNavigate('dashboard')) },
      { id: 'nav-studio', group: 'Navigation', label: 'Create Artifact Studio', subtitle: 'CodeMirror editor & sandboxed preview', icon: Code2, onSelect: closeAnd(() => onNavigate('studio')) },
      { id: 'nav-lib', group: 'Navigation', label: 'Artifact Library', subtitle: 'Browse and manage saved HTML artifacts', icon: FileCode2, onSelect: closeAnd(() => onNavigate('library')) },
      { id: 'nav-gifts', group: 'Navigation', label: 'Gift Studio', subtitle: 'Create, personalize and manage gifts', icon: Heart, onSelect: closeAnd(() => onNavigate('gifts')) },
      { id: 'nav-templates', group: 'Navigation', label: 'Template Vault', subtitle: 'Browse and start from gift templates', icon: LayoutTemplate, onSelect: closeAnd(() => onNavigate('templates')) },
      { id: 'nav-fav', group: 'Navigation', label: 'Favorites', subtitle: 'Starred artifacts', icon: Heart, onSelect: closeAnd(() => onNavigate('favorites')) },
      { id: 'nav-col', group: 'Navigation', label: 'Collections & Smart Rules', subtitle: 'Organize by folder or rule', icon: FolderKanban, onSelect: closeAnd(() => onNavigate('collections')) },
      { id: 'nav-tags', group: 'Navigation', label: 'Tags Management', subtitle: 'Create, rename, and prune tags', icon: Tag, onSelect: closeAnd(() => onNavigate('tags')) },
      { id: 'nav-ver', group: 'Navigation', label: 'Version History', subtitle: 'View and restore snapshots', icon: History, onSelect: closeAnd(() => onNavigate('versions')) },
      { id: 'nav-diff', group: 'Navigation', label: 'Visual Version Diff', subtitle: 'Compare two artifact versions', icon: GitBranch, onSelect: closeAnd(() => onNavigate('compare')) },
      { id: 'nav-multi', group: 'Navigation', label: 'Multi-Device Preview Lab', subtitle: 'Desktop, tablet, and mobile frames', icon: MonitorSmartphone, onSelect: closeAnd(() => onNavigate('multidevice')) },
      { id: 'nav-insp', group: 'Navigation', label: 'HTML, CSS, JS & A11y Inspectors', subtitle: 'Static quality and dependency audits', icon: Wrench, onSelect: closeAnd(() => onNavigate('inspectors')) },
      { id: 'nav-rel', group: 'Navigation', label: 'Artifact Relationship Map', subtitle: 'Collections, tags, and duplicate clusters', icon: Database, onSelect: closeAnd(() => onNavigate('relationships')) },
      { id: 'nav-search', group: 'Navigation', label: 'Global Search', subtitle: 'Full local search & filtering', icon: Search, onSelect: closeAnd(() => onNavigate('search')) },
      { id: 'nav-bkp', group: 'Navigation', label: 'Backup & Restore', subtitle: 'Export JSON/ZIP and resolve conflicts', icon: Archive, onSelect: closeAnd(() => onNavigate('backups')) },
      { id: 'nav-store', group: 'Navigation', label: 'Storage Manager', subtitle: 'IndexedDB quota and duplicates', icon: HardDrive, onSelect: closeAnd(() => onNavigate('storage')) },
      { id: 'nav-priv', group: 'Navigation', label: 'Privacy Permission Center', subtitle: 'Sandbox script mode and privacy audit', icon: ShieldCheck, onSelect: closeAnd(() => onNavigate('privacy')) },
      { id: 'nav-trash', group: 'Navigation', label: 'Trash & Recovery', subtitle: 'Restore soft-deleted artifacts', icon: Trash2, onSelect: closeAnd(() => onNavigate('trash')) },
      { id: 'nav-advanced', group: 'Navigation', label: 'Free Advanced Studio', subtitle: 'Offline developer tools and local generators', icon: Sparkles, onSelect: closeAnd(() => onNavigate('advanced')) },
      { id: 'nav-set', group: 'Navigation', label: 'Settings', subtitle: 'Theme, editor preferences, shortcuts', icon: Settings, onSelect: closeAnd(() => onNavigate('settings')) },
    ];

    const actions: CommandItem[] = [
      { id: 'act-new', group: 'Actions', label: 'New Blank Artifact', subtitle: 'Open a fresh editor tab', icon: Plus, onSelect: closeAnd(onCreateNew) },
      { id: 'act-theme', group: 'Actions', label: 'Toggle Dark / Light Theme', subtitle: 'Switch appearance immediately', icon: Moon, onSelect: closeAnd(onToggleTheme) },
      { id: 'act-export', group: 'Actions', label: 'Export Workspace Backup (JSON)', subtitle: 'Download full checksummed local backup', icon: Sun, onSelect: closeAnd(onExportWorkspace) },
    ];

    const artItems: CommandItem[] = artifacts.map((art) => ({
      id: `art-${art.id}`,
      group: 'Artifacts',
      label: art.title,
      subtitle: art.tags.length > 0 ? art.tags.join(' · ') : `${art.metadata.lineCount} lines`,
      icon: FileCode2,
      onSelect: closeAnd(() => onOpenArtifact(art)),
    }));

    const all = [...actions, ...artItems, ...nav];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 24);
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.subtitle || '').toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [artifacts, onCreateNew, onExportWorkspace, onNavigate, onOpenArtifact, onOpenChange, onToggleTheme, query]);

  const safeSelectedIndex = selectedIndex < items.length ? selectedIndex : 0;

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onOpenChange(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        items.length ? (prev - 1 + items.length) % items.length : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[safeSelectedIndex]?.onSelect();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[12vh] px-4"
      onClick={() => onOpenChange(false)}
    >
      <div
        role="dialog"
        aria-label="Universal Command Palette"
        className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search artifacts, screens, or commands..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--text-secondary)]">
              No matching commands or local artifacts found.
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === safeSelectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.onSelect}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {item.label}
                      </div>
                      {item.subtitle && (
                        <div className="text-xs text-[var(--text-secondary)] truncate">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] text-[var(--text-secondary)] shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
