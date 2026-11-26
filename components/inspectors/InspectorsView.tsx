'use client';

import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileCode2,
  Globe,
  Info,
  ListTree,
  Palette,
  Wrench,
} from 'lucide-react';
import { Button, EmptyState } from '@/components/shared/ui';
import { formatBytes } from '@/lib/search/searchEngine';
import { analyzeHtmlDocument } from '@/lib/utils/htmlAnalysis';
import type { Artifact, HtmlIssue } from '@/types';

type InspectorTab = 'quality' | 'a11y' | 'dependencies' | 'outline' | 'css' | 'js';

function IssueRow({ issue }: { issue: HtmlIssue }) {
  const Icon =
    issue.severity === 'error'
      ? AlertCircle
      : issue.severity === 'warning'
        ? AlertTriangle
        : Info;
  const color =
    issue.severity === 'error'
      ? 'text-[var(--status-error)]'
      : issue.severity === 'warning'
        ? 'text-[var(--status-warning)]'
        : 'text-[var(--accent-secondary)]';

  return (
    <div className="px-4 py-3 flex items-start gap-3">
      <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${color}`} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
          <span>{issue.title}</span>
          <span className="text-[11px] font-normal text-[var(--text-secondary)]">
            · {issue.checkType === 'manual-review' ? 'Manual Review' : 'Automated Check'}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)] leading-relaxed">
          {issue.detail}
        </p>
      </div>
    </div>
  );
}

export function InspectorsView({
  artifacts,
  activeStudioSource,
  activeStudioTitle,
  initialArtifactId,
  onCreateNew,
}: {
  artifacts: Artifact[];
  activeStudioSource: string;
  activeStudioTitle: string;
  initialArtifactId?: string | null;
  onCreateNew: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(
    initialArtifactId || 'current-studio'
  );
  const [tab, setTab] = useState<InspectorTab>('quality');

  const source =
    selectedId === 'current-studio'
      ? activeStudioSource
      : artifacts.find((a) => a.id === selectedId)?.source || '';

  const report = useMemo(() => analyzeHtmlDocument(source), [source]);

  const externalDeps = report.dependencies.filter((d) => d.scope === 'external');
  const localDeps = report.dependencies.filter((d) => d.scope !== 'external');

  const tabs: Array<{
    id: InspectorTab;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'quality', label: 'HTML Quality', count: report.qualityIssues.length, icon: Wrench },
    { id: 'a11y', label: 'Accessibility', count: report.accessibilityIssues.length, icon: Accessibility },
    { id: 'dependencies', label: 'Dependencies', count: report.dependencies.length, icon: Globe },
    { id: 'outline', label: 'Outline', count: report.outline.length, icon: ListTree },
    { id: 'css', label: 'CSS Inspector', count: report.css.totalRules, icon: Palette },
    { id: 'js', label: 'JS Resources', count: report.js.scripts.length, icon: Code2 },
  ];

  return (
    <div className="artifex-inspectors space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Static HTML, CSS, JS &amp; Accessibility Inspectors
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Purely inert local DOM analysis — inspects markup, dependencies, styles, and scripts without ever executing untrusted code.
          </p>
        </div>

        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          aria-label="Choose artifact to inspect"
          className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
        >
          <option value="current-studio">
            Active Studio Editor ({activeStudioTitle || 'Untitled'})
          </option>
          {artifacts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
      </div>

      {!source.trim() ? (
        <EmptyState
          icon={FileCode2}
          title="No HTML loaded to inspect"
          description="Write or paste HTML in the Creation Studio or pick a saved artifact above."
          action={
            <Button variant="primary" onClick={onCreateNew}>
              Open Creation Studio
            </Button>
          }
        />
      ) : (
        <>
          {/* Summary Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="text-xs text-[var(--text-secondary)]">DOM Elements</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                {report.elementCount}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="text-xs text-[var(--text-secondary)]">External URLs</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                {externalDeps.length}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="text-xs text-[var(--text-secondary)]">CSS Rules</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                {report.css.totalRules}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="text-xs text-[var(--text-secondary)]">Script Tags</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                {report.js.scripts.length}
              </div>
            </div>
          </div>

          {/* Inspector Sub-Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                  <span className="font-mono tabular-nums opacity-80">({t.count})</span>
                </button>
              );
            })}
          </div>

          {/* Tab Panels */}
          {tab === 'quality' && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
              <div className="px-4 py-3 flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                <span>DOCTYPE: {report.hasDoctype ? 'Present' : 'Missing'}</span>
                <span>·</span>
                <span>Title: {report.detectedTitle || 'None'}</span>
                <span>·</span>
                <span>Language: {report.langAttribute || 'Unset'}</span>
              </div>
              {report.qualityIssues.length === 0 ? (
                <div className="p-6 flex items-center gap-2.5 text-sm text-[var(--status-success)]">
                  <CheckCircle2 className="h-4 w-4" />
                  No structural HTML quality issues detected by automated checks.
                </div>
              ) : (
                report.qualityIssues.map((issue) => (
                  <IssueRow key={issue.id} issue={issue} />
                ))
              )}
            </div>
          )}

          {tab === 'a11y' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                <div className="px-4 py-3 text-xs font-semibold text-[var(--text-primary)]">
                  Automated Accessibility Checks
                </div>
                {report.accessibilityIssues.length === 0 ? (
                  <div className="p-5 flex items-center gap-2 text-sm text-[var(--status-success)]">
                    <CheckCircle2 className="h-4 w-4" />
                    All automated markup accessibility checks passed.
                  </div>
                ) : (
                  report.accessibilityIssues.map((issue) => (
                    <IssueRow key={issue.id} issue={issue} />
                  ))
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                <div className="px-4 py-3 text-xs font-semibold text-[var(--text-primary)]">
                  Requires Manual Human Review (Cannot Be Fully Automated)
                </div>
                {report.manualA11yChecklist.map((item) => (
                  <IssueRow key={item.id} issue={item} />
                ))}
              </div>
            </div>
          )}

          {tab === 'dependencies' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="border-b border-[var(--border-subtle)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)]">
                  External Network Dependencies ({externalDeps.length})
                </div>
                {externalDeps.length === 0 ? (
                  <div className="p-5 text-xs text-[var(--status-success)]">
                    Self-contained offline artifact — zero external URLs detected.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {externalDeps.map((d, i) => (
                      <div key={i} className="px-4 py-2.5 text-xs space-y-0.5">
                        <div className="font-medium text-[var(--status-warning)]">
                          {d.type} · &lt;{d.tag}&gt;
                        </div>
                        <div className="font-mono text-[var(--text-secondary)] break-all">
                          {d.url}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="border-b border-[var(--border-subtle)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)]">
                  Local / Relative &amp; Data URI Resources ({localDeps.length})
                </div>
                {localDeps.length === 0 ? (
                  <div className="p-5 text-xs text-[var(--text-secondary)]">
                    No local relative or data-URI resource references found.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {localDeps.map((d, i) => (
                      <div key={i} className="px-4 py-2.5 text-xs space-y-0.5">
                        <div className="font-medium text-[var(--accent-secondary)]">
                          {d.type} · {d.scope} · &lt;{d.tag}&gt;
                        </div>
                        <div className="font-mono text-[var(--text-secondary)] truncate">
                          {d.url.slice(0, 120)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'outline' && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              {report.outline.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] py-4 text-center">
                  No headings (h1–h6) or semantic landmarks (&lt;header&gt;, &lt;nav&gt;, &lt;main&gt;, &lt;section&gt;, &lt;footer&gt;) found in this document.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {report.outline.map((node, i) => (
                    <div
                      key={i}
                      style={{
                        paddingLeft:
                          node.kind === 'heading'
                            ? `${Math.max(0, node.level - 1) * 18}px`
                            : '0px',
                      }}
                      className="flex items-center gap-2.5 py-1 text-xs"
                    >
                      <span
                        className={`font-mono font-semibold w-16 shrink-0 ${
                          node.kind === 'heading'
                            ? 'text-[var(--accent-primary)]'
                            : 'text-[var(--accent-secondary)]'
                        }`}
                      >
                        &lt;{node.tag}&gt;
                      </span>
                      <span className="text-[var(--text-primary)] truncate">
                        {node.text}
                      </span>
                      {node.idAttr && (
                        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                          #{node.idAttr}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'css' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[var(--text-secondary)]">&lt;style&gt; Blocks</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                    {report.css.styleBlockCount}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[var(--text-secondary)]">Inline Styles</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                    {report.css.inlineStyleCount}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[var(--text-secondary)]">Rule Blocks</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                    {report.css.totalRules}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[var(--text-secondary)]">!important Uses</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                    {report.css.importantCount}
                  </div>
                </div>
              </div>

              {report.css.repeatedDeclarations.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                  <div className="border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]">
                    Repeated CSS Declarations (Consider CSS Custom Properties)
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {report.css.repeatedDeclarations.map((r) => (
                      <div
                        key={r.declaration}
                        className="flex items-center justify-between px-4 py-2 text-xs font-mono"
                      >
                        <span className="text-[var(--text-primary)] truncate">
                          {r.declaration}
                        </span>
                        <span className="text-[var(--text-secondary)] tabular-nums shrink-0 ml-4">
                          {r.count}×
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {report.css.issues.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                  {report.css.issues.map((issue) => (
                    <IssueRow key={issue.id} issue={issue} />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'js' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="border-b border-[var(--border-subtle)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)]">
                  Static Script Inventory ({report.js.inlineScriptCount} inline · {report.js.externalScriptCount} external — never executed during inspection)
                </div>
                {report.js.scripts.length === 0 ? (
                  <div className="p-5 text-xs text-[var(--status-success)]">
                    Zero &lt;script&gt; tags detected in this HTML document.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {report.js.scripts.map((s) => (
                      <div
                        key={s.index}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)]">
                            Script #{s.index} · {s.kind === 'external' ? 'External' : 'Inline'} · {s.type}
                          </div>
                          <div className="font-mono text-[var(--text-secondary)] truncate">
                            {s.src || `${formatBytes(s.byteSize)} inline code`}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[var(--text-secondary)]">
                          {s.async && <span>async</span>}
                          {s.defer && <span>defer</span>}
                          {s.flags.map((f) => (
                            <span key={f} className="text-[var(--status-warning)]">
                              {f}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {report.js.issues.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                  {report.js.issues.map((issue) => (
                    <IssueRow key={issue.id} issue={issue} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
