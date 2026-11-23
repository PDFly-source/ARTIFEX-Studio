'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Eye, Heart, Lock, ShieldCheck, Timer, X } from 'lucide-react';
import type { GiftPayload } from '@/types/gift';
import {
  decodeGiftPayload,
  extractGiftToken,
  isExpired,
} from '@/lib/gift/payload';
import { decryptGiftPayload, isEncryptedToken, parseEncryptedEnvelope } from '@/lib/gift/crypto';
import { renderGiftDocument } from '@/lib/gift/render';
import { getTemplateMeta } from '@/lib/gift/templates';
import {
  getGiftViewRecord,
  isGiftSealedLocally,
  markGiftViewed,
} from '@/lib/gift/giftService';
import { Button, Input } from '@/components/shared/ui';

type Stage = 'loading' | 'decoding' | 'passphrase' | 'ready' | 'sealed' | 'error';

interface ReceiverError {
  title: string;
  message: string;
}

/**
 * Receiver mode.
 *
 * Opens a shared gift full-screen, with no editor or dashboard. The gift itself
 * renders inside a sandboxed iframe (scripts allowed, no same-origin), so
 * untrusted gift content can never reach this app's IndexedDB or DOM.
 */
interface InitialState {
  token: string;
  stage: Stage;
  error: ReceiverError | null;
}

/**
 * Reads the gift token from the URL fragment. Runs during the first client
 * render (this component is never server-rendered), so no effect is needed to
 * bootstrap the link.
 */
function readInitialState(): InitialState {
  const current = extractGiftToken(window.location.hash);
  if (!current) {
    return {
      token: '',
      stage: 'error',
      error: {
        title: 'No gift in this link',
        message:
          'This page was opened without a gift payload. Ask the sender for the full link again.',
      },
    };
  }
  if (isEncryptedToken(current)) {
    if (!parseEncryptedEnvelope(current)) {
      return {
        token: current,
        stage: 'error',
        error: {
          title: 'This link is damaged',
          message:
            'The encrypted gift payload could not be read. It may have been shortened when it was shared.',
        },
      };
    }
    return { token: current, stage: 'passphrase', error: null };
  }
  return { token: current, stage: 'decoding', error: null };
}

