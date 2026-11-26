/**
 * Deterministic, offline dependency impact map for proposed artifact upgrades.
 * Heuristic only: reports possible relationships, not a runtime dependency graph.
 */
export type DependencyImpact = 'high' | 'medium' | 'low';
export interface DependencyFinding {
  id: string;
  impact: DependencyImpact;
  title: string;
  detail: string;
  evidence: string;
}
export interface ArtifactDependencyMap {
  findings: DependencyFinding[];
  touchedIds: string[];
  touchedClasses: string[];
  matchedSelectors: string[];
  missingTargets: string[];
  changedStorageKeys: string[];
  summary: { high: number; medium: number; low: number; total: number };
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}
function matches(source: string, pattern: RegExp): string[] {
  return Array.from(source.matchAll(pattern), (match) => match[1]).filter(Boolean);
}
function htmlIds(source: string): string[] {
  return matches(source, /\bid\s*=\s*["']([^"']+)["']/gi);
}
function htmlClasses(source: string): string[] {
  return matches(source, /\bclass\s*=\s*["']([^"']+)["']/gi).flatMap((value) => value.split(/\s+/)).filter(Boolean);
}
function scriptBody(source: string): string {
  return Array.from(source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi), (match) => match[1]).join('\n');
}
function cssBody(source: string): string {
  return Array.from(source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi), (match) => match[1]).join('\n');
}
function selectorRefs(source: string): { ids: string[]; classes: string[] } {
  const ids = [
    ...matches(source, /getElementById\(\s*["']([^"']+)["']/g),
    ...matches(source, /querySelector(?:All)?\(\s*["']#([\w-]+)/g),
    ...matches(source, /(?:^|[,{\s])#([A-Za-z_][\w-]*)/g),
  ];
  const classes = [
    ...matches(source, /querySelector(?:All)?\(\s*["']\.([\w-]+)/g),
    ...matches(source, /(?:^|[,{\s])\.([A-Za-z_][\w-]*)/g),
  ];
  return { ids: unique(ids), classes: unique(classes) };
}
function declarations(source: string): string[] {
  return unique([
    ...matches(source, /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g),
    ...matches(source, /\b(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)/g),
  ]);
}
function storageKeys(source: string): string[] {
  return unique(matches(source, /localStorage\.(?:setItem|getItem|removeItem)\(\s*["']([^"']+)["']/g));
}

export function analyzeArtifactDependencies(source: string, snippet: string): ArtifactDependencyMap {
  const findings: DependencyFinding[] = [];
  const original = source || '';
  const patch = snippet || '';
  const originalIds = new Set(htmlIds(original));
  const originalClasses = new Set(htmlClasses(original));
  const patchIds = unique(htmlIds(patch));
  const patchClasses = unique(htmlClasses(patch));
  const originalJs = scriptBody(original);
  const patchJs = scriptBody(patch) || patch;
  const originalCss = cssBody(original);
  const patchCss = cssBody(patch) || patch;
  const refs = selectorRefs(patch);
  const touchedIds = unique([...refs.ids, ...patchIds]).filter((id) => originalIds.has(id));
  const touchedClasses = unique([...refs.classes, ...patchClasses]).filter((name) => originalClasses.has(name));
  const missingTargets = unique(refs.ids.filter((id) => !originalIds.has(id)).concat(refs.classes.filter((name) => !originalClasses.has(name))));
  const originalSymbols = new Set(declarations(originalJs));
  const patchSymbols = declarations(patchJs);
  const duplicateSymbols = patchSymbols.filter((name) => originalSymbols.has(name));
  const oldStorage = new Set(storageKeys(original));
  const changedStorageKeys = storageKeys(patch).filter((key) => oldStorage.has(key));
  const originalSelectorRefs = selectorRefs(originalCss);
  const patchSelectorRefs = selectorRefs(patchCss);
  const matchedSelectors = unique([
    ...patchSelectorRefs.ids.filter((id) => originalSelectorRefs.ids.includes(id)).map((id) => '#' + id),
    ...patchSelectorRefs.classes.filter((name) => originalSelectorRefs.classes.includes(name)).map((name) => '.' + name),
  ]);

  if (touchedIds.length || touchedClasses.length) {
    const targets = [...touchedIds.map((id) => '#' + id), ...touchedClasses.map((name) => '.' + name)];
    findings.push({
      id: 'existing-dom-targets',
      impact: 'high',
      title: 'Patch references existing artifact elements',
      detail: 'The patch may read, style, or modify existing elements. Review these dependencies before applying.',
      evidence: targets.slice(0, 12).join(', '),
    });
  }
  if (matchedSelectors.length) {
    findings.push({
      id: 'existing-css-selectors',
      impact: 'high',
      title: 'Existing CSS selectors may be affected',
      detail: 'The incoming CSS reuses selectors already present in the artifact, so current styling may change.',
      evidence: matchedSelectors.slice(0, 12).join(', '),
    });
  }
  if (duplicateSymbols.length) {
    findings.push({
      id: 'global-symbol-collision',
      impact: 'high',
      title: 'JavaScript global name collision',
      detail: 'The patch redeclares names already declared in the artifact. This may override or break existing behavior.',
      evidence: duplicateSymbols.slice(0, 12).join(', '),
    });
  }
  if (changedStorageKeys.length) {
    findings.push({
      id: 'shared-storage-keys',
      impact: 'high',
      title: 'Existing local data keys are reused',
      detail: 'The patch reads or writes storage keys already used by this artifact. Existing saved data or settings may change.',
      evidence: changedStorageKeys.slice(0, 12).join(', '),
    });
  }
  if (missingTargets.length) {
    findings.push({
      id: 'missing-dom-targets',
      impact: 'medium',
      title: 'Some selectors have no matching existing target',
      detail: 'The feature may need new markup, or its selector may be incorrect. This is not necessarily an error if the patch adds the target itself.',
      evidence: missingTargets.slice(0, 12).join(', '),
    });
  }
  if (/document\.(?:body|documentElement)\b|querySelectorAll\(\s*["']\*["']\s*\)/.test(patchJs)) {
    findings.push({
      id: 'broad-dom-mutation',
      impact: 'high',
      title: 'Patch touches the whole document',
      detail: 'Broad document-level operations can affect unrelated sections and interactions.',
      evidence: 'document.body / document.documentElement / * selector',
    });
  }
  if (/\b(?:addEventListener|removeEventListener)\s*\(\s*["'](?:click|submit|keydown|input|change)["']/.test(patchJs)) {
    findings.push({
      id: 'shared-event-surface',
      impact: 'medium',
      title: 'Patch adds a common interaction listener',
      detail: 'Check event propagation and ensure existing click, submit, keyboard, input, or change handlers still work.',
      evidence: 'click / submit / keydown / input / change',
    });
  }
  if (!findings.length) {
    findings.push({
      id: 'isolated-patch',
      impact: 'low',
      title: 'No direct source overlap detected',
      detail: 'The static mapper found no obvious shared selectors, declarations, or storage keys. Preview and test the artifact anyway.',
      evidence: 'No matching dependency signatures',
    });
  }

  const summary = {
    high: findings.filter((item) => item.impact === 'high').length,
    medium: findings.filter((item) => item.impact === 'medium').length,
    low: findings.filter((item) => item.impact === 'low').length,
    total: findings.length,
  };
  return { findings, touchedIds, touchedClasses, matchedSelectors, missingTargets, changedStorageKeys, summary };
}
