'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/shared/ui';
import type { InspectedElement } from '@/lib/preview/inspector';
import { buildElementEdit, summariseStyle, validateCssValue, type StylePatch } from '@/lib/preview/elementEdit';
import type { SourceElement } from '@/lib/preview/sourceMap';

export interface InspectorQuickEditProps {
  inspected: InspectedElement;
  element: SourceElement | null;
  source: string;
  mappingWarning?: string;
  onApply: (change: { from: number; to: number; insert: string }) => void;
  onClose: () => void;
}

const STYLE_FIELDS: Array<{
  key: keyof StylePatch;
  label: string;
  placeholder: string;
  fromComputed?: string;
}> = [
  { key: 'color', label: 'Text colour', placeholder: '#1f2937', fromComputed: 'color' },
  { key: 'backgroundColor', label: 'Background', placeholder: '#ffffff', fromComputed: 'backgroundColor' },
  { key: 'padding', label: 'Padding', placeholder: '16px', fromComputed: 'paddingTop' },
  { key: 'margin', label: 'Margin', placeholder: '0px', fromComputed: 'marginTop' },
  { key: 'borderRadius', label: 'Radius', placeholder: '12px', fromComputed: 'borderTopLeftRadius' },
  { key: 'fontSize', label: 'Font size', placeholder: '16px', fromComputed: 'fontSize' },
  { key: 'width', label: 'Width', placeholder: 'auto', fromComputed: 'width' },
  { key: 'height', label: 'Height', placeholder: 'auto', fromComputed: 'height' },
];

/**
 * Floating quick editor for the element picked in the preview.
 *
 * Edits are converted into a single source change and applied through the
 * editor, so undo/redo keeps working and unrelated markup is untouched.
 */
export function InspectorQuickEdit({
  inspected,
  element,
  source,
  mappingWarning,
  onApply,
  onClose,
}: InspectorQuickEditProps) {
  const [text, setText] = useState(inspected.text);
  const [styles, setStyles] = useState<Record<string, string>>(() =>
    STYLE_FIELDS.reduce<Record<string, string>>((acc, field) => {
      const computed = field.fromComputed ? inspected.styles[field.fromComputed] : '';
      acc[field.key] = computed ?? '';
      return acc;
    }, {})
  );
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const summary = useMemo(() => summariseStyle(inspected.styles), [inspected.styles]);

  const setField = (key: keyof StylePatch, value: string) => {
    setApplied(false);
    setStyles((prev) => ({ ...prev, [key]: value }));
  };

  const handleApply = () => {
    if (!element) {
      setError('This element could not be mapped back to the source, so it cannot be edited here.');
      return;
    }

    const patch: StylePatch = {};
    for (const field of STYLE_FIELDS) {
      const raw = styles[field.key] ?? '';
      const computed = field.fromComputed ? inspected.styles[field.fromComputed] ?? '' : '';
      // Only send values the creator actually changed.
      if (raw.trim() && raw.trim() !== computed.trim()) {
        const validated = validateCssValue(field.key, raw);
        if (!validated.ok) {
          setError(validated.error ?? `Invalid value for ${field.label}.`);
          return;
        }
        patch[field.key] = validated.value;
      }
    }

    const wantsText = text !== inspected.text;
    if (!Object.keys(patch).length && !wantsText) {
      setError('Nothing changed yet.');
      return;
    }

    const result = buildElementEdit(source, element, {
      styles: Object.keys(patch).length ? patch : undefined,
      text: wantsText ? text : undefined,
    });

    if (!result.ok) {
      setError(result.error ?? 'This edit could not be mapped safely.');
      return;
    }

    setError(result.warnings.length ? result.warnings.join(' ') : null);
    onApply({ from: result.from, to: result.to, insert: result.insert });
    setApplied(true);
  };

  return (
    <div
      role="dialog"
      aria-label="Quick element editor"
      className="absolute bottom-3 right-3 z-30 w-[min(340px,calc(100%-1.5rem))] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Selected element
          </p>
          <p className="truncate font-mono text-xs text-[var(--text-primary)]" title={element?.path}>
            {element ? element.path : `<${inspected.tag}>`}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">{summary}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Clear selection"
          className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {(mappingWarning || !element) && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-[var(--bg-surface)] p-2 text-[11px] text-[var(--status-warning)]">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{mappingWarning ?? 'No matching source element was found.'}</span>
        </p>
      )}

      <div className="mt-2 space-y-2">
        <label className="block">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">Text</span>
          <input
            value={text}
            onChange={(event) => {
              setApplied(false);
              setText(event.target.value);
            }}
            aria-label="Element text"
            className="mt-0.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 py-1 text-xs text-[var(--text-primary)]"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          {STYLE_FIELDS.map((field) => (
            <label key={field.key} className="block">
              <span className="text-[11px] text-[var(--text-secondary)]">{field.label}</span>
              <input
                value={styles[field.key] ?? ''}
                onChange={(event) => setField(field.key, event.target.value)}
                placeholder={field.placeholder}
                aria-label={field.label}
                className="mt-0.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)]"
              />
            </label>
          ))}
        </div>
      </div>

      {error && <p className="mt-2 text-[11px] text-[var(--status-warning)]">{error}</p>}
      {applied && !error && (
        <p className="mt-2 flex items-center gap-1 text-[11px] text-[var(--status-success)]">
          <Check className="h-3 w-3" /> Applied to the source — undo with Ctrl/Cmd+Z.
        </p>
      )}

      <div className="mt-3 flex items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onClose}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
        <Button size="sm" variant="primary" onClick={handleApply} disabled={!element}>
          Apply edit
        </Button>
      </div>
    </div>
  );
}
