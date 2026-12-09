'use client';

import { useEffect, useState } from 'react';
import { Cloud, CloudOff, RefreshCw, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/shared/ui';
import { connectPlatformDevice, getPlatformDevice, verifyPlatformDevice } from '@/lib/platform/client';

type Status = 'checking' | 'not-connected' | 'connected' | 'offline' | 'connecting';

export function PlatformDeviceCard() {
  const [status, setStatus] = useState<Status>('checking');
  const [deviceId, setDeviceId] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const credential = await getPlatformDevice();
        if (!active) return;
        if (!credential) { setStatus('not-connected'); return; }
        setDeviceId(credential.deviceId);
        setStatus(await verifyPlatformDevice(credential) ? 'connected' : 'offline');
      } catch {
        if (active) setStatus('offline');
      }
    })();
    return () => { active = false; };
  }, []);

  const connect = async () => {
    setStatus('connecting');
    try {
      const credential = await connectPlatformDevice();
      setDeviceId(credential.deviceId);
      setStatus('connected');
      toast.success('This device is connected to ARTIFEX Platform.');
    } catch (error) {
      setStatus('not-connected');
      toast.error(error instanceof Error ? error.message : 'Could not connect this device.');
    }
  };

  const connected = status === 'connected';
  const label = status === 'checking' ? 'Checking' : status === 'connecting' ? 'Connecting' : connected ? 'Connected' : status === 'offline' ? 'Unavailable' : 'Not connected';

  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]">
          {connected ? <Cloud className="h-5 w-5" /> : <CloudOff className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">ARTIFEX Platform — This Device</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">No login, email, password or account. A private device credential identifies this browser only.</p>
        </div>
        <span className="rounded-full border border-[var(--border-subtle)] px-2 py-1 text-[10px] text-[var(--text-secondary)]">{label}</span>
      </div>
      {deviceId && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
          <div className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">Device ID</div>
          <div className="mt-1 break-all font-mono text-xs text-[var(--text-primary)]">{deviceId}</div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="primary" disabled={status === 'checking' || status === 'connecting'} onClick={connect}>
          {connected ? <RefreshCw className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          {connected ? 'Verify Device' : status === 'connecting' ? 'Connecting…' : 'Connect This Device'}
        </Button>
        <span className="text-[11px] text-[var(--text-secondary)]">Cloud project sync and publishing are not enabled yet.</span>
      </div>
      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
        The device token is stored in this browser&apos;s IndexedDB and is never displayed again. Clearing browser data or losing this device removes access to its platform identity. Recovery and cross-device transfer are not available yet. Your existing local projects remain separate and unchanged.
      </p>
    </section>
  );
}
