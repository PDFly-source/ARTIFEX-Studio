'use client';

import React, { useMemo, useState } from 'react';
import { Sparkles, WandSparkles, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Textarea } from '@/components/shared/ui';
import { suggestRecipes } from '@/lib/evolution/recipes';
import { getLocalUpgradeCatalog, matchLocalUpgrades } from '@/lib/evolution/localIntelligence';

interface UpgradeAssistantPanelProps {
  source: string;
  onSnippetGenerated: (snippet: string, description: string) => void;
}

/**
 * Fully offline upgrade assistant. It uses deterministic intent matching and
 * vetted local feature builders; all proposed snippets still pass through the
 * existing merge planner, safety guard, checkpoint and explicit apply flow.
 */
export function UpgradeAssistantPanel({ source, onSnippetGenerated }: UpgradeAssistantPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [matches, setMatches] = useState<ReturnType<typeof matchLocalUpgrades>>([]);
  const [searched, setSearched] = useState(false);
  const recipes = useMemo(() => suggestRecipes(source, 10), [source]);
  const localCatalog = useMemo(() => getLocalUpgradeCatalog(source), [source]);

  const findLocalFeature = () => {
    if (!prompt.trim()) {
      toast.error('Describe the feature you want to add.');
      return;
    }
    const found = matchLocalUpgrades(prompt, source, 5);
    setMatches(found);
    setSearched(true);
    if (!found.length) {
      toast.info('No exact offline match found. Try a supported feature such as notifications, notes, print, table sorting or copy link.');
    }
  };

  const choose = (snippet: string, title: string) => {
    onSnippetGenerated(snippet, title);
    toast.success('Offline feature patch prepared. Review the merge plan before applying.');
  };

  return (
    <section className="space-y-3 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--bg-main)] p-3">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
        <div>
          <h3 className="text-sm font-semibold">Local Intelligence Upgrade</h3>
          <p className="text-[11px] text-[var(--text-secondary)]">100% free · no API key · no network · no backend</p>
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-medium text-[var(--text-secondary)]">Describe the feature you want to add</label>
        <Textarea rows={2} value={prompt} onChange={(event) => { setPrompt(event.target.value); setSearched(false); }}
          placeholder="Example: Add a toast notification system with success and error messages…" />
        <Button size="sm" variant="primary" onClick={findLocalFeature} className="w-full">
          <WandSparkles className="h-3.5 w-3.5" /> Find offline feature patch
        </Button>
        {searched && matches.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold">Matched local capabilities</p>
            {matches.map((match) => (
              <div key={match.id} className="rounded-lg border border-[var(--border-subtle)] p-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold">{match.title}</span>
                  <span className="text-[10px] text-[var(--text-secondary)]">Match {Math.round(match.score * 10) / 10}</span>
                </div>
                <p className="mt-1 text-[10px] text-[var(--text-secondary)]">{match.benefit}</p>
                {match.conflicts.length > 0 && <p className="mt-1 text-[10px] text-amber-600">Review: {match.conflicts.join(' ')}</p>}
                <Button size="sm" variant="secondary" className="mt-2 w-full"
                  onClick={() => choose(match.snippet, match.title)}>
                  <Zap className="h-3 w-3" /> Prepare this patch
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">Context-aware offline recipes</p>
          <span className="text-[10px] text-[var(--text-secondary)]">{recipes.length} available</span>
        </div>
        {recipes.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No matching legacy recipes for this artifact.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {recipes.map((recipe) => (
              <button key={recipe.id} type="button"
                onClick={() => choose(recipe.snippet, recipe.title)}
                className="rounded-lg border border-[var(--border-subtle)] p-2 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-hover)]">
                <span className="block text-xs font-semibold">{recipe.title}</span>
                <span className="mt-0.5 block text-[10px] text-[var(--text-secondary)]">{recipe.benefit}</span>
                <span className="mt-1 block text-[10px] text-[var(--text-secondary)]">Risk: {recipe.risk} · {recipe.complexity} complexity</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">Local feature library</p>
          <span className="text-[10px] text-[var(--text-secondary)]">{localCatalog.length} feature patches</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {localCatalog.map((feature) => (
            <button key={feature.id} type="button"
              onClick={() => choose(feature.snippet, feature.title)}
              className="rounded-lg border border-[var(--border-subtle)] p-2 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-hover)]">
              <span className="block text-xs font-semibold">{feature.title}</span>
              <span className="mt-0.5 block text-[10px] text-[var(--text-secondary)]">{feature.benefit}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">
        Local Intelligence does not generate arbitrary code like a large language model. It understands supported requests through offline intent matching and builds known feature patches locally. Unknown requests are not guessed. Every patch remains a proposal and must pass the existing merge preview, safety checks and your approval before the artifact changes.
      </p>
    </section>
  );
}
