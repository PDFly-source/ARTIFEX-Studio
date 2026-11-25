/**
 * Placeholder detection for section-level smart replace.
 *
 * A comment is only treated as a placeholder when it both names existing code
 * and carries an ellipsis or an explicit "rest of" phrasing. An ordinary
 * comment such as "// update the counter" is never a placeholder, and a bare
 * "<!-- ... -->" is not one either: it does not say what it stands for.
 */

export type PlaceholderKind = 'html' | 'css' | 'js';

export interface Placeholder {
  kind: PlaceholderKind;
  start: number;
  end: number;
  text: string;
  label: string;
}

const KEYWORDS = /(existing|rest of|unchanged|previous|original|keep|your code|same as before|code goes here)/i;
const ELLIPSIS = /(\.{3}|…)/;

function isPlaceholderText(text: string): boolean {
  if (!KEYWORDS.test(text)) return false;
  return ELLIPSIS.test(text) || /(rest of|existing code|unchanged|same as before|code goes here)/i.test(text);
}

function labelFor(text: string): string {
  return text.replace(/[<!>/*-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function findPlaceholders(source: string, kind: PlaceholderKind): Placeholder[] {
  const found: Placeholder[] = [];
  const patterns: RegExp[] =
    kind === 'html'
      ? [/<!--([\s\S]*?)-->/g]
      : kind === 'css'
        ? [/\/\*([\s\S]*?)\*\//g]
        : [/\/\*([\s\S]*?)\*\//g, /\/\/[^\n]*/g];

  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      if (typeof match.index !== 'number') continue;
      const inner = match[1] ?? match[0];
      if (!isPlaceholderText(inner)) continue;
      found.push({
        kind,
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        label: labelFor(inner),
      });
    }
  }

  return found.sort((a, b) => a.start - b.start);
}

export function hasPlaceholders(source: string, kind: PlaceholderKind): boolean {
  return findPlaceholders(source, kind).length > 0;
}

/** Removes placeholder comments so they never reach the merged document. */
export function stripPlaceholders(source: string, kind: PlaceholderKind): string {
  const hits = [...findPlaceholders(source, kind)].sort((a, b) => b.start - a.start);
  let output = source;
  for (const hit of hits) {
    output = `${output.slice(0, hit.start)}${output.slice(hit.end)}`;
  }
  return output;
}

export interface PlaceholderDecision {
  kind: PlaceholderKind;
  label: string;
  decision: 'keep-original' | 'ambiguous';
  reason: string;
}

/**
 * Decides what a placeholder means. Keeping the original is only safe when the
 * fragment also names an explicit target; otherwise the caller must stop.
 */
export function resolvePlaceholders(
  htmlFragment: string,
  hasExplicitTarget: boolean
): { decisions: PlaceholderDecision[]; ambiguous: boolean; reason?: string } {
  const hits = findPlaceholders(htmlFragment, 'html');
  if (!hits.length) return { decisions: [], ambiguous: false };

  const decisions: PlaceholderDecision[] = hits.map((hit) => ({
    kind: hit.kind,
    label: hit.label,
    decision: hasExplicitTarget ? 'keep-original' : 'ambiguous',
    reason: hasExplicitTarget
      ? 'The original section is kept; the fragment only contributes the parts it names.'
      : 'The fragment keeps "existing code" but does not say which section to replace.',
  }));

  if (!hasExplicitTarget) {
    return {
      decisions,
      ambiguous: true,
      reason:
        'This update says to keep existing code but does not name the section it changes. Pick a target element before merging.',
    };
  }

  return { decisions, ambiguous: false };
}
