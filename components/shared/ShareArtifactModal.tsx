'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  QrCode,
  Share2,
  ShieldAlert,
  ImagePlus,
  Smartphone,
  Link2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, ModalDialog } from '@/components/shared/ui';
import {
  exportArtifactsAsZip,
  exportFullWorkspaceBackup,
  exportSingleArtifactHtml,
  optimizeHtmlForExport,
} from '@/lib/backup/backupService';
import { updateArtifact } from '@/lib/storage/workspaceService';
import { createArtifactLiveUrl, downloadArtifactAppKit } from '@/lib/artifacts/appPackaging';
import type { Artifact, ArtifactSplashConfig } from '@/types';

export function ShareArtifactModal({
  artifact,
  open,
  onOpenChange,
  onArtifactUpdated,
}: {
  artifact: Artifact | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onArtifactUpdated?: (artifact: Artifact) => void;
}) {
  const [stripComments, setStripComments] = useState(false);
  const [collapseBlankLines, setCollapseBlankLines] = useState(false);
  const [copied, setCopied] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrNotice, setQrNotice] = useState<string>('');
  const [customUrlForQr, setCustomUrlForQr] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [splashSaving, setSplashSaving] = useState(false);
  const [splashConfig, setSplashConfig] = useState<ArtifactSplashConfig>(() => artifact?.splashScreen ?? { enabled: false, imageDataUrl: null, backgroundColor: '#080B18', durationMs: 1800 });
  const [splashFileName, setSplashFileName] = useState('');
  const splashInputRef = React.useRef<HTMLInputElement>(null);

  const persistSplash = async () => {
    if (!artifact) throw new Error('No artifact selected.');
    const result = await updateArtifact(artifact.id, { splashScreen: splashConfig });
    onArtifactUpdated?.(result.artifact); return result.artifact;
  };
  const handleSplashUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type)) { toast.error('Choose a PNG, JPG or WebP image. SVG is not accepted.'); event.target.value=''; return; }
    if (file.size > 3 * 1024 * 1024) { toast.error('Splash image must be 3 MB or smaller.'); event.target.value=''; return; }
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === 'string') { setSplashConfig((s) => ({ ...s, enabled: true, imageDataUrl: reader.result as string })); setSplashFileName(file.name); } };
    reader.onerror = () => toast.error('Could not read the selected image.'); reader.readAsDataURL(file); event.target.value='';
  };
  const handleSaveSplash = async () => { setSplashSaving(true); try { await persistSplash(); toast.success('Artifact splash screen saved.'); } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save splash screen.'); } finally { setSplashSaving(false); } };
  const handleCreateLiveLink = async () => { try { const updated = await persistSplash(); const url = await createArtifactLiveUrl(updated); setLiveUrl(url); setCustomUrlForQr(url); toast.success('Portable live artifact link created.'); } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not create live link.'); } };
  const handleDownloadAppKit = async () => { setSplashSaving(true); try { const updated = await persistSplash(); await downloadArtifactAppKit(updated); toast.success('Android app project package downloaded.'); } catch (e) { toast.error(e instanceof Error ? e.message : 'App package export failed.'); } finally { setSplashSaving(false); } };

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!open || !artifact) {
      return;
    }

    const html = optimizeHtmlForExport(artifact.source, {
      stripComments,
      collapseBlankLines,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const nextUrl = URL.createObjectURL(blob);
    Promise.resolve().then(() => setBlobUrl(nextUrl));

    return () => {
      URL.revokeObjectURL(nextUrl);
      setBlobUrl(null);
    };
  }, [open, artifact, stripComments, collapseBlankLines]);

  useEffect(() => {
    if (!open || !artifact) return;
    let cancelled = false;

    const run = async () => {
      const targetPayload = customUrlForQr.trim();
      if (targetPayload) {
        if (!/^https?:\/\//i.test(targetPayload)) {
          if (!cancelled) {
            setQrDataUrl(null);
            setQrNotice('Enter a valid http:// or https:// URL to encode a scannable link.');
          }
          return;
        }
        try {
          const url = await QRCode.toDataURL(targetPayload, {
            width: 200,
            margin: 2,
            color: { dark: '#0B1020', light: '#FFFFFF' },
          });
          if (!cancelled) {
            setQrDataUrl(url);
            setQrNotice('QR code encodes the URL you provided above.');
          }
        } catch {
          if (!cancelled) {
            setQrDataUrl(null);
            setQrNotice('Could not encode URL into QR code.');
          }
        }
        return;
      }

      const compactHtml = artifact.source.trim();
      const dataUri = `data:text/html;charset=utf-8,${encodeURIComponent(compactHtml)}`;
      if (dataUri.length <= 1600) {
        try {
          const url = await QRCode.toDataURL(dataUri, {
            width: 200,
            margin: 2,
            color: { dark: '#0B1020', light: '#FFFFFF' },
          });
          if (!cancelled) {
            setQrDataUrl(url);
            setQrNotice(
              'Compact artifact encoded as an offline HTML data URI. Some mobile camera apps restrict opening data: URIs directly — standalone HTML download is recommended for cross-device sharing.'
            );
          }
        } catch {
          if (!cancelled) {
            setQrDataUrl(null);
            setQrNotice('Artifact could not be encoded as a QR code.');
          }
        }
      } else if (!cancelled) {
        setQrDataUrl(null);
        setQrNotice(
          `This artifact (${dataUri.length.toLocaleString()} encoded chars) exceeds QR code capacity. Download the standalone HTML or ZIP file, or enter a self-hosted URL below to generate a QR code.`
        );
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [open, artifact, customUrlForQr]);

  if (!artifact) return null;

  const handleCopySource = async () => {
    try {
      const html = optimizeHtmlForExport(artifact.source, {
        stripComments,
        collapseBlankLines,
      });
      await navigator.clipboard.writeText(html);
      setCopied(true);
      toast.success('HTML source copied to clipboard.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Clipboard access was denied by the browser.');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      const html = optimizeHtmlForExport(artifact.source, {
        stripComments,
        collapseBlankLines,
      });
      const file = new File([html], `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'artifact'}.html`, {
        type: 'text/html',
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: artifact.title,
          text: artifact.description || 'HTML Artifact exported from ARTIFEX Studio',
          files: [file],
        });
      } else {
        await navigator.share({
          title: artifact.title,
          text: html,
        });
      }
      toast.success('Shared via system share sheet.');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        toast.error('Native share failed or was not supported for this payload.');
      }
    }
  };

  const handleDownloadHtml = async () => {
    try {
      await exportSingleArtifactHtml({ ...artifact, splashScreen: splashConfig }, {
        stripComments,
        collapseBlankLines,
      });
      toast.success('Standalone HTML downloaded.');
    } catch {
      toast.error('Failed to export HTML file.');
    }
  };

  const handleDownloadZip = async () => {
    try {
      const updated = await persistSplash();
      await exportArtifactsAsZip([updated]);
      toast.success('ZIP bundle exported.');
    } catch {
      toast.error('Failed to export ZIP archive.');
    }
  };

  const handleFullBackup = async () => {
    try {
      await exportFullWorkspaceBackup();
      toast.success('Full workspace backup exported.');
    } catch {
      toast.error('Failed to export workspace backup.');
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Share & Export — ${artifact.title}`}
      description="Prepare a standalone app, configure its launch splash, or create a portable live link."
      maxWidth="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Offline Sharing Transparency Notice */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3.5 text-xs text-[var(--text-secondary)] leading-relaxed flex gap-3">
          <ShieldAlert className="h-4 w-4 text-[var(--accent-secondary)] shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-[var(--text-primary)]">
              Local-First Sharing Limits
            </p>
            <p className="mt-0.5">
              Live links carry a compressed copy of this artifact in the URL fragment. The data is not uploaded to ARTIFEX servers. Anyone who receives the link can view its content and source; links are not revocable, and very large artifacts should use the app package or standalone HTML export.
            </p>
          </div>
        </div>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-[var(--text-primary)]">App launch splash</h3><p className="mt-0.5 text-xs text-[var(--text-secondary)]">A separate launch screen for this artifact&apos;s exported app.</p></div><label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]"><input type="checkbox" checked={splashConfig.enabled} onChange={(e) => setSplashConfig((s) => ({ ...s, enabled: e.target.checked }))} />Enable</label></div>
          <input ref={splashInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleSplashUpload} className="hidden" />
          <div className="flex flex-col sm:flex-row gap-3"><button type="button" onClick={() => splashInputRef.current?.click()} className="flex min-h-28 flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)]">{splashConfig.imageDataUrl ? <img src={splashConfig.imageDataUrl} alt="Selected splash preview" className="max-h-28 max-w-full rounded-lg object-contain" /> : <><ImagePlus className="h-5 w-5"/><span>Upload splash image · PNG/JPG/WebP · max 3 MB</span></>}</button><div className="flex min-w-0 flex-1 flex-col justify-center gap-2"><label className="text-xs text-[var(--text-secondary)]">Background color<input type="color" value={splashConfig.backgroundColor} onChange={(e) => setSplashConfig((s) => ({ ...s, backgroundColor: e.target.value }))} className="mt-1 block h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-transparent p-1"/></label><label className="text-xs text-[var(--text-secondary)]">Display duration · {splashConfig.durationMs} ms<input type="range" min="600" max="6000" step="200" value={splashConfig.durationMs} onChange={(e) => setSplashConfig((s) => ({ ...s, durationMs: Number(e.target.value) }))} className="mt-2 w-full"/></label>{splashFileName && <p className="truncate text-[11px] text-[var(--text-secondary)]">{splashFileName}</p>}</div></div>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[11px] text-[var(--text-secondary)]">Saved with this artifact and included in its HTML, live link and app package.</p><Button size="sm" variant="secondary" onClick={handleSaveSplash} disabled={splashSaving}>{splashSaving ? 'Saving…' : 'Save splash settings'}</Button></div>
        </section>
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 space-y-3">
          <div><h3 className="text-sm font-semibold text-[var(--text-primary)]">Live & native app</h3><p className="mt-0.5 text-xs text-[var(--text-secondary)]">Share a portable preview or export an installable web / Android project package.</p></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><Button variant="primary" onClick={handleCreateLiveLink} className="justify-start"><Link2 className="h-4 w-4"/>Create live artifact link</Button><Button variant="secondary" onClick={handleDownloadAppKit} disabled={splashSaving} className="justify-start"><Smartphone className="h-4 w-4"/>Download app project ZIP</Button></div>
          {liveUrl && <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 space-y-2"><p className="text-xs font-medium text-[var(--text-primary)]">Portable live URL</p><p className="break-all font-mono text-[11px] text-[var(--text-secondary)]">{liveUrl}</p><div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard.writeText(liveUrl).then(() => toast.success('Live URL copied.')).catch(() => toast.error('Clipboard permission denied.')); }}><Copy className="h-3.5 w-3.5"/>Copy link</Button><Button size="sm" variant="outline" onClick={() => window.open(liveUrl, '_blank', 'noopener,noreferrer')}><ExternalLink className="h-3.5 w-3.5"/>Open live</Button></div></div>}
          <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">Android project ZIP is ready for Capacitor + Android Studio. A signed APK still requires an Android SDK build and your private signing key; ARTIFEX does not fabricate or sign APKs in the browser.</p>
        </section>
        {/* Opt-in Export Optimization (Feature 24) */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-3.5 space-y-2">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Optional Export Optimization (never modifies your saved artifact source)
          </p>
          <div className="flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stripComments}
                onChange={(e) => setStripComments(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              Strip HTML comments on export
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={collapseBlankLines}
                onChange={(e) => setCollapseBlankLines(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              Collapse repeated blank lines
            </label>
          </div>
        </div>

        {/* Primary Export Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Button variant="primary" onClick={handleDownloadHtml} className="justify-start">
            <Download className="h-4 w-4" />
            Download Standalone HTML
          </Button>
          <Button variant="secondary" onClick={handleDownloadZip} className="justify-start">
            <FileArchive className="h-4 w-4" />
            Export as ZIP Bundle
          </Button>
          <Button variant="secondary" onClick={handleCopySource} className="justify-start">
            {copied ? <Check className="h-4 w-4 text-[var(--status-success)]" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied HTML Source' : 'Copy HTML Source'}
          </Button>
          <Button variant="secondary" onClick={handleFullBackup} className="justify-start">
            <FileCode2 className="h-4 w-4" />
            Export Complete Workspace
          </Button>
          {canNativeShare && (
            <Button variant="outline" onClick={handleNativeShare} className="justify-start sm:col-span-2">
              <Share2 className="h-4 w-4" />
              Share via Device Share Sheet
            </Button>
          )}
        </div>

        {/* Temporary Local Preview URL */}
        {blobUrl && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-primary)]">
                Temporary Local Preview URL (this browser session only)
              </span>
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-secondary)] hover:underline"
              >
                Open Tab
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <p className="font-mono text-xs text-[var(--text-secondary)] truncate">
              {blobUrl}
            </p>
          </div>
        )}

        {/* Local Offline QR Code */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] mb-2">
            <QrCode className="h-4 w-4 text-[var(--accent-primary)]" />
            Local Offline QR Code
          </div>
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <div className="flex-1 space-y-2 w-full">
              <label className="block text-xs text-[var(--text-secondary)]">
                Optional hosted URL to encode (leave empty for compact local data URI check):
              </label>
              <input
                type="url"
                value={customUrlForQr}
                onChange={(e) => setCustomUrlForQr(e.target.value)}
                placeholder="https://example.com/my-artifact.html"
                className="w-full h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 text-xs text-[var(--text-primary)]"
              />
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {qrNotice}
              </p>
            </div>
            {qrDataUrl && (
              <div className="shrink-0 rounded-xl bg-white p-2 border border-[var(--border-subtle)]">
                { }
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${artifact.title}`}
                  className="h-36 w-36"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
