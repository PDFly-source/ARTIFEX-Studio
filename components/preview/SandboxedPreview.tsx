'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Download,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/shared/ui';
import { MousePointerSquareDashed } from 'lucide-react';
import {
  buildInspectorCommand,
  parseValidatedInspectorMessage,
  type InspectedElement,
} from '@/lib/preview/inspector';
import {
  buildSandboxedSrcDoc,
  getSandboxAttribute,
  parseValidatedPreviewMessage,
} from '@/lib/preview/sandbox';
import type {
  PreviewConsoleEntry,
  PreviewDeviceMode,
  ScriptPermissionMode,
} from '@/types';

interface SandboxedPreviewProps {
  source: string;
  scriptMode: ScriptPermissionMode;
  onScriptModeChange: (mode: ScriptPermissionMode) => void;
  blockExternalResources: boolean;
  warnExternalResources: boolean;
  externalResourceCount: number;
  title?: string;
  compact?: boolean;
  onConsoleUpdate?: (entries: PreviewConsoleEntry[]) => void;
  /** Called when the creator picks an element while inspect mode is on. */
  onInspect?: (element: InspectedElement) => void;
  /** Downloads the exact source shown in this preview as a standalone .html file. */
  onDownload?: () => void;
}

export function SandboxedPreview({
  source,
  scriptMode,
  onScriptModeChange,
  blockExternalResources,
  warnExternalResources,
  externalResourceCount,
  title = 'Sandboxed HTML Preview',
  compact = false,
  onConsoleUpdate,
  onInspect,
  onDownload,
}: SandboxedPreviewProps) {
  const [device, setDevice] = useState<PreviewDeviceMode>('desktop');
  const [customWidth, setCustomWidth] = useState(540);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [inspectMode, setInspectMode] = useState(false);
  const [inspected, setInspected] = useState<InspectedElement | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const [consoleLogs, setConsoleLogs] = useState<PreviewConsoleEntry[]>([]);
  const [showScriptConfirm, setShowScriptConfirm] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement>(null);

  const nonceToken = useMemo(
    () => `tok_${reloadNonce}_${source.length}_${scriptMode}`,
    [reloadNonce, source.length, scriptMode]
  );

  const srcDoc = useMemo(
    () =>
      buildSandboxedSrcDoc({
        source,
        scriptMode,
        blockExternalResources,
        nonceToken,
        inspect: inspectMode,
      }),
    [source, scriptMode, blockExternalResources, nonceToken, inspectMode]
  );

  const sandboxAttr = getSandboxAttribute(scriptMode);

  useEffect(() => {
    Promise.resolve().then(() => {
      setIsLoading(true);
      setConsoleLogs([]);
    });
  }, [srcDoc, reloadNonce]);

  useEffect(() => {
    onConsoleUpdate?.(consoleLogs);
  }, [consoleLogs, onConsoleUpdate]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const parsed = parseValidatedPreviewMessage(
        event,
        iframeRef.current?.contentWindow,
        nonceToken
      );
      if (!parsed) return;
      setConsoleLogs((prev) => [...prev.slice(-199), parsed]);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [nonceToken]);

  useEffect(() => {
    const handleInspectMessage = (event: MessageEvent) => {
      const element = parseValidatedInspectorMessage(
        event,
        iframeRef.current?.contentWindow,
        nonceToken
      );
      if (!element) return;
      setInspected(element);
      onInspect?.(element);
    };
    window.addEventListener('message', handleInspectMessage);
    return () => window.removeEventListener('message', handleInspectMessage);
  }, [nonceToken, onInspect]);

  useEffect(() => {
    const frame = iframeRef.current?.contentWindow;
    if (!frame) return;
    frame.postMessage(buildInspectorCommand(nonceToken, inspectMode ? 'enable' : 'disable'), '*');
  }, [inspectMode, nonceToken, srcDoc, reloadNonce]);

  const errorCount = consoleLogs.filter((c) => c.level === 'error').length;
  const warnCount = consoleLogs.filter((c) => c.level === 'warn').length;

  useEffect(() => {
    if (!autoScroll || !showConsole) return;
    const container = logContainerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [consoleLogs, autoScroll, showConsole]);

  const viewportWidthStyle: React.CSSProperties =
    device === 'desktop'
      ? { width: '100%' }
      : device === 'tablet'
        ? { width: '768px', maxWidth: '100%' }
        : device === 'mobile'
          ? { width: '390px', maxWidth: '100%' }
          : { width: `${customWidth}px`, maxWidth: '100%' };

  const handleToggleScriptMode = () => {
    if (scriptMode === 'safe-static') {
      setShowScriptConfirm(true);
    } else {
      onScriptModeChange('safe-static');
    }
  };

  const containerClass = isFullscreen
    ? 'fixed inset-0 z-50 flex flex-col bg-[var(--bg-main)]'
    : 'flex h-full flex-col bg-[var(--bg-main)]';

  return (
    <div className={containerClass}>
      {/* Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-main)] p-0.5 border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setDevice('desktop')}
            title="Desktop viewport"
            className={`flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer ${
              device === 'desktop'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            {!compact && <span className="hidden sm:inline">Desktop</span>}
          </button>
          <button
            type="button"
            onClick={() => setDevice('tablet')}
            title="Tablet viewport (768px)"
            className={`flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer ${
              device === 'tablet'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Tablet className="h-3.5 w-3.5" />
            {!compact && <span className="hidden sm:inline">Tablet</span>}
          </button>
          <button
            type="button"
            onClick={() => setDevice('mobile')}
            title="Mobile viewport (390px)"
            className={`flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer ${
              device === 'mobile'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            {!compact && <span className="hidden sm:inline">Mobile</span>}
          </button>
          <button
            type="button"
            onClick={() => setDevice('custom')}
            title="Custom viewport width"
            className={`flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer ${
              device === 'custom'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {!compact && <span className="hidden md:inline">Custom</span>}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Script Permission Toggle */}
          <button
            type="button"
            onClick={handleToggleScriptMode}
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
              scriptMode === 'sandboxed-scripts'
                ? 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/12 text-[var(--status-warning)]'
                : 'border-[var(--status-success)]/40 bg-[var(--status-success)]/12 text-[var(--status-success)]'
            }`}
            title={
              scriptMode === 'safe-static'
                ? 'Scripts disabled (safe static HTML/CSS). Click to allow sandboxed JS.'
                : 'Sandboxed JavaScript enabled (opaque origin, no IndexedDB access).'
            }
          >
            {scriptMode === 'safe-static' ? (
              <>
                <Shield className="h-3.5 w-3.5" />
                <span>Safe Static</span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Scripts On</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (scriptMode !== 'sandboxed-scripts') return;
              setInspectMode((value) => !value);
            }}
            aria-pressed={inspectMode}
            disabled={scriptMode !== 'sandboxed-scripts'}
            title={
              scriptMode === 'sandboxed-scripts'
                ? 'Inspect mode: click an element in the preview to edit it'
                : 'Inspect mode needs Sandboxed Scripts, because Safe Static blocks all scripts'
            }
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              inspectMode
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            } ${scriptMode === 'sandboxed-scripts' ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}
          >
            <MousePointerSquareDashed className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Inspect</span>
          </button>

          <button
            type="button"
            onClick={() => setShowConsole((s) => !s)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
              showConsole
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Toggle isolated runtime console"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span className="tabular-nums">{consoleLogs.length}</span>
            {warnCount > 0 && (
              <span className="text-[var(--status-warning)] font-semibold tabular-nums">
                ({warnCount} warn)
              </span>
            )}
            {errorCount > 0 && (
              <span className="text-[var(--status-error)] font-semibold tabular-nums">
                ({errorCount} err)
              </span>
            )}
          </button>

          {onDownload && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onDownload}
              title="Download this artifact as standalone HTML"
              aria-label="Download standalone HTML"
            >
              <Download className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Refresh preview"
            aria-label="Refresh preview"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => {
              setDevice('desktop');
              setConsoleLogs([]);
              setReloadNonce((n) => n + 1);
            }}
            title="Reset preview state"
            aria-label="Reset preview state"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setIsFullscreen((f) => !f)}
            title={isFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            aria-label={isFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* Custom Width Control */}
      {device === 'custom' && (
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3 py-1.5 text-xs">
          <span className="text-[var(--text-secondary)]">Viewport width:</span>
          <input
            type="range"
            min={280}
            max={1600}
            step={10}
            value={customWidth}
            onChange={(e) => setCustomWidth(Number(e.target.value))}
            className="flex-1 accent-[var(--accent-primary)]"
          />
          <span className="font-mono tabular-nums text-[var(--text-primary)] w-14 text-right">
            {customWidth}px
          </span>
        </div>
      )}

      {/* Script Confirmation Disclosure */}
      {showScriptConfirm && (
        <div className="border-b border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 px-3.5 py-2.5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-[var(--text-primary)]">
              <span className="font-semibold">Enable JavaScript in Sandboxed Preview?</span>{' '}
              <span className="text-[var(--text-secondary)]">
                Scripts execute inside an isolated opaque-origin iframe without access to ARTIFEX Studio&apos;s IndexedDB or local workspace data. Only enable for HTML you trust.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowScriptConfirm(false)}
              >
                Keep Static
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  onScriptModeChange('sandboxed-scripts');
                  setShowScriptConfirm(false);
                }}
              >
                Allow Sandboxed Scripts
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* External Resource Warning */}
      {warnExternalResources && externalResourceCount > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-1.5 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-3.5 w-3.5 text-[var(--status-warning)] shrink-0" />
            <span className="truncate">
              {blockExternalResources
                ? `Blocked ${externalResourceCount} external resource reference${externalResourceCount > 1 ? 's' : ''} via preview CSP.`
                : `References ${externalResourceCount} external URL${externalResourceCount > 1 ? 's' : ''} (may fail offline or send requests to third-party hosts).`}
            </span>
          </div>
        </div>
      )}

      {/* Sandboxed Iframe Canvas */}
      <div className="relative flex-1 overflow-auto bg-[var(--bg-main)] p-3 flex justify-center">
        <div
          style={viewportWidthStyle}
          className="relative h-full min-h-[300px] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white shadow-sm transition-all duration-150"
        >
          {isLoading && (
            <div className="pointer-events-none absolute right-2.5 top-2.5 z-10 rounded-md bg-[var(--bg-surface)]/90 px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] border border-[var(--border-subtle)]">
              Rendering preview...
            </div>
          )}
          <iframe
            key={`${reloadNonce}-${scriptMode}-${blockExternalResources}`}
            ref={iframeRef}
            data-artifex-preview="true"
            title={title}
            sandbox={sandboxAttr}
            referrerPolicy="no-referrer"
            srcDoc={srcDoc}
            onLoad={() => {
              setIsLoading(false);
              // A srcDoc frame is not addressable before it loads, so the
              // inspector command is also sent on every load.
              const frame = iframeRef.current?.contentWindow;
              if (frame) {
                frame.postMessage(
                  buildInspectorCommand(nonceToken, inspectMode ? 'enable' : 'disable'),
                  '*'
                );
              }
            }}
            className="h-full w-full border-0 bg-white"
          />
        </div>
      </div>

      {/* Isolated Runtime Console Drawer */}
      {showConsole && (
        <div className="h-44 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 text-xs">
            <div className="flex items-center gap-3 text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">
                Isolated Preview Console
              </span>
              <span className="tabular-nums">
                {consoleLogs.length} entries · {warnCount} warnings · {errorCount} errors
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setAutoScroll((value) => !value)}
                aria-pressed={autoScroll}
                className={`inline-flex items-center gap-1 cursor-pointer ${
                  autoScroll
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title="Follow new messages automatically"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                Auto-scroll
              </button>
              <button
                type="button"
                onClick={() => setConsoleLogs([])}
                className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>
          <div
            ref={logContainerRef}
            className="flex-1 overflow-y-auto p-2 font-mono text-xs space-y-1"
          >
            {scriptMode === 'safe-static' ? (
              <div className="p-2 text-[var(--text-secondary)]">
                Console capture is idle while Safe Static mode is active. Switch to Sandboxed Scripts to observe runtime console messages and errors.
              </div>
            ) : consoleLogs.length === 0 ? (
              <div className="p-2 text-[var(--text-secondary)]">
                No console messages or runtime errors emitted by this preview.
              </div>
            ) : (
              consoleLogs.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex items-start gap-2 rounded px-2 py-1 ${
                    entry.level === 'error'
                      ? 'bg-[var(--status-error)]/10 text-[var(--status-error)]'
                      : entry.level === 'warn'
                        ? 'bg-[var(--status-warning)]/10 text-[var(--status-warning)]'
                        : 'text-[var(--text-primary)]'
                  }`}
                >
                  <span className="shrink-0 uppercase text-[10px] font-semibold opacity-75 pt-0.5 w-11">
                    {entry.level}
                  </span>
                  <span className="flex-1 break-all whitespace-pre-wrap">
                    {entry.message}
                    <span className="ml-2 text-[10px] opacity-60">{entry.source}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-[var(--text-secondary)] tabular-nums">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
