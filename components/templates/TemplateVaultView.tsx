'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  ArrowUpRight, Check, Code2, Eye, FileCode2, Gift, Heart, LayoutGrid,
  Monitor, Search, Smartphone, Sparkles, Star, Tablet, X, BookmarkPlus, ClipboardCheck
} from 'lucide-react';
import { Button, Input } from '@/components/shared/ui';
import { QUICK_START_TEMPLATES } from '@/lib/utils/quickStartTemplates';
import { GIFT_TEMPLATES } from '@/lib/gift/templates';
import { createEmptyGiftProject } from '@/lib/gift/giftService';
import { renderGiftPreviewDocument } from '@/lib/gift/render';
import { GiftPreviewFrame } from '@/components/gift/GiftPreviewFrame';
import { buildSandboxedSrcDoc, getSandboxAttribute } from '@/lib/preview/sandbox';
import type { QuickStartTemplate } from '@/lib/utils/quickStartTemplates';
import type { GiftProject, GiftTemplateId } from '@/types/gift';

type VaultKind = 'all' | 'artifact' | 'gift';
type PreviewItem = { kind: 'artifact'; id: string; name: string; description: string; category: string; accent: string; source: string } | { kind: 'gift'; id: GiftTemplateId; name: string; description: string; category: string; accent: string; tagline: string; supports: string[]; project: GiftProject };
type Device = 'mobile' | 'tablet' | 'desktop';
type QualityCheck = { label: string; status: 'pass' | 'warning' | 'info'; detail: string };
type Inspection = { item: PreviewItem; checks: QualityCheck[]; score: number };

const FAVORITES_KEY = 'artifex-template-vault-favorites';
const FAVORITES_EVENT = 'artifex-template-vault-favorites-change';
const PRESETS_KEY = 'artifex-template-vault-presets-v1';
const PRESETS_EVENT = 'artifex-template-vault-presets-change';
type CustomPreset = { id: string; name: string; accent: string; font: 'system' | 'serif' | 'rounded'; spacing: 'compact' | 'balanced' | 'airy' };
const WIDTHS: Record<Device, number> = { mobile: 390, tablet: 768, desktop: 1280 };

function readFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch { return []; }
}

function subscribeFavorites(onChange: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', onChange);
  window.addEventListener(FAVORITES_EVENT, onChange);
  window.addEventListener(PRESETS_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(FAVORITES_EVENT, onChange);
    window.removeEventListener(PRESETS_EVENT, onChange);
  };
}

function getFavoritesSnapshot() {
  try { return typeof window === 'undefined' ? '[]' : window.localStorage.getItem(FAVORITES_KEY) || '[]'; }
  catch { return '[]'; }
}

function getPresetsSnapshot() {
  try { return typeof window === 'undefined' ? '[]' : window.localStorage.getItem(PRESETS_KEY) || '[]'; }
  catch { return '[]'; }
}

function parsePresets(snapshot: string): CustomPreset[] {
  try {
    const value: unknown = JSON.parse(snapshot);
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is CustomPreset => Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.accent) && ['system','serif','rounded'].includes(item.font) && ['compact','balanced','airy'].includes(item.spacing)));
  } catch { return []; }
}

