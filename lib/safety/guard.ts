/**
 * Pre-merge breakage guard. Static analysis only: it never runs the candidate
 * document. Every finding records whether it is a definite static result, a
 * heuristic, or something only a browser run can settle.
 */
import { parseDocument, type ParsedDocument } from '@/lib/merge/document';
import { parseCss, detectCssCollisions } from '@/lib/merge/css';
import { analyzeScript, detectScriptCollisions } from '@/lib/merge/script';

export type SafetyStatus =
  | 'BLOCKED'
  | 'WARNINGS'
  | 'SMOKE_TEST_PASSED'
  | 'MANUAL_REVIEW_REQUIRED'
  | 'READY_TO_APPLY';

export type FindingSeverity = 'error' | 'warning' | 'info';
export type FindingConfidence = 'static' | 'heuristic' | 'runtime-required';
export type FindingCategory = 'structure' | 'javascript' | 'css' | 'dependency' | 'reference';

export interface Finding {
  id: string;
  severity: FindingSeverity;
  category: FindingCategory;
  confidence: FindingConfidence;
  message: string;
  detail?: string;
}

export interface GuardResult {
  status: SafetyStatus;
  findings: Finding[];
  errors: Finding[];
  warnings: Finding[];
  runtimeRequired: Finding[];
  counts: { errors: number; warnings: number; untested: number };
  summary: string;
}

const MAX_FINDINGS = 120;

function add(list: Finding[], finding: Finding) {
  if (list.length >= MAX_FINDINGS) return;
  if (list.some((existing) => existing.id === finding.id)) return;
  list.push(finding);
}

function duplicateIds(doc: ParsedDocument): string[] {
  const seen = new Map<string, number>();
  for (const element of doc.elements) {
    if (!element.id) continue;
    seen.set(element.id, (seen.get(element.id) || 0) + 1);
  }
  return [...seen.entries()].filter(([, count]) => count > 1).map(([id]) => id);
}

function internalAnchors(source: string): string[] {
  const ids = new Set<string>();
  const pattern = /href\s*=\s*["']#([A-Za-z][\w:.-]*)["']/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) ids.add(match[1]);
  return [...ids];
}

function externalResources(source: string) {
  const scripts: string[] = [];
  const styles: string[] = [];
  const scriptPattern = /<script[^>]+src\s*=\s*["']([^"']+)["']/gi;
  const stylePattern = /<link[^>]+href\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptPattern.exec(source))) scripts.push(match[1]);
  while ((match = stylePattern.exec(source))) styles.push(match[1]);
  return { scripts, styles };
}

function animationNames(css: string): { defined: Set<string>; used: Set<string> } {
  const defined = new Set<string>();
  const used = new Set<string>();
  const keyframePattern = /@(?:-webkit-)?keyframes\s+([A-Za-z_][\w-]*)/g;
  const usePattern = /animation(?:-name)?\s*:\s*([^;{}]+)/g;
  let match: RegExpExecArray | null;
  while ((match = keyframePattern.exec(css))) defined.add(match[1]);
  while ((match = usePattern.exec(css))) {
    for (const token of match[1].split(/[\s,]+/)) {
      const name = token.trim();
      if (!name || /^[\d.]+m?s$/.test(name)) continue;
      if (/^(infinite|linear|ease|ease-in|ease-out|ease-in-out|forwards|both|alternate|normal|running|paused|none|step-start|step-end)$/.test(name)) continue;
      used.add(name);
    }
  }
  return { defined, used };
}

/**
 * Runs every static check on the original and the candidate merged document.
 * Findings are split into definite errors, warnings and conditions that need a
 * browser run; the status is derived from those, never invented.
 */
