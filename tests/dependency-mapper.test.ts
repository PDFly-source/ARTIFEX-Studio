import { analyzeArtifactDependencies } from '@/lib/evolution/dependencyMapper';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name); }
}

function run() {
  const original = `
    <main id="hero" class="layout"><button id="save" class="action">Save</button></main>
    <style>.layout { display: grid; } #hero { color: navy; }</style>
    <script>function initApp() {} const appState = {}; localStorage.setItem('artx-theme', 'dark');</script>
  `;
  const patch = `
    <section id="hero" class="layout"></section>
    <style>.layout { gap: 1rem; } #hero { color: black; }</style>
    <script>function initApp() {} localStorage.setItem('artx-theme', 'light'); document.body.classList.add('changed'); document.addEventListener('click', () => {});</script>
  `;
  const result = analyzeArtifactDependencies(original, patch);
  check('detects reuse of existing element IDs', result.touchedIds.includes('hero'));
  check('detects reuse of existing classes', result.touchedClasses.includes('layout'));
  check('detects CSS selector overlap', result.matchedSelectors.includes('.layout') && result.matchedSelectors.includes('#hero'));
  check('detects duplicate global function declarations', result.findings.some((item) => item.id === 'global-symbol-collision'));
  check('detects shared local storage keys', result.changedStorageKeys.includes('artx-theme'));
  check('detects broad document mutation', result.findings.some((item) => item.id === 'broad-dom-mutation'));
  check('flags common event listeners for review', result.findings.some((item) => item.id === 'shared-event-surface'));
  check('counts high impact findings', result.summary.high >= 4);

  const missing = analyzeArtifactDependencies('<main id="root"></main>', '<script>document.querySelector("#missing"); document.querySelector(".unknown");</script>');
  check('detects missing ID and class targets', missing.missingTargets.includes('missing') && missing.missingTargets.includes('unknown'));
  check('missing targets request medium review', missing.findings.some((item) => item.id === 'missing-dom-targets' && item.impact === 'medium'));

  const isolated = analyzeArtifactDependencies('<main><h1>Old page</h1></main>', '<section><h2>New independent section</h2></section>');
  check('isolated patch has low impact fallback', isolated.summary.low === 1 && isolated.summary.high === 0);
  check('returns stable summary totals', isolated.summary.total === isolated.findings.length);
  check('does not mutate either source string', original.includes('artx-theme') && patch.includes('changed'));

  console.log('\\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
}
run();