function inspectTemplateSource(source: string, kind: PreviewItem['kind']): QualityCheck[] {
  const checks: QualityCheck[] = [];
  const add = (label: string, ok: boolean, detail: string, warning = false) => checks.push({ label, status: ok ? 'pass' : warning ? 'warning' : 'info', detail });
  const hasTitle = /<title[^>]*>\s*[^<]+/i.test(source);
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(source);
  const hasLanguage = /<html[^>]+lang=["'][^"']+["']/i.test(source);
  add('Document title', hasTitle, hasTitle ? 'A page title is present.' : 'Add a descriptive page title.', true);
  add('Responsive viewport', hasViewport, hasViewport ? 'Viewport metadata is present.' : 'Add a viewport meta tag for phone layouts.', true);
  add('Document language', hasLanguage, hasLanguage ? 'The document declares its language.' : 'Declare a language on the html element.', true);
  const images = [...source.matchAll(/<img\b([^>]*)>/gi)];
  const missingAlt = images.filter((match) => !/\balt\s*=/.test(match[1])).length;
  add('Image alternatives', missingAlt === 0, images.length ? `${images.length - missingAlt}/${images.length} image elements include alt attributes.` : 'No img elements found.', missingAlt > 0);
  const buttons = [...source.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)];
  const unnamedButtons = buttons.filter((match) => !/\baria-label\s*=/.test(match[1]) && !match[2].replace(/<[^>]*>/g, '').trim()).length;
  add('Button labels', unnamedButtons === 0, buttons.length ? `${buttons.length - unnamedButtons}/${buttons.length} buttons have visible or accessible names.` : 'No button elements found.', unnamedButtons > 0);
  const ids = new Set([...source.matchAll(/\bid=["']([^"']+)["']/gi)].map((match) => match[1]));
  const fragments = [...source.matchAll(/<a\b[^>]*href=["']#([^"']+)["']/gi)].map((match) => match[1]);
  const brokenFragments = fragments.filter((id) => !ids.has(id));
  add('Internal links', brokenFragments.length === 0, fragments.length ? (brokenFragments.length ? `${brokenFragments.length} fragment link(s) point to missing IDs.` : `${fragments.length} internal fragment link(s) have matching targets.`) : 'No in-page fragment links found.', brokenFragments.length > 0);
  const externalRefs = [...source.matchAll(/(?:src|href)=["'](?:https?:)?\/\/[^"']+["']/gi)].length;
  add('External dependencies', externalRefs === 0, externalRefs ? `${externalRefs} external URL reference(s) found; verify availability and sandbox restrictions.` : 'No external URL references detected.', externalRefs > 0);
  const mediaQueries = (source.match(/@media\b/gi) || []).length;
  add('Responsive CSS', mediaQueries > 0 || hasViewport, mediaQueries ? `${mediaQueries} media query rule(s) detected.` : 'Test layout at phone, tablet and desktop widths.', !mediaQueries);
  const inlineHandlers = [...source.matchAll(/\son[a-z]+\s*=/gi)].length;
  add('Inline event handlers', inlineHandlers === 0 || kind === 'gift', inlineHandlers ? `${inlineHandlers} inline event handler attribute(s) detected; review before publishing.` : 'No inline event-handler attributes detected.', inlineHandlers > 0 && kind !== 'gift');
  if (kind === 'gift') add('Gift runtime', /<script[\s\S]*?<\/script>/i.test(source), 'Generated by the existing local Gift Studio renderer. Test interactive steps in preview.');
  return checks;
}
function TemplateArtwork({ item, compact = false }: { item: PreviewItem; compact?: boolean }) {
  const isGift = item.kind === 'gift';
  return (
    <div className={`relative flex h-full min-h-[156px] items-center justify-center overflow-hidden p-4 ${compact ? 'min-h-[132px]' : ''}`} style={{ background: `radial-gradient(circle at 78% 16%, ${item.accent}55, transparent 38%), linear-gradient(145deg, #101426, #20243a 62%, #111827)` }}>
      <div className="absolute inset-0 opacity-[.12]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.2) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.2) 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
      <div className={`relative w-full max-w-[310px] overflow-hidden rounded-xl border border-white/15 bg-white/95 p-3 text-slate-800 shadow-2xl ${isGift ? 'max-w-[250px] rounded-2xl text-center' : ''}`}>
        {isGift ? (
          <>
            <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-full text-lg" style={{ backgroundColor: item.accent + '20', color: item.accent }}>✦</div>
            <div className="text-[8px] font-bold uppercase tracking-[.2em]" style={{ color: item.accent }}>{item.category} · A LITTLE SURPRISE</div>
            <div className="mt-1 text-sm font-bold leading-tight">{item.name}</div>
            <div className="mx-auto mt-2 h-px w-10" style={{ backgroundColor: item.accent }} />
            <div className="mt-2 text-[9px] leading-relaxed text-slate-500">{item.tagline}</div>
            <div className="mx-auto mt-3 inline-flex rounded-full px-3 py-1 text-[8px] font-semibold text-white" style={{ backgroundColor: item.accent }}>Open your gift</div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-200 pb-2"><span className="text-[8px] font-bold tracking-wide text-slate-700">ARTIFEX / {item.category.toUpperCase()}</span><span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.accent }} /></div>
            <div className="mt-3 text-sm font-bold leading-tight text-slate-800">{item.name}</div>
            <div className="mt-1 text-[8px] text-slate-500">{item.description}</div>
            <div className="mt-3 grid grid-cols-3 gap-1.5">{[0,1,2].map((n) => <div key={n} className="rounded-md border border-slate-200 bg-slate-50 p-2"><div className="h-1 w-5 rounded bg-slate-300"/><div className="mt-2 h-3 w-8 rounded" style={{ backgroundColor: item.accent + '55' }}/></div>)}</div>
            <div className="mt-2 h-7 rounded-md" style={{ background: `linear-gradient(90deg, ${item.accent}22, ${item.accent}66)` }} />
          </>
        )}
      </div>
      <span className="absolute bottom-2 right-2 rounded-full border border-white/15 bg-black/30 px-2 py-1 text-[9px] font-medium text-white/80">{isGift ? 'GIFT EXPERIENCE' : 'HTML TEMPLATE'}</span>
    </div>
  );
}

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
  const favoritesSnapshot = useSyncExternalStore(subscribeFavorites, getFavoritesSnapshot, () => '[]');
  const favorites = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(favoritesSnapshot);
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
    } catch { return []; }
  }, [favoritesSnapshot]);
  const [sortBy, setSortBy] = useState<'featured' | 'name'>('featured');
  const [preview, setPreview] = useState<PreviewItem | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [device, setDevice] = useState<Device>('mobile');
  const [landscape, setLandscape] = useState(false);
  const [customAccent, setCustomAccent] = useState('#e879a8');
  const [customFont, setCustomFont] = useState<'system' | 'serif' | 'rounded'>('system');
  const [customSpacing, setCustomSpacing] = useState<'compact' | 'balanced' | 'airy'>('balanced');
  const [sampleRecipient, setSampleRecipient] = useState('Alex');
  const [sampleTitle, setSampleTitle] = useState('A little surprise');
  const [presetName, setPresetName] = useState('My style');
  const presetsSnapshot = useSyncExternalStore(subscribeFavorites, getPresetsSnapshot, () => '[]');
  const presets = useMemo(() => parsePresets(presetsSnapshot), [presetsSnapshot]);

  const categories = useMemo(() => {
    const values = new Set<string>();
    if (kind !== 'gift') QUICK_START_TEMPLATES.forEach((item) => values.add(item.category));
    if (kind !== 'artifact') GIFT_TEMPLATES.forEach((item) => values.add(item.category));
    return ['All categories', ...Array.from(values).sort()];
  }, [kind]);

  const artifactRows = useMemo(() => QUICK_START_TEMPLATES.filter((item) => {
    if (kind === 'gift' || (category !== 'All categories' && item.category !== category)) return false;
    if (favoritesOnly && !favorites.includes('artifact:' + item.id)) return false;
    const needle = query.trim().toLowerCase();
    return !needle || [item.name, item.description, item.category].join(' ').toLowerCase().includes(needle);
  }), [category, favorites, favoritesOnly, kind, query]);

  const giftRows = useMemo(() => GIFT_TEMPLATES.filter((item) => {
    if (kind === 'artifact' || (category !== 'All categories' && item.category !== category)) return false;
    if (favoritesOnly && !favorites.includes('gift:' + item.id)) return false;
    const needle = query.trim().toLowerCase();
    return !needle || [item.name, item.tagline, item.description, item.category, ...item.supports].join(' ').toLowerCase().includes(needle);
  }), [category, favorites, favoritesOnly, kind, query]);

  const toggleFavorite = (key: string) => {
    const current = readFavorites();
    const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(FAVORITES_EVENT));
    } catch {}
  };

  const inspectTemplate = (item: PreviewItem) => {
    const source = item.kind === 'artifact' ? item.source : renderGiftPreviewDocument(item.project);
    const checks = inspectTemplateSource(source, item.kind);
    const score = Math.round((checks.filter((check) => check.status === 'pass').length / Math.max(checks.length, 1)) * 100);
    setInspection({ item, checks, score });
  };
  const savePreset = () => {
    const name = presetName.trim().slice(0, 32);
    if (!name) return;
    const next: CustomPreset[] = [...presets.filter((preset) => preset.name.toLowerCase() !== name.toLowerCase()), { id: `preset-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, accent: safeAccent, font: customFont, spacing: customSpacing }].slice(-20);
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify(next)); window.dispatchEvent(new Event(PRESETS_EVENT)); } catch {}
  };

  const applyPreset = (id: string) => {
    const preset = presets.find((item) => item.id === id);
    if (!preset) return;
    setCustomAccent(preset.accent); setCustomFont(preset.font); setCustomSpacing(preset.spacing);
  };

  const deletePreset = (id: string) => {
    const next = presets.filter((item) => item.id !== id);
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify(next)); window.dispatchEvent(new Event(PRESETS_EVENT)); } catch {}
  };

  const total = artifactRows.length + giftRows.length;
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(customAccent) ? customAccent : '#e879a8';
  const previewCss = `:root{--g-primary:${safeAccent};--g-accent:${safeAccent};--accent-primary:${safeAccent}}body{font-family:${customFont === 'serif' ? 'Georgia,serif' : customFont === 'rounded' ? 'ui-rounded,system-ui,sans-serif' : 'system-ui,sans-serif'} !important}.g-stage-inner{padding:${customSpacing === 'compact' ? '12px' : customSpacing === 'airy' ? '36px' : '24px'} !important}`;
  const previewProject = preview?.kind === 'gift' ? {
    ...preview.project,
    title: sampleTitle.trim() || preview.project.title,
    customTitle: sampleTitle.trim() || preview.project.customTitle,
    recipientName: sampleRecipient.trim() || preview.project.recipientName,
    themeId: 'custom' as const,
    customTheme: { background: '#fff8fb', surface: '#ffffff', primary: safeAccent, secondary: '#f3d7e4', text: '#282333' },
  } : null;
  const previewSrc = preview?.kind === 'artifact'
    ? buildSandboxedSrcDoc({ source: `${preview.source}<style>${previewCss}</style>`, scriptMode: 'safe-static', blockExternalResources: true, nonceToken: `vault_${preview.id}` })
    : '';
  const previewWidth = landscape && device === 'mobile' ? 844 : landscape && device === 'tablet' ? 1024 : WIDTHS[device];
  const previewHeight = landscape && device === 'mobile' ? 390 : landscape && device === 'tablet' ? 768 : device === 'mobile' ? 780 : device === 'tablet' ? 900 : 820;

  return (
    <div className="artifex-template-vault space-y-6">
      <header className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[linear-gradient(125deg,color-mix(in_srgb,var(--accent-primary)_17%,var(--bg-surface)),var(--bg-surface)_58%)] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full bg-[var(--accent-primary)]/10 blur-3xl" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[var(--accent-primary)]"><Sparkles className="h-4 w-4" /> ARTIFEX / TEMPLATE VAULT <span className="rounded-full border border-[var(--accent-primary)]/25 px-2 py-1 text-[9px] tracking-wider">CREATIVE LIBRARY</span></div>
          <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl"><h1 className="text-3xl font-bold tracking-[-.055em] text-[var(--text-primary)] sm:text-4xl">Find a starting point.<br/><span className="text-[var(--accent-primary)]">Make it yours.</span></h1><p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">A curated workspace for interactive HTML creations and thoughtful gift experiences. Preview first, then build locally.</p></div>
            <div className="grid grid-cols-2 gap-2 sm:min-w-[250px]"><div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-3"><div className="text-xl font-bold tabular-nums text-[var(--text-primary)]">{QUICK_START_TEMPLATES.length}</div><div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">HTML starters</div></div><div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-3"><div className="text-xl font-bold tabular-nums text-[var(--text-primary)]">{GIFT_TEMPLATES.length}</div><div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Gift designs</div></div></div>
          </div>
        </div>
      </header>

      <section className="artifex-panel space-y-3 rounded-2xl p-3 sm:p-4" aria-label="Template discovery controls">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search names, categories and features…" className="pl-9" /></div>
          <select aria-label="Sort templates" value={sortBy} onChange={(event) => setSortBy(event.target.value as 'featured' | 'name')} className="min-h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]"><option value="featured">Featured order</option><option value="name">Name: A to Z</option></select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([{id:'all',label:'All templates'},{id:'artifact',label:'HTML artifacts'},{id:'gift',label:'Gift experiences'}] as const).map((item) => <button key={item.id} type="button" onClick={() => {setKind(item.id);setCategory('All categories');}} aria-pressed={kind===item.id} className={`min-h-10 rounded-full border px-3.5 text-xs font-semibold transition-colors ${kind===item.id?'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]':'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>{item.label}</button>)}
          <select aria-label="Filter templates by category" value={category} onChange={(event) => setCategory(event.target.value)} className="min-h-10 max-w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 text-xs text-[var(--text-primary)]">{categories.map((item) => <option key={item}>{item}</option>)}</select>
          <button type="button" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly((value) => !value)} className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs ${favoritesOnly?'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]':'border-[var(--border-subtle)] text-[var(--text-secondary)]'}`}><Star className={`h-3.5 w-3.5 ${favoritesOnly?'fill-current':''}`}/> Favorites</button>
          <span className="ml-auto self-center text-xs tabular-nums text-[var(--text-secondary)]">{total} templates</span>
        </div>
      </section>

      {(kind === 'all' || kind === 'artifact') && artifactRows.length > 0 && (
        <section className="space-y-3" aria-label="HTML artifact templates">
          <div className="flex items-end justify-between gap-3"><div><div className="flex items-center gap-2"><Code2 className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="text-base font-bold text-[var(--text-primary)]">HTML artifact starters</h2></div><p className="mt-1 text-xs text-[var(--text-secondary)]">Standalone source · sandboxed live preview · ready for the editor</p></div><span className="text-xs text-[var(--text-secondary)]">{artifactRows.length} designs</span></div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{(sortBy === 'name' ? [...artifactRows].sort((a,b)=>a.name.localeCompare(b.name)) : artifactRows).map((item) => {
            const key = 'artifact:' + item.id; const favorite = favorites.includes(key);
            const row: PreviewItem = { kind:'artifact', id:item.id, name:item.name, description:item.description, category:item.category, accent:item.accent, source:item.source };
            return <article key={item.id} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-[var(--bg-surface)] transition-all duration-200 hover:-translate-y-1 hover:border-[var(--accent-primary)]/50">
              <div className="relative h-[174px]"><TemplateArtwork item={row}/><button type="button" onClick={()=>toggleFavorite(key)} aria-label={favorite?'Remove from favorites':'Add to favorites'} aria-pressed={favorite} className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur hover:bg-black/55"><Star className={`h-4 w-4 ${favorite?'fill-current text-amber-300':''}`}/></button><span className="absolute left-3 top-3 rounded-full border border-white/20 bg-black/35 px-2.5 py-1 text-[9px] font-semibold text-white backdrop-blur">{item.category.toUpperCase()}</span></div>
              <div className="flex flex-1 flex-col p-4"><div className="flex items-start justify-between gap-2"><h3 className="font-bold text-[var(--text-primary)]">{item.name}</h3><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{backgroundColor:item.accent}}/></div><p className="mt-1.5 line-clamp-2 min-h-9 text-xs leading-relaxed text-[var(--text-secondary)]">{item.description}</p><div className="mt-4 grid grid-cols-2 gap-2"><Button size="sm" variant="outline" onClick={()=>{setPreview(row);setDevice('mobile');setLandscape(false);setCustomAccent(row.accent);setSampleTitle(row.name);}}><Eye className="h-3.5 w-3.5"/> Preview</Button><Button size="sm" variant="ghost" onClick={()=>inspectTemplate(row)} aria-label={`Inspect ${row.name} quality`}><ClipboardCheck className="h-3.5 w-3.5"/> Inspect</Button><Button size="sm" variant="primary" onClick={()=>onUseArtifact(item)}>Use template <ArrowUpRight className="h-3.5 w-3.5"/></Button></div></div>
            </article>;
          })}</div>
        </section>
      )}

      {(kind === 'all' || kind === 'gift') && giftRows.length > 0 && (
        <section className="space-y-3" aria-label="Gift experience templates">
          <div className="flex items-end justify-between gap-3"><div><div className="flex items-center gap-2"><Gift className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="text-base font-bold text-[var(--text-primary)]">Gift experiences</h2></div><p className="mt-1 text-xs text-[var(--text-secondary)]">Personalised interactive moments · built in Gift Studio</p></div><span className="text-xs text-[var(--text-secondary)]">{giftRows.length} designs</span></div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{(sortBy === 'name' ? [...giftRows].sort((a,b)=>a.name.localeCompare(b.name)) : giftRows).map((item) => {
            const key='gift:'+item.id; const favorite=favorites.includes(key);
            const row: PreviewItem = {kind:'gift',id:item.id,name:item.name,description:item.description,category:item.category,accent:item.accent,tagline:item.tagline,supports:item.supports,project:createEmptyGiftProject(item.id,{title:item.name,recipientName:'Alex',senderName:'Someone special',specialDate:'2026-12-14',customTitle:item.name,loveNote:'Every little moment becomes a memory worth keeping. This is a small reminder of how much you mean.',secretMessage:'You make ordinary days feel extraordinary.'})};
            return <article key={item.id} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-[var(--bg-surface)] transition-all duration-200 hover:-translate-y-1 hover:border-[var(--accent-primary)]/50">
              <div className="relative h-[174px]"><TemplateArtwork item={row}/><button type="button" onClick={()=>toggleFavorite(key)} aria-label={favorite?'Remove from favorites':'Add to favorites'} aria-pressed={favorite} className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur hover:bg-black/55"><Star className={`h-4 w-4 ${favorite?'fill-current text-amber-300':''}`}/></button><span className="absolute left-3 top-3 rounded-full border border-white/20 bg-black/35 px-2.5 py-1 text-[9px] font-semibold text-white backdrop-blur">{item.category.toUpperCase()}</span></div>
              <div className="flex flex-1 flex-col p-4"><h3 className="font-bold text-[var(--text-primary)]">{item.name}</h3><p className="mt-1 text-xs font-medium" style={{color:item.accent}}>{item.tagline}</p><p className="mt-2 line-clamp-2 min-h-9 text-xs leading-relaxed text-[var(--text-secondary)]">{item.description}</p><div className="mt-3 flex flex-wrap gap-1">{item.supports.slice(0,3).map((tag)=><span key={tag} className="rounded-full border border-[var(--border-subtle)] px-2 py-1 text-[9px] text-[var(--text-secondary)]">{tag}</span>)}</div><div className="mt-auto grid grid-cols-2 gap-2 pt-4"><Button size="sm" variant="outline" onClick={()=>{setPreview(row);setDevice('mobile');setLandscape(false);setCustomAccent(row.accent);setSampleTitle(row.name);setSampleRecipient('Alex');}}><Eye className="h-3.5 w-3.5"/> Preview</Button><Button size="sm" variant="ghost" onClick={()=>inspectTemplate(row)} aria-label={`Inspect ${row.name} quality`}><ClipboardCheck className="h-3.5 w-3.5"/> Inspect</Button><Button size="sm" variant="primary" onClick={()=>onUseGift(item.id)}>Create gift <ArrowUpRight className="h-3.5 w-3.5"/></Button></div></div>
            </article>;
          })}</div>
        </section>
      )}

      {total === 0 && <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center"><Search className="mx-auto h-6 w-6 text-[var(--text-secondary)]"/><h2 className="mt-3 font-semibold text-[var(--text-primary)]">No templates found</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">Try another search or clear the active filters.</p><Button className="mt-4" variant="outline" onClick={() => {setQuery('');setKind('all');setCategory('All categories');setFavoritesOnly(false);}}>Clear filters</Button></div>}

      {inspection && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)setInspection(null);}}>
          <section role="dialog" aria-modal="true" aria-labelledby="quality-inspector-title" className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] p-4"><div className="min-w-0"><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-[var(--accent-primary)]"><ClipboardCheck className="h-3.5 w-3.5"/> Local quality inspector</div><h2 id="quality-inspector-title" className="mt-1 truncate text-base font-bold text-[var(--text-primary)]">{inspection.item.name}</h2></div><button type="button" onClick={()=>setInspection(null)} aria-label="Close quality inspector" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)]"><X className="h-4 w-4"/></button></header>
            <div className="flex items-center gap-4 border-b border-[var(--border-subtle)] p-4"><div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-main)]"><span className="text-xl font-bold tabular-nums text-[var(--text-primary)]">{inspection.score}</span><span className="text-[9px] uppercase tracking-wide text-[var(--text-secondary)]">score</span></div><div><p className="text-sm font-semibold text-[var(--text-primary)]">{inspection.checks.filter((check)=>check.status==='pass').length} of {inspection.checks.length} checks passed</p><p className="mt-1 text-xs text-[var(--text-secondary)]">Static source analysis only. Advisory results, not a runtime or security guarantee.</p></div></div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">{inspection.checks.map((check,index)=><div key={`${check.label}-${index}`} className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] p-3"><div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${check.status==='pass'?'bg-emerald-500/10 text-emerald-500':check.status==='warning'?'bg-amber-500/10 text-amber-500':'bg-slate-500/10 text-[var(--text-secondary)]'}`}>{check.status==='pass'?<Check className="h-4 w-4"/>:check.status==='warning'?<span className="text-sm font-bold">!</span>:<span className="text-xs">i</span>}</div><div className="min-w-0"><p className="text-xs font-semibold text-[var(--text-primary)]">{check.label}</p><p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">{check.detail}</p></div><span className="ml-auto shrink-0 text-[9px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{check.status}</span></div>)}</div>
            <footer className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] p-4"><p className="text-[10px] text-[var(--text-secondary)]">Runs entirely in this browser · No source uploaded</p><Button variant="outline" onClick={()=>setInspection(null)}>Close report</Button></footer>
          </section>
        </div>
      )}
      {preview && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-2 backdrop-blur-sm sm:p-5" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)setPreview(null);}}>
          <section role="dialog" aria-modal="true" aria-labelledby="vault-preview-title" className="flex max-h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5"><div className="min-w-0"><div className="text-[10px] font-bold uppercase tracking-[.16em] text-[var(--accent-primary)]">Template preview studio</div><h2 id="vault-preview-title" className="truncate text-base font-bold text-[var(--text-primary)]">{preview.name}</h2></div><button type="button" onClick={()=>setPreview(null)} aria-label="Close preview" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"><X className="h-4 w-4"/></button></header>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2 sm:px-5"><div className="flex flex-wrap gap-1.5">{([{id:'mobile',label:'Mobile',Icon:Smartphone},{id:'tablet',label:'Tablet',Icon:Tablet},{id:'desktop',label:'Desktop',Icon:Monitor}] as const).map((entry)=><button key={entry.id} type="button" onClick={()=>{setDevice(entry.id);setLandscape(false);}} aria-pressed={device===entry.id} className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${device===entry.id?'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--text-primary)]':'border-[var(--border-subtle)] text-[var(--text-secondary)]'}`}><entry.Icon className="h-3.5 w-3.5"/>{entry.label}</button>)}</div><div className="flex items-center gap-2"><button type="button" onClick={()=>setLandscape(v=>!v)} disabled={device==='desktop'} className="min-h-9 rounded-lg border border-[var(--border-subtle)] px-3 text-xs text-[var(--text-secondary)] disabled:opacity-40">{landscape?'Landscape':'Portrait'}</button><span className="font-mono text-[10px] text-[var(--text-secondary)]">{previewWidth} × {previewHeight}</span></div></div>
            <div className="grid grid-cols-1 gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-3 sm:grid-cols-2 lg:grid-cols-4 sm:px-5" aria-label="Live template customization">
              <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">Accent color<div className="flex items-center gap-2"><input aria-label="Preview accent color" type="color" value={safeAccent} onChange={(event)=>setCustomAccent(event.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-transparent p-1"/><span className="font-mono text-xs normal-case">{safeAccent}</span></div></label>
              <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">Typography<select value={customFont} onChange={(event)=>setCustomFont(event.target.value as typeof customFont)} className="min-h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs font-normal normal-case text-[var(--text-primary)]"><option value="system">Modern sans</option><option value="serif">Elegant serif</option><option value="rounded">Soft rounded</option></select></label>
              <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">Layout spacing<select value={customSpacing} onChange={(event)=>setCustomSpacing(event.target.value as typeof customSpacing)} className="min-h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs font-normal normal-case text-[var(--text-primary)]"><option value="compact">Compact</option><option value="balanced">Balanced</option><option value="airy">Airy</option></select></label>
              <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2 lg:col-span-4"><span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">My local presets</span><div className="flex flex-wrap items-center gap-2"><input aria-label="Preset name" value={presetName} onChange={(event)=>setPresetName(event.target.value.slice(0,32))} placeholder="Name this style" className="min-h-9 min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs text-[var(--text-primary)] sm:max-w-48"/><Button size="sm" variant="outline" onClick={savePreset} disabled={!presetName.trim()}><BookmarkPlus className="h-3.5 w-3.5"/> Save preset</Button><select aria-label="Apply saved preset" defaultValue="" onChange={(event)=>applyPreset(event.target.value)} className="min-h-9 min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs text-[var(--text-primary)] sm:max-w-52"><option value="">Apply saved preset…</option>{presets.map((preset)=><option key={preset.id} value={preset.id}>{preset.name}</option>)}</select>{presets.length>0 && <select aria-label="Delete saved preset" defaultValue="" onChange={(event)=>{if(event.target.value)deletePreset(event.target.value);event.target.value='';}} className="min-h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs text-[var(--text-secondary)]"><option value="">Delete preset…</option>{presets.map((preset)=><option key={preset.id} value={preset.id}>{preset.name}</option>)}</select>}</div><p className="text-[10px] text-[var(--text-secondary)]">Saved on this device only · Up to 20 presets · Not included in template or project data</p></div>
              {preview.kind==='gift' ? <><label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">Sample recipient<input value={sampleRecipient} onChange={(event)=>setSampleRecipient(event.target.value.slice(0,48))} className="min-h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs font-normal normal-case text-[var(--text-primary)]" /></label><label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)] sm:col-span-2 lg:col-span-4">Preview heading<input value={sampleTitle} onChange={(event)=>setSampleTitle(event.target.value.slice(0,80))} className="min-h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 text-xs font-normal normal-case text-[var(--text-primary)]" /></label></> : <p className="self-end text-[10px] text-[var(--text-secondary)]">Presentation-only changes · Original HTML source remains unchanged</p>}
            </div>
            <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto bg-[var(--bg-main)] p-3 sm:p-5">
              {preview.kind==='artifact' ? <div className="shrink-0 overflow-hidden rounded-[1.25rem] border-[5px] border-slate-800 bg-white shadow-2xl" style={{width:`min(${previewWidth}px, calc(100vw - 48px))`,height:`min(${previewHeight}px, 68dvh)`}}><iframe title={`Live preview of ${preview.name}`} sandbox={getSandboxAttribute('safe-static')} referrerPolicy="no-referrer" srcDoc={previewSrc} className="h-full w-full border-0 bg-white"/></div> : <div className="shrink-0 overflow-hidden rounded-[1.25rem] border-[5px] border-slate-800 bg-white shadow-2xl" style={{width:`min(${previewWidth}px, calc(100vw - 48px))`,height:`min(${previewHeight}px, 68dvh)`}}><GiftPreviewFrame project={previewProject ?? preview.project} previewCss={previewCss} title={`Interactive gift preview: ${preview.name}`} className="h-full rounded-none border-0" /></div>}
            </div>
            <footer className="flex flex-col gap-2 border-t border-[var(--border-subtle)] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"><p className="text-[11px] text-[var(--text-secondary)]">{preview.kind==='artifact'?'Static sandbox preview · Scripts and external network requests are disabled for safety.':'Live customization preview · Changes are temporary and nothing is saved until you create a gift.'}</p><div className="flex gap-2"><Button variant="outline" onClick={()=>setPreview(null)}>Close</Button><Button variant="primary" onClick={()=>{if(preview.kind==='artifact'){const item=QUICK_START_TEMPLATES.find((entry)=>entry.id===preview.id);if(item)onUseArtifact(item);}else onUseGift(preview.id);setPreview(null);}}> {preview.kind==='artifact'?'Use template':'Create gift'} <ArrowUpRight className="h-3.5 w-3.5"/></Button></div></footer>
          </section>
        </div>
      )}
    </div>
  );
}
