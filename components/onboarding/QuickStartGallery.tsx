'use client';

import React, { useMemo, useState } from 'react';
import { FilePlus2, Search, Sparkles } from 'lucide-react';
import { Button, Input, ModalDialog } from '@/components/shared/ui';
import {
  QUICK_START_CATEGORIES,
  QUICK_START_TEMPLATES,
  type QuickStartCategory,
  type QuickStartTemplate,
} from '@/lib/utils/quickStartTemplates';

/**
 * First-launch quick-start gallery.
 *
 * Previews render in their own sandboxed iframe (scripts allowed, never
 * same-origin) so a template can be judged before it becomes an artifact.
 * Choosing one hands its source to the workspace, which creates a normal,
 * fully editable artifact — nothing special or locked about it.
 */
export function QuickStartGallery({
  open,
  onOpenChange,
  onSelectTemplate,
  onBlank,
  firstRun = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectTemplate: (template: QuickStartTemplate) => void;
  onBlank: () => void;
  firstRun?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<QuickStartCategory | 'all'>('all');

  const templates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return QUICK_START_TEMPLATES.filter((template) => {
      const matchesCategory = category === 'all' || template.category === category;
      const matchesQuery =
        !needle ||
        template.name.toLowerCase().includes(needle) ||
        template.description.toLowerCase().includes(needle);
      return matchesCategory && matchesQuery;
    });
  }, [query, category]);

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={firstRun ? 'Start with a template' : 'Quick start gallery'}
      description="Every template becomes a normal, editable artifact stored only in this browser."
      maxWidth="max-w-5xl"
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search templates…"
              aria-label="Search templates"
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by category">
            {(['all', ...QUICK_START_CATEGORIES] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setCategory(option)}
                aria-pressed={category === option}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  category === option
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {option === 'all' ? 'All' : option}
              </button>
            ))}
          </div>
        </div>

        {templates.length === 0 ? (
          <p className="py-10 text-center text-sm text-[var(--text-secondary)]">
            No template matches “{query}”. Try a different word or start blank.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map((template) => (
              <article
                key={template.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)]"
              >
                <div className="h-32 w-full overflow-hidden border-b border-[var(--border-subtle)] bg-white">
                  <iframe
                    title={`${template.name} preview`}
                    srcDoc={template.source}
                    sandbox="allow-scripts"
                    loading="lazy"
                    className="h-[320px] w-[640px] origin-top-left scale-[0.5] border-0"
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                </div>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">{template.name}</h3>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                      style={{ backgroundColor: `${template.accent}22`, color: template.accent }}
                    >
                      {template.category}
                    </span>
                  </div>
                  <p className="flex-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {template.description}
                  </p>
                  <Button size="sm" variant="primary" onClick={() => onSelectTemplate(template)}>
                    <Sparkles className="h-3.5 w-3.5" />
                    Start editing
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-[var(--text-secondary)]">
            Previews run in an isolated frame. Templates never leave this browser.
          </p>
          <Button variant="secondary" size="sm" onClick={onBlank}>
            <FilePlus2 className="h-3.5 w-3.5" />
            Start with a blank document
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
