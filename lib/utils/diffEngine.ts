import { diffLines } from 'diff';

export interface DiffRow {
  leftLineNumber: number | null;
  rightLineNumber: number | null;
  leftText: string;
  rightText: string;
  type: 'unchanged' | 'added' | 'removed' | 'modified';
}

export interface DiffSummary {
  rows: DiffRow[];
  addedLines: number;
  removedLines: number;
  unchangedLines: number;
}

export function computeSideBySideDiff(oldSource: string, newSource: string): DiffSummary {
  const parts = diffLines(oldSource, newSource);
  const rows: DiffRow[] = [];

  let leftNum = 1;
  let rightNum = 1;
  let addedLines = 0;
  let removedLines = 0;
  let unchangedLines = 0;

  let i = 0;
  while (i < parts.length) {
    const part = parts[i];
    const lines = part.value.replace(/\n$/, '').split('\n');
    if (part.value === '') {
      i++;
      continue;
    }

    if (part.removed && i + 1 < parts.length && parts[i + 1].added) {
      const nextLines = parts[i + 1].value.replace(/\n$/, '').split('\n');
      const maxLen = Math.max(lines.length, nextLines.length);
      for (let k = 0; k < maxLen; k++) {
        const hasLeft = k < lines.length;
        const hasRight = k < nextLines.length;
        if (hasLeft) removedLines++;
        if (hasRight) addedLines++;
        rows.push({
          leftLineNumber: hasLeft ? leftNum++ : null,
          rightLineNumber: hasRight ? rightNum++ : null,
          leftText: hasLeft ? lines[k] : '',
          rightText: hasRight ? nextLines[k] : '',
          type: hasLeft && hasRight ? 'modified' : hasLeft ? 'removed' : 'added',
        });
      }
      i += 2;
      continue;
    }

    if (part.added) {
      for (const line of lines) {
        addedLines++;
        rows.push({
          leftLineNumber: null,
          rightLineNumber: rightNum++,
          leftText: '',
          rightText: line,
          type: 'added',
        });
      }
    } else if (part.removed) {
      for (const line of lines) {
        removedLines++;
        rows.push({
          leftLineNumber: leftNum++,
          rightLineNumber: null,
          leftText: line,
          rightText: '',
          type: 'removed',
        });
      }
    } else {
      for (const line of lines) {
        unchangedLines++;
        rows.push({
          leftLineNumber: leftNum++,
          rightLineNumber: rightNum++,
          leftText: line,
          rightText: line,
          type: 'unchanged',
        });
      }
    }
    i++;
  }

  return { rows, addedLines, removedLines, unchangedLines };
}
