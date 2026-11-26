'use client';

import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/shared/ui';
import type { Artifact } from '@/types';
import { detectFeatures, toggleFeature } from '@/lib/safety/features';
import { updateArtifact } from '@/lib/storage/workspaceService';

interface Props {
  artifact: Artifact;
  onUpdated?: (artifact: Artifact) => void;
}

/**
 * Feature toggles for features declared with data-artx-feature. Toggling only
 * flips an attribute; JavaScript side effects are never pretended away.
 */
export function FeatureToggles({ artifact, onUpdated }: Props) {
  const features = useMemo(() => detectFeatures(artifact.source), [artifact.source]);
  const [busy, setBusy] = useState<string | null>(null);

  if (!features.length) return null;

  const apply = async (featureId: string, enabled: boolean) => {
    const result = toggleFeature(artifact.source, featureId, enabled);
    if (!result.ok) {
      toast.error(result.reason || 'That feature cannot be toggled safely.');
      return;
    }
    setBusy(featureId);
    try {
      const { artifact: updated } = await updateArtifact(
        artifact.id,
        { source: result.source },
        { createVersionSnapshot: true, versionKind: 'auto' }
      );
      onUpdated?.(updated);
      toast.success(`Feature "${featureId}" ${enabled ? 'enabled' : 'disabled'}.`);
    } catch (error) {
      toast.error((error as Error).message || 'The toggle could not be saved.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
      <p className="text-xs font-semibold">Feature flags</p>
      <ul className="mt-2 space-y-2">
        {features.map((feature) => (
          <li key={feature.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="truncate font-medium">{feature.name}</p>
              <p className="text-[var(--text-secondary)]">{feature.description}</p>
              <p className="text-[10px] text-[var(--text-secondary)]">
                v{feature.versionAdded} · {feature.lifecycle === 'js-module' ? 'lifecycle hooks available' : 'CSS wrapper only'} ·{' '}
                {feature.htmlSelectors.join(', ')}
              </p>
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent-primary)]"
                checked={feature.enabled}
                disabled={busy === feature.id}
                onChange={(event) => apply(feature.id, event.target.checked)}
                aria-label={`Toggle ${feature.name}`}
              />
              <span>{feature.enabled ? 'On' : 'Off'}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[10px] text-[var(--text-secondary)]">
        Disabling hides the wrapper. Timers, audio and event listeners started by JavaScript are not reversed unless the
        feature exposes an ArtxFeatures lifecycle object.
      </p>
      <Button
        size="sm"
        variant="ghost"
        className="mt-2 h-7 px-2 text-xs"
        onClick={async () => {
          const defaults = features.filter((feature) => feature.enabled !== feature.defaultEnabled);
          if (!defaults.length) {
            toast.info('Every feature is already at its default state.');
            return;
          }
          let source = artifact.source;
          for (const feature of defaults) {
            const result = toggleFeature(source, feature.id, feature.defaultEnabled);
            if (result.ok) source = result.source;
          }
          try {
            const { artifact: updated } = await updateArtifact(
              artifact.id,
              { source },
              { createVersionSnapshot: true, versionKind: 'auto' }
            );
            onUpdated?.(updated);
            toast.success('Restored the default feature states.');
          } catch (error) {
            toast.error((error as Error).message || 'Could not restore defaults.');
          }
        }}
      >
        Restore defaults
      </Button>
    </div>
  );
}
