/**
 * Read-only JavaScript function inventory for local artifact upgrades.
 * Static heuristic: this is not a full JavaScript parser and never executes code.
 */
export interface ArtifactFunction {
  name: string;
  kind: 'function' | 'arrow' | 'function-expression';
  start: number;
  end: number;
  startLine: number;
  endLine: number;
  preview: string;
}

export interface FunctionUpgradeCandidate {
  name: string;
  existing: ArtifactFunction;
  incoming: ArtifactFunction;
  status: 'replace-candidate';
}

export interface FunctionMap {
  functions: ArtifactFunction[];
  candidates: FunctionUpgradeCandidate[];
  duplicateExisting: string[];
  duplicateIncoming: string[];
  unmatchedIncoming: ArtifactFunction[];
  notes: string[];
}

const DECLARATION = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{|\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\s*\([^)]*\)\s*\{|(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{)/g;

function lineAt(source: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) if (source[index] === '\n') line += 1;
  return line;
}

/** Finds a closing brace while skipping quoted strings and comments. */
function findClosingBrace(source: string, open: number): number {
  let depth = 0;
  let quote: "'" | '"' | '`' | null = null;
  let lineComment = false;
  let blockComment = false;
  let escaped = false;
  for (let index = open; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (lineComment) {
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') { blockComment = false; index += 1; }
      continue;
    }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (char === '\\') { escaped = true; continue; }
      if (char === quote) quote = null;
      continue;
    }
    if (char === '/' && next === '/') { lineComment = true; index += 1; continue; }
    if (char === '/' && next === '*') { blockComment = true; index += 1; continue; }
    if (char === "'" || char === '"' || char === '`') { quote = char; continue; }
    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return -1;
}

export function inventoryArtifactFunctions(source: string, limit = 100): ArtifactFunction[] {
  const found: ArtifactFunction[] = [];
  DECLARATION.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = DECLARATION.exec(source)) !== null && found.length < limit) {
    const name = match[1] || match[2];
    const open = match.index + match[0].lastIndexOf('{');
    const end = findClosingBrace(source, open);
    if (!name || end < 0) continue;
    const start = match.index;
    const raw = source.slice(start, end);
    found.push({
      name,
      kind: match[1] ? 'function' : match[0].includes('function') ? 'function-expression' : 'arrow',
      start,
      end,
      startLine: lineAt(source, start),
      endLine: lineAt(source, end),
      preview: raw.length > 260 ? raw.slice(0, 260) + '…' : raw,
    });
    DECLARATION.lastIndex = end;
  }
  return found.sort((a, b) => a.start - b.start);
}

function duplicates(items: ArtifactFunction[]): string[] {
  const names = items.map((item) => item.name);
  return Array.from(new Set(names.filter((name, index) => names.indexOf(name) !== index)));
}

/** Maps same-name incoming declarations to existing declarations without editing either source. */
export function mapFunctionUpgrades(existingSource: string, incomingSource: string): FunctionMap {
  const functions = inventoryArtifactFunctions(existingSource);
  const incoming = inventoryArtifactFunctions(incomingSource);
  const existingByName = new Map<string, ArtifactFunction[]>();
  for (const item of functions) {
    const group = existingByName.get(item.name) || [];
    group.push(item);
    existingByName.set(item.name, group);
  }
  const candidates: FunctionUpgradeCandidate[] = [];
  const unmatchedIncoming: ArtifactFunction[] = [];
  for (const item of incoming) {
    const matches = existingByName.get(item.name) || [];
    if (matches.length === 1) candidates.push({ name: item.name, existing: matches[0], incoming: item, status: 'replace-candidate' });
    else unmatchedIncoming.push(item);
  }
  const duplicateExisting = duplicates(functions);
  const duplicateIncoming = duplicates(incoming);
  const notes = [
    'Static source inventory only; it does not resolve imports, closures, dynamic assignments or runtime call graphs.',
    'Same-name matches are replacement candidates, not automatic edits. Review callers and side effects before replacing.',
  ];
  if (duplicateExisting.length) notes.push('Duplicate existing declarations make name-based targeting ambiguous: ' + duplicateExisting.join(', '));
  if (duplicateIncoming.length) notes.push('Duplicate incoming declarations need cleanup before targeted updates: ' + duplicateIncoming.join(', '));
  return { functions, candidates, duplicateExisting, duplicateIncoming, unmatchedIncoming, notes };
}
