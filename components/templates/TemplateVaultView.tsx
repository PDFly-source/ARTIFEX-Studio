'use client';

import React, { useMemo, useState } from 'react';
import { ArrowUpRight, FileCode2, Gift, Search, Sparkles, Star } from 'lucide-react';
import { Button, Input } from '@/components/shared/ui';
import { QUICK_START_TEMPLATES } from '@/lib/utils/quickStartTemplates';
import { GIFT_TEMPLATES } from '@/lib/gift/templates';
import type { QuickStartTemplate } from '@/lib/utils/quickStartTemplates';
import type { GiftTemplateId } from '@/types/gift';

type VaultKind = 'all' | 'artifact' | 'gift';

export function TemplateVaultView({
  onUseArtifact,
  onUseGift,
}: {
  onUseArtifact: (template: QuickStartTemplate) => void;
  onUseGift: (templateId: GiftTemplateId) => void;
}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<VaultKind>('all');
  const [category, setCategory] = useState('All categories');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('artifex-template-vault-favorites') || '[]'); }
    catch { return []; }
  });

  const categories = useMemo(() => {
    const values = new Set<string>();
    if (kind !== 'gift') QUICK_START_TEMPLATES.forEach((item) => values.add(item.category));
    if (kind !== 'artifact') GIFT_TEMPLATES.forEach((item) => values.add(item.category));
    return ['All categories', ...Array.from(values).sort()];
  }, [kind]);

  const artifactRows = useMemo(() => QUICK_START_TEMPLATES.filter((item) => {
    if (kind === 'gift') return false;
    if (category !== 'All categories' && item.category !== category) return false;
    if (favoritesOnly && !favorites.includes('artifact:' + item.id)) return false;
    const needle = query.trim().toLowerCase();
    return !needle || [item.name, item.description, item.category].join(' ').toLowerCase().includes(needle);
  }), [category, favorites, favoritesOnly, kind, query]);

  const giftRows = useMemo(() => GIFT_TEMPLATES.filter((item) => {
    if (kind === 'artifact') return false;
    if (category !== 'All categories' && item.category !== category) return false;
    if (favoritesOnly && !favorites.includes('gift:' + item.id)) return false;
    const needle = query.trim().toLowerCase();
    return !needle || [item.name, item.tagline, item.description, item.category, ...item.supports].join(' ').toLowerCase().includes(needle);
  }), [category, favorites, favoritesOnly, kind, query]);

  const toggleFavorite = (key: string) => {
    setFavorites((current) => {
      const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
      try { localStorage.setItem('artifex-template-vault-favorites', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const total = artifactRows.length + giftRows.length;
  return (
    <div className="artifex-template-vault space-y-6">
      <header className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[linear-gradient(125deg,color-mix(in_srgb,var(--accent-primary)_15%,var(--bg-surface)),var(--bg-surface)_55%)] p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[.18em] text-[var(--accent-primary)]"><Sparkles className="h-4 w-4" /> ARTIFEX Template Vault</div>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">Start with a great idea.</h1><p className="mt-1 max-w-xl text-sm text-[var(--text-secondary)]">Explore ready-to-personalize gifts and standalone HTML starters in one local-first library.</p></div>
          <div className="flex gap-2 text-xs text-[var(--text-secondary)]"><span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">{QUICK_START_TEMPLATES.length} HTML starters</span><span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">{GIFT_TEMPLATES.length} gift designs</span></div>
        </div>
      </header>

      <section className="artifex-panel space-y-3 rounded-2xl p-3 sm:p-4">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search templates, categories and capabilities..." className="pl-9" /></div>
        <div className="flex flex-wrap items-center gap-2">
          {([{id:'all',label:'All templates'},{id:'artifact',label:'HTML artifacts'},{id:'gift',label:'Gift experiences'}] as const).map((item) => <button key={item.id} type="button" onClick={() => {setKind(item.id);setCategory('All categories');}} className={`rounded-full border px-3 py-2 text-xs font-medium transition-colors ${kind===item.id?'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]':'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>{item.label}</button>)}
          <select aria-label="Filter templates by category" value={category} onChange={(event) => setCategory(event.target.value)} className="min-h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]">{categories.map((item) => <option key={item}>{item}</option>)}</select>
          <button type="button" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly((value) => !value)} className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs ${favoritesOnly?'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]':'border-[var(--border-subtle)] text-[var(--text-secondary)]'}`}><Star className={`h-3.5 w-3.5 ${favoritesOnly?'fill-current':''}`}/> Favorites</button>
          <span className="ml-auto text-xs tabular-nums text-[var(--text-secondary)]">{total} results</span>
        </div>
      </section>

      {(kind === 'all' || kind === 'artifact') && artifactRows.length > 0 && <section className="space-y-3"><div className="flex items-center gap-2"><FileCode2 className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="text-base font-semibold text-[var(--text-primary)]">HTML artifact starters</h2><span className="text-xs text-[var(--text-secondary)]">{artifactRows.length}</span></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{artifactRows.map((item) => {const key='artifact:'+item.id;const favorite=favorites.includes(key);return <article key={item.id} className="flex min-h-48 flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--accent-primary)]/50 hover:shadow-lg"><div><div className="flex items-start justify-between gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{backgroundColor:item.accent+'20',color:item.accent}}><FileCode2 className="h-5 w-5"/></span><button type="button" aria-label={favorite?'Remove from favorites': 'Add to favorites'} aria-pressed={favorite} onClick={() => toggleFavorite(key)} className="rounded-lg p-2 text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"><Star className={`h-4 w-4 ${favorite?'fill-current text-[var(--accent-primary)]':''}`}/></button></div><h3 className="mt-3 font-semibold text-[var(--text-primary)]">{item.name}</h3><p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{item.description}</p></div><div className="mt-4 flex items-center justify-between"><span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">{item.category}</span><Button size="sm" variant="secondary" onClick={() => onUseArtifact(item)}>Use template <ArrowUpRight className="h-3.5 w-3.5"/></Button></div></article>})}</div></section>}

      {(kind === 'all' || kind === 'gift') && giftRows.length > 0 && <section className="space-y-3"><div className="flex items-center gap-2"><Gift className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="text-base font-semibold text-[var(--text-primary)]">Gift experiences</h2><span className="text-xs text-[var(--text-secondary)]">{giftRows.length}</span></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{giftRows.map((item) => {const key='gift:'+item.id;const favorite=favorites.includes(key);return <article key={item.id} className="flex min-h-52 flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--accent-primary)]/50 hover:shadow-lg"><div><div className="flex items-start justify-between gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{backgroundColor:item.accent+'20',color:item.accent}}><Gift className="h-5 w-5"/></span><button type="button" aria-label={favorite?'Remove from favorites':'Add to favorites'} aria-pressed={favorite} onClick={() => toggleFavorite(key)} className="rounded-lg p-2 text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"><Star className={`h-4 w-4 ${favorite?'fill-current text-[var(--accent-primary)]':''}`}/></button></div><h3 className="mt-3 font-semibold text-[var(--text-primary)]">{item.name}</h3><p className="mt-1 text-xs italic text-[var(--text-secondary)]">{item.tagline}</p><p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">{item.description}</p></div><div className="mt-4 flex items-center justify-between gap-2"><span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">{item.category}</span><Button size="sm" variant="secondary" onClick={() => onUseGift(item.id)}>Create gift <ArrowUpRight className="h-3.5 w-3.5"/></Button></div></article>})}</div></section>}

      {total === 0 && <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center"><Search className="mx-auto h-6 w-6 text-[var(--text-secondary)]"/><h2 className="mt-3 font-semibold text-[var(--text-primary)]">No templates found</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">Try another search or clear the active filters.</p><Button className="mt-4" variant="outline" onClick={() => {setQuery('');setKind('all');setCategory('All categories');setFavoritesOnly(false);}}>Clear filters</Button></div>}
    </div>
  );
}
