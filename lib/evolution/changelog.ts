/**
 * Visual feature changelog plus the temporary highlight script.
 *
 * Entries are derived from the actual before/after sources, so a version badge
 * or a "NEW" outline always points at something that really changed.
 */
import { getDb } from '@/lib/db/database';
import { parseDocument } from '@/lib/merge/document';
import { parseCss } from '@/lib/merge/css';
import { analyzeScript } from '@/lib/merge/script';
import { createId } from '@/lib/storage/workspaceService';
import type { ChangelogEntry } from '@/types';

export interface ChangeSummary {
  htmlSummary: string;
  cssSummary: string;
  jsSummary: string;
  addedSelectors: string[];
  addedFunctions: string[];
  addedElements: number;
}

/** CSS text from the document's style blocks; parseCss takes raw CSS only. */
function styleText(source: string): string {
  const doc = parseDocument(source);
  return doc.blocks
    .filter((block) => block.kind === 'style')
    .map((block) => source.slice(block.contentStart, block.contentEnd))
    .join('\n');
}

function ids(source: string): Set<string> {
  return new Set(
    [...parseDocument(source).elements.map((element) => element.id)].filter(Boolean) as string[]
  );
}

export function summarizeChange(before: string, after: string): ChangeSummary {
  const beforeDoc = parseDocument(before);
  const afterDoc = parseDocument(after);
  const added = afterDoc.elements.length - beforeDoc.elements.length;

  const beforeCss = parseCss(styleText(before)).rules;
  const afterCss = parseCss(styleText(after)).rules;
  const beforeSelectors = new Set(beforeCss.flatMap((rule) => rule.selectors));
  const addedSelectors = [...new Set(afterCss.flatMap((rule) => rule.selectors))].filter(
    (selector) => !beforeSelectors.has(selector)
  );

  const beforeJs = analyzeScript(before);
  const afterJs = analyzeScript(after);
  const addedFunctions = afterJs.functions.filter((name) => !beforeJs.functions.includes(name));

  const newIds = [...ids(after)].filter((id) => !ids(before).has(id));
  const htmlSummary = added === 0 && !newIds.length
    ? 'No structural change detected.'
    : `${added >= 0 ? '+' : ''}${added} element(s); new ids: ${newIds.length ? newIds.map((id) => `#${id}`).join(', ') : 'none'}.`;
  const cssSummary = addedSelectors.length
    ? `${addedSelectors.length} new selector(s): ${addedSelectors.slice(0, 6).join(', ')}${addedSelectors.length > 6 ? '…' : ''}`
    : 'No new selectors.';
  const jsSummary = addedFunctions.length
    ? `${addedFunctions.length} new function(s): ${addedFunctions.slice(0, 6).join(', ')}`
    : 'No new top-level functions.';

  return { htmlSummary, cssSummary, jsSummary, addedSelectors, addedFunctions, addedElements: added };
}

/** Ids and classes that exist only in the after-source: highlight candidates. */
export function newElementSelectors(before: string, after: string): string[] {
  const beforeDoc = parseDocument(before);
  const afterDoc = parseDocument(after);
  const beforeIds = new Set(beforeDoc.elements.map((element) => element.id).filter(Boolean));
  const beforeClasses = new Set(beforeDoc.elements.flatMap((element) => element.classes));
  const selectors = new Set<string>();
  for (const element of afterDoc.elements) {
    if (element.id && !beforeIds.has(element.id)) selectors.add(`#${element.id}`);
    else if (element.classes.length && !beforeClasses.has(element.classes[0])) {
      selectors.add(`.${element.classes[0]}`);
    }
  }
  return [...selectors].slice(0, 12);
}

export async function recordChangelog(
  input: Omit<ChangelogEntry, 'id' | 'createdAt'> & { createdAt?: number }
): Promise<ChangelogEntry> {
  const entry: ChangelogEntry = {
    ...input,
    id: createId('chg'),
    createdAt: input.createdAt ?? Date.now(),
  };
  await getDb().changelog.put(entry);
  return entry;
}

export async function listChangelog(
  artifactId: string,
  options: { versionId?: string; query?: string } = {}
): Promise<ChangelogEntry[]> {
  const rows = await getDb().changelog.where('artifactId').equals(artifactId).toArray();
  return rows
    .filter((entry: ChangelogEntry) => entry.status !== 'deleted')
    .filter((entry: ChangelogEntry) =>
      options.versionId ? entry.versionId === options.versionId : true
    )
    .filter((entry: ChangelogEntry) =>
      options.query
        ? `${entry.featureName} ${entry.description}`.toLowerCase().includes(options.query.toLowerCase())
        : true
    )
    .sort((a: ChangelogEntry, b: ChangelogEntry) => b.createdAt - a.createdAt);
}

/**
 * Highlight script injected into the preview document. It only touches that
 * isolated document, never the app, and respects reduced-motion.
 */
export function buildHighlightScript(selectors: string[], durationMs = 3000): string {
  if (!selectors.length) return '';
  const payload = JSON.stringify(selectors.slice(0, 20));
  return `<script data-artx-highlight="true">
(function () {
  var SELECTORS = ${payload};
  var DURATION = ${Math.max(600, Math.min(15000, Math.round(durationMs)))};
  var style = document.createElement('style');
  style.textContent = [
    '[data-artx-new="true"] { outline: 2px solid #22d3ee !important; outline-offset: 2px; border-radius: 4px; }',
    '@media (prefers-reduced-motion: no-preference) {',
    '  [data-artx-new="true"] { animation: artxPulse 1.2s ease-in-out 2; }',
    '  @keyframes artxPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(34,211,238,.55); } 50% { box-shadow: 0 0 0 8px rgba(34,211,238,0); } }',
    '}',
    '@media (prefers-reduced-motion: reduce) { [data-artx-new="true"] { animation: none !important; } }'
  ].join('\\n');
  document.head.appendChild(style);
  var marked = [];
  SELECTORS.forEach(function (selector) {
    try {
      document.querySelectorAll(selector).forEach(function (node) {
        if (!(node instanceof Element)) return;
        node.setAttribute('data-artx-new', 'true');
        marked.push(node);
      });
    } catch (error) {
      /* an invalid selector must not break the preview */
    }
  });
  window.setTimeout(function () {
    marked.forEach(function (node) { node.removeAttribute('data-artx-new'); });
    style.remove();
  }, DURATION);
})();
</script>`;
}
