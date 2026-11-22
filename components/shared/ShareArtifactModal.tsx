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
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, ModalDialog } from '@/components/shared/ui';
import {
  exportArtifactsAsZip,
  exportFullWorkspaceBackup,
  exportSingleArtifactHtml,
  optimizeHtmlForExport,
} from '@/lib/backup/backupService';
import type { Artifact } from '@/types';

export function ShareArtifactModal({
  artifact,
  open,
  onOpenChange,
}: {
  artifact: Artifact | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [stripComments, setStripComments] = useState(false);
  const [collapseBlankLines, setCollapseBlankLines] = useState(false);
  const [copied, setCopied] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrNotice, setQrNotice] = useState<string>('');
  const [customUrlForQr, setCustomUrlForQr] = useState('');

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
      await exportSingleArtifactHtml(artifact, {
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
      await exportArtifactsAsZip([artifact]);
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
      description="Offline-first export and local sharing options. Nothing is uploaded to any server."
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
              ARTIFEX Studio runs strictly offline without a cloud backend, so permanent public links cannot be generated automatically. Temporary local preview Blob URLs work only inside this browser session. For reliable cross-device sharing, export a standalone HTML file or ZIP bundle.
            </p>
          </div>
        </div>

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
                {/* eslint-disable-next-line @next/next/no-img-element */}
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
