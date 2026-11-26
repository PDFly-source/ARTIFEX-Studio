import { findElementsBySelector, parseDocument, type ParsedDocument } from '@/lib/merge/document';
import { detectCssCollisions, namespaceCss, parseCss, type CssCollision } from '@/lib/merge/css';
import { analyzeScript, detectScriptCollisions, type ScriptCollision } from '@/lib/merge/script';
import { resolvePlaceholders, stripPlaceholders, type PlaceholderDecision } from '@/lib/merge/placeholders';
import {
  applyIdRenames,
  detectIdCollisions,
  type IdCollision,
} from '@/lib/merge/collisions';

export type MergeTargetMode = 'append' | 'before' | 'after' | 'inside' | 'replace';

export interface Edit {
  from: number;
  to: number;
  insert: string;
}

export interface MergeSelection {
  html: boolean;
  css: boolean;
  js: boolean;
}

export interface MergeOptions {
  target?: { mode: MergeTargetMode; selector?: string };
  /** Wraps incoming CSS in a namespace when it would otherwise leak. */
  namespaceClasses?: boolean;
  namespacePrefix?: string;
  /** Applies the proposed duplicate-id renames to the incoming fragment. */
  acceptIdRenames?: boolean;
}

export interface MergePlan {
  ok: boolean;
  blockedReason?: string;
  html: {
    mode: MergeTargetMode;
    snippet: string;
    offset: number;
    targetPath?: string;
    notes: string[];
  };
  css: {
    snippet: string;
    collisions: CssCollision[];
    namespacePrefix?: string;
    mapping: Array<{ from: string; to: string }>;
  };
  js: { snippet: string; collisions: ScriptCollision[]; dependencies: string[] };
  /** Individually selectable edits, so a merge can be accepted in parts. */
  edits: { html: Edit | null; css: Edit | null; js: Edit | null };
  placeholders: PlaceholderDecision[];
  idCollisions: IdCollision[];
  idRenames: Array<{ from: string; to: string }>;
  warnings: string[];
  merged: string;
  summary: {
    originalBytes: number;
    snippetBytes: number;
    mergedBytes: number;
    addedLines: number;
    removedBytes: number;
  };
}

const EMPTY_PLAN = (original: string, snippet: string): MergePlan => ({
  ok: false,
  html: { mode: 'append', snippet: '', offset: 0, notes: [] },
  css: { snippet: '', collisions: [], mapping: [] },
  js: { snippet: '', collisions: [], dependencies: [] },
  edits: { html: null, css: null, js: null },
  placeholders: [],
  idCollisions: [],
  idRenames: [],
  warnings: [],
  merged: original,
  summary: {
    originalBytes: original.length,
    snippetBytes: snippet.length,
    mergedBytes: original.length,
    addedLines: 0,
    removedBytes: 0,
  },
});

function extractParts(snippet: string, doc: ParsedDocument) {
  const css = doc.blocks.filter((block) => block.kind === 'style').map((block) => snippet.slice(block.contentStart, block.contentEnd)).join('\n').trim();
  const js = doc.blocks.filter((block) => block.kind === 'script').map((block) => snippet.slice(block.contentStart, block.contentEnd)).join('\n').trim();

  let html = snippet;
  for (const block of [...doc.blocks].sort((a, b) => b.start - a.start)) {
    html = `${html.slice(0, block.start)}${html.slice(block.end)}`;
  }
  html = html
    .replace(/^\s*<!doctype[^>]*>/i, '')
    .replace(/<\/?html(\s[^>]*)?>/gi, '')
    .replace(/<head(\s[^>]*)?>[\s\S]*?<\/head>/gi, '')
    .replace(/<\/?body(\s[^>]*)?>/gi, '')
    .trim();

  return { css, js, html };
}

function hashPrefix(input: string): string {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `artx-${(hash >>> 0).toString(36).slice(0, 6)}`;
}

