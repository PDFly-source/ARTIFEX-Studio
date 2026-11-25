/**
 * JavaScript analysis for the merge engine.
 *
 * Comments and string/template contents are blanked out before scanning so a
 * function name mentioned in a string never looks like a declaration. Brace
 * depth is tracked so only top-level declarations are reported.
 */

export interface ScriptAnalysis {
  functions: string[];
  variables: string[];
  classes: string[];
  listeners: string[];
  domReady: boolean;
  topLevelStatements: number;
}

export interface ScriptCollision {
  kind: 'function' | 'variable' | 'class' | 'listener';
  value: string;
  detail: string;
}

/** Replaces comments and string bodies with spaces, preserving offsets. */
export function blankCommentsAndStrings(js: string): string {
  const chars = js.split('');
  let index = 0;
  while (index < chars.length) {
    const char = js[index];
    if (char === '/' && js[index + 1] === '/') {
      while (index < chars.length && js[index] !== '\n') {
        chars[index] = ' ';
        index += 1;
      }
      continue;
    }
    if (char === '/' && js[index + 1] === '*') {
      const end = js.indexOf('*/', index + 2);
      const stop = end === -1 ? chars.length : end + 2;
      for (let cursor = index; cursor < stop; cursor += 1) chars[cursor] = ' ';
      index = stop;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      chars[index] = ' ';
      index += 1;
      while (index < chars.length && js[index] !== quote) {
        if (js[index] === '\\') {
          chars[index] = ' ';
          index += 1;
          if (index < chars.length) chars[index] = ' ';
          index += 1;
          continue;
        }
        if (js[index] !== '\n') chars[index] = ' ';
        index += 1;
      }
      if (index < chars.length) chars[index] = ' ';
      index += 1;
      continue;
    }
    index += 1;
  }
  return chars.join('');
}

function depthAt(text: string, position: number): number {
  let depth = 0;
  for (let index = 0; index < position; index += 1) {
    if (text[index] === '{') depth += 1;
    else if (text[index] === '}') depth = Math.max(0, depth - 1);
  }
  return depth;
}

export function analyzeScript(js: string): ScriptAnalysis {
  const blanked = blankCommentsAndStrings(js);
  const functions: string[] = [];
  const variables: string[] = [];
  const classes: string[] = [];
  const listeners: string[] = [];
  let topLevelStatements = 0;

  const collect = (regex: RegExp, bucket: string[]) => {
    for (const match of blanked.matchAll(regex)) {
      if (typeof match.index !== 'number') continue;
      if (depthAt(blanked, match.index) !== 0) continue;
      bucket.push(match[1]);
    }
  };

  collect(/\bfunction\s+([A-Za-z_$][\w$]*)/g, functions);
  collect(/\bclass\s+([A-Za-z_$][\w$]*)/g, classes);
  collect(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g, variables);
  collect(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\()/g, functions);

  for (const match of blanked.matchAll(/\b(?:window|document|element|el|btn|button)\.addEventListener\s*\(\s*['"]([a-z]+)['"]/gi)) {
    listeners.push(match[1].toLowerCase());
  }
  if (/addEventListener\s*\(\s*['"]DOMContentLoaded['"]/i.test(js)) listeners.push('DOMContentLoaded');

  for (const match of blanked.matchAll(/(?:^|[;}\n])\s*([A-Za-z_$][\w$]*)\s*\(/g)) {
    if (depthAt(blanked, match.index ?? 0) === 0) topLevelStatements += 1;
  }

  const domReady =
    /DOMContentLoaded/.test(js) ||
    /\$\(\s*(?:document|function)/.test(js) ||
    /window\.onload/.test(js) ||
    /\bdocument\.readyState\b/.test(js);

  return {
    functions: [...new Set(functions)],
    variables: [...new Set(variables)],
    classes: [...new Set(classes)],
    listeners: [...new Set(listeners)],
    domReady,
    topLevelStatements,
  };
}

export function detectScriptCollisions(
  original: ScriptAnalysis,
  incoming: ScriptAnalysis
): ScriptCollision[] {
  const collisions: ScriptCollision[] = [];
  const originalFunctions = new Set(original.functions);
  for (const name of incoming.functions) {
    if (originalFunctions.has(name)) {
      collisions.push({
        kind: 'function',
        value: name,
        detail: 'A function with this name already exists; the later declaration wins at runtime.',
      });
    }
  }

  const originalVariables = new Set(original.variables);
  for (const name of incoming.variables) {
    if (originalVariables.has(name)) {
      collisions.push({
        kind: 'variable',
        value: name,
        detail: 'A top-level binding with this name already exists and would be redeclared.',
      });
    }
  }

  const originalClasses = new Set(original.classes);
  for (const name of incoming.classes) {
    if (originalClasses.has(name)) {
      collisions.push({
        kind: 'class',
        value: name,
        detail: 'A class with this name already exists.',
      });
    }
  }

  if (incoming.domReady && original.domReady) {
    collisions.push({
      kind: 'listener',
      value: 'DOMContentLoaded',
      detail: 'Both scripts initialise on DOM ready; confirm the new initialiser does not reset existing state.',
    });
  }

  return collisions;
}
