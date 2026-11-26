'use client';

import React, { useMemo, useState } from 'react';
import { Monitor, MonitorSmartphone, Shield, ShieldAlert, Smartphone, Tablet } from 'lucide-react';
import { Button, EmptyState } from '@/components/shared/ui';
import { buildSandboxedSrcDoc, getSandboxAttribute } from '@/lib/preview/sandbox';
import type { Artifact, ScriptPermissionMode, WorkspaceSettings } from '@/types';

export function MultiDevicePreviewLab({
  artifacts,
  activeSource,
  activeTitle,
  settings,
  onCreateNew,
}: {
  artifacts: Artifact[];
  activeSource: string;
  activeTitle: string;
  settings: WorkspaceSettings;
  onCreateNew: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>('current-studio');
  const [mobileWidth, setMobileWidth] = useState(390);
  const [tabletWidth, setTabletWidth] = useState(768);
  const [desktopWidth, setDesktopWidth] = useState(1280);
  const [scriptMode, setScriptMode] = useState<ScriptPermissionMode>(
    settings.defaultScriptPermission
  );

  const targetArtifact = artifacts.find((a) => a.id === selectedId);
  const source =
    selectedId === 'current-studio'
      ? activeSource
      : targetArtifact?.source || '';
  const title =
    selectedId === 'current-studio'
      ? activeTitle || 'Current Studio Buffer'
      : targetArtifact?.title || 'Select an Artifact';

  const srcDoc = useMemo(
    () =>
      buildSandboxedSrcDoc({
        source,
        scriptMode,
        blockExternalResources: settings.blockExternalResources,
        nonceToken: `lab_${selectedId}`,
      }),
    [source, scriptMode, settings.blockExternalResources, selectedId]
  );

  const sandboxAttr = getSandboxAttribute(scriptMode);

  return (
    <div className="artifex-device-lab space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Multi-Device Preview Lab
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Inspect responsive HTML rendering simultaneously across mobile, tablet, and desktop viewports inside isolated sandboxes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            aria-label="Choose artifact to preview"
            className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="current-studio">Active Studio Editor ({activeTitle || 'Untitled'})</option>
            {artifacts.map((art) => (
              <option key={art.id} value={art.id}>
                {art.title}
              </option>
            ))}
          </select>

          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setScriptMode((m) =>
                m === 'safe-static' ? 'sandboxed-scripts' : 'safe-static'
              )
            }
          >
            {scriptMode === 'safe-static' ? (
              <>
                <Shield className="h-3.5 w-3.5 text-[var(--status-success)]" />
                Safe Static
              </>
            ) : (
              <>
                <ShieldAlert className="h-3.5 w-3.5 text-[var(--status-warning)]" />
                Sandboxed Scripts
              </>
            )}
          </Button>
        </div>
      </div>

      {!source.trim() ? (
        <EmptyState
          icon={MonitorSmartphone}
          title="No HTML source loaded for multi-device testing"
          description="Write or import HTML in the Creation Studio, or select a saved artifact from the dropdown above."
          action={
            <Button variant="primary" onClick={onCreateNew}>
              Open Creation Studio
            </Button>
          }
        />
      ) : (
        <>
          {/* Viewport Width Tuners */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <Smartphone className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                  Mobile Width
                </span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {mobileWidth}px
                </span>
              </div>
              <input
                type="range"
                min={320}
                max={480}
                value={mobileWidth}
                onChange={(e) => setMobileWidth(Number(e.target.value))}
                className="w-full accent-[var(--accent-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <Tablet className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Tablet Width
                </span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {tabletWidth}px
                </span>
              </div>
              <input
                type="range"
                min={600}
                max={1024}
                value={tabletWidth}
                onChange={(e) => setTabletWidth(Number(e.target.value))}
                className="w-full accent-[var(--accent-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <Monitor className="h-3.5 w-3.5 text-[var(--status-success)]" />
                  Desktop Width
                </span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {desktopWidth}px
                </span>
              </div>
              <input
                type="range"
                min={1024}
                max={1600}
                value={desktopWidth}
                onChange={(e) => setDesktopWidth(Number(e.target.value))}
                className="w-full accent-[var(--accent-primary)]"
              />
            </div>
          </div>

          {/* Synchronized Multi-Device Frames */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Mobile */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Mobile · {title}
                </span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {mobileWidth} × 620
                </span>
              </div>
              <div className="overflow-x-auto bg-[var(--bg-main)] p-4 flex justify-center">
                <iframe
                  title={`Mobile preview - ${title}`}
                  sandbox={sandboxAttr}
                  referrerPolicy="no-referrer"
                  srcDoc={srcDoc}
                  style={{ width: `${mobileWidth}px`, height: '560px' }}
                  className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-white shadow-sm"
                />
              </div>
            </div>

            {/* Tablet */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Tablet · {title}
                </span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {tabletWidth} × 560
                </span>
              </div>
              <div className="overflow-x-auto bg-[var(--bg-main)] p-4">
                <iframe
                  title={`Tablet preview - ${title}`}
                  sandbox={sandboxAttr}
                  referrerPolicy="no-referrer"
                  srcDoc={srcDoc}
                  style={{ width: `${tabletWidth}px`, height: '560px' }}
                  className="mx-auto block rounded-xl border border-[var(--border-subtle)] bg-white shadow-sm"
                />
              </div>
            </div>

            {/* Desktop Full Span */}
            <div className="xl:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Desktop · {title}
                </span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {desktopWidth} × 640
                </span>
              </div>
              <div className="overflow-x-auto bg-[var(--bg-main)] p-4">
                <iframe
                  title={`Desktop preview - ${title}`}
                  sandbox={sandboxAttr}
                  referrerPolicy="no-referrer"
                  srcDoc={srcDoc}
                  style={{ width: `${desktopWidth}px`, height: '640px' }}
                  className="mx-auto block rounded-xl border border-[var(--border-subtle)] bg-white shadow-sm"
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
