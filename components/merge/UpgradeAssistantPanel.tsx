'use client';

import React, { useMemo, useState } from 'react';
import { Sparkles, WandSparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input, Textarea } from '@/components/shared/ui';
import { suggestRecipes } from '@/lib/evolution/recipes';
import { generateFeaturePatch } from '@/lib/evolution/generatePatch';

interface UpgradeAssistantPanelProps {
  source: string;
  onSnippetGenerated: (snippet: string, description: string) => void;
}

/** Offline recipes always work; Gemini is optional and receives source only on explicit generation. */
export function UpgradeAssistantPanel({ source, onSnippetGenerated }: UpgradeAssistantPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [generating, setGenerating] = useState(false);
  const suggestions = useMemo(() => suggestRecipes(source, 10), [source]);

  const generate = async () => {
    if (!prompt.trim()) { toast.error('Describe the feature you want to add.'); return; }
    if (!apiKey.trim()) { toast.error('Enter a Gemini API key, or choose an offline recipe below.'); return; }
    setGenerating(true);
    try {
      const result = await generateFeaturePatch({ prompt, source, apiKey });
      onSnippetGenerated(result.snippet, prompt.trim());
      toast.success('AI feature patch generated. Review the merge plan before applying.');
    } catch (error) {
      toast.error((error as Error).message || 'AI feature generation failed.');
    } finally { setGenerating(false); }
  };

  return (
    <section className="space-y-3 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--bg-main)] p-3">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
        <div>
          <h3 className="text-sm font-semibold">AI Artifact Upgrade</h3>
          <p className="text-[11px] text-[var(--text-secondary)]">Offline recipes + optional Gemini AI generation</p>
        </div>
      </div>
      <div className="space-y-2">
        <label className="block text-xs font-medium text-[var(--text-secondary)]">Describe the feature to add</label>
        <Textarea rows={2} value={prompt} onChange={(event) => setPrompt(event.target.value)}
          placeholder="Add a notification center with unread count, mark as read and local persistence…" />
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <Input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)}
            placeholder="Optional Gemini API key (kept only in this dialog)" autoComplete="off" />
          <Button size="sm" variant="primary" onClick={generate} disabled={generating || !apiKey.trim()}>
            <WandSparkles className="h-3.5 w-3.5" /> {generating ? 'Generating…' : 'Generate patch'}
          </Button>
        </div>
        <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">
          AI mode sends this artifact source and your request to Google Gemini only when you press Generate.
          ARTIFEX Studio does not save the key. Browser-side keys are visible to the browser session; use a restricted key.
          Generation only proposes code — it never applies changes automatically.
        </p>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">Offline feature suggestions</p>
          <span className="text-[10px] text-[var(--text-secondary)]">{suggestions.length} available</span>
        </div>
        {suggestions.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No additional built-in recipes match this artifact. Use optional AI generation or paste a snippet.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {suggestions.map((suggestion) => (
              <button key={suggestion.id} type="button"
                onClick={() => onSnippetGenerated(suggestion.snippet, suggestion.title)}
                className="rounded-lg border border-[var(--border-subtle)] p-2 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-hover)]">
                <span className="block text-xs font-semibold">{suggestion.title}</span>
                <span className="mt-0.5 block text-[10px] text-[var(--text-secondary)]">{suggestion.benefit}</span>
                <span className="mt-1 block text-[10px] text-[var(--text-secondary)]">Risk: {suggestion.risk} · {suggestion.complexity} complexity</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