export function GiftReceiver({ onExit }: { onExit: () => void }) {
  const [initial] = useState<InitialState>(readInitialState);
  const [stageState, setStage] = useState<Stage>(initial.stage);
  const [payload, setPayload] = useState<GiftPayload | null>(null);
  const [error, setError] = useState<ReceiverError | null>(initial.error);
  const [passphrase, setPassphrase] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [passphraseError, setPassphraseError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const markedRef = useRef(false);
  const token = initial.token;

  /* ------------------------------------------------------------ decode stage */
  const acceptPayload = useCallback((next: GiftPayload) => {
    if (isExpired(next.expiresAt)) {
      setPayload(next);
      setStage('error');
      setError({
        title: 'This gift has expired',
        message: `The sender set this gift to expire on ${new Date(
          next.expiresAt ?? 0
        ).toLocaleString()}. Expiry is checked on your device clock, so a wrong clock can change the result.`,
      });
      return;
    }

    if (next.oneView && isGiftSealedLocally(getGiftViewRecord(next.id))) {
      setPayload(next);
      setStage('sealed');
      return;
    }

    setPayload(next);
    setStage('ready');

    if (next.oneView && !markedRef.current) {
      markedRef.current = true;
      markGiftViewed(next.id, next.oneViewSeconds ?? null);
    }
    if (next.oneView && next.oneViewSeconds) {
      setRemaining(next.oneViewSeconds);
    }
  }, []);

  useEffect(() => {
    if (stageState !== 'decoding' || !token) return;
    let cancelled = false;
    void (async () => {
      const result = await decodeGiftPayload(token);
      if (cancelled) return;
      if (!result.ok) {
        setStage('error');
        setError({
          title:
            result.code === 'unsupported-version'
              ? 'This gift needs a newer app'
              : 'This link cannot be opened',
          message: result.message,
        });
        return;
      }
      acceptPayload(result.payload);
    })();
    return () => {
      cancelled = true;
    };
  }, [stageState, token, acceptPayload]);

  /* ------------------------------------------------------- one-view counter */
  useEffect(() => {
    if (stageState !== 'ready' || remaining === null || remaining <= 0) return;
    const timer = window.setTimeout(
      () => setRemaining((value) => (value === null ? null : value - 1)),
      1000
    );
    return () => window.clearTimeout(timer);
  }, [remaining, stageState]);

  // A finished countdown seals the gift without an extra state update.
  const stage: Stage =
    stageState === 'ready' && remaining !== null && remaining <= 0 ? 'sealed' : stageState;

  const unlock = async () => {
    setUnlocking(true);
    setPassphraseError(null);
    const result = await decryptGiftPayload(token, passphrase);
    setUnlocking(false);
    if (!result.ok) {
      setPassphraseError(result.message);
      return;
    }
    acceptPayload(result.payload);
  };

  const giftHtml = useMemo(
    () => (payload ? renderGiftDocument(payload.project, { standalone: false }) : ''),
    [payload]
  );

  const exit = () => {
    // Drop the payload from the address bar so a refresh returns to the app.
    try {
      window.history.replaceState(null, '', window.location.pathname);
    } catch {
      // ignore
    }
    onExit();
  };

  const project = payload?.project;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-main)]">
      {/* Receiver chrome: minimal, distraction free */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Heart className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          <span className="truncate text-xs font-medium text-[var(--text-primary)]">
            {project ? project.customTitle || project.title : 'A special gift'}
          </span>
          {project && (
            <span className="hidden shrink-0 rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)] sm:inline">
              {getTemplateMeta(project.templateId).name}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {stage === 'ready' && remaining !== null && (
            <span className="flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)]">
              <Timer className="h-3 w-3" />
              {remaining}s
            </span>
          )}
          <button
            type="button"
            onClick={exit}
            aria-label="Close this gift"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-hidden">
        {stage === 'loading' && (
          <Center>
            <div className="flex flex-col items-center gap-3">
              <span className="relative flex h-12 w-12 items-center justify-center">
                <span className="absolute inset-0 animate-ping rounded-full bg-[var(--accent-primary)]/25" />
                <Heart className="h-6 w-6 text-[var(--accent-primary)]" />
              </span>
              <p className="text-sm text-[var(--text-secondary)]">Opening your gift…</p>
            </div>
          </Center>
        )}

        {stage === 'passphrase' && (
          <Center>
            <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <Lock className="h-5 w-5 text-[var(--accent-primary)]" />
              <h1 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">This gift is encrypted</h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Enter the passphrase the sender shared with you. It is used on this device only and is never sent
                anywhere.
              </p>
              <form
                className="mt-3 space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!unlocking && passphrase.length > 0) void unlock();
                }}
              >
                <Input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Passphrase"
                  autoComplete="current-password"
                  autoFocus
                  aria-label="Gift passphrase"
                />
                {passphraseError && (
                  <p className="text-[11px] text-[var(--status-error)]">{passphraseError}</p>
                )}
                <Button type="submit" variant="primary" className="w-full" disabled={unlocking || passphrase.length === 0}>
                  {unlocking ? 'Decrypting…' : 'Unlock gift'}
                </Button>
              </form>
              <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-[var(--text-secondary)]">
                <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0" />
                AES-GCM with a PBKDF2-derived key. A wrong passphrase cannot partially decrypt the gift.
              </p>
            </div>
          </Center>
        )}

        {stage === 'sealed' && (
          <Center>
            <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-center">
              <Eye className="mx-auto h-5 w-5 text-[var(--text-secondary)]" />
              <h1 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">This gift has been opened</h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                One-view mode is sealed in this browser. This is a local record on this device only — the sender
                cannot verify it, and it does not destroy any copy that was already forwarded.
              </p>
              <Button variant="secondary" className="mt-3" onClick={exit}>
                Close
              </Button>
            </div>
          </Center>
        )}

        {stage === 'error' && (
          <Center>
            <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <AlertTriangle className="h-5 w-5 text-[var(--status-warning)]" />
              <h1 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">{error?.title}</h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{error?.message}</p>
              <div className="mt-3 flex gap-2">
                <Button variant="primary" onClick={exit}>
                  Back to ARTIFEX Studio
                </Button>
              </div>
            </div>
          </Center>
        )}

        {stage === 'ready' && (
          <iframe
            title={project?.title ?? 'Gift'}
            srcDoc={giftHtml}
            sandbox="allow-scripts allow-popups"
            className="h-full w-full border-0 bg-white"
          />
        )}
      </main>

      {stage === 'ready' && project?.branding.watermark && (
        <footer className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-center text-[10px] text-[var(--text-secondary)]">
          Shared with ARTIFEX Studio · Gift &amp; Surprise Studio
        </footer>
      )}
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="grid h-full place-items-center p-4">{children}</div>;
}
