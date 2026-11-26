/**
 * Offline preflight for proposed artifact patches.
 * This is a conservative static check, not a sandbox or runtime proof.
 */

export type PatchPreflightLevel = 'safe' | 'review' | 'blocked';

export interface PatchPreflightFinding {
  id: string;
  level: 'info' | 'warning' | 'error';
  title: string;
  detail: string;
}

export interface PatchPreflightResult {
  level: PatchPreflightLevel;
  findings: PatchPreflightFinding[];
  addedIds: string[];
  scriptCount: number;
  estimatedBytes: number;
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

function readIds(source: string): string[] {
  return Array.from(source.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)).map((match) => match[1]);
}

export function inspectUpgradePatch(source: string, snippet: string): PatchPreflightResult {
  const current = source || '';
  const patch = snippet || '';
  const findings: PatchPreflightFinding[] = [];
  const sourceIds = readIds(current);
  const patchIds = readIds(patch);
  const repeatedInPatch = unique(patchIds.filter((id, index) => patchIds.indexOf(id) !== index));
  const conflictsWithSource = unique(patchIds.filter((id) => sourceIds.includes(id)));
  const addedIds = unique(patchIds);

  if (!patch.trim()) {
    findings.push({ id: 'empty-patch', level: 'error', title: 'Empty patch', detail: 'There is no code to prepare.' });
  }
  if (current.includes(patch) && patch.trim()) {
    findings.push({ id: 'already-applied', level: 'error', title: 'Patch already exists', detail: 'The exact proposed snippet is already present in this artifact.' });
  }
  if (repeatedInPatch.length) {
    findings.push({ id: 'duplicate-patch-ids', level: 'error', title: 'Duplicate IDs inside patch', detail: 'The patch repeats these IDs: ' + repeatedInPatch.slice(0, 6).join(', ') });
  }
  if (conflictsWithSource.length) {
    findings.push({ id: 'source-id-conflict', level: 'error', title: 'Existing ID conflict', detail: 'These IDs already exist in the artifact: ' + conflictsWithSource.slice(0, 6).join(', ') + '. Applying them could make selectors target the wrong element.' });
  }
  if (/\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(|javascript\s*:/i.test(patch)) {
    findings.push({ id: 'dynamic-execution', level: 'error', title: 'Dangerous code pattern', detail: 'The proposed patch contains dynamic code execution, document.write, or a javascript: URL.' });
  }
  if (/<script\b[^>]*\bsrc\s*=\s*["']https?:\/\//i.test(patch)) {
    findings.push({ id: 'remote-script', level: 'error', title: 'Remote script blocked', detail: 'A remote script would add an external executable dependency; use a reviewed local implementation instead.' });
  }
  if (/<iframe\b/i.test(patch)) {
    findings.push({ id: 'iframe-review', level: 'warning', title: 'Embedded frame needs review', detail: 'An iframe can load external content and affect privacy or layout.' });
  }
  if (/\son[a-z]+\s*=\s*["']/i.test(patch)) {
    findings.push({ id: 'inline-event', level: 'warning', title: 'Inline event handler', detail: 'Inline event attributes are harder to maintain and may conflict with existing handlers.' });
  }
  if (/(?:^|[}>\s])(?:html|body|\*)\s*\{/im.test(patch)) {
    findings.push({ id: 'global-css', level: 'warning', title: 'Global style selector', detail: 'The patch changes broad page styles. Check brand styling and layout before applying.' });
  }
  if (/localStorage\.(?:setItem|getItem|removeItem)\s*\(/.test(patch)) {
    const keys = Array.from(patch.matchAll(/localStorage\.(?:setItem|getItem|removeItem)\s*\(\s*["']([^"']+)["']/g)).map((match) => match[1]);
    if (keys.some((key) => !key.startsWith('artx-'))) {
      findings.push({ id: 'storage-namespace', level: 'warning', title: 'Unnamespaced browser storage', detail: 'A storage key does not use the ARTIFEX namespace; it may collide with existing artifact data.' });
    } else {
      findings.push({ id: 'local-storage', level: 'info', title: 'Device-local storage', detail: 'The patch uses browser localStorage. Data stays in this browser and is not synced to other devices.' });
    }
  }
  const requiredMarkers = [
    ['sticky-target', /querySelectorAll\(['"]\[data-artx-sticky\]['"]\)/, /data-artx-sticky/],
    ['reveal-target', /querySelectorAll\(['"]\[data-artx-reveal\]['"]\)/, /data-artx-reveal/],
    ['bookmark-target', /querySelectorAll\(['"]\[data-artx-bookmark\]['"]\)/, /data-artx-bookmark/],
  ] as const;
  requiredMarkers.forEach(([id, selector, marker]) => {
    if (selector.test(patch) && !marker.test(current)) {
      findings.push({ id, level: 'warning', title: 'Target markup may be required', detail: 'This feature only activates on elements marked with ' + id.replace('-target', '').replace('sticky', 'data-artx-sticky').replace('reveal', 'data-artx-reveal').replace('bookmark', 'data-artx-bookmark') + '. Add the marker to the intended element before expecting a visible effect.' });
    }
  });

  const scriptCount = (patch.match(/<script\b/gi) || []).length;
  findings.push({
    id: 'manual-review',
    level: 'info',
    title: 'Review before applying',
    detail: 'The preflight checks source patterns only. Preview the artifact after applying and keep a version checkpoint.',
  });

  const hasError = findings.some((finding) => finding.level === 'error');
  const hasWarning = findings.some((finding) => finding.level === 'warning');
  return {
    level: hasError ? 'blocked' : hasWarning ? 'review' : 'safe',
    findings,
    addedIds,
    scriptCount,
    estimatedBytes: new TextEncoder().encode(patch).length,
  };
}
