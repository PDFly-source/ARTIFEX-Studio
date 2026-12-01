'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Code2, ExternalLink, LoaderCircle } from 'lucide-react';
import { withBasePath } from '@/lib/basePath';
import { buildArtifactHtmlWithSplash, decodeLiveArtifactPayload } from '@/lib/artifacts/appPackaging';

type LivePayload = {
  title: string;
  description: string;
  source: string;
  splashScreen: { enabled: boolean; imageDataUrl: string | null; backgroundColor: string; durationMs: number } | null;
};

export function LiveArtifactPage() {
  const [payload, setPayload] = useState<LivePayload | null>(null);
  const [error, setError] = useState('');
  const [showSource, setShowSource] = useState(false);
  useEffect(() => {
    const read = async () => {
      try {
        const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const data = params.get('data');
        if (!data) throw new Error('This live artifact link has no embedded project data.');
        const decoded = await decodeLiveArtifactPayload(data, params.get('compression') || 'plain');
        setPayload({ ...decoded, splashScreen: decoded.splashScreen ?? null });
        document.title = decoded.title + ' — ARTIFEX Live';
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to open this artifact.'); }
    };
    void read();
  }, []);
  if (error) return <main className="min-h-screen bg-[#070A14] text-white grid place-items-center p-6"><section className="max-w-md rounded-2xl border border-white/10 bg-white/5 p-6"><AlertTriangle className="mb-3 h-7 w-7 text-amber-400"/><h1 className="text-xl font-semibold">Unable to open artifact</h1><p className="mt-2 text-sm text-white/65">{error}</p><a className="mt-5 inline-flex items-center gap-2 text-sm text-violet-300" href={withBasePath('/')}><ArrowLeft className="h-4 w-4"/>Open ARTIFEX Studio</a></section></main>;
  if (!payload) return <main className="min-h-screen bg-[#070A14] text-white grid place-items-center"><div className="flex items-center gap-3 text-sm text-white/65"><LoaderCircle className="h-5 w-5 animate-spin"/>Opening live artifact…</div></main>;
  const html = buildArtifactHtmlWithSplash({ title: payload.title, source: payload.source, splashScreen: payload.splashScreen });
  return <main className="min-h-screen bg-[#070A14] text-white flex flex-col">
    <header className="z-10 flex min-h-14 items-center justify-between gap-3 border-b border-white/10 bg-[#0B1020] px-3 sm:px-5">
      <div className="min-w-0"><div className="truncate text-sm font-semibold">{payload.title}</div><div className="text-[11px] text-white/45">Live artifact · ARTIFEX Studio</div></div>
      <div className="flex shrink-0 items-center gap-2"><button type="button" onClick={() => setShowSource((value) => !value)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-white/75 hover:bg-white/5"><Code2 className="h-4 w-4"/><span className="hidden sm:inline">{showSource ? 'Preview' : 'Source'}</span></button><a href={withBasePath('/')} className="inline-flex h-9 items-center gap-2 rounded-lg bg-violet-500 px-3 text-xs font-semibold text-white hover:bg-violet-400"><ExternalLink className="h-4 w-4"/><span className="hidden sm:inline">ARTIFEX</span></a></div>
    </header>
    {showSource ? <pre className="flex-1 overflow-auto whitespace-pre-wrap break-words p-4 text-xs text-emerald-200">{payload.source}</pre> : <iframe title={payload.title} srcDoc={html} sandbox="allow-scripts allow-forms allow-modals allow-downloads" referrerPolicy="no-referrer" className="min-h-0 flex-1 w-full bg-white" style={{height:'calc(100dvh - 56px)'}} />}
  </main>;
}
