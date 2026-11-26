/**
 * Static, offline source inspector for ARTIFEX artifact upgrades.
 * It never executes artifact code or modifies source.
 */

export type ArtifactFindingLevel = 'info' | 'warning' | 'error';

export interface ArtifactFinding {
  id: string;
  level: ArtifactFindingLevel;
  title: string;
  detail: string;
  count?: number;
}

export interface ArtifactDependency {
  kind: 'script' | 'stylesheet' | 'image' | 'other';
  url: string;
  external: boolean;
}

export interface ArtifactAnalysis {
  findings: ArtifactFinding[];
  dependencies: ArtifactDependency[];
  duplicateIds: string[];
  detectedCapabilities: string[];
  stats: {
    bytes: number;
    lines: number;
    scripts: number;
    stylesheets: number;
    images: number;
    inlineHandlers: number;
    externalDependencies: number;
    duplicateIdCount: number;
  };
}

const CAPABILITIES: Array<[string, RegExp]> = [
  ['Toast notifications', /artx-toast-region|artxToast/i],
  ['Reading progress', /artx-reading-progress/i],
  ['Dark mode', /artx-theme-toggle|artx-theme-mode/i],
  ['Back to top', /artx-back-to-top/i],
  ['Reading time', /artx-reading-time/i],
  ['Image lightbox', /artx-image-lightbox/i],
  ['Responsive tables', /artx-responsive-table/i],
  ['Live content search', /artx-content-search/i],
  ['Accessible accordions', /artx-accordion-style/i],
  ['Form validation', /artx-form-error|artxValidation/i],
  ['Private local notes', /artx-local-notes/i],
  ['Sortable tables', /artx-table-sort|artxSortable/i],
  ['Lazy image loading', /artxLazyImages|loading=['"]lazy['"]/i],
  ['CSV table export', /artx-table-csv-export/i],
  ['Copy code blocks', /artx-copy-code/i],
  ['Word counter', /artx-word-count/i],
  ['Text size controls', /artx-font-size-controls/i],
  ['High contrast mode', /artx-contrast-toggle|data-artx-contrast/i],
  ['Reading focus mode', /artx-focus-mode-toggle|data-artx-focus-mode/i],
  ['Sticky elements', /artx-sticky-helper/i],
  ['Scroll reveal', /artx-scroll-reveal/i],
  ['Native sharing', /artx-native-share/i],
  ['Local bookmarks', /artx-local-bookmarks/i],
];

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

function classifyDependency(tag: string): ArtifactDependency | null {
  const src = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
  const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
  const url = src || href;
  if (!url || url.startsWith('data:') || url.startsWith('#')) return null;
  const kind: ArtifactDependency['kind'] =
    /^<script\b/i.test(tag) ? 'script' :
    /^<link\b/i.test(tag) ? 'stylesheet' :
    /^<img\b/i.test(tag) ? 'image' : 'other';
  return { kind, url, external: /^https?:\/\//i.test(url) || url.startsWith('//') };
}

export function analyzeArtifactSource(source: string): ArtifactAnalysis {
  const html = source || '';
  const findings: ArtifactFinding[] = [];
  const dependencies = (html.match(/<(?:script|link|img|source|iframe)\b[^>]*>/gi) || [])
    .map(classifyDependency).filter((item): item is ArtifactDependency => Boolean(item));
  const ids = Array.from(html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)).map((match) => match[1]);
  const duplicateIds = unique(ids.filter((id, index) => ids.indexOf(id) !== index));
  const inlineHandlers = (html.match(/\son[a-z]+\s*=\s*["']/gi) || []).length;
  const scripts = (html.match(/<script\b/gi) || []).length;
  const stylesheets = (html.match(/<link\b[^>]*rel\s*=\s*["']stylesheet["']/gi) || []).length;
  const images = (html.match(/<img\b/gi) || []).length;
  const externalDependencies = dependencies.filter((item) => item.external).length;

  if (duplicateIds.length) findings.push({
    id: 'duplicate-ids', level: 'warning', title: 'Duplicate HTML IDs',
    detail: 'Repeated IDs can cause selectors, labels and scripts to target the wrong element: ' + duplicateIds.slice(0, 8).join(', '),
    count: duplicateIds.length,
  });
  if (inlineHandlers) findings.push({
    id: 'inline-handlers', level: 'info', title: 'Inline event handlers',
    detail: 'Inline onclick/onchange-style handlers were found. Review them before merging new event listeners.',
    count: inlineHandlers,
  });
  if (externalDependencies) findings.push({
    id: 'external-dependencies', level: 'warning', title: 'External dependencies',
    detail: 'This artifact references network-hosted resources. Offline use may be affected if they are unavailable.',
    count: externalDependencies,
  });
  if (/\beval\s*\(|new\s+Function\s*\(/i.test(html)) findings.push({
    id: 'dynamic-code', level: 'error', title: 'Dynamic code execution pattern',
    detail: 'eval() or new Function() appears in source. Inspect carefully; this static check does not execute or prove safety.',
  });
  if (/document\.write\s*\(/i.test(html)) findings.push({
    id: 'document-write', level: 'warning', title: 'document.write usage',
    detail: 'document.write can replace document content after loading and interfere with injected upgrades.',
  });
  if (/<form\b/i.test(html) && !/<label\b/i.test(html)) findings.push({
    id: 'form-labels', level: 'warning', title: 'Form labels may be missing',
    detail: 'A form exists but no label element was detected. Check accessible names for every field.',
  });
  if (images && !/<img\b[^>]*\balt\s*=/i.test(html)) findings.push({
    id: 'image-alt', level: 'warning', title: 'Image alternative text may be missing',
    detail: 'Images exist but no alt attribute was detected. Check each image individually.',
    count: images,
  });
  if (!/<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(html)) findings.push({
    id: 'viewport', level: 'warning', title: 'Viewport meta tag missing',
    detail: 'A viewport meta tag was not detected; mobile rendering may be scaled unexpectedly.',
  });
  if (!dependencies.length) findings.push({
    id: 'self-contained', level: 'info', title: 'No linked assets detected',
    detail: 'No script, stylesheet or image URL dependencies were detected by this static scan.',
  });

  const detectedCapabilities = CAPABILITIES.filter(([, pattern]) => pattern.test(html)).map(([name]) => name);
  findings.push({
    id: 'static-analysis-limit', level: 'info', title: 'Static inspection only',
    detail: 'This analyzer reads source patterns; it does not execute the artifact, verify remote URLs or guarantee runtime behavior.',
  });

  return {
    findings,
    dependencies,
    duplicateIds,
    detectedCapabilities,
    stats: {
      bytes: new TextEncoder().encode(html).length,
      lines: html.split(/\r?\n/).length,
      scripts,
      stylesheets,
      images,
      inlineHandlers,
      externalDependencies,
      duplicateIdCount: duplicateIds.length,
    },
  };
}
