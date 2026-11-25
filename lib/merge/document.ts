/**
 * Structural HTML scanning for the merge engine.
 *
 * This is a hand-written tokenizer, not a pile of regular expressions: it walks
 * the source once, tracks quotes, comments, raw-text elements (script/style)
 * and nesting, and reports exact offsets. The browser's DOMParser is not used
 * because it cannot report where in the source a node came from, and the merge
 * engine must edit the original bytes.
 */

export interface ElementRef {
  tag: string;
  id: string | null;
  classes: string[];
  /** Offset of '<' of the start tag. */
  start: number;
  /** Offset just past '>' of the start tag. */
  openEnd: number;
  /** Offset just past the matching close tag (or openEnd for void/unclosed). */
  end: number;
  depth: number;
  path: string;
  selfClosing: boolean;
}

export interface SourceBlock {
  kind: 'style' | 'script';
  /** Offset of '<style' / '<script'. */
  start: number;
  /** Offset of the first content character. */
  contentStart: number;
  /** Offset just past the last content character. */
  contentEnd: number;
  /** Offset just past the closing tag. */
  end: number;
  attrs: string;
}

export interface ParsedDocument {
  source: string;
  bodyContentStart: number | null;
  bodyContentEnd: number | null;
  headContentStart: number | null;
  headContentEnd: number | null;
  elements: ElementRef[];
  blocks: SourceBlock[];
  hasViewport: boolean;
  title: string | null;
  doctype: boolean;
}

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

const RAW_TEXT_TAGS = new Set(['script', 'style', 'textarea', 'title']);

function readAttributes(source: string, from: number, to: number) {
  const attrs = source.slice(from, to);
  const idMatch = attrs.match(/\bid\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const classMatch = attrs.match(/\bclass\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const id = idMatch ? (idMatch[2] ?? idMatch[3] ?? idMatch[4] ?? '').trim() || null : null;
  const rawClasses = classMatch
    ? (classMatch[2] ?? classMatch[3] ?? classMatch[4] ?? '').trim()
    : '';
  return {
    id,
    classes: rawClasses ? rawClasses.split(/\s+/).filter(Boolean) : [],
  };
}

/** Reads one tag starting at '<'. Returns the end offset and whether it closes. */
function readTag(source: string, at: number) {
  let index = at + 1;
  let closing = false;
  if (source[index] === '/') {
    closing = true;
    index += 1;
  }
  const nameStart = index;
  while (index < source.length && /[A-Za-z0-9:-]/.test(source[index])) index += 1;
  const name = source.slice(nameStart, index).toLowerCase();
  const attrsStart = index;
  let quote: string | null = null;
  while (index < source.length) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      break;
    }
    index += 1;
  }
  const attrsEnd = index;
  const selfClosing = source[attrsEnd - 1] === '/';
  return {
    name,
    closing,
    attrsStart,
    attrsEnd,
    selfClosing,
    end: Math.min(index + 1, source.length),
  };
}

