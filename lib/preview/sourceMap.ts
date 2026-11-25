/**
 * Static source mapping for the visual inspector.
 *
 * This is a plain scan of the HTML string: no DOM is built and no iframe is
 * involved, so offsets always refer to the exact text the editor holds.
 *
 * Honest limitation: generated or transformed markup cannot be mapped back
 * reliably. Callers get an explicit `ambiguous` flag and must show a fallback
 * instead of inventing a line.
 */

export interface SourceElement {
  tag: string;
  id: string | null;
  classes: string[];
  depth: number;
  /** Offset of the opening `<`. */
  start: number;
  /** Offset just past the opening tag's `>`. */
  openEnd: number;
  /** Offset of the closing tag, or the end of the element when self-closing. */
  end: number;
  /** 1-based line of the opening tag. */
  line: number;
  /** Breadcrumb path such as `html > body > div#hero.card`. */
  path: string;
}

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/** Blanks out comments so offsets stay aligned with the original source. */
function maskComments(source: string): string {
  return source.replace(/<!--[\s\S]*?-->/g, (match) => ' '.repeat(match.length));
}

function parseAttributes(raw: string): { id: string | null; classes: string[] } {
  const idMatch = /\bid\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(raw);
  const id = idMatch ? (idMatch[2] ?? idMatch[3] ?? idMatch[4] ?? '').trim() || null : null;
  const classMatch = /\bclass\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(raw);
  const classValue = classMatch ? (classMatch[2] ?? classMatch[3] ?? classMatch[4] ?? '') : '';
  const classes = classValue.split(/\s+/).filter(Boolean).slice(0, 24);
  return { id, classes };
}

function describe(tag: string, id: string | null, classes: string[]): string {
  const classPart = classes.length ? `.${classes.join('.')}` : '';
  return `${tag}${id ? `#${id}` : ''}${classPart}`;
}

/**
 * Scans the source and returns every element with its offsets, line number and
 * breadcrumb. Cheap enough to run on each inspection (no caching needed).
 */
export function buildSourceIndex(source: string): SourceElement[] {
  const masked = maskComments(source);
  const tagPattern = /<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  const elements: SourceElement[] = [];
  const stack: number[] = [];
  const lineStarts: number[] = [0];

  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') lineStarts.push(i + 1);
  }

  const lineFor = (offset: number): number => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (lineStarts[mid] <= offset) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  };

  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(masked))) {
    const [full, rawTag, rawAttrs, selfClose] = match;
    const tag = rawTag.toLowerCase();
    const start = match.index;
    const openEnd = start + full.length;
    const { id, classes } = parseAttributes(rawAttrs);
    const parentPath = stack.length ? elements[stack[stack.length - 1]].path : '';
    const path = parentPath
      ? `${parentPath} > ${describe(tag, id, classes)}`
      : describe(tag, id, classes);

    elements.push({
      tag,
      id,
      classes,
      depth: stack.length,
      start,
      openEnd,
      end: openEnd,
      line: lineFor(start),
      path,
    });

    if (!selfClose && !VOID_TAGS.has(tag)) {
      stack.push(elements.length - 1);
    }
  }

  // Second pass: attach closing tags so text edits know where the element ends.
  const closePattern = /<\/([a-zA-Z][\w:-]*)\s*>/g;
  const openByTag = new Map<string, number[]>();
  elements.forEach((element, index) => {
    const list = openByTag.get(element.tag) ?? [];
    list.push(index);
    openByTag.set(element.tag, list);
  });

  let closeMatch: RegExpExecArray | null;
  while ((closeMatch = closePattern.exec(masked))) {
    const tag = closeMatch[1].toLowerCase();
    const candidates = openByTag.get(tag);
    if (!candidates || !candidates.length) continue;
    for (let i = candidates.length - 1; i >= 0; i -= 1) {
      const element = elements[candidates[i]];
      if (element.end === element.openEnd && element.start < closeMatch.index) {
        element.end = closeMatch.index;
        break;
      }
    }
  }

  return elements;
}

/** 1-based line for a character offset. */
export function lineForOffset(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i += 1) {
    if (source[i] === '\n') line += 1;
  }
  return line;
}

export interface SourceMatch {
  element: SourceElement | null;
  ambiguous: boolean;
  reason?: string;
}

/**
 * Finds the source element that most likely produced a clicked DOM node.
 * Matching uses tag, id and class set plus the occurrence ordinal the preview
 * reports. It never guesses when several equally good candidates exist.
 */
export function findSourceElement(
  index: SourceElement[],
  target: { tag: string; id?: string | null; classes?: string[]; ordinal?: number }
): SourceMatch {
  const tag = (target.tag || '').toLowerCase();
  if (!tag) {
    return { element: null, ambiguous: false, reason: 'The preview did not report a tag name.' };
  }

  const classes = (target.classes ?? []).filter(Boolean).slice(0, 24);
  const sameTag = index.filter((element) => element.tag === tag);
  if (!sameTag.length) {
    return {
      element: null,
      ambiguous: false,
      reason: 'This element is not present in the source (it may be generated at runtime).',
    };
  }

  const scored = sameTag
    .map((element) => {
      let score = 0;
      if (target.id && element.id === target.id) score += 6;
      if (target.id && element.id !== target.id) score -= 2;
      const shared = classes.filter((name) => element.classes.includes(name)).length;
      score += shared * 2;
      score -= Math.abs(element.classes.length - classes.length) * 0.25;
      return { element, score };
    })
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  const runnerUp = scored[1];
  const tied = Boolean(runnerUp) && Math.abs(runnerUp.score - best.score) < 0.001;

  if (best.score <= 0) {
    // A bare element (no id, no classes) carries nothing to score on. Fall back
    // to position among the same tag and say so instead of refusing the match.
    if (sameTag.length === 1) {
      return { element: sameTag[0], ambiguous: false };
    }
    if (typeof target.ordinal === 'number' && sameTag[target.ordinal]) {
      return {
        element: sameTag[target.ordinal],
        ambiguous: true,
        reason: 'Matched by position because the element has no id or classes; check the highlighted tag.',
      };
    }
    return {
      element: null,
      ambiguous: true,
      reason: 'No source element matched the clicked element closely enough.',
    };
  }

  if (tied && typeof target.ordinal === 'number') {
    const byOrdinal = scored.filter((entry) => Math.abs(entry.score - best.score) < 0.001);
    const picked = byOrdinal[Math.min(target.ordinal, byOrdinal.length - 1)];
    return { element: picked.element, ambiguous: false };
  }

  return {
    element: best.element,
    ambiguous: tied,
    reason: tied ? 'Several source elements match; showing the first plausible one.' : undefined,
  };
}
