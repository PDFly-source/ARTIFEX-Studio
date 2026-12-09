'use client';

import React, { useState } from 'react';
import {
  Download,
  Keyboard,
  Laptop,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, ConfirmDialog, ToggleSwitch } from '@/components/shared/ui';
import { resetEntireWorkspace } from '@/lib/storage/workspaceService';
import { LicenseCard } from '@/components/settings/LicenseCard';
import { PlatformDeviceCard } from '@/components/settings/PlatformDeviceCard';
import type { AccentPreset, ThemeMode, WorkspaceSettings } from '@/types';

const ACCENT_OPTIONS: Array<{ id: AccentPreset; label: string; swatch: string }> = [
  { id: 'indigo', label: 'Electric Indigo', swatch: '#7657FF' },
  { id: 'cyan', label: 'Aurora Cyan', swatch: '#28D7E5' },
  { id: 'emerald', label: 'Signal Emerald', swatch: '#25C58A' },
  { id: 'amber', label: 'Amber Gold', swatch: '#F5B94C' },
  { id: 'rose', label: 'Crimson Rose', swatch: '#F16C7A' },
];

export function SettingsView({
  settings,
  onUpdateSettings,
  pwa,
  onWorkspaceReset,
}: {
  settings: WorkspaceSettings;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  pwa: {
    isInstallable: boolean;
    isInstalled: boolean;
    isIOS: boolean;
    isOnline: boolean;
    swReady: boolean;
    shellCached: boolean;
    hasUpdate: boolean;
    installApp: () => Promise<boolean>;
    applyUpdate: () => void;
  };
  onWorkspaceReset: () => void;
}) {
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  return (
    <div className="artifex-settings space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Workspace Settings
        </h1>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          All appearance, CodeMirror editor, layout, and offline preferences persist locally in IndexedDB.
        </p>
      </div>

      <PlatformDeviceCard />

      {/* Appearance & Theme */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Appearance &amp; Theme
        </h2>

        <div className="space-y-2">
          <div className="text-xs text-[var(--text-secondary)]">Color Mode</div>
          <div className="grid grid-cols-3 gap-2 max-w-md">
            {(
              [
                ['dark', 'Dark', Moon],
                ['light', 'Light', Sun],
                ['system', 'System', Laptop],
              ] as Array<[ThemeMode, string, React.ComponentType<{ className?: string }>]>
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ theme: mode })}
                className={`flex items-center justify-center gap-2 rounded-lg border py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  settings.theme === mode
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs text-[var(--text-secondary)]">Accent Color</div>
          <div className="flex flex-wrap gap-2">
            {ACCENT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ accent: opt.id })}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                  settings.accent === opt.id
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full shrink-0"
                  style={{ backgroundColor: opt.swatch }}
                />
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Workspace Density
            </label>
            <select
              value={settings.density}
              onChange={(e) =>
                onUpdateSettings({
                  density: e.target.value as WorkspaceSettings['density'],
                })
              }
              className="w-full h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Default Studio Split Layout
            </label>
            <select
              value={settings.studioLayout}
              onChange={(e) =>
                onUpdateSettings({
                  studioLayout: e.target.value as WorkspaceSettings['studioLayout'],
                })
              }
              className="w-full h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="split-horizontal">Side-by-Side (Editor + Preview)</option>
              <option value="split-vertical">Stacked Vertical</option>
              <option value="editor-only">Editor Focused</option>
              <option value="preview-only">Preview Focused</option>
            </select>
          </div>
        </div>
      </section>

      {/* CodeMirror Editor Preferences */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Code Editor Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-[var(--text-secondary)]">Editor Font Size</span>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {settings.editorFontSize}px
              </span>
            </div>
            <input
              type="range"
              min={12}
              max={20}
              value={settings.editorFontSize}
              onChange={(e) =>
                onUpdateSettings({ editorFontSize: Number(e.target.value) })
              }
              className="w-full accent-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Editor Font Family
            </label>
            <select
              value={settings.editorFontFamily}
              onChange={(e) =>
                onUpdateSettings({
                  editorFontFamily: e.target
                    .value as WorkspaceSettings['editorFontFamily'],
                })
              }
              className="w-full h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="jetbrains">JetBrains Mono (Bundled)</option>
              <option value="system-mono">System Monospace</option>
              <option value="fira">Fira Code / Monospace Fallback</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Editor Syntax Theme
            </label>
            <select
              value={settings.editorTheme}
              onChange={(e) =>
                onUpdateSettings({
                  editorTheme: e.target.value as WorkspaceSettings['editorTheme'],
                })
              }
              className="w-full h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="auto">Follow Workspace Theme</option>
              <option value="one-dark">One Dark</option>
              <option value="light">Light Syntax</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Indentation Tab Width
            </label>
            <select
              value={settings.editorTabSize}
              onChange={(e) =>
                onUpdateSettings({
                  editorTabSize: Number(e.target.value) as 2 | 4,
                })
              }
              className="w-full h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value={2}>2 Spaces</option>
              <option value={4}>4 Spaces</option>
            </select>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-[var(--text-primary)]">
                Soft Line Wrapping
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Wrap long HTML lines inside the editor viewport.
              </div>
            </div>
            <ToggleSwitch
              checked={settings.editorLineWrap}
              onCheckedChange={(v) => onUpdateSettings({ editorLineWrap: v })}
              ariaLabel="Toggle line wrapping"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-[var(--text-primary)]">
                Session Draft Recovery
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Automatically persist unsaved editor drafts to IndexedDB to recover after accidental tab closure.
              </div>
            </div>
            <ToggleSwitch
              checked={settings.autoSaveDrafts}
              onCheckedChange={(v) => onUpdateSettings({ autoSaveDrafts: v })}
              ariaLabel="Toggle session draft recovery"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-[var(--text-primary)]">
                Automatic Version Snapshot on Save
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Record a new version snapshot whenever saved HTML differs from the prior snapshot.
              </div>
            </div>
            <ToggleSwitch
              checked={settings.autoSnapshotOnSave}
              onCheckedChange={(v) => onUpdateSettings({ autoSnapshotOnSave: v })}
              ariaLabel="Toggle auto version snapshots"
            />
          </div>
        </div>
      </section>

      {/* PWA & Offline Shell Status */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            PWA &amp; Offline App Shell
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            {pwa.isOnline ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-[var(--status-success)]" />
                Online
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-[var(--status-warning)]" />
                Offline
              </>
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
            <div className="text-[var(--text-secondary)]">Service Worker</div>
            <div className="mt-1 font-medium text-[var(--text-primary)]">
              {pwa.swReady ? 'Active' : 'Initializing / Unsupported'}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
            <div className="text-[var(--text-secondary)]">App Shell Cache</div>
            <div className="mt-1 font-medium text-[var(--text-primary)]">
              {pwa.shellCached
                ? 'Cached for Offline Launch'
                : 'Not Yet Confirmed Cached'}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
            <div className="text-[var(--text-secondary)]">Installation</div>
            <div className="mt-1 font-medium text-[var(--text-primary)]">
              {pwa.isInstalled
                ? 'Installed (Standalone)'
                : pwa.isInstallable
                  ? 'Ready to Install'
                  : pwa.isIOS
                    ? 'iOS Safari: Share → Add to Home Screen'
                    : 'Use Browser Install Menu'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {pwa.isInstallable && !pwa.isInstalled && (
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                const ok = await pwa.installApp();
                if (ok) toast.success('ARTIFEX Studio installed.');
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Install ARTIFEX Studio
            </Button>
          )}
          {pwa.hasUpdate && (
            <Button size="sm" variant="secondary" onClick={pwa.applyUpdate}>
              <RefreshCw className="h-3.5 w-3.5" />
              Apply Available App Update
            </Button>
          )}
        </div>
      </section>

      {/* Keyboard-First Workflow Reference (Feature 25) */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <Keyboard className="h-4 w-4 text-[var(--accent-secondary)]" />
          Keyboard Shortcuts
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {[
            ['Universal Command Palette', 'Ctrl / Cmd + K'],
            ['Save Active Artifact', 'Ctrl / Cmd + S'],
            ['Create New Blank Artifact', 'Ctrl / Cmd + Shift + N'],
            ['Find & Replace in Editor', 'Ctrl / Cmd + F'],
            ['Fold / Unfold Code Block', 'Ctrl / Cmd + Shift + ['],
            ['Undo / Redo Edit', 'Ctrl / Cmd + Z / Y'],
          ].map(([action, keys]) => (
            <div
              key={action}
              className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2"
            >
              <span className="text-[var(--text-secondary)]">{action}</span>
              <kbd className="font-mono text-[11px] text-[var(--text-primary)]">
                {keys}
              </kbd>
            </div>
          ))}
        </div>
      </section>

      {/* Danger Zone: Reset Workspace */}
      <section className="rounded-xl border border-[var(--status-error)]/40 bg-[var(--bg-surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--status-error)]">
            Reset Local Workspace
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Permanently clears all artifacts, version histories, collections, tags, backups log, trash, and resets settings to defaults.
          </p>
        </div>
        <Button variant="danger" size="sm" onClick={() => setResetConfirmOpen(true)}>
          <Trash2 className="h-3.5 w-3.5" />
          Reset Everything
        </Button>
      </section>

      <LicenseCard />

      <ConfirmDialog
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        title="Reset Entire ARTIFEX Studio Workspace?"
        description="Every local artifact, version snapshot, collection, tag, and preference in IndexedDB will be permanently erased. Export a JSON backup first if you want to keep your work."
        confirmLabel="Erase All Local Data"
        destructive
        onConfirm={async () => {
          await resetEntireWorkspace();
          onWorkspaceReset();
          toast.success('Workspace reset to a clean empty state.');
        }}
      />
    </div>
  );
}