export function parseDocument(source: string): ParsedDocument {
  const elements: ElementRef[] = [];
  const blocks: SourceBlock[] = [];
  const stack: Array<{ tag: string; element: ElementRef | null }> = [];
  let index = 0;
  let bodyContentStart: number | null = null;
  let bodyContentEnd: number | null = null;
  let headContentStart: number | null = null;
  let headContentEnd: number | null = null;
  let title: string | null = null;
  let hasViewport = false;
  const doctype = /^\s*<!doctype/i.test(source);

  const closeElement = (element: ElementRef, end: number) => {
    element.end = end;
  };

  while (index < source.length) {
    const nextTag = source.indexOf('<', index);
    if (nextTag === -1) break;

    // Comments are skipped wholesale so their contents never look like tags.
    if (source.startsWith('<!--', nextTag)) {
      const commentEnd = source.indexOf('-->', nextTag + 4);
      index = commentEnd === -1 ? source.length : commentEnd + 3;
      continue;
    }

    if (source.startsWith('<!', nextTag) || source.startsWith('<?', nextTag)) {
      const declarationEnd = source.indexOf('>', nextTag);
      index = declarationEnd === -1 ? source.length : declarationEnd + 1;
      continue;
    }

    const tag = readTag(source, nextTag);
    if (!tag.name) {
      index = nextTag + 1;
      continue;
    }

    if (tag.closing) {
      index = tag.end;
      // Pop to the matching open element, tolerating unbalanced markup.
      for (let depth = stack.length - 1; depth >= 0; depth -= 1) {
        if (stack[depth].tag === tag.name) {
          for (let extra = stack.length - 1; extra > depth; extra -= 1) {
            const orphan = stack[extra];
            if (orphan.element) closeElement(orphan.element, nextTag);
          }
          const entry = stack[depth];
          if (entry.element) closeElement(entry.element, tag.end);
          stack.length = depth;
          if (tag.name === 'body') bodyContentEnd = nextTag;
          if (tag.name === 'head') headContentEnd = nextTag;
          break;
        }
      }
      continue;
    }

    const attrs = source.slice(tag.attrsStart, tag.attrsEnd);
    const { id, classes } = readAttributes(source, tag.attrsStart, tag.attrsEnd);
    if (tag.name === 'meta' && /name\s*=\s*["']?viewport/i.test(attrs)) hasViewport = true;

    const isVoid = VOID_TAGS.has(tag.name) || tag.selfClosing;
    const parentPath = stack
      .map((entry) => entry.tag)
      .filter((name) => name !== 'html')
      .join(' > ');
    const element: ElementRef = {
      tag: tag.name,
      id,
      classes,
      start: nextTag,
      openEnd: tag.end,
      end: tag.end,
      depth: stack.length,
      path: `${parentPath ? `${parentPath} > ` : ''}${tag.name}${id ? `#${id}` : ''}`,
      selfClosing: isVoid,
    };
    elements.push(element);

    if (tag.name === 'body') bodyContentStart = tag.end;
    if (tag.name === 'head') headContentStart = tag.end;

    if (RAW_TEXT_TAGS.has(tag.name)) {
      const closeToken = `</${tag.name}`;
      const closeAt = source.toLowerCase().indexOf(closeToken, tag.end);
      const contentEnd = closeAt === -1 ? source.length : closeAt;
      const closeEnd = closeAt === -1 ? source.length : source.indexOf('>', closeAt) + 1;
      if (tag.name === 'title') title = source.slice(tag.end, contentEnd).trim() || null;
      if (tag.name === 'style' || tag.name === 'script') {
        blocks.push({
          kind: tag.name,
          start: nextTag,
          contentStart: tag.end,
          contentEnd,
          end: closeEnd || contentEnd,
          attrs,
        });
      }
      element.end = closeEnd || contentEnd;
      index = closeEnd || contentEnd;
      continue;
    }

    if (!isVoid) stack.push({ tag: tag.name, element });
    index = tag.end;
  }

  // Anything still open ends at the end of the source.
  for (const entry of stack) {
    if (entry.element && entry.element.end === entry.element.openEnd) {
      closeElement(entry.element, source.length);
    }
  }

  return {
    source,
    bodyContentStart,
    bodyContentEnd,
    headContentStart,
    headContentEnd,
    elements,
    blocks,
    hasViewport,
    title,
    doctype,
  };
}

export function findElementsBySelector(doc: ParsedDocument, selector: string): ElementRef[] {
  const trimmed = selector.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('#')) {
    const id = trimmed.slice(1).split(/[\s.:>#[]/)[0];
    return doc.elements.filter((element) => element.id === id);
  }
  if (trimmed.startsWith('.')) {
    const className = trimmed.slice(1).split(/[\s.:>#[]/)[0];
    return doc.elements.filter((element) => element.classes.includes(className));
  }
  const tag = trimmed.split(/[\s.:>#[]/)[0].toLowerCase();
  return doc.elements.filter((element) => element.tag === tag);
}
