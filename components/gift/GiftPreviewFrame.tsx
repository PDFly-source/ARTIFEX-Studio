'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { GiftProject } from '@/types/gift';
import { renderGiftPreviewDocument } from '@/lib/gift/render';
import { GIFT_CHANNEL } from '@/lib/gift/runtime';

/**
 * Sandboxed gift preview.
 *
 * SECURITY INVARIANT: `allow-scripts` is used without `allow-same-origin`, so
 * the gift document runs in an opaque origin and cannot read this app's
 * IndexedDB, localStorage or DOM. Messages coming back are validated before use.
 */
export function GiftPreviewFrame({
  project,
  className = '',
  title = 'Gift preview',
  onEvent,
  previewCss = '',
}: {
  project: GiftProject;
  className?: string;
  title?: string;
  onEvent?: (type: string) => void;
  /** Optional presentation-only CSS for the local Template Vault customizer. */
  previewCss?: string;
}) {
  // Readiness is tracked per rendered document instead of resetting state in an
  // effect: the iframe reports `ready`, and the flag simply stops matching when
  // a new document is rendered.
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const srcDoc = useMemo(() => {
    const document = renderGiftPreviewDocument(project);
    return previewCss ? document.replace('</style>', `${previewCss}</style>`) : document;
  }, [project, previewCss]);
  const ready = readyFor === srcDoc;

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      // The message must come from the exact frame we rendered, not any other
      // window on the page, and it must match the documented schema.
      const frame = iframeRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const data = event.data as { channel?: string; type?: string; detail?: unknown } | null;
      if (!data || typeof data !== 'object') return;
      if (data.channel !== GIFT_CHANNEL) return;
      if (typeof data.type !== 'string' || data.type.length > 40) return;
      if (data.detail !== undefined && data.detail !== null && typeof data.detail !== 'object') return;
      if (data.type === 'ready') setReadyFor(srcDoc);
      onEvent?.(data.type);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onEvent, srcDoc]);

  return (
    <div className={`relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] ${className}`}>
      {!ready && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-center gap-2 bg-[var(--bg-surface)]/80 py-2 text-[11px] text-[var(--text-secondary)] backdrop-blur-sm">
          <Loader2 className="h-3 w-3 animate-spin" />
          Rendering gift…
        </div>
      )}
      <iframe
        ref={iframeRef}
        title={title}
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-popups"
        className="h-full w-full"
        style={{ minHeight: 420 }}
      />
    </div>
  );
}
