'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input, ModalDialog, Textarea } from '@/components/shared/ui';
import type { Artifact } from '@/types';
import {
  buildMergePlan,
  validateMerge,
  type MergeSelection,
  type MergeTargetMode,
} from '@/lib/merge/plan';
import { computeSideBySideDiff } from '@/lib/utils/diffEngine';
import { updateArtifact } from '@/lib/storage/workspaceService';
import { runStaticGuard } from '@/lib/safety/guard';
import { runSmokeTest, type SmokeResult } from '@/lib/safety/smoke';
import { createCheckpoint } from '@/lib/safety/checkpoints';
import { UpgradeAssistantPanel } from '@/components/merge/UpgradeAssistantPanel';
import { analyzeArtifactDependencies } from '@/lib/evolution/dependencyMapper';
import { buildMinimalPatch } from '@/lib/evolution/minimalPatch';
import { buildFunctionReplacement } from '@/lib/evolution/functionReplacement';
import { runUpgradeGuardian } from '@/lib/evolution/upgradeGuardian';

const MODES: Array<{ id: MergeTargetMode; label: string }> = [
  { id: 'append', label: 'Append to end of body' },
  { id: 'before', label: 'Insert before target' },
  { id: 'after', label: 'Insert after target' },
  { id: 'inside', label: 'Insert inside target' },
  { id: 'replace', label: 'Replace target' },
];

export interface SmartUpdateDialogProps {
  artifact: Artifact;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApplied?: (artifact: Artifact) => void;
}

/**
 * Smart Update / Evolve. Builds a merge plan, shows exactly what would change,
 * and only writes when the user accepts. Nothing is written on open or on a
 * failed plan.
 */
