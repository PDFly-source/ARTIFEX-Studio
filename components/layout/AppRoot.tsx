'use client';

import React, { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import { GiftReceiver } from '@/components/gift/GiftReceiver';
import { FRAGMENT_PREFIX } from '@/lib/gift/payload';
import { withBasePath } from '@/lib/basePath';

export function AppRoot() {
  const [mode, setMode] = useState<'boot' | 'app' | 'gift'>('boot');

  useEffect(() => {
    const resolve = () => {
      const hash = window.location.hash.replace(/^#/, '');
      setMode(hash.startsWith(FRAGMENT_PREFIX) ? 'gift' : 'app');
    };
    resolve();
    window.addEventListener('hashchange', resolve);
    return () => window.removeEventListener('hashchange', resolve);
  }, []);

  if (mode === 'boot') {
    return (
      <div className="grid min-h-screen place-items-center bg-[#03071D] text-white">
        <div className="flex flex-col items-center gap-3 px-6 text-center">
          <img src={withBasePath('/icon.svg')} alt="ARTIFEX Studio logo" className="h-20 w-20 rounded-2xl" />
          <p className="text-lg font-semibold tracking-[0.18em]">ARTIFEX <span className="bg-gradient-to-r from-cyan-400 to-fuchsia-500 bg-clip-text text-transparent">Studio</span></p>
          <p className="text-xs tracking-[0.12em] text-slate-300">Create. Preview. Organize. Own.</p>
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
