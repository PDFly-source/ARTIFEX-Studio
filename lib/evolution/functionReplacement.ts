import { inventoryArtifactFunctions, type ArtifactFunction } from '@/lib/evolution/functionMap';

export interface FunctionReplacementPreview {
  ok: boolean;
  merged: string;
  reason: string | null;
  existing: ArtifactFunction | null;
  incoming: ArtifactFunction | null;
  externalReferences: number;
  warnings: string[];
}

function parameterCount(source: string, item: ArtifactFunction): number {
  const declaration = source.slice(item.start, item.end);
  const match = declaration.match(/\\(([^)]*)\\)/);
  if (!match || !match[1].trim()) return 0;
  return match[1].split(',').filter(Boolean).length;
}

function countReferencesOutside(source: string, name: string, start: number, end: number): number {
  const outside = source.slice(0, start) + source.slice(end);
  const escaped = name.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');
  return (outside.match(new RegExp('\\\\b' + escaped + '\\\\b', 'g')) || []).length;
}

/**
 * Builds a preview-only targeted function replacement. It never executes code
 * and never edits source until the caller explicitly accepts the result.
 */
export function buildFunctionReplacement(
  existingSource: string,
  incomingSource: string,
  functionName: string
): FunctionReplacementPreview {
  const existingAll = inventoryArtifactFunctions(existingSource);
  const incomingAll = inventoryArtifactFunctions(incomingSource);
  const existingMatches = existingAll.filter((item) => item.name === functionName);
  const incomingMatches = incomingAll.filter((item) => item.name === functionName);
  const empty: FunctionReplacementPreview = {
    ok: false, merged: existingSource, reason: null, existing: null, incoming: null,
    externalReferences: 0, warnings: [],
  };
  if (existingMatches.length !== 1) {
    return { ...empty, reason: existingMatches.length === 0 ? 'The target function no longer exists in the artifact.' : 'The target name is duplicated in the artifact; replacement is ambiguous.' };
  }
  if (incomingMatches.length !== 1) {
    return { ...empty, reason: incomingMatches.length === 0 ? 'The incoming snippet does not contain this function.' : 'The incoming snippet contains duplicate declarations with this name.' };
  }
  const existing = existingMatches[0];
  const incoming = incomingMatches[0];
  if (existing.kind !== incoming.kind) {
    return { ...empty, existing, incoming, reason: 'Function declaration styles differ. Review and convert the function manually before replacement.' };
  }
  if (parameterCount(existingSource, existing) !== parameterCount(incomingSource, incoming)) {
    return { ...empty, existing, incoming, reason: 'Function parameter counts differ. A caller-compatible replacement cannot be guaranteed.' };
  }
  const incomingCode = incomingSource.slice(incoming.start, incoming.end);
  const merged = existingSource.slice(0, existing.start) + incomingCode + existingSource.slice(existing.end);
  const externalReferences = countReferencesOutside(existingSource, functionName, existing.start, existing.end);
  const warnings = [
    'Static analysis cannot prove runtime compatibility, closure behavior, or side-effect equivalence.',
    'Review every caller and dependent feature before accepting this replacement.',
  ];
  if (externalReferences > 0) warnings.unshift(`${externalReferences} reference(s) to this function name remain outside its body; review callers.`);
  return { ok: true, merged, reason: null, existing, incoming, externalReferences, warnings };
}
