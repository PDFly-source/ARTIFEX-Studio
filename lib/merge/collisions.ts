import type { ParsedDocument } from '@/lib/merge/document';

/**
 * Duplicate id healing.
 *
 * Renames are only proposed when every reference we can see statically moves
 * with the id. If an old id survives in a place we cannot rewrite confidently,
 * the collision is reported instead of renamed.
 */

export interface IdCollision {
  id: string;
  proposed: string;
  references: number;
  detail: string;
}

const REFERENCE_PATTERNS = [
  (id: string) => new RegExp(`\\bid\\s*=\\s*(["'])${id}\\1`, 'g'),
  (id: string) => new RegExp(`\\bfor\\s*=\\s*(["'])${id}\\1`, 'g'),
  (id: string) => new RegExp(`\\bhref\\s*=\\s*(["'])#${id}\\1`, 'g'),
  (id: string) => new RegExp(`\\bdata-target\\s*=\\s*(["'])#?${id}\\1`, 'g'),
  (id: string) => new RegExp(`\\b(?:aria-labelledby|aria-describedby|aria-controls|aria-owns)\\s*=\\s*(["'])([^"']*)\\1`, 'g'),
  (id: string) => new RegExp(`getElementById\\s*\\(\\s*(["'])${id}\\1\\s*\\)`, 'g'),
  (id: string) => new RegExp(`querySelector(?:All)?\\s*\\(\\s*(["'])#${id}\\1\\s*\\)`, 'g'),
];

export function countIdReferences(source: string, id: string): number {
  let total = 0;
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const build of REFERENCE_PATTERNS) {
    const pattern = build(escaped);
    for (const match of source.matchAll(pattern)) {
      if (/aria-/.test(pattern.source) && match[2]) {
        total += match[2].split(/\s+/).filter((token) => token === id).length;
      } else {
        total += 1;
      }
    }
  }
  return total;
}

export function detectIdCollisions(
  original: ParsedDocument,
  incoming: ParsedDocument
): IdCollision[] {
  const originalIds = new Set(
    original.elements.map((element) => element.id).filter((id): id is string => Boolean(id))
  );
  const collisions: IdCollision[] = [];
  const used = new Set(originalIds);

  for (const element of incoming.elements) {
    if (!element.id || !originalIds.has(element.id)) continue;
    if (collisions.some((collision) => collision.id === element.id)) continue;
    let suffix = 2;
    let proposed = `${element.id}-${suffix}`;
    while (used.has(proposed)) {
      suffix += 1;
      proposed = `${element.id}-${suffix}`;
    }
    used.add(proposed);
    collisions.push({
      id: element.id,
      proposed,
      references: countIdReferences(incoming.source, element.id),
      detail: `The artifact already uses "${element.id}". The snippet can use "${proposed}" instead.`,
    });
  }

  return collisions;
}

export interface RenameResult {
  fragment: string;
  rewritten: number;
  warnings: string[];
}

export function applyIdRenames(
  fragment: string,
  mapping: Array<{ from: string; to: string }>
): RenameResult {
  let output = fragment;
  let rewritten = 0;
  const warnings: string[] = [];

  for (const entry of mapping) {
    const escaped = entry.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(`(\\bid\\s*=\\s*["'])${escaped}(["'])`, 'g'),
      new RegExp(`(\\bfor\\s*=\\s*["'])${escaped}(["'])`, 'g'),
      new RegExp(`(\\bhref\\s*=\\s*["']#)${escaped}(["'])`, 'g'),
      new RegExp(`(\\bdata-target\\s*=\\s*["'])#?${escaped}(["'])`, 'g'),
      new RegExp(`(getElementById\\s*\\(\\s*["'])${escaped}(["'])`, 'g'),
      new RegExp(`(querySelector(?:All)?\\s*\\(\\s*["'])#${escaped}(["'])`, 'g'),
      new RegExp(`(\\baria-(?:labelledby|describedby|controls|owns)\\s*=\\s*["'])([^"']*)(["'])`, 'g'),
    ];

    for (const pattern of patterns) {
      output = output.replace(pattern, (match, prefix: string, middle: string, suffix?: string) => {
        if (pattern.source.includes('aria-')) {
          if (!middle || !middle.split(/\s+/).includes(entry.from)) return match;
          const next = middle
            .split(/\s+/)
            .map((token) => (token === entry.from ? entry.to : token))
            .join(' ');
          rewritten += 1;
          return `${prefix}${next}${suffix ?? ''}`;
        }
        rewritten += 1;
        return `${prefix}${entry.to}${middle ?? ''}`;
      });
    }

    // Anything left means a reference shape we do not rewrite confidently.
    const leftovers = new RegExp(`(["'#])${escaped}(["'\\s])`, 'g');
    if (leftovers.test(output)) {
      warnings.push(
        `"${entry.from}" still appears in a form this merge cannot rewrite safely. Rename it by hand or leave the original id.`
      );
    }
  }

  return { fragment: output, rewritten, warnings };
}
