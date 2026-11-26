/**
 * Lightweight feature flags inside an artifact.
 *
 * A feature is declared in the document itself with data-artx-feature on a
 * wrapper element. Toggling never deletes source: it flips an attribute that a
 * single generated stylesheet reacts to. JavaScript side effects are only
 * reversible when the feature exposes a lifecycle object, and the UI says so.
 */
import { parseDocument } from '@/lib/merge/document';

export type FeatureLifecycle = 'css-only' | 'js-module' | 'unsupported';

export interface FeatureFlag {
  id: string;
  name: string;
  description: string;
  versionAdded: string;
  htmlSelectors: string[];
  cssSelectors: string[];
  scriptIdentifiers: string[];
  defaultEnabled: boolean;
  lifecycle: FeatureLifecycle;
  enabled: boolean;
}

const TOGGLE_STYLE_ATTR = 'data-artx-feature-toggle';

export const FEATURE_TOGGLE_CSS = `[data-artx-feature][data-artx-feature-enabled="false"]{display:none !important}`;

function readAttribute(attrs: string, name: string): string | null {
  const match = attrs.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i'));
  return match ? match[1] : null;
}

export function detectFeatures(source: string): FeatureFlag[] {
  const doc = parseDocument(source);
  const features = new Map<string, FeatureFlag>();

  for (const element of doc.elements) {
    const openTag = source.slice(element.start, element.openEnd);
    const id = readAttribute(openTag, 'data-artx-feature');
    if (!id) continue;

    const existing = features.get(id);
    const enabledAttr = readAttribute(openTag, 'data-artx-feature-enabled');
    const enabled = enabledAttr !== 'false';
    if (existing) {
      existing.enabled = existing.enabled && enabled;
      continue;
    }

    const mentionsFeature =
      new RegExp(`ArtxFeatures\\s*\\.\\s*${id}\\b`).test(source) ||
      new RegExp(`ArtxFeatures\\[\\s*["']${id}["']\\s*\\]`).test(source) ||
      new RegExp(`ArtxFeatures\\s*=\\s*\\{[^}]*\\b${id}\\b`).test(source);
    const hasLifecycle =
      mentionsFeature && /\b(enable|disable|destroy)\s*\(/.test(source);
    const scriptIdentifiers = hasLifecycle ? [`ArtxFeatures.${id}`] : [];

    features.set(id, {
      id,
      name: readAttribute(openTag, 'data-artx-feature-name') || id,
      description: readAttribute(openTag, 'data-artx-feature-description') || 'No description recorded.',
      versionAdded: readAttribute(openTag, 'data-artx-feature-version') || 'unrecorded',
      htmlSelectors: [`[data-artx-feature="${id}"]`],
      cssSelectors: doc.blocks
        .filter((block) => block.kind === 'style')
        .map((block) => readAttribute(source.slice(block.start, block.contentStart), 'data-artx-feature-style'))
        .filter((value): value is string => Boolean(value))
        .filter((value) => value === id)
        .map((value) => `style[data-artx-feature-style="${value}"]`),
      scriptIdentifiers,
      defaultEnabled: readAttribute(openTag, 'data-artx-feature-default') !== 'false',
      lifecycle: hasLifecycle ? 'js-module' : 'css-only',
      enabled,
    });
  }

  return [...features.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Flips a feature wrapper's enabled attribute and guarantees the one stylesheet
 * that reacts to it. Returns the new source; never rewrites feature code.
 */
export function toggleFeature(
  source: string,
  featureId: string,
  enabled: boolean
): { source: string; ok: boolean; reason?: string } {
  const doc = parseDocument(source);
  const wrapper = doc.elements.find((element) => {
    const openTag = source.slice(element.start, element.openEnd);
    return readAttribute(openTag, 'data-artx-feature') === featureId;
  });

  if (!wrapper) {
    return { source, ok: false, reason: `No element declares data-artx-feature="${featureId}".` };
  }

  const openTag = source.slice(wrapper.start, wrapper.openEnd);
  const withoutFlag = openTag.replace(/\s+data-artx-feature-enabled\s*=\s*["'][^"']*["']/i, '');
  const nextTag = enabled
    ? withoutFlag.replace(/\s*\/?>$/, (match) => ` data-artx-feature-enabled="true"${match.trim().startsWith('/') ? ' />' : '>'}`)
    : withoutFlag.replace(/\s*\/?>$/, (match) => ` data-artx-feature-enabled="false"${match.trim().startsWith('/') ? ' />' : '>'}`);

  let next = `${source.slice(0, wrapper.start)}${nextTag}${source.slice(wrapper.openEnd)}`;

  if (!new RegExp(TOGGLE_STYLE_ATTR).test(next)) {
    const style = `<style ${TOGGLE_STYLE_ATTR}>${FEATURE_TOGGLE_CSS}</style>`;
    if (/<\/head>/i.test(next)) {
      next = next.replace(/<\/head>/i, `  ${style}\n</head>`);
    } else if (/<body(\s[^>]*)?>/i.test(next)) {
      next = next.replace(/<body(\s[^>]*)?>/i, (match) => `${match}\n${style}`);
    } else {
      next = `${style}\n${next}`;
    }
  }

  return { source: next, ok: true };
}
