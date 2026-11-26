/**
 * Feature extraction for cross-artifact transplant. A whole artifact is never
 * treated as one feature: candidates come from explicit data-artx-feature
 * declarations first, then from identifiable sections and widgets.
 */
import { parseDocument, type ElementRef } from '@/lib/merge/document';
import { parseCss } from '@/lib/merge/css';
import { analyzeScript } from '@/lib/merge/script';

export interface FeatureCandidate {
  id: string;
  name: string;
  kind: 'declared' | 'section' | 'widget';
  path: string;
  selector: string;
  html: string;
  css: string;
  js: string;
  dependencies: string[];
  warnings: string[];
}

const WIDGET_HINT = /(modal|dialog|drawer|dock|toast|tooltip|card|slider|carousel|theme|toggle)/i;
const SECTION_TAGS = new Set(['section', 'header', 'nav', 'footer', 'aside', 'main', 'form']);

function openTag(source: string, element: ElementRef): string {
  return source.slice(element.start, element.openEnd);
}

function getAttr(tagText: string, name: string): string | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tagText);
  return match ? (match[2] ?? match[3] ?? '') : null;
}

function slug(value: string, fallback: string): string {
  const cleaned = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return cleaned || fallback;
}

/** CSS rules whose selectors mention one of the element's ids or classes. */
function relatedCss(source: string, element: ElementRef): string {
  const doc = parseDocument(source);
  const css = doc.blocks
    .filter((block) => block.kind === 'style')
    .map((block) => source.slice(block.contentStart, block.contentEnd))
    .join('\n');
  if (!css.trim()) return '';
  const needles = [element.id, ...element.classes].filter(Boolean) as string[];
  if (!needles.length) return '';
  const analysis = parseCss(css);
  const matched = analysis.rules
    .filter((rule) => needles.some((needle) => rule.selector.includes(needle)))
    .map((rule) => `${rule.selector} {${rule.body}}`);
  return matched.join('\n');
}

/** Functions and listeners that reference the element's ids or classes. */
function relatedJs(source: string, element: ElementRef): string {
  const doc = parseDocument(source);
  const js = doc.blocks
    .filter((block) => block.kind === 'script')
    .map((block) => source.slice(block.contentStart, block.contentEnd))
    .join('\n');
  if (!js.trim()) return '';
  const analysis = analyzeScript(js);
  const needles = [element.id, ...element.classes].filter(Boolean) as string[];
  const names = analysis.functions.filter((name) => {
    const body = new RegExp(`function\\s+${name}\\s*\\([^)]*\\)\\s*\\{([\\s\\S]*?)\\}`, 'm').exec(js);
    if (!body) return false;
    return needles.some((needle) => body[1].includes(needle)) || analysis.listeners.includes(name);
  });
  return names
    .map((name) => {
      const match = new RegExp(`function\\s+${name}\\s*\\([^)]*\\)\\s*\\{[\\s\\S]*?\\}`, 'm').exec(js);
      return match ? match[0] : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

function dependenciesFor(html: string, css: string, js: string): string[] {
  const deps = new Set<string>();
  for (const match of html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)) deps.add(`#${match[1]}`);
  for (const match of html.matchAll(/\bclass\s*=\s*["']([^"']+)["']/gi)) {
    match[1].split(/\s+/).filter(Boolean).forEach((name) => deps.add(`.${name}`));
  }
  for (const match of css.matchAll(/var\(\s*--([\w-]+)/g)) deps.add(`--${match[1]}`);
  for (const match of js.matchAll(/getElementById\(\s*["']([^"']+)["']/g)) deps.add(`#${match[1]}`);
  for (const match of js.matchAll(/querySelector(?:All)?\(\s*["']\.([\w-]+)["']/g)) deps.add(`.${match[1]}`);
  for (const match of html.matchAll(/<(?:img|audio|video|source)[^>]+src\s*=\s*["']([^"']+)["']/gi)) {
    deps.add(match[1].startsWith('data:') ? 'inline media (data URI)' : `asset ${match[1]}`);
  }
  for (const match of js.matchAll(/\b(IntersectionObserver|requestAnimationFrame|localStorage|matchMedia|CanvasRenderingContext2D)\b/g)) {
    deps.add(`API ${match[1]}`);
  }
  return [...deps];
}

/**
 * Lists transplantable candidates. Declared features win; otherwise top-level
 * sections and widget-shaped elements are offered. Nothing is auto-selected.
 */
export function extractFeatures(source: string): FeatureCandidate[] {
  const doc = parseDocument(source);
  const candidates: FeatureCandidate[] = [];
  const seen = new Set<string>();

  const push = (element: ElementRef, kind: FeatureCandidate['kind'], name: string) => {
    const html = source.slice(element.start, element.end);
    if (!html.trim() || html.length > 40000) return;
    const key = `${element.start}:${element.end}`;
    if (seen.has(key)) return;
    seen.add(key);
    const css = relatedCss(source, element);
    const js = relatedJs(source, element);
    const warnings: string[] = [];
    if (!css) warnings.push('No CSS rules reference this element directly.');
    if (!js) warnings.push('No script function references this element directly.');
    candidates.push({
      id: slug(element.id || name, `feature-${candidates.length + 1}`),
      name,
      kind,
      path: element.path,
      selector: element.id ? `#${element.id}` : element.classes[0] ? `.${element.classes[0]}` : element.tag,
      html,
      css,
      js,
      dependencies: dependenciesFor(html, css, js),
      warnings,
    });
  };

  for (const element of doc.elements) {
    const tagText = openTag(source, element);
    const declared = getAttr(tagText, 'data-artx-feature');
    if (declared) {
      push(element, 'declared', getAttr(tagText, 'data-artx-feature-name') || declared);
    }
  }

  for (const element of doc.elements) {
    if (element.depth > 4) continue;
    const tagText = openTag(source, element);
    if (getAttr(tagText, 'data-artx-feature')) continue;
    const looksWidget = WIDGET_HINT.test(`${element.id ?? ''} ${element.classes.join(' ')}`);
    const isSection = SECTION_TAGS.has(element.tag) || looksWidget;
    if (!isSection) continue;
    const name = element.id
      ? element.id.replace(/[-_]+/g, ' ')
      : `${element.tag}${element.classes[0] ? ` .${element.classes[0]}` : ''}`;
    push(element, looksWidget && !SECTION_TAGS.has(element.tag) ? 'widget' : 'section', name);
  }

  return candidates.slice(0, 40);
}
