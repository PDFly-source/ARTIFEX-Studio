'use client';

import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Link2,
  Loader2,
  Lock,
  Package,
  QrCode,
  Share2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GiftProject } from '@/types/gift';
import { Button, Input, ModalDialog } from '@/components/shared/ui';
import {
  DEFAULT_PAYLOAD_LIMIT,
  computeExpiresAt,
  createGiftPayload,
  encodeGiftPayload,
} from '@/lib/gift/payload';
import {
  MIN_PASSPHRASE_LENGTH,
  decryptGiftPayload,
  encryptGiftPayload,
  passphraseStrength,
} from '@/lib/gift/crypto';
import { downloadGiftZip, exportGiftHtml } from '@/lib/gift/export';
import {
  buildShareCardCanvas,
  canUseWebShare,
  copyShareUrl,
  createQrDataUrl,
  downloadShareCardPng,
  downloadShareCardSvg,
  shareGiftLink,
} from '@/lib/gift/shareCard';
import { formatDateLabel } from '@/lib/gift/templates';
import { recordGiftShared, saveGiftProject } from '@/lib/gift/giftService';

/**
 * Magic link & capsule engine UI.
 *
 * Creates the shareable URL (optionally AES-GCM encrypted), the QR code and the
 * downloadable gift pass. Payload size is checked before anything is shared, and
 * a too-large gift is routed to the file-based exports instead of losing media.
 */
