'use client';

import React, { useMemo, useState } from 'react';
import { Sparkles, WandSparkles, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Textarea } from '@/components/shared/ui';
import { suggestRecipes } from '@/lib/evolution/recipes';
import { getLocalUpgradeCatalog, matchLocalUpgrades } from '@/lib/evolution/localIntelligence';
import { analyzeArtifactSource } from '@/lib/evolution/analyzeArtifact';
import { inspectUpgradePatch } from '@/lib/evolution/patchPreflight';
import { mapFunctionUpgrades } from '@/lib/evolution/functionMap';

interface UpgradeAssistantPanelProps {
  source: string;
  snippet: string;
  onSnippetGenerated: (snippet: string, description: string, targetFunctionName?: string) => void;
}

/**
 * Fully offline upgrade assistant. It uses deterministic intent matching and
 * vetted local feature builders; all proposed snippets still pass through the
 * existing merge planner, safety guard, checkpoint and explicit apply flow.
 */
export function UpgradeAssistantPanel({ source, snippet, onSnippetGenerated }: UpgradeAssistantPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [matches, setMatches] = useState<ReturnType<typeof matchLocalUpgrades>>([]);
  const [searched, setSearched] = useState(false);
  const recipes = useMemo(() => suggestRecipes(source, 10), [source]);
  const localCatalog = useMemo(() => getLocalUpgradeCatalog(source), [source]);
  const analysis = useMemo(() => analyzeArtifactSource(source), [source]);
  const functionMap = useMemo(() => mapFunctionUpgrades(source, snippet), [source, snippet]);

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
            {matches.map((match) => {
              const preflight = inspectUpgradePatch(source, match.snippet);
              const statusClass = preflight.level === 'blocked' ? 'text-red-500' : preflight.level === 'review' ? 'text-amber-600' : 'text-emerald-600';
              return (
                <div key={match.id} className="rounded-lg border border-[var(--border-subtle)] p-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold">{match.title}</span>
                    <span className="text-[10px] text-[var(--text-secondary)]">Match {Math.round(match.score * 10) / 10}</span>
                  </div>
                  <p className="mt-1 text-[10px] text-[var(--text-secondary)]">{match.benefit}</p>
                  <p className={`mt-1 text-[10px] font-semibold ${statusClass}`}>Patch preflight: {preflight.level === 'blocked' ? 'Blocked' : preflight.level === 'review' ? 'Review required' : 'No static blockers'} · {preflight.estimatedBytes} bytes · {preflight.scriptCount} scripts</p>
                  {preflight.findings.filter((finding) => finding.level !== 'info' || finding.id === 'manual-review').map((finding) => (
                    <p key={finding.id} className={`mt-1 text-[10px] ${finding.level === 'error' ? 'text-red-500' : finding.level === 'warning' ? 'text-amber-600' : 'text-[var(--text-secondary)]'}`}>{finding.title}: {finding.detail}</p>
                  ))}
                  {match.conflicts.length > 0 && <p className="mt-1 text-[10px] text-amber-600">Feature notes: {match.conflicts.join(' ')}</p>}
                  <Button size="sm" variant="secondary" className="mt-2 w-full" disabled={preflight.level === 'blocked'}
                    onClick={() => choose(match.snippet, match.title)}>
                    <Zap className="h-3 w-3" /> {preflight.level === 'blocked' ? 'Blocked by preflight' : 'Prepare this patch'}
                  </Button>
                </div>
              );
            })}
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


      <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">Existing JavaScript function map</p>
          <span className="text-[10px] text-[var(--text-secondary)]">{functionMap.functions.length} functions found</span>
        </div>
        {functionMap.functions.length === 0 ? (
          <p className="text-[10px] text-[var(--text-secondary)]">No supported named function or arrow-function declarations were detected.</p>
        ) : (
          <div className="max-h-36 space-y-1 overflow-auto">
            {functionMap.functions.slice(0, 30).map((item) => (
              <div key={item.name + '-' + item.start} className="flex items-center justify-between gap-2 rounded bg-[var(--bg-hover)] px-2 py-1">
                <span className="truncate font-mono text-[10px]">{item.name}</span>
                <span className="shrink-0 text-[10px] text-[var(--text-secondary)]">L{item.startLine}–{item.endLine} · {item.kind}</span>
              </div>
            ))}
          </div>
        )}
        {functionMap.duplicateExisting.length > 0 && (
          <p className="text-[10px] text-amber-600">Ambiguous duplicate names: {functionMap.duplicateExisting.join(', ')}</p>
        )}
        {functionMap.candidates.length > 0 && (
          <div className="space-y-1">
            <p className="text-[10px] font-semibold text-amber-600">Potential targeted upgrades found in your request</p>
            {functionMap.candidates.map((candidate) => (
              <div key={candidate.name} className="rounded border border-[var(--status-warning)]/30 p-2">
                <p className="font-mono text-[10px]">{candidate.name}</p>
                <p className="text-[10px] text-[var(--text-secondary)]">Existing L{candidate.existing.startLine}–{candidate.existing.endLine} · proposed L{candidate.incoming.startLine}–{candidate.incoming.endLine}</p>
                <p className="text-[10px] text-[var(--text-secondary)]">Targeted replacement preview. The rest of the artifact source is preserved.</p>
                <Button size="sm" variant="secondary" className="mt-2 w-full"
                  onClick={() => onSnippetGenerated(snippet.slice(candidate.incoming.start, candidate.incoming.end), 'Targeted function replacement: ' + candidate.name, candidate.name)}>
                  Prepare targeted replacement
                </Button>
              </div>
            ))}
          </div>
        )}
        {functionMap.notes.slice(0, 2).map((note) => <p key={note} className="text-[10px] text-[var(--text-secondary)]">{note}</p>)}
      </div>

      <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">Artifact source analysis</p>
          <span className="text-[10px] text-[var(--text-secondary)]">Local · read-only</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['Lines', analysis.stats.lines],
            ['Scripts', analysis.stats.scripts],
            ['External refs', analysis.stats.externalDependencies],
            ['Duplicate IDs', analysis.stats.duplicateIdCount],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md bg-[var(--bg-hover)] p-2">
              <span className="block text-sm font-semibold">{value}</span>
              <span className="text-[10px] text-[var(--text-secondary)]">{label}</span>
            </div>
          ))}
        </div>
        {analysis.detectedCapabilities.length > 0 && (
          <div>
            <p className="mb-1 text-[10px] font-semibold">Detected existing capabilities</p>
            <div className="flex flex-wrap gap-1">
              {analysis.detectedCapabilities.map((name) => (
                <span key={name} className="rounded-full border border-[var(--border-subtle)] px-2 py-1 text-[10px]">{name}</span>
              ))}
            </div>
          </div>
        )}
        {analysis.findings.map((finding) => (
          <div key={finding.id} className="flex gap-2 text-[10px]">
            <span className={finding.level === 'error' ? 'text-red-500' : finding.level === 'warning' ? 'text-amber-600' : 'text-[var(--text-secondary)]'}>
              {finding.level === 'error' ? '●' : finding.level === 'warning' ? '▲' : 'ⓘ'}
            </span>
            <div>
              <p className="font-semibold">{finding.title}{typeof finding.count === 'number' ? ' (' + finding.count + ')' : ''}</p>
              <p className="text-[var(--text-secondary)]">{finding.detail}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">Local feature library</p>
          <span className="text-[10px] text-[var(--text-secondary)]">{localCatalog.length} feature patches</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {localCatalog.map((feature) => {
            const preflight = inspectUpgradePatch(source, feature.snippet);
            const statusClass = preflight.level === 'blocked' ? 'text-red-500' : preflight.level === 'review' ? 'text-amber-600' : 'text-emerald-600';
            return (
              <button key={feature.id} type="button" disabled={preflight.level === 'blocked'}
                onClick={() => choose(feature.snippet, feature.title)}
                className="rounded-lg border border-[var(--border-subtle)] p-2 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50">
                <span className="block text-xs font-semibold">{feature.title}</span>
                <span className="mt-0.5 block text-[10px] text-[var(--text-secondary)]">{feature.benefit}</span>
                <span className={`mt-1 block text-[10px] font-semibold ${statusClass}`}>Preflight: {preflight.level === 'blocked' ? 'Blocked' : preflight.level === 'review' ? 'Review required' : 'No static blockers'}</span>
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">
        Local Intelligence does not generate arbitrary code like a large language model. It understands supported requests through offline intent matching and builds known feature patches locally. Synonym matching and a read-only source analyzer help identify existing capabilities and common integration risks. Unknown requests are not guessed. A patch preflight now blocks empty/duplicate-ID or dangerous-code patches and flags global styles, inline handlers and missing target markers for review. This remains a static check, not a runtime sandbox. Every patch remains a proposal and must pass the existing merge preview, safety checks and your approval before the artifact changes.
      </p>
    </section>
  );
}
