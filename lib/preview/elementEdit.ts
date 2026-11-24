import type { SourceElement } from '@/lib/preview/sourceMap';

/**
 * Safe, local source edits for the visual quick editor.
 *
 * Every edit is expressed as a single change range inside the element's opening
 * tag (or its text run). Nothing here rewrites a document wholesale: the caller
 * applies the returned change through the editor so undo/redo keeps working.
 */

export interface StylePatch {
  color?: string;
  backgroundColor?: string;
  padding?: string;
  margin?: string;
  borderRadius?: string;
  fontSize?: string;
  width?: string;
  height?: string;
}

export interface ElementEditRequest {
  text?: string | null;
  styles?: StylePatch;
}

export interface ElementEditResult {
  ok: boolean;
  from: number;
  to: number;
  insert: string;
  warnings: string[];
  error?: string;
}

const CSS_PROPERTY: Record<keyof StylePatch, string> = {
  color: 'color',
  backgroundColor: 'background-color',
  padding: 'padding',
  margin: 'margin',
  borderRadius: 'border-radius',
  fontSize: 'font-size',
  width: 'width',
  height: 'height',
};

const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]{3,20}|transparent|currentColor)$/i;
const LENGTH_PATTERN = /^(auto|0|-?\d*\.?\d+(px|rem|em|%|vh|vw|ch|pt)|calc\([^;<>{}]+\))$/i;
const MULTI_LENGTH_PATTERN =
  /^(auto|0|-?\d*\.?\d+(px|rem|em|%|vh|vw|ch|pt))(\s+(auto|-?\d*\.?\d+(px|rem|em|%|vh|vw|ch|pt))){0,3}$/i;

/** Validates a value for a supported property. Returns the normalised value. */
export function validateCssValue(
  property: keyof StylePatch,
  raw: string
): { ok: boolean; value: string; error?: string } {
  const value = raw.trim();
  if (!value) return { ok: true, value: '' };
  if (value.length > 80) return { ok: false, value, error: 'Value is too long.' };
  if (/[;{}<>]/.test(value)) {
    return { ok: false, value, error: 'Value contains characters that are not allowed here.' };
  }

  if (property === 'color' || property === 'backgroundColor') {
    return COLOR_PATTERN.test(value)
      ? { ok: true, value }
      : { ok: false, value, error: 'Use a hex, rgb(), hsl() or named colour.' };
  }

  if (property === 'padding' || property === 'margin') {
    return MULTI_LENGTH_PATTERN.test(value)
      ? { ok: true, value }
      : { ok: false, value, error: 'Use up to four lengths, e.g. 12px or 8px 16px.' };
  }

  return LENGTH_PATTERN.test(value)
    ? { ok: true, value }
    : { ok: false, value, error: 'Use a length such as 12px, 1.5rem or 50%.' };
}

function parseStyleAttribute(openTag: string): { declarations: Map<string, string>; styleAttr: string | null } {
  const declarations = new Map<string, string>();
  const match = /\bstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(openTag);
  const raw = match ? (match[2] ?? match[3] ?? '') : '';
  if (raw) {
    for (const part of raw.split(';')) {
      const index = part.indexOf(':');
      if (index === -1) continue;
      const name = part.slice(0, index).trim().toLowerCase();
      const value = part.slice(index + 1).trim();
      if (name && value) declarations.set(name, value);
    }
  }
  return { declarations, styleAttr: match ? match[0] : null };
}

function serialiseDeclarations(declarations: Map<string, string>): string {
  return Array.from(declarations.entries())
    .map(([name, value]) => `${name}: ${value}`)
    .join('; ');
}

/**
 * Builds the single change that applies `request` to `element`.
 * Refuses text edits on elements that contain markup, and reports why.
 */
export function buildElementEdit(
  source: string,
  element: SourceElement,
  request: ElementEditRequest
): ElementEditResult {
  const warnings: string[] = [];
  const openTag = source.slice(element.start, element.openEnd);
  if (!openTag.startsWith('<')) {
    return {
      ok: false,
      from: element.start,
      to: element.openEnd,
      insert: '',
      warnings,
      error: 'The source offset for this element no longer matches the document.',
    };
  }

  const styleEntries: Array<[string, string]> = [];
  const styles = request.styles ?? {};
  for (const key of Object.keys(styles) as Array<keyof StylePatch>) {
    const raw = styles[key];
    if (raw === undefined) continue;
    const validated = validateCssValue(key, raw);
    if (!validated.ok) {
      return {
        ok: false,
        from: element.start,
        to: element.openEnd,
        insert: '',
        warnings,
        error: validated.error ?? 'Invalid CSS value.',
      };
    }
    styleEntries.push([CSS_PROPERTY[key], validated.value]);
  }

  let nextOpenTag = openTag;
  if (styleEntries.length) {
    const { declarations, styleAttr } = parseStyleAttribute(openTag);
    for (const [name, value] of styleEntries) {
      if (value) declarations.set(name, value);
      else declarations.delete(name);
    }
    const serialised = serialiseDeclarations(declarations);
    if (styleAttr) {
      nextOpenTag = openTag.replace(styleAttr, `style="${serialised}"`);
    } else {
      const selfClosing = /\/>$/.test(openTag);
      const insertAt = selfClosing ? openTag.length - 2 : openTag.length - 1;
      nextOpenTag = `${openTag.slice(0, insertAt)} style="${serialised}"${openTag.slice(insertAt)}`;
    }
  }

  const wantsText = typeof request.text === 'string';
  const innerStart = element.openEnd;
  const innerEnd = element.end;
  const hasChildren = innerEnd > innerStart && /<[a-zA-Z!/]/.test(source.slice(innerStart, innerEnd));

  if (wantsText) {
    if (hasChildren) {
      warnings.push('This element contains other markup, so its text was left untouched.');
    } else if (innerEnd <= innerStart) {
      warnings.push('This element has no closing tag, so its text cannot be edited safely.');
    }
  }

  const applyText = wantsText && !hasChildren && innerEnd > innerStart;
  const textValue = (request.text ?? '').slice(0, 2000);

  if (nextOpenTag !== openTag && applyText) {
    // Two separate ranges: rewrite the opening tag, then the text run.
    // The caller applies them in one transaction so undo treats it as a step.
    return {
      ok: true,
      from: element.start,
      to: innerEnd,
      insert: `${nextOpenTag}${textValue}`,
      warnings,
    };
  }

  if (nextOpenTag !== openTag) {
    return { ok: true, from: element.start, to: element.openEnd, insert: nextOpenTag, warnings };
  }

  if (applyText) {
    return { ok: true, from: innerStart, to: innerEnd, insert: textValue, warnings };
  }

  return {
    ok: false,
    from: element.start,
    to: element.openEnd,
    insert: '',
    warnings,
    error: warnings.length ? warnings[0] : 'Nothing to change.',
  };
}

/** Compact style summary for the quick editor's "current value" hints. */
export function summariseStyle(styles: Record<string, string>): string {
  const parts: string[] = [];
  if (styles.color) parts.push(`text ${styles.color}`);
  if (styles.backgroundColor && styles.backgroundColor !== 'rgba(0, 0, 0, 0)') {
    parts.push(`bg ${styles.backgroundColor}`);
  }
  if (styles.fontSize) parts.push(styles.fontSize);
  return parts.join(' · ') || 'No inline styling';
}
