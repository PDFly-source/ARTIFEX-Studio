'use client';

import React, { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import { GiftReceiver } from '@/components/gift/GiftReceiver';
import { FRAGMENT_PREFIX, extractGiftToken } from '@/lib/gift/payload';
import { withBasePath } from '@/lib/basePath';

/**
 * Root router.
 *
 * A gift link (`#gift=…`) must open the receiver experience only — no editor,
 * no dashboard. Everything else mounts the normal workspace. The first paint is
 * a neutral boot screen so the static export and the client agree during
 * hydration; the hash is read in an effect.
 */
export function AppRoot() {
  const [mode, setMode] = useState<'boot' | 'app' | 'gift'>('boot');

  useEffect(() => {
    const resolve = () => {
      // Any `#gift=` fragment opens the receiver, including a damaged or empty
      // one: landing in the dashboard would hide the problem from the recipient.
      const hash = window.location.hash.replace(/^#/, '');
      setMode(hash.startsWith(FRAGMENT_PREFIX) ? 'gift' : 'app');
    };
    resolve();
    window.addEventListener('hashchange', resolve);
    return () => window.removeEventListener('hashchange', resolve);
  }, []);

  if (mode === 'boot') {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--bg-main)] text-[var(--text-secondary)]">
        <div className="flex flex-col items-center gap-3">
              <img src={withBasePath('/icon.svg')} alt="" className="h-9 w-9 rounded-xl" />
          <p className="text-xs">ARTIFEX Studio</p>
        </div>
      </div>
    );
  }

  if (mode === 'gift') {
    return (
      <GiftReceiver
        onExit={() => {
          try {
            window.history.replaceState(null, '', window.location.pathname);
          } catch {
            // ignore
          }
          setMode('app');
        }}
      />
    );
  }

  return <WorkspaceShell />;
}
