/**
 * Smart Partial Code Generator.
 *
 * Turns the existing merge plan into an explicit, minimal set of source edits.
 * It never rewrites untouched ranges and does not attempt speculative AI edits.
 */
import { composeMerge, type MergePlan, type MergeSelection, type Edit } from '@/lib/merge/plan';

export interface MinimalPatchOperation {
  part: 'html' | 'css' | 'js';
  kind: 'insert' | 'replace';
  from: number;
  to: number;
  removedBytes: number;
  insertedBytes: number;
  preview: string;
}

export interface MinimalPatchPreview {
  ok: boolean;
  reason?: string;
  merged: string;
  sourceFingerprint: string;
  operations: MinimalPatchOperation[];
  summary: {
    operationCount: number;
    insertedBytes: number;
    removedBytes: number;
    untouchedBytes: number;
    sourceBytes: number;
    outputBytes: number;
  };
}

function fingerprint(source: string): string {
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

const EMPTY = (source: string, reason: string): MinimalPatchPreview => ({
  ok: false,
  reason,
  merged: source,
  sourceFingerprint: fingerprint(source),
  operations: [],
  summary: {
    operationCount: 0,
    insertedBytes: 0,
    removedBytes: 0,
    untouchedBytes: source.length,
    sourceBytes: source.length,
    outputBytes: source.length,
  },
});

export function buildMinimalPatch(
  source: string,
  plan: MergePlan,
  selection: MergeSelection
): MinimalPatchPreview {
  if (!plan.ok) return EMPTY(source, plan.blockedReason || 'The merge plan is not valid.');

  const entries: Array<{ part: MinimalPatchOperation['part']; edit: Edit }> = [];
  if (selection.html && plan.edits.html) entries.push({ part: 'html', edit: plan.edits.html });
  if (selection.css && plan.edits.css) entries.push({ part: 'css', edit: plan.edits.css });
  if (selection.js && plan.edits.js) entries.push({ part: 'js', edit: plan.edits.js });

  if (!entries.length) return EMPTY(source, 'Select at least one available code part to prepare a patch.');

  for (const { edit } of entries) {
    if (
      !Number.isInteger(edit.from) ||
      !Number.isInteger(edit.to) ||
      edit.from < 0 ||
      edit.to < edit.from ||
      edit.to > source.length
    ) {
      return EMPTY(source, 'A planned edit points outside the current artifact source.');
    }
  }

  const ascending = [...entries].sort((a, b) => a.edit.from - b.edit.from || a.edit.to - b.edit.to);
  for (let index = 1; index < ascending.length; index += 1) {
    const previous = ascending[index - 1].edit;
    const current = ascending[index].edit;
    if (current.from < previous.to) {
      return EMPTY(source, 'Two selected edits overlap. The patch was stopped to protect existing code.');
    }
  }

  const merged = composeMerge(source, plan, selection);
  if (merged === source) return EMPTY(source, 'The selected patch does not change the artifact.');

  const operations = entries
    .sort((a, b) => a.edit.from - b.edit.from)
    .map(({ part, edit }) => ({
      part,
      kind: edit.from === edit.to ? 'insert' as const : 'replace' as const,
      from: edit.from,
      to: edit.to,
      removedBytes: edit.to - edit.from,
      insertedBytes: edit.insert.length,
      preview: edit.insert,
    }));

  const removedBytes = operations.reduce((sum, operation) => sum + operation.removedBytes, 0);
  const insertedBytes = operations.reduce((sum, operation) => sum + operation.insertedBytes, 0);

  return {
    ok: true,
    merged,
    sourceFingerprint: fingerprint(source),
    operations,
    summary: {
      operationCount: operations.length,
      insertedBytes,
      removedBytes,
      untouchedBytes: Math.max(0, source.length - removedBytes),
      sourceBytes: source.length,
      outputBytes: merged.length,
    },
  };
}
