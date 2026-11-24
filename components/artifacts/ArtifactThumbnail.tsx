'use client';

import React, { useEffect, useState } from 'react';
import { FileCode2 } from 'lucide-react';
import {
  ensureThumbnail,
  readThumbnail,
  thumbnailSrc,
} from '@/lib/storage/thumbnailService';
import { hashSource } from '@/lib/preview/thumbnail';

/**
 * Mini preview for a library card.
 *
 * The image is a generated SVG representation of the artifact source, cached in
 * IndexedDB and keyed by a content hash. It is not a screenshot: an opaque-origin
 * sandbox cannot be captured, and we do not weaken the sandbox to try.
 */
export function ArtifactThumbnail({
  artifactId,
  source,
  alt,
  className = '',
}: {
  artifactId: string;
  source: string;
  alt: string;
  className?: string;
}) {
  const cacheKey = `${artifactId}:${hashSource(source || '')}`;
  const [state, setState] = useState<{
    key: string;
    src: string | null;
    status: 'loading' | 'ready' | 'error';
  }>({ key: cacheKey, src: null, status: 'loading' });

  // A new artifact or edited source resets the slot during render, so the
  // effect never needs to call setState synchronously.
  if (state.key !== cacheKey) {
    setState({ key: cacheKey, src: null, status: 'loading' });
  }

  const { src, status } = state;

  useEffect(() => {
    let cancelled = false;
    const key = cacheKey;

    (async () => {
      try {
        const cached = await readThumbnail(artifactId);
        if (!cancelled && cached && cached.hash === hashSource(source || '')) {
          setState({ key, src: thumbnailSrc(cached), status: 'ready' });
          return;
        }
        const { record } = await ensureThumbnail(artifactId, source || '');
        if (cancelled) return;
        const nextSrc = thumbnailSrc(record);
        setState({ key, src: nextSrc, status: nextSrc ? 'ready' : 'error' });
      } catch {
        if (!cancelled) setState({ key, src: null, status: 'error' });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [artifactId, source, cacheKey]);

  if (status === 'loading') {
    return (
      <div
        className={`h-full w-full animate-pulse bg-[var(--bg-main)] ${className}`}
        aria-hidden="true"
      />
    );
  }

  if (status === 'error' || !src) {
    return (
      <div
        className={`flex h-full w-full items-center justify-center text-[var(--text-secondary)] ${className}`}
        role="img"
        aria-label={`${alt} (preview unavailable)`}
      >
        <FileCode2 className="h-8 w-8" />
      </div>
    );
  }

  return (
    <img src={src} alt={`${alt} preview`} className={`h-full w-full object-cover ${className}`} />
  );
}