function lineCount(text: string): number {
  return text ? text.split('\n').length : 0;
}

export function buildMergePlan(original: string, snippet: string, options: MergeOptions = {}): MergePlan {
  const plan = EMPTY_PLAN(original, snippet);
  const trimmedSnippet = snippet.trim();

  if (!trimmedSnippet) {
    plan.blockedReason = 'Paste the new feature snippet first.';
    return plan;
  }

  const originalDoc = parseDocument(original);
  const snippetDoc = parseDocument(trimmedSnippet);
  const parts = extractParts(trimmedSnippet, snippetDoc);
  const hasExplicitTarget = Boolean(options.target?.selector);

  const placeholderResult = resolvePlaceholders(parts.html, hasExplicitTarget);
  plan.placeholders = placeholderResult.decisions;
  if (placeholderResult.ambiguous) {
    plan.blockedReason = placeholderResult.reason;
    plan.warnings.push(
      'Nothing was changed. The original document is untouched until a target is chosen.'
    );
    return plan;
  }

  let htmlFragment = stripPlaceholders(parts.html, 'html').trim();

  // Duplicate ids: propose deterministic renames and apply them when allowed.
  plan.idCollisions = detectIdCollisions(originalDoc, parseDocument(htmlFragment));
  const idRenames = plan.idCollisions.map((collision) => ({
    from: collision.id,
    to: collision.proposed,
  }));
  if (options.acceptIdRenames !== false && idRenames.length) {
    const renamed = applyIdRenames(htmlFragment, idRenames);
    htmlFragment = renamed.fragment;
    plan.idRenames = idRenames;
    plan.warnings.push(...renamed.warnings);
  }

  const cssAnalysisOriginal = parseCss(
    originalDoc.blocks.filter((block) => block.kind === 'style').map((block) => original.slice(block.contentStart, block.contentEnd)).join('\n')
  );
  const incomingCss = stripPlaceholders(parts.css, 'css').trim();
  const cssAnalysisIncoming = parseCss(incomingCss);
  plan.css.collisions = detectCssCollisions(cssAnalysisOriginal, cssAnalysisIncoming);

  let cssToInsert = incomingCss;
  // Namespacing is opt-out rather than opt-in: a real collision is a reason to
  // scope the new rules, and the plan says when that happened.
  const needsNamespace =
    options.namespaceClasses !== false &&
    (plan.css.collisions.some((collision) => collision.kind === 'broad-selector') ||
      plan.css.collisions.some((collision) => collision.kind === 'selector'));
  if (needsNamespace && cssToInsert) {
    const prefix = options.namespacePrefix || hashPrefix(trimmedSnippet);
    const scoped = namespaceCss(cssToInsert, prefix);
    cssToInsert = scoped.css;
    plan.css.namespacePrefix = prefix;
    plan.css.mapping = scoped.mapping;
    plan.warnings.push(
      `New rules were scoped under .${prefix} because they collide with existing selectors. You can turn scoping off before accepting.`
    );
  }
  plan.css.snippet = cssToInsert;

  const originalScript = originalDoc.blocks
    .filter((block) => block.kind === 'script')
    .map((block) => original.slice(block.contentStart, block.contentEnd))
    .join('\n');
  const jsToInsert = stripPlaceholders(parts.js, 'js').trim();
  plan.js.snippet = jsToInsert;
  if (jsToInsert) {
    plan.js.collisions = detectScriptCollisions(
      analyzeScript(originalScript),
      analyzeScript(jsToInsert)
    );
  }

  // Target resolution.
  const mode: MergeTargetMode = options.target?.mode ?? 'append';
  let offset = originalDoc.bodyContentEnd ?? original.length;
  let targetPath: string | undefined;

  if (options.target?.selector) {
    const matches = findElementsBySelector(originalDoc, options.target.selector);
    if (!matches.length) {
      plan.blockedReason = `No element matches "${options.target.selector}" in this artifact.`;
      return plan;
    }
    if (matches.length > 1 && mode !== 'inside') {
      plan.warnings.push(
        `"${options.target.selector}" matches ${matches.length} elements; the first one is used.`
      );
    }
    const element = matches[0];
    targetPath = element.path;
    offset =
      mode === 'before'
        ? element.start
        : mode === 'after'
          ? element.end
          : mode === 'inside'
            ? element.openEnd
            : mode === 'replace'
              ? element.start
              : offset;
  } else if (mode !== 'append') {
    plan.blockedReason = 'Choose the element this update should target.';
    return plan;
  } else {
    plan.html.notes.push('No target was given, so the snippet is proposed at the end of the body.');
  }

  if (!htmlFragment && !cssToInsert && !jsToInsert) {
    plan.blockedReason = 'The snippet does not contain any HTML, CSS or JavaScript to merge.';
    return plan;
  }

  // Build the merged document from the end so offsets stay valid.
  const edits: Edit[] = [];
  const recorded: { html: Edit | null; css: Edit | null; js: Edit | null } = {
    html: null,
    css: null,
    js: null,
  };

  if (htmlFragment) {
    if (mode === 'replace' && options.target?.selector) {
      const element = findElementsBySelector(originalDoc, options.target.selector)[0];
      edits.push({ from: element.start, to: element.end, insert: htmlFragment });
    } else {
      edits.push({ from: offset, to: offset, insert: `\n${htmlFragment}\n` });
    }
    recorded.html = edits[edits.length - 1];
  }

  if (cssToInsert) {
    const styleBlock = [...originalDoc.blocks].filter((block) => block.kind === 'style').pop();
    if (styleBlock) {
      edits.push({ from: styleBlock.contentEnd, to: styleBlock.contentEnd, insert: `\n${cssToInsert}\n` });
    } else if (originalDoc.headContentEnd !== null) {
      edits.push({ from: originalDoc.headContentEnd, to: originalDoc.headContentEnd, insert: `\n<style>\n${cssToInsert}\n</style>\n` });
    } else {
      plan.warnings.push('No <head> found, so the new styles are placed at the top of the document.');
      edits.push({ from: 0, to: 0, insert: `<style>\n${cssToInsert}\n</style>\n` });
    }
    recorded.css = edits[edits.length - 1];
  }

  if (jsToInsert) {
    const scriptBlock = [...originalDoc.blocks].filter((block) => block.kind === 'script').pop();
    if (scriptBlock) {
      edits.push({ from: scriptBlock.contentEnd, to: scriptBlock.contentEnd, insert: `\n${jsToInsert}\n` });
    } else if (originalDoc.bodyContentEnd !== null) {
      edits.push({ from: originalDoc.bodyContentEnd, to: originalDoc.bodyContentEnd, insert: `\n<script>\n${jsToInsert}\n</script>\n` });
    } else {
      edits.push({ from: original.length, to: original.length, insert: `\n<script>\n${jsToInsert}\n</script>\n` });
    }
    recorded.js = edits[edits.length - 1];
  }

  // Static dependency signals. These are heuristics: they flag a likely gap,
  // they do not prove the snippet runs.
  const dependencies: string[] = [];
  if (jsToInsert) {
    const mergedIds = new Set(
      parseDocument(`${original}${htmlFragment}`)
        .elements.map((element) => element.id)
        .filter((id): id is string => Boolean(id))
    );
    const mergedClasses = new Set(
      parseDocument(`${original}${htmlFragment}`)
        .elements.flatMap((element) => element.classes)
    );
    for (const match of jsToInsert.matchAll(/getElementById\(\s*['"]([^'"]+)['"]/g)) {
      if (!mergedIds.has(match[1])) {
        dependencies.push(`The snippet calls getElementById('${match[1]}') but no element with that id exists.`);
      }
    }
    for (const match of jsToInsert.matchAll(/querySelector\(\s*['"]#([A-Za-z][\w-]*)['"]/g)) {
      if (!mergedIds.has(match[1])) {
        dependencies.push(`The snippet queries #${match[1]}, which is not in the merged document.`);
      }
    }
    for (const match of jsToInsert.matchAll(/querySelector(?:All)?\(\s*['"]\.([A-Za-z][\w-]*)['"]/g)) {
      if (!mergedClasses.has(match[1])) {
        dependencies.push(`The snippet queries .${match[1]}, which no element in the merged document uses.`);
      }
    }
    if (/DOMContentLoaded/.test(jsToInsert) && /DOMContentLoaded/.test(originalScript)) {
      dependencies.push('Both the artifact and the snippet register DOMContentLoaded handlers; check the run order.');
    }
    if (/\b(import|export)\s/.test(jsToInsert) || /\brequire\(/.test(jsToInsert)) {
      dependencies.push('The snippet uses module syntax, which does not run inside a classic script tag.');
    }
  }
  plan.js.dependencies = dependencies;
  if (dependencies.length) {
    plan.warnings.push('Static checks only: review these before accepting, then verify in the preview.');
  }

  // Dependency and quality warnings that parsing alone cannot settle.
  if (jsToInsert && /\$\(|\bjQuery\b/.test(jsToInsert) && !/jquery/i.test(original)) {
    plan.warnings.push('The snippet uses jQuery but the artifact does not include it.');
  }
  if (/\bclass\s+[A-Za-z_$]/.test(jsToInsert) && /\bvar\s+/.test(originalScript)) {
    plan.warnings.push('The snippet mixes class syntax with legacy script code; check the target browsers.');
  }
  if (!plan.warnings.some((warning) => warning.includes('override')) && plan.css.collisions.some((collision) => collision.kind === 'selector')) {
    plan.warnings.push('Some new CSS selectors already exist; review the overrides before applying.');
  }

  const merged = [...edits]
    .sort((a, b) => b.from - a.from)
    .reduce((source, edit) => `${source.slice(0, edit.from)}${edit.insert}${source.slice(edit.to)}`, original);

  plan.ok = true;
  plan.html = { mode, snippet: htmlFragment, offset, targetPath, notes: plan.html.notes };
  plan.edits = recorded;
  plan.merged = merged;
  plan.summary = {
    originalBytes: original.length,
    snippetBytes: trimmedSnippet.length,
    mergedBytes: merged.length,
    addedLines: Math.max(0, lineCount(merged) - lineCount(original)),
    removedBytes: Math.max(0, original.length - merged.length),
  };

  return plan;
}

/** Static checks that must pass before a merge is offered for acceptance. */
/**
 * Builds the merged document from only the parts the user accepted. Every edit
 * is a single-range replacement against the original source, so accepting a
 * subset never disturbs the parts that were rejected.
 */
export function composeMerge(original: string, plan: MergePlan, selection: MergeSelection): string {
  const chosen: Edit[] = [];
  if (selection.html && plan.edits.html) chosen.push(plan.edits.html);
  if (selection.css && plan.edits.css) chosen.push(plan.edits.css);
  if (selection.js && plan.edits.js) chosen.push(plan.edits.js);
  return chosen
    .sort((a, b) => b.from - a.from)
    .reduce(
      (source, edit) => `${source.slice(0, edit.from)}${edit.insert}${source.slice(edit.to)}`,
      original
    );
}

export function validateMerge(plan: MergePlan): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  if (!plan.ok) problems.push(plan.blockedReason ?? 'The merge could not be planned.');
  if (plan.ok && plan.merged.trim() === plan.summary.originalBytes.toString()) {
    problems.push('The merged document is empty.');
  }
  const parsed = parseDocument(plan.merged);
  if (!parsed.elements.length) problems.push('The merged document has no elements.');
  if (plan.merged.length < plan.summary.originalBytes * 0.5) {
    problems.push('The merge removes more than half of the original document.');
  }
  return { ok: problems.length === 0, problems };
}
