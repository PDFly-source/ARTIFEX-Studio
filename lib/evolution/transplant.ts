/**
 * Cross-artifact feature transplant.
 *
 * Builds a self-contained snippet from an extracted feature, then reuses the
 * Phase 1 merger and the Phase 2 guard. The source artifact is only read; the
 * target is only read until the caller applies the plan.
 */
import { buildMergePlan, type MergePlan } from '@/lib/merge/plan';
import { runStaticGuard, type GuardResult } from '@/lib/safety/guard';
import { namespaceCss, parseCss } from '@/lib/merge/css';
import type { FeatureCandidate } from '@/lib/evolution/extract';

export type TransplantMode = 'copy' | 'with-dependencies' | 'isolated';

export interface TransplantPreview {
  ok: boolean;
  blockedReason?: string;
  snippet: string;
  plan: MergePlan;
  guard: GuardResult;
  manifest: string[];
  notes: string[];
  mode: TransplantMode;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Rewrites the candidate's own class names in both HTML and CSS. */
function namespaceFeature(feature: FeatureCandidate, prefix: string): { html: string; css: string } {
  const analysis = parseCss(feature.css);
  const scoped = namespaceCss(feature.css, prefix);
  const classes = new Set<string>();
  for (const rule of analysis.rules) {
    for (const selector of rule.selectors) {
      for (const match of selector.matchAll(/\.([A-Za-z_][\w-]*)/g)) classes.add(match[1]);
    }
  }
  let html = feature.html;
  for (const name of classes) {
    html = html.replace(
      new RegExp(`(\\bclass\\s*=\\s*["'][^"']*?)\\b${escapeRegExp(name)}\\b`, 'g'),
      `$1${prefix}--${name}`
    );
  }
  return { html, css: scoped.css };
}

/** Copies :root custom properties the feature actually uses. */
function copyCustomProperties(sourceArtifact: string, css: string): string {
  const used = new Set([...css.matchAll(/var\(\s*--([\w-]+)/g)].map((match) => match[1]));
  if (!used.size) return '';
  const rootRule = parseCss(sourceArtifact).rules.find((rule) => rule.selector === ':root');
  if (!rootRule) return '';
  const declarations = rootRule.body
    .split(';')
    .map((line) => line.trim())
    .filter((line) => used.has(line.split(':')[0].trim().replace(/^--/, '')));
  return declarations.length ? `:root {\n  ${declarations.join(';\n  ')};\n}` : '';
}

export function buildTransplant(params: {
  sourceArtifact: string;
  feature: FeatureCandidate;
  targetSource: string;
  mode: TransplantMode;
  targetSelector?: string;
}): TransplantPreview {
  const { sourceArtifact, feature, targetSource, mode, targetSelector } = params;
  const notes: string[] = [];
  const manifest = [...feature.dependencies];

  let html = feature.html;
  let css = feature.css;
  const js = feature.js;

  if (mode === 'isolated') {
    const prefix = `artx-${feature.id}`.slice(0, 40);
    const scoped = namespaceFeature(feature, prefix);
    html = scoped.html;
    css = scoped.css;
    notes.push(`Classes were scoped under .${prefix} and its variants; ids were left alone because renaming them cannot be verified statically.`);
    if (/getElementById\(|querySelector\(['"]#/.test(js)) {
      notes.push('The feature script looks up ids. Those ids keep their original names, so review the collision list before applying.');
    }
  }

  if (mode === 'with-dependencies') {
    const rootVars = copyCustomProperties(sourceArtifact, feature.css);
    if (rootVars) {
      css = `${rootVars}\n${css}`;
      notes.push('Custom properties the feature reads were copied from the source :root block.');
    } else if (/var\(\s*--/.test(feature.css)) {
      notes.push('The feature reads custom properties that were not found in the source :root block.');
    }
  }

  if (mode === 'copy' && /var\(\s*--/.test(feature.css)) {
    notes.push('Copy mode does not bring custom properties across; the target may render this feature unstyled.');
  }

  const parts = [html];
  if (css.trim()) parts.push(`<style>\n${css}\n</style>`);
  if (js.trim()) parts.push(`<script>\n${js}\n</script>`);
  const snippet = parts.join('\n');

  const plan = buildMergePlan(targetSource, snippet, {
    target: { mode: 'append', selector: targetSelector },
  });
  const guard = runStaticGuard(targetSource, plan.ok ? plan.merged : targetSource);

  const blockedReason = !plan.ok
    ? plan.blockedReason
    : guard.errors.length
      ? `The guard found ${guard.errors.length} blocking issue(s); review them before applying.`
      : undefined;

  return {
    ok: Boolean(plan.ok) && guard.errors.length === 0,
    blockedReason,
    snippet,
    plan,
    guard,
    manifest,
    notes,
    mode,
  };
}