export function GiftShareModal({
  open,
  onOpenChange,
  project,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: GiftProject | null;
}) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [link, setLink] = useState('');
  const [token, setToken] = useState('');
  const [characters, setCharacters] = useState(0);
  const [tooLarge, setTooLarge] = useState(false);
  const [building, setBuilding] = useState(false);
  const [qr, setQr] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const expiresAt = useMemo(
    () =>
      project
        ? computeExpiresAt(project.privacy.expiry, project.privacy.customExpiry)
        : null,
    [project]
  );

  /** Reset on close instead of in an effect, so opening is a clean slate. */
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setLink('');
      setToken('');
      setQr('');
      setPassphrase('');
      setConfirmPassphrase('');
      setError(null);
      setTooLarge(false);
      setCharacters(0);
    }
    onOpenChange(next);
  };

  const strength = passphraseStrength(passphrase);
  const needsPassphrase = Boolean(project?.privacy.passcodeEnabled);

  const generate = useCallback(async () => {
    if (!project) return;
    setError(null);

    if (needsPassphrase) {
      if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
        setError(`Use at least ${MIN_PASSPHRASE_LENGTH} characters for the passphrase.`);
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setError('The two passphrases do not match.');
        return;
      }
    }

    setBuilding(true);
    try {
      const saved = await saveGiftProject(project);
      const payload = createGiftPayload(saved);
      let shareToken = '';
      let shareUrl = '';

      if (needsPassphrase) {
        const encrypted = await encryptGiftPayload(payload, passphrase);
        shareToken = encrypted.token;
        const base = window.location.origin + window.location.pathname;
        shareUrl = `${base}#gift=${shareToken}`;
      } else {
        const encoded = await encodeGiftPayload(payload);
        shareToken = encoded.token;
        shareUrl = encoded.url;
      }

      const overLimit = shareToken.length > DEFAULT_PAYLOAD_LIMIT;
      setToken(shareToken);
      setCharacters(shareUrl.length);
      setTooLarge(overLimit);

      if (overLimit) {
        setLink('');
        setQr('');
        toast.warning('This gift is too large for a link. Use the HTML or ZIP export instead.');
      } else {
        setLink(shareUrl);
        await recordGiftShared(saved.id);
        try {
          setQr(await createQrDataUrl(shareUrl, 512));
        } catch {
          setQr('');
        }
      }
    } catch (err) {
      setError((err as Error).message || 'The share link could not be created.');
    } finally {
      setBuilding(false);
    }
  }, [confirmPassphrase, needsPassphrase, passphrase, project]);

  const copy = async () => {
    if (!link) return;
    const ok = await copyShareUrl(link);
    toast[ok ? 'success' : 'error'](ok ? 'Share link copied.' : 'Copy failed — select the link manually.');
  };

  const nativeShare = async () => {
    if (!project || !link) return;
    const ok = await shareGiftLink({
      title: project.customTitle || project.title,
      text: `${project.recipientName ? `For ${project.recipientName} — ` : ''}a special digital surprise.`,
      url: link,
    });
    if (!ok) toast.error('Sharing was cancelled or is not available in this browser.');
  };

  const verifyRoundTrip = async () => {
    if (!project || !token) return;
    setVerifying(true);
    try {
      if (needsPassphrase) {
        const result = await decryptGiftPayload(token, passphrase);
        if (result.ok) toast.success('Passphrase verified — this link decrypts correctly.');
        else toast.error(result.message);
      } else {
        toast.success('Link payload is unencrypted and ready to open.');
      }
    } finally {
      setVerifying(false);
    }
  };

  const downloadCard = async (format: 'png' | 'svg') => {
    if (!project || !link) return;
    try {
      const input = { project, url: link, expiresAt };
      if (format === 'png') await downloadShareCardPng(input);
      else await downloadShareCardSvg(input);
      toast.success(`Gift pass downloaded as ${format.toUpperCase()}.`);
    } catch (err) {
      toast.error((err as Error).message || 'The gift pass could not be generated.');
    }
  };

  const previewCard = async () => {
    if (!project || !link) return;
    try {
      const canvas = await buildShareCardCanvas({ project, url: link, expiresAt });
      const dataUrl = canvas.toDataURL('image/png');
      const win = window.open('', '_blank', 'noopener,noreferrer');
      if (win) {
        win.document.write(
          `<title>Gift pass preview</title><body style="margin:0;background:#111;display:grid;place-items:center;min-height:100vh"><img src="${dataUrl}" style="max-width:100%;max-height:100vh" alt="Gift pass preview" /></body>`
        );
        win.document.close();
      } else {
        toast.error('Allow pop-ups to preview the gift pass.');
      }
    } catch {
      toast.error('The gift pass preview failed.');
    }
  };

  if (!project) return null;

  return (
    <ModalDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Share this gift"
      description="A link the recipient can open without ever seeing the editor."
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Expiry + privacy summary */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          <p className="font-semibold text-[var(--text-primary)]">
            {project.privacy.expiry === 'never'
              ? 'No expiry set'
              : `Link expires ${expiresAt ? formatDateLabel(new Date(expiresAt).toISOString()) : 'on the chosen date'}`}
            {project.privacy.oneView ? ' · one-view enabled' : ''}
            {needsPassphrase ? ' · passphrase encrypted' : ''}
          </p>
          <p className="mt-1">
            Expiry and one-view are enforced in the recipient&apos;s browser only. They are honest local features, not
            tamper-proof protection.
          </p>
        </div>

        {/* Passphrase */}
        {needsPassphrase && (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Lock className="h-3.5 w-3.5" />
              Set the passphrase
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              PBKDF2-SHA256 (210,000 iterations) derives an AES-GCM key. The passphrase is never stored and never
              appears in the link — share it separately.
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Passphrase"
                autoComplete="new-password"
                aria-label="Passphrase"
              />
              <Input
                type="password"
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                placeholder="Repeat passphrase"
                autoComplete="new-password"
                aria-label="Repeat passphrase"
              />
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Strength: <span className="font-medium text-[var(--text-primary)]">{strength.label}</span>
            </p>
          </div>
        )}

        {error && <p className="text-[11px] text-[var(--status-error)]">{error}</p>}

        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={generate} disabled={building}>
            {building ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            {link || tooLarge ? 'Regenerate link' : 'Create share link'}
          </Button>
          {token && (
            <Button variant="ghost" onClick={verifyRoundTrip} disabled={verifying}>
              {verifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
              Verify
            </Button>
          )}
        </div>

        {/* Too large */}
        {tooLarge && (
          <div className="rounded-lg border border-[var(--status-warning)]/50 bg-[var(--status-warning)]/10 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <AlertTriangle className="h-3.5 w-3.5 text-[var(--status-warning)]" />
              Too large for a link
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              This gift is {token.length.toLocaleString()} characters of payload, over the{' '}
              {DEFAULT_PAYLOAD_LIMIT.toLocaleString()} character limit. Long links break in chat apps and some
              browsers refuse them. Your media has not been dropped — export a file instead.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => exportGiftHtml(project)}>
                <FileCode2 className="h-3.5 w-3.5" />
                Standalone HTML
              </Button>
              <Button size="sm" variant="secondary" onClick={() => downloadGiftZip(project)}>
                <Package className="h-3.5 w-3.5" />
                ZIP package
              </Button>
            </div>
          </div>
        )}

        {/* Link */}
        {link && (
          <>
            <div>
              <p className="mb-1 text-[11px] font-medium text-[var(--text-secondary)]">
                Share link · {characters.toLocaleString()} characters
              </p>
              <div className="flex gap-2">
                <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" />
                <Button variant="secondary" onClick={copy} aria-label="Copy share link">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={nativeShare} disabled={!canUseWebShare()}>
                <Share2 className="h-4 w-4" />
                Share
              </Button>
              <Button
                variant="secondary"
                onClick={() => window.open(link, '_blank', 'noopener,noreferrer')}
              >
                <ExternalLink className="h-4 w-4" />
                Open as recipient
              </Button>
              <Button variant="secondary" onClick={() => downloadCard('png')}>
                <Download className="h-4 w-4" />
                Gift pass PNG
              </Button>
              <Button variant="secondary" onClick={() => downloadCard('svg')}>
                <Download className="h-4 w-4" />
                SVG
              </Button>
              <Button variant="ghost" onClick={previewCard}>
                <QrCode className="h-4 w-4" />
                Preview pass
              </Button>
            </div>

            {qr && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
                          <img src={qr} alt="QR code for this gift link" className="h-28 w-28 rounded bg-white p-1" />
                <div className="min-w-0 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-semibold text-[var(--text-primary)]">Scan to open the real gift</p>
                  <p className="mt-1">
                    This code encodes the exact link above. Test it once on your own phone before sending it on.
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <p className="font-semibold text-[var(--text-primary)]">Before you send it</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>The gift travels in the URL fragment, which browsers never send to the static host.</li>
                {needsPassphrase && <li>Send the passphrase through a different channel than the link.</li>}
                {project.privacy.oneView && (
                  <li>One-view only applies to the same browser storage; a forwarded link opens elsewhere.</li>
                )}
                <li>Nothing is stored on a server, so there is no remote copy to delete afterwards.</li>
              </ul>
            </div>
          </>
        )}
      </div>
    </ModalDialog>
  );
}
