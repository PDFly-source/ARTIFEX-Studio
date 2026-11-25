/**
 * CSS analysis for the merge engine.
 *
 * Scans rule boundaries while respecting comments and strings, so a brace or a
 * semicolon inside `content: "}"` never confuses the parser.
 */

export interface CssRule {
  selector: string;
  selectors: string[];
  body: string;
  /** Offset of the first selector character. */
  start: number;
  /** Offset just past the closing brace. */
  end: number;
}

export interface CssAnalysis {
  rules: CssRule[];
  keyframes: string[];
  customProperties: string[];
  broadSelectors: string[];
}

const BROAD_SELECTORS = new Set([
  '*', 'html', 'body', ':root', 'div', 'span', 'a', 'p', 'button', 'input',
  'img', 'ul', 'li', 'h1', 'h2', 'h3', 'section', 'header', 'footer',
]);

function splitSelectors(prelude: string): string[] {
  return prelude
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function parseCss(css: string): CssAnalysis {
  const rules: CssRule[] = [];
  const keyframes: string[] = [];
  const customProperties = new Set<string>();
  const broadSelectors = new Set<string>();

  let index = 0;
  let preludeStart = 0;

  while (index < css.length) {
    const char = css[index];

    if (char === '/' && css[index + 1] === '*') {
      const end = css.indexOf('*/', index + 2);
      index = end === -1 ? css.length : end + 2;
      continue;
    }

    if (char === '"' || char === "'") {
      const quote = char;
      index += 1;
      while (index < css.length && css[index] !== quote) {
        if (css[index] === '\\') index += 1;
        index += 1;
      }
      index += 1;
      continue;
    }

    if (char === '{') {
      const prelude = css.slice(preludeStart, index).trim();
      // Find the matching close brace, skipping nested blocks and strings.
      let depth = 1;
      let cursor = index + 1;
      while (cursor < css.length && depth > 0) {
        const next = css[cursor];
        if (next === '/' && css[cursor + 1] === '*') {
          const end = css.indexOf('*/', cursor + 2);
          cursor = end === -1 ? css.length : end + 2;
          continue;
        }
        if (next === '"' || next === "'") {
          const quote = next;
          cursor += 1;
          while (cursor < css.length && css[cursor] !== quote) {
            if (css[cursor] === '\\') cursor += 1;
            cursor += 1;
          }
          cursor += 1;
          continue;
        }
        if (next === '{') depth += 1;
        if (next === '}') depth -= 1;
        cursor += 1;
      }
      const bodyEnd = depth === 0 ? cursor - 1 : css.length;
      const body = css.slice(index + 1, bodyEnd);

      if (/^@keyframes\s+/i.test(prelude)) {
        keyframes.push(prelude.replace(/^@keyframes\s+/i, '').trim());
      } else if (!prelude.startsWith('@')) {
        const selectors = splitSelectors(prelude);
        rules.push({ selector: prelude, selectors, body, start: preludeStart, end: cursor });
        for (const selector of selectors) {
          const first = selector.split(/[\s>+~]/)[0].trim();
          if (BROAD_SELECTORS.has(first)) broadSelectors.add(first);
        }
      }

      for (const match of body.matchAll(/(--[a-z0-9-]+)\s*:/gi)) {
        customProperties.add(match[1]);
      }

      index = cursor;
      preludeStart = cursor;
      continue;
    }

    if (char === ';' || char === '}') {
      preludeStart = index + 1;
    }
    index += 1;
  }

  return {
    rules,
    keyframes,
    customProperties: [...customProperties],
    broadSelectors: [...broadSelectors],
  };
}

export interface CssCollision {
  kind: 'selector' | 'keyframes' | 'custom-property' | 'broad-selector';
  value: string;
  detail: string;
}

export function detectCssCollisions(original: CssAnalysis, incoming: CssAnalysis): CssCollision[] {
  const collisions: CssCollision[] = [];
  const originalSelectors = new Set(original.rules.flatMap((rule) => rule.selectors));
  const seenIncoming = new Set<string>();

  for (const rule of incoming.rules) {
    for (const selector of rule.selectors) {
      if (originalSelectors.has(selector) && !seenIncoming.has(selector)) {
        collisions.push({
          kind: 'selector',
          value: selector,
          detail: 'This selector already exists in the artifact; the new rule would override it.',
        });
        seenIncoming.add(selector);
      }
    }
  }

  const originalKeyframes = new Set(original.keyframes);
  for (const name of incoming.keyframes) {
    if (originalKeyframes.has(name)) {
      collisions.push({
        kind: 'keyframes',
        value: name,
        detail: 'An animation with this name already exists; the later definition wins.',
      });
    }
  }

  const originalProps = new Set(original.customProperties);
  for (const prop of incoming.customProperties) {
    if (originalProps.has(prop)) {
      collisions.push({
        kind: 'custom-property',
        value: prop,
        detail: 'This custom property is already defined and would be redefined globally.',
      });
    }
  }

  for (const broad of incoming.broadSelectors) {
    collisions.push({
      kind: 'broad-selector',
      value: broad,
      detail: 'A broad selector can affect existing markup; namespace isolation is recommended.',
    });
  }

  return collisions;
}

/** Rewrites selectors and keyframe references with a namespace prefix. */
export function namespaceCss(
  css: string,
  prefix: string
): { css: string; mapping: Array<{ from: string; to: string }> } {
  const analysis = parseCss(css);
  const mapping: Array<{ from: string; to: string }> = [];
  let output = css;

  // Rewrite from the end so earlier offsets stay valid.
  const rules = [...analysis.rules].sort((a, b) => b.start - a.start);
  for (const rule of rules) {
    const rewritten = rule.selectors
      .map((selector) => {
        if (selector.startsWith('@') || selector.startsWith(':root')) return selector;
        const scoped = `.${prefix} ${selector}`;
        mapping.push({ from: selector, to: scoped });
        return scoped;
      })
      .join(', ');
    output = `${output.slice(0, rule.start)}${rewritten}${output.slice(rule.start + rule.selector.length)}`;
  }

  for (const name of analysis.keyframes) {
    const scoped = `${prefix}-${name}`;
    output = output.replace(new RegExp(`@keyframes\\s+${name}\\b`, 'g'), `@keyframes ${scoped}`);
    output = output.replace(new RegExp(`animation-name\\s*:\\s*${name}\\b`, 'g'), `animation-name: ${scoped}`);
    output = output.replace(new RegExp(`animation\\s*:\\s*([^;]*?)\\b${name}\\b`, 'g'), `animation: $1${scoped}`);
    mapping.push({ from: name, to: scoped });
  }

  return { css: output, mapping };
}
