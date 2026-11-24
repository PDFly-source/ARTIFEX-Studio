'use client';

import React, { useState } from 'react';
import { BadgeCheck, KeyRound, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input } from '@/components/shared/ui';
import {
  LICENSE_DISCLOSURE,
  clearLicense,
  licenseEditionLabel,
  loadLicense,
  saveLicense,
  type LicenseState,
} from '@/lib/gift/license';

/**
 * Local license management. No payment is processed here and none is verified:
 * the copy is deliberately blunt so nobody mistakes a local code for a receipt.
 */
export function LicenseCard() {
  const [state, setState] = useState<LicenseState | null>(() =>
    typeof window === 'undefined' ? null : loadLicense()
  );
  const [code, setCode] = useState('');

  const activate = () => {
    const saved = saveLicense(code);
    if (!saved) {
      toast.error('That code did not verify. Check it and try again.');
      return;
    }
    setState(saved);
    setCode('');
    toast.success(`${licenseEditionLabel(saved.edition)} activated on this device.`);
  };

  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">License (local)</h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Manual unlock codes for possible future paid editions. Stored on this device only.
          </p>
        </div>
        {state ? (
          <span className="flex items-center gap-1 rounded-full bg-[var(--bg-main)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)]">
            <BadgeCheck className="h-3.5 w-3.5" />
            {licenseEditionLabel(state.edition)}
          </span>
        ) : (
          <span className="rounded-full bg-[var(--bg-main)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
            Free tier
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="ARTIFEX-CREATOR-XXXXXXXX-XXXXXXX"
          aria-label="License code"
          className="font-mono text-xs"
          maxLength={48}
        />
        <Button size="sm" variant="primary" onClick={activate} disabled={!code.trim()}>
          <KeyRound className="h-3.5 w-3.5" />
          Activate
        </Button>
        {state ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              clearLicense();
              setState(null);
              toast.success('License removed from this device.');
            }}
          >
            Remove
          </Button>
        ) : null}
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-lg bg-[var(--bg-main)] p-2.5">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
        <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">{LICENSE_DISCLOSURE}</p>
      </div>
    </section>
  );
}
