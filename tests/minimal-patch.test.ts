import { buildMergePlan } from '@/lib/merge/plan';
import { buildMinimalPatch } from '@/lib/evolution/minimalPatch';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name); }
}

function run() {
  const source = `<!doctype html>
<html><head><title>Original</title><style>.hero{color:navy}</style></head>
<body><main id="hero" class="hero"><h1>Keep this working</h1></main>
<script>function originalAction(){return 'keep';}</script></body></html>`;
  const snippet = `<aside id="new-promo">New feature</aside>
<style>.new-promo{padding:1rem}</style>
<script>function newPromo(){return true;}</script>`;
  const plan = buildMergePlan(source, snippet);
  check('base merge plan succeeds', plan.ok);
  const all = buildMinimalPatch(source, plan, { html: true, css: true, js: true });
  check('generates a valid partial patch', all.ok);
  check('preserves original source fingerprint', all.sourceFingerprint.length > 0);
  check('creates only the three planned edit operations', all.operations.length === 3);
  check('reports inserted code and unchanged source bytes', all.summary.insertedBytes > 0 && all.summary.untouchedBytes === source.length);
  check('leaves existing original markup intact', all.merged.includes('<h1>Keep this working</h1>'));
  check('leaves existing JavaScript intact', all.merged.includes("function originalAction(){return 'keep';}"));
  check('generated output matches existing merge engine', all.merged === plan.merged);

  const htmlOnly = buildMinimalPatch(source, plan, { html: true, css: false, js: false });
  check('can generate HTML-only patch', htmlOnly.ok && htmlOnly.operations.length === 1);
  check('HTML-only patch does not include new CSS or JS', !htmlOnly.merged.includes('.new-promo') && !htmlOnly.merged.includes('newPromo'));
  check('HTML-only patch still preserves existing code', htmlOnly.merged.includes('originalAction'));

  const none = buildMinimalPatch(source, plan, { html: false, css: false, js: false });
  check('blocks an empty selection', !none.ok && none.merged === source);
  const invalid = buildMinimalPatch(source, { ...plan, ok: false, blockedReason: 'invalid' }, { html: true, css: true, js: true });
  check('blocks invalid merge plans without changing source', !invalid.ok && invalid.merged === source);

  const replacePlan = buildMergePlan(source, '<section id="hero">Replaced target</section>', { target: { mode: 'replace', selector: '#hero' } });
  const replace = buildMinimalPatch(source, replacePlan, { html: true, css: false, js: false });
  check('reports target replacement as a bounded operation', replace.ok && replace.operations.some((operation) => operation.kind === 'replace' && operation.removedBytes > 0));
  check('replacement preserves everything outside selected target', replace.ok && replace.merged.includes('<title>Original</title>') && replace.merged.includes('originalAction'));

  console.log('\\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
}
run();