export function SmartUpdateDialog({ artifact, open, onOpenChange, onApplied }: SmartUpdateDialogProps) {
  const [snippet, setSnippet] = useState('');
  const [targetedFunctionName, setTargetedFunctionName] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<MergeTargetMode>('append');
  const [selector, setSelector] = useState('');
  const [namespace, setNamespace] = useState(true);
  const [acceptRenames, setAcceptRenames] = useState(true);
  const [include, setInclude] = useState<MergeSelection>({ html: true, css: true, js: true });
  const [smoke, setSmoke] = useState<SmokeResult | null>(null);
  const [smokeRunning, setSmokeRunning] = useState(false);
  const [saving, setSaving] = useState(false);

  const plan = useMemo(
    () =>
      buildMergePlan(artifact.source, snippet, {
        target: { mode, selector: selector.trim() || undefined },
        namespaceClasses: namespace,
        acceptIdRenames: acceptRenames,
      }),
    [artifact.source, snippet, mode, selector, namespace, acceptRenames]
  );

  const partialPatch = useMemo(
    () => buildMinimalPatch(artifact.source, plan, include),
    [artifact.source, plan, include]
  );
  const functionReplacement = useMemo(
    () => targetedFunctionName ? buildFunctionReplacement(artifact.source, snippet, targetedFunctionName) : null,
    [artifact.source, snippet, targetedFunctionName]
  );
  const canCompose = targetedFunctionName
    ? Boolean(functionReplacement?.ok)
    : plan.ok && partialPatch.ok;
  const composed = targetedFunctionName
    ? functionReplacement?.ok ? functionReplacement.merged : artifact.source
    : partialPatch.ok ? partialPatch.merged : artifact.source;

  const guard = useMemo(
    () => (canCompose ? runStaticGuard(artifact.source, composed) : null),
    [canCompose, artifact.source, composed]
  );

  const validation = useMemo(
    () => {
      if (targetedFunctionName) {
        return functionReplacement?.ok
          ? { ok: true, problems: [] }
          : { ok: false, problems: [functionReplacement?.reason || 'The targeted replacement is not valid.'] };
      }
      return plan.ok && partialPatch.ok
        ? validateMerge({ ...plan, merged: composed })
        : { ok: false, problems: [partialPatch.reason || 'No valid patch is selected.'] };
    },
    [targetedFunctionName, functionReplacement, plan, partialPatch, composed]
  );
  const dependencyMap = useMemo(
    () => (canCompose ? analyzeArtifactDependencies(artifact.source, targetedFunctionName ? snippet : partialPatch.operations.map((operation) => operation.preview).join('\n')) : null),
    [canCompose, artifact.source, snippet, targetedFunctionName, partialPatch]
  );
  const guardian = useMemo(() => canCompose ? runUpgradeGuardian(artifact.source, composed) : null, [canCompose, artifact.source, composed]);
  const diff = useMemo(
    () => (canCompose ? computeSideBySideDiff(artifact.source, composed) : null),
    [canCompose, artifact.source, composed]
  );

  const reset = () => {
    setSnippet('');
    setTargetedFunctionName(null);
    setDescription('');
    setMode('append');
    setSelector('');
  };

  const runSmoke = async (durationMs: number) => {
    if (!canCompose) return;
    setSmokeRunning(true);
    setSmoke(null);
    try {
      setSmoke(await runSmokeTest(composed, { durationMs, interactions: true }));
    } catch (error) {
      setSmoke({
        status: 'unavailable',
        durationMs: 0,
        timedOut: false,
        errors: [(error as Error).message],
        rejections: [],
        consoleErrors: [],
        loadFailures: [],
        actions: [],
        note: 'The smoke test could not run in this browser.',
      });
    } finally {
      setSmokeRunning(false);
    }
  };

  const apply = async () => {
    if (!canCompose || !validation.ok) return;
    if (guardian && !guardian.canProceed) { toast.error('Resolve critical Upgrade Guardian findings before applying.'); return; }
    if (guard && guard.errors.length) {
      toast.error('Resolve the blocking issues before applying this merge.');
      return;
    }
    setSaving(true);
    try {
      // Checkpoint the current source first, then apply. If the checkpoint
      // cannot be written the merge is abandoned rather than run unprotected.
      await createCheckpoint({
        artifact,
        validation: {
          status: guard?.status ?? 'MANUAL_REVIEW_REQUIRED',
          errors: guard?.counts.errors ?? 0,
          warnings: guard?.counts.warnings ?? 0,
          smoke: smoke?.status ?? null,
        },
      });

      const { artifact: updated } = await updateArtifact(
        artifact.id,
        { source: composed },
        { createVersionSnapshot: true, versionKind: 'auto', expectedSource: artifact.source }
      );
      toast.success(`Merged into "${updated.title}" and recorded a new version.`);
      onApplied?.(updated);
      reset();
      onOpenChange(false);
    } catch (error) {
      toast.error((error as Error).message || 'The merge could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const addedRows = diff ? diff.rows.filter((row) => row.type !== 'unchanged').length : 0;

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="⚡ Smart Update / Evolve"
      description={`Merge a new feature into "${artifact.title}" without replacing working code. Nothing is saved until you accept.`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        <UpgradeAssistantPanel source={artifact.source} snippet={snippet} onSnippetGenerated={(nextSnippet, nextDescription, targetName) => {
          setSnippet(nextSnippet);
          setDescription(nextDescription);
          setTargetedFunctionName(targetName || null);
          setSmoke(null);
        }} />
        {targetedFunctionName && (
          <div className="rounded-lg border border-[var(--status-warning)]/40 bg-[var(--bg-hover)] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold">Targeted replacement: <code>{targetedFunctionName}</code></p>
              <Button size="sm" variant="ghost" onClick={() => { setTargetedFunctionName(null); setSmoke(null); }}>Use normal merge</Button>
            </div>
            {functionReplacement?.ok ? (
              <>
                <p className="mt-1 text-[10px] text-[var(--text-secondary)]">Existing L{functionReplacement.existing?.startLine}–L{functionReplacement.existing?.endLine} will be replaced by incoming L{functionReplacement.incoming?.startLine}–L{functionReplacement.incoming?.endLine}. All source outside this range remains unchanged.</p>
                {functionReplacement.warnings.map((warning) => <p key={warning} className="mt-1 text-[10px] text-amber-600">{warning}</p>)}
              </>
            ) : (
              <p className="mt-1 text-[10px] text-red-500">{functionReplacement?.reason || 'The replacement is not valid yet.'}</p>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              New feature snippet (HTML, CSS, JS)
            </label>
            <Textarea
              rows={7}
              value={snippet}
              onChange={(event) => setSnippet(event.target.value)}
              placeholder={'<section class="countdown">…</section>\n<style>.countdown{…}</style>'}
              className="font-mono text-xs"
            />
          </div>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                What should change? (optional)
              </label>
              <Input
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Add a countdown above the hero"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Target</label>
              <select
                value={mode}
                onChange={(event) => setMode(event.target.value as MergeTargetMode)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 py-1.5 text-xs"
              >
                {MODES.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </div>
            {mode !== 'append' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Target selector
                </label>
                <Input
                  value={selector}
                  onChange={(event) => setSelector(event.target.value)}
                  placeholder="#hero, .site-footer, section"
                  className="font-mono text-xs"
                />
              </div>
            )}
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input type="checkbox" checked={namespace} onChange={(event) => setNamespace(event.target.checked)} />
              Namespace incoming CSS when it collides
            </label>
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={acceptRenames}
                onChange={(event) => setAcceptRenames(event.target.checked)}
              />
              Apply proposed duplicate-id renames
            </label>
          </div>
        </div>

        {guardian && (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">Upgrade Guardian · Features 5–10</p>
              <span className={guardian.canProceed ? "text-[var(--status-success)]" : "text-[var(--status-error)]"}>{guardian.counts.critical} critical · {guardian.counts.warning} warnings · {guardian.regression.passed}/{guardian.regression.checks} static checks passed</span>
            </div>
            <p className="mt-1 text-[var(--text-secondary)]">Breakage simulation · DOM/CSS intelligence · feature preservation · conflict resolution · regression checks · version guardian</p>
            <div className="mt-2 space-y-2">
              {guardian.findings.map((finding) => (
                <div key={finding.id} className="rounded-md border border-[var(--border-subtle)] p-2">
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{finding.title}</span><span className={finding.severity === "critical" ? "text-[var(--status-error)]" : finding.severity === "warning" ? "text-[var(--status-warning)]" : "text-[var(--text-secondary)]"}>{finding.severity.toUpperCase()}</span></div>
                  <p className="mt-1 text-[var(--text-secondary)]">{finding.detail}</p>
                  <p className="mt-1 break-all font-mono text-[10px]">{finding.evidence}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-[var(--text-secondary)]">Source fingerprints: {guardian.baselineFingerprint} → {guardian.proposedFingerprint}. Analysis does not modify existing data. A checksummed recovery checkpoint and version snapshot are created before applying. Static checks are heuristic; browser smoke testing is still required.</p>
          </div>
        )}

        {!plan.ok && snippet.trim() && (
          <div className="rounded-lg border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 p-3 text-xs">
            <p className="flex items-center gap-1.5 font-semibold text-[var(--status-warning)]">
              <AlertTriangle className="h-3.5 w-3.5" /> Merge stopped
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">{plan.blockedReason}</p>
            <p className="mt-1 text-[var(--text-secondary)]">The artifact is unchanged.</p>
          </div>
        )}

        {plan.ok && (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-4">
              {[
                ['HTML', plan.html.snippet ? plan.html.mode : 'none'],
                ['CSS rules', String(plan.css.collisions.length ? `${plan.css.snippet ? 'merge' : 'none'}` : plan.css.snippet ? 'append' : 'none')],
                ['Added lines', `+${plan.summary.addedLines}`],
                ['Diff rows', String(addedRows)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2">
                  <p className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">{label}</p>
                  <p className="text-xs font-medium">{value}</p>
                </div>
              ))}
            </div>

            {partialPatch.ok && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">Smart Partial Code Generator</p>
                    <p className="mt-0.5 text-[var(--text-secondary)]">Only the selected HTML / CSS / JavaScript ranges will change</p>
                  </div>
                  <span className="rounded-md border border-[var(--border-subtle)] px-2 py-1 font-mono text-[10px]">{partialPatch.summary.operationCount} operations</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    ['Insert', partialPatch.summary.insertedBytes + ' chars'],
                    ['Replace', partialPatch.summary.removedBytes + ' chars'],
                    ['Preserved', partialPatch.summary.untouchedBytes + ' chars'],
                    ['Source ID', partialPatch.sourceFingerprint],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-md border border-[var(--border-subtle)] p-2">
                      <p className="text-[10px] text-[var(--text-secondary)]">{label}</p>
                      <p className="mt-0.5 break-all font-mono text-[11px]">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-2 space-y-2">
                  {partialPatch.operations.map((operation, index) => (
                    <div key={operation.part + '-' + index} className="rounded-md border border-[var(--border-subtle)] p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold uppercase">{operation.part} · {operation.kind}</span>
                        <span className="font-mono text-[10px] text-[var(--text-secondary)]">source {operation.from}–{operation.to}</span>
                      </div>
                      <p className="mt-1 text-[10px] text-[var(--text-secondary)]">{operation.removedBytes} chars removed · {operation.insertedBytes} chars inserted</p>
                      <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded bg-[var(--bg-panel)] p-2 font-mono text-[10px]">{operation.preview.slice(0, 1600)}{operation.preview.length > 1600 ? '\\n… preview truncated' : ''}</pre>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[10px] text-[var(--text-secondary)]">Untouched source ranges are copied byte-for-byte. If the artifact source changes before save, the update is rejected instead of overwriting the newer version.</p>
              </div>
            )}
            {!partialPatch.ok && plan.ok && (
              <div className="rounded-lg border border-[var(--status-warning)]/40 p-2 text-xs text-[var(--status-warning)]">{partialPatch.reason}</div>
            )}

            {dependencyMap && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">Artifact Dependency Map</p>
                    <p className="mt-0.5 text-[var(--text-secondary)]">Static source analysis · possible impact, not a runtime guarantee</p>
                  </div>
                  <div className="flex gap-2 font-mono text-[10px]">
                    <span className="text-[var(--status-error)]">{dependencyMap.summary.high} high</span>
                    <span className="text-[var(--status-warning)]">{dependencyMap.summary.medium} review</span>
                    <span className="text-[var(--status-success)]">{dependencyMap.summary.low} low</span>
                  </div>
                </div>
                <div className="mt-2 space-y-2">
                  {dependencyMap.findings.map((finding) => (
                    <div key={finding.id} className="rounded-md border border-[var(--border-subtle)] p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{finding.title}</span>
                        <span className={finding.impact === 'high' ? 'text-[var(--status-error)]' : finding.impact === 'medium' ? 'text-[var(--status-warning)]' : 'text-[var(--status-success)]'}>{finding.impact.toUpperCase()}</span>
                      </div>
                      <p className="mt-1 text-[var(--text-secondary)]">{finding.detail}</p>
                      <p className="mt-1 break-all font-mono text-[10px]">{finding.evidence}</p>
                    </div>
                  ))}
                </div>
                {(dependencyMap.touchedIds.length > 0 || dependencyMap.touchedClasses.length > 0) && (
                  <p className="mt-2 text-[10px] text-[var(--text-secondary)]">
                    Existing targets: {[...dependencyMap.touchedIds.map((id) => '#' + id), ...dependencyMap.touchedClasses.map((name) => '.' + name)].join(', ')}
                  </p>
                )}
              </div>
            )}

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 text-xs">
              <p className="font-semibold">Include in this merge</p>
              <div className="mt-1 flex flex-wrap gap-3">
                {([
                  ['html', 'HTML', Boolean(plan.edits.html)],
                  ['css', 'CSS', Boolean(plan.edits.css)],
                  ['js', 'JavaScript', Boolean(plan.edits.js)],
                ] as const).map(([key, label, available]) => (
                  <label key={key} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                      checked={available && include[key]}
                      disabled={!available}
                      onChange={(event) =>
                        setInclude((current) => ({ ...current, [key]: event.target.checked }))
                      }
                    />
                    <span className={available ? '' : 'opacity-50'}>{label}</span>
                  </label>
                ))}
              </div>
              {plan.js.dependencies.length > 0 && (
                <ul className="mt-2 space-y-1 text-[var(--text-secondary)]">
                  {plan.js.dependencies.map((dependency) => (
                    <li key={dependency}>• {dependency}</li>
                  ))}
                </ul>
              )}
            </div>

            {plan.html.targetPath && (
              <p className="text-xs text-[var(--text-secondary)]">
                Target element: <span className="font-mono">{plan.html.targetPath}</span>
              </p>
            )}

            {plan.placeholders.length > 0 && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 text-xs">
                <p className="font-semibold">Placeholder decisions</p>
                {plan.placeholders.map((decision, index) => (
                  <p key={`${decision.label}-${index}`} className="text-[var(--text-secondary)]">
                    {decision.decision === 'keep-original' ? 'Kept original:' : 'Needs a target:'} {decision.label}
                  </p>
                ))}
              </div>
            )}

            {plan.idRenames.length > 0 && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 text-xs">
                <p className="font-semibold">Duplicate id renames</p>
                {plan.idCollisions.map((collision) => (
                  <p key={collision.id} className="font-mono text-[var(--text-secondary)]">
                    {collision.id} <ArrowRight className="inline h-3 w-3" /> {collision.proposed} ({collision.references} references)
                  </p>
                ))}
              </div>
            )}

            {(plan.css.collisions.length > 0 || plan.js.collisions.length > 0) && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 text-xs">
                <p className="font-semibold">Collisions detected</p>
                {plan.css.collisions.map((collision, index) => (
                  <p key={`css-${collision.value}-${index}`} className="text-[var(--text-secondary)]">
                    CSS {collision.kind}: <span className="font-mono">{collision.value}</span>
                  </p>
                ))}
                {plan.js.collisions.map((collision, index) => (
                  <p key={`js-${collision.value}-${index}`} className="text-[var(--text-secondary)]">
                    JS {collision.kind}: <span className="font-mono">{collision.value}</span>
                  </p>
                ))}
              </div>
            )}

            {plan.warnings.length > 0 && (
              <div className="rounded-lg border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 p-2 text-xs">
                <p className="font-semibold text-[var(--status-warning)]">Warnings</p>
                {plan.warnings.map((warning, index) => (
                  <p key={`warn-${index}`} className="text-[var(--text-secondary)]">
                    {warning}
                  </p>
                ))}
              </div>
            )}

            {!validation.ok && (
              <div className="rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-2 text-xs">
                <p className="font-semibold text-[var(--status-error)]">Static checks failed</p>
                {validation.problems.map((problem) => (
                  <p key={problem} className="text-[var(--text-secondary)]">
                    {problem}
                  </p>
                ))}
              </div>
            )}

            {guard && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    Pre-merge guard: <span className="font-mono">{guard.status}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => runSmoke(3000)} disabled={smokeRunning}>
                      {smokeRunning ? 'Testing…' : 'Smoke test 3s'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => runSmoke(10000)} disabled={smokeRunning}>
                      Extended 10s
                    </Button>
                  </div>
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">{guard.summary}</p>
                <p className="mt-1 text-[var(--text-secondary)]">
                  {guard.counts.errors} errors · {guard.counts.warnings} warnings · {guard.counts.untested} conditions a browser run alone can settle
                </p>
                {guard.findings.slice(0, 6).map((finding) => (
                  <p
                    key={finding.id}
                    className={
                      finding.severity === 'error'
                        ? 'mt-1 text-[var(--status-error)]'
                        : finding.severity === 'warning'
                          ? 'mt-1 text-[var(--status-warning)]'
                          : 'mt-1 text-[var(--text-secondary)]'
                    }
                  >
                    [{finding.confidence}] {finding.message}
                  </p>
                ))}
                {smoke && (
                  <p
                    className={
                      smoke.status === 'passed'
                        ? 'mt-2 text-[var(--status-success)]'
                        : smoke.status === 'failed'
                          ? 'mt-2 text-[var(--status-error)]'
                          : 'mt-2 text-[var(--status-warning)]'
                    }
                  >
                    Smoke run: {smoke.status} · {Math.round(smoke.durationMs)}ms ·{' '}
                    {smoke.errors.length + smoke.rejections.length + smoke.loadFailures.length} runtime problems ·{' '}
                    {smoke.actions.length} interactions
                    {smoke.note ? ` — ${smoke.note}` : ''}
                  </p>
                )}
                <p className="mt-1 text-[10px] text-[var(--text-secondary)]">
                  Static checks and a short smoke run cannot prove the merge is safe. Review the diff before applying.
                </p>
              </div>
            )}

            {diff && (
              <div className="max-h-64 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2 font-mono text-[11px]">
                {diff.rows.slice(0, 400).map((row, index) => (
                  <div
                    key={`row-${index}`}
                    className={
                      row.type === 'added'
                        ? 'text-[var(--status-success)]'
                        : row.type === 'removed'
                          ? 'text-[var(--status-error)]'
                          : row.type === 'modified'
                            ? 'text-[var(--status-warning)]'
                            : 'text-[var(--text-secondary)]'
                    }
                  >
                    {row.type === 'added' ? '+ ' : row.type === 'removed' ? '- ' : row.type === 'modified' ? '~ ' : '  '}
                    {row.rightText || row.leftText}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            <X className="h-3.5 w-3.5" /> Cancel
          </Button>
          <Button
            variant="primary"
            onClick={apply}
            disabled={!canCompose || !validation.ok || Boolean(guardian && !guardian.canProceed) || saving}
            title={guardian && !guardian.canProceed ? 'Resolve critical Upgrade Guardian findings first.' : !canCompose ? (functionReplacement?.reason || plan.blockedReason) : undefined}
          >
            {saving ? 'Saving…' : <><Check className="h-3.5 w-3.5" /> Accept merge</>}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