export function runStaticGuard(original: string, merged: string): GuardResult {
  const findings: Finding[] = [];
  const originalDoc = parseDocument(original);
  const mergedDoc = parseDocument(merged);

  // --- structural -----------------------------------------------------------
  if (!merged.trim()) {
    add(findings, {
      id: 'structure:empty',
      severity: 'error',
      category: 'structure',
      confidence: 'static',
      message: 'The merged document is empty.',
    });
  }

  if (!/<html[\s>]/i.test(merged) && /<html[\s>]/i.test(original)) {
    add(findings, {
      id: 'structure:html-root',
      severity: 'error',
      category: 'structure',
      confidence: 'static',
      message: 'The merged document lost its <html> root.',
    });
  }

  if (/<!doctype/i.test(original) && !/<!doctype/i.test(merged)) {
    add(findings, {
      id: 'structure:doctype',
      severity: 'warning',
      category: 'structure',
      confidence: 'static',
      message: 'The document type declaration was dropped.',
    });
  }

  for (const id of duplicateIds(mergedDoc)) {
    add(findings, {
      id: `structure:duplicate-id:${id}`,
      severity: 'error',
      category: 'structure',
      confidence: 'static',
      message: `Duplicate id "${id}" appears more than once.`,
      detail: 'Duplicate ids break anchors, labels and querySelector lookups.',
    });
  }

  const mergedIds = new Set(mergedDoc.elements.map((element) => element.id).filter(Boolean) as string[]);
  for (const anchor of internalAnchors(merged)) {
    if (!mergedIds.has(anchor)) {
      add(findings, {
        id: `reference:anchor:${anchor}`,
        severity: 'warning',
        category: 'reference',
        confidence: 'static',
        message: `Link target "#${anchor}" does not exist in the merged document.`,
      });
    }
  }

  if (mergedDoc.elements.length < originalDoc.elements.length * 0.5) {
    add(findings, {
      id: 'structure:element-loss',
      severity: 'error',
      category: 'structure',
      confidence: 'heuristic',
      message: `The merged document has ${mergedDoc.elements.length} elements versus ${originalDoc.elements.length} originally.`,
      detail: 'More than half of the original elements disappeared.',
    });
  }

  if (/<\?(?!xml)/.test(merged)) {
    add(findings, {
      id: 'structure:unsupported-syntax',
      severity: 'warning',
      category: 'structure',
      confidence: 'static',
      message: 'The document contains server-side style tags a browser will render as text.',
    });
  }

  // --- css ------------------------------------------------------------------
  const originalCss = originalDoc.blocks
    .filter((block) => block.kind === 'style')
    .map((block) => original.slice(block.contentStart, block.contentEnd))
    .join('\n');
  const mergedCss = mergedDoc.blocks
    .filter((block) => block.kind === 'style')
    .map((block) => merged.slice(block.contentStart, block.contentEnd))
    .join('\n');

  const cssAnalysis = parseCss(mergedCss);
  if ((mergedCss.match(/{/g) || []).length !== (mergedCss.match(/}/g) || []).length) {
    add(findings, {
      id: 'css:unbalanced',
      severity: 'error',
      category: 'css',
      confidence: 'static',
      message: 'CSS braces are unbalanced, so rules will be dropped by the browser.',
    });
  }

  for (const collision of detectCssCollisions(parseCss(originalCss), cssAnalysis)) {
    add(findings, {
      id: `css:collision:${collision.kind}:${collision.value}`,
      severity: collision.kind === 'selector' || collision.kind === 'keyframes' ? 'warning' : 'info',
      category: 'css',
      confidence: 'static',
      message: collision.detail,
    });
  }

  const animations = animationNames(mergedCss);
  for (const name of animations.used) {
    if (!animations.defined.has(name)) {
      add(findings, {
        id: `css:missing-keyframes:${name}`,
        severity: 'warning',
        category: 'css',
        confidence: 'heuristic',
        message: `Animation "${name}" is used but no @keyframes rule defines it.`,
      });
    }
  }

  for (const rule of cssAnalysis.rules) {
    if (/^(html|body|\*|:root)$/.test(rule.selector.trim())) {
      add(findings, {
        id: `css:global:${rule.selector.trim()}`,
        severity: 'warning',
        category: 'css',
        confidence: 'static',
        message: `Selector "${rule.selector.trim()}" affects the whole document.`,
      });
    }
  }

  // --- javascript -----------------------------------------------------------
  const originalJs = originalDoc.blocks
    .filter((block) => block.kind === 'script')
    .map((block) => original.slice(block.contentStart, block.contentEnd))
    .join('\n');
  const mergedJs = mergedDoc.blocks
    .filter((block) => block.kind === 'script')
    .map((block) => merged.slice(block.contentStart, block.contentEnd))
    .join('\n');

  if ((mergedJs.match(/{/g) || []).length !== (mergedJs.match(/}/g) || []).length) {
    add(findings, {
      id: 'javascript:unbalanced-braces',
      severity: 'error',
      category: 'javascript',
      confidence: 'heuristic',
      message: 'Script braces are unbalanced; the browser will refuse to parse the block.',
    });
  }

  // Duplicates inside the merged document, not original-versus-merged: a
  // declaration that exists in both is the same declaration, not a collision.
  const mergedAnalysis = analyzeScript(mergedJs);
  for (const name of mergedAnalysis.functions) {
    const occurrences = (mergedJs.match(new RegExp(`function\\s+${name}\\b`, 'g')) || []).length;
    if (occurrences > 1) {
      add(findings, {
        id: `javascript:duplicate-function:${name}`,
        severity: 'error',
        category: 'javascript',
        confidence: 'static',
        message: `Function "${name}" is declared ${occurrences} times in the merged document.`,
      });
    }
  }
  for (const name of mergedAnalysis.variables) {
    const occurrences = (mergedJs.match(new RegExp(`(?:const|let|var)\\s+${name}\\b`, 'g')) || []).length;
    if (occurrences > 1) {
      add(findings, {
        id: `javascript:duplicate-variable:${name}`,
        severity: 'error',
        category: 'javascript',
        confidence: 'static',
        message: `Variable "${name}" is declared ${occurrences} times in the merged document.`,
      });
    }
  }
  for (const listener of mergedAnalysis.listeners) {
    const occurrences = (mergedJs.match(new RegExp(listener, 'g')) || []).length;
    if (occurrences > 1 && listener === 'DOMContentLoaded') {
      add(findings, {
        id: 'javascript:duplicate-dom-ready',
        severity: 'warning',
        category: 'javascript',
        confidence: 'static',
        message: 'More than one DOMContentLoaded handler is registered.',
        detail: 'Initialisation may run twice; confirm the order is intentional.',
      });
    }
  }

  // --- dependencies ---------------------------------------------------------
  const resources = externalResources(merged);
  for (const src of resources.scripts) {
    add(findings, {
      id: `dependency:script:${src}`,
      severity: 'warning',
      category: 'dependency',
      confidence: 'static',
      message: `External script required: ${src}`,
      detail: 'It must load before the feature runs, and it will not work offline.',
    });
  }
  for (const href of resources.styles) {
    add(findings, {
      id: `dependency:style:${href}`,
      severity: 'warning',
      category: 'dependency',
      confidence: 'static',
      message: `External stylesheet required: ${href}`,
    });
  }

  const apiChecks: Array<[RegExp, string]> = [
    [/IntersectionObserver/, 'IntersectionObserver'],
    [/ResizeObserver/, 'ResizeObserver'],
    [/requestAnimationFrame/, 'requestAnimationFrame'],
    [/localStorage|sessionStorage/, 'Web Storage'],
    [/navigator\.clipboard/, 'Clipboard API'],
    [/AudioContext|new Audio\(/, 'Audio playback'],
    [/fetch\(|XMLHttpRequest/, 'Network requests'],
  ];
  for (const [pattern, label] of apiChecks) {
    if (pattern.test(mergedJs)) {
      add(findings, {
        id: `runtime:api:${label}`,
        severity: 'info',
        category: 'javascript',
        confidence: 'runtime-required',
        message: `${label} is used; behaviour can only be confirmed in a browser run.`,
      });
    }
  }

  const errors = findings.filter((finding) => finding.severity === 'error');
  const warnings = findings.filter((finding) => finding.severity === 'warning');
  const runtimeRequired = findings.filter((finding) => finding.confidence === 'runtime-required');

  const status: SafetyStatus = errors.length
    ? 'BLOCKED'
    : warnings.length
      ? 'WARNINGS'
      : runtimeRequired.length
        ? 'MANUAL_REVIEW_REQUIRED'
        : 'READY_TO_APPLY';

  const summary = errors.length
    ? `${errors.length} blocking issue${errors.length === 1 ? '' : 's'} found.`
    : warnings.length
      ? `No blocking issues. ${warnings.length} warning${warnings.length === 1 ? '' : 's'} to review.`
      : runtimeRequired.length
        ? `No static issues. ${runtimeRequired.length} condition${runtimeRequired.length === 1 ? '' : 's'} need a browser run.`
        : 'No static issues found in the available checks.';

  return {
    status,
    findings,
    errors,
    warnings,
    runtimeRequired,
    counts: { errors: errors.length, warnings: warnings.length, untested: runtimeRequired.length },
    summary,
  };
}
