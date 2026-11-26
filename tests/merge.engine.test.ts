/**
 * Merge engine checks. These exercise the real modules that ship to the app:
 * no mocks, no re-implementation of the logic under test.
 */
import { parseDocument } from '@/lib/merge/document';
import { parseCss, detectCssCollisions, namespaceCss } from '@/lib/merge/css';
import { analyzeScript, detectScriptCollisions } from '@/lib/merge/script';
import { findPlaceholders, resolvePlaceholders } from '@/lib/merge/placeholders';
import { detectIdCollisions, applyIdRenames, countIdReferences } from '@/lib/merge/collisions';
import { buildMergePlan, composeMerge, validateMerge } from '@/lib/merge/plan';

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const ORIGINAL = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Launch page</title>
  <style>
    body { font-family: system-ui; }
    .hero { padding: 40px; }
  </style>
</head>
<body>
  <header class="site-header" id="top"><h1>Original hero</h1></header>
  <section class="hero" id="hero">
    <p>Original hero copy</p>
  </section>
  <footer class="site-footer" id="footer">Original footer text</footer>
  <script>
    function initHero() { console.log('hero'); }
    document.addEventListener('DOMContentLoaded', initHero);
  </script>
</body>
</html>`;

console.log('\n== A. HTML insertion ==');
{
  const plan = buildMergePlan(ORIGINAL, '<section class="promo">New promo</section>');
  check('append plan succeeds', plan.ok, plan.blockedReason);
  check('snippet present in merged', plan.merged.includes('New promo'));
  check('original hero preserved', plan.merged.includes('Original hero copy'));
  check('footer preserved', plan.merged.includes('Original footer text'));
  check('doctype preserved', /<!doctype html>/i.test(plan.merged));
  check('title preserved', plan.merged.includes('<title>Launch page</title>'));
  check('existing script preserved', plan.merged.includes('function initHero'));
  check('append lands inside body', plan.merged.indexOf('New promo') < plan.merged.lastIndexOf('</body>'));
  check('append is after the footer', plan.merged.indexOf('New promo') > plan.merged.indexOf('Original footer text'));
}

console.log('\n== B. Target-based insertion ==');
{
  const before = buildMergePlan(ORIGINAL, '<div class="banner">Banner</div>', {
    target: { mode: 'before', selector: '#hero' },
  });
  check('before target succeeds', before.ok, before.blockedReason);
  check('before target lands ahead of hero', before.merged.indexOf('Banner') < before.merged.indexOf('Original hero copy'));
  check('before target path reported', Boolean(before.html.targetPath));

  const inside = buildMergePlan(ORIGINAL, '<span class="badge">New</span>', {
    target: { mode: 'inside', selector: '#hero' },
  });
  check('inside target succeeds', inside.ok, inside.blockedReason);
  check(
    'inside target lands within hero',
    inside.merged.indexOf('New</span>') > inside.merged.indexOf('class="hero"') &&
      inside.merged.indexOf('New</span>') < inside.merged.indexOf('</section>')
  );

  const missing = buildMergePlan(ORIGINAL, '<div>x</div>', {
    target: { mode: 'before', selector: '#nope' },
  });
  check('missing target blocks the merge', !missing.ok);
  check('missing target leaves the original untouched', missing.merged === ORIGINAL);
}

console.log('\n== C. Section replacement ==');
{
  const plan = buildMergePlan(
    ORIGINAL,
    '<section class="hero" id="hero"><p>Updated hero copy</p></section>',
    { target: { mode: 'replace', selector: '#hero' } }
  );
  check('replace succeeds', plan.ok, plan.blockedReason);
  check('new copy present', plan.merged.includes('Updated hero copy'));
  check('old copy removed', !plan.merged.includes('Original hero copy'));
  check('footer untouched by replace', plan.merged.includes('Original footer text'));
  check('header untouched by replace', plan.merged.includes('<h1>Original hero</h1>'));
  check('script untouched by replace', plan.merged.includes('function initHero'));
}

console.log('\n== D. CSS merge ==');
{
  const plan = buildMergePlan(ORIGINAL, '<style>.promo { color: red; }</style><div class="promo">x</div>');
  check('css merge succeeds', plan.ok, plan.blockedReason);
  check('css appended into the existing style block', plan.merged.indexOf('.promo') < plan.merged.indexOf('</style>'));
  check('existing css preserved', plan.merged.includes('font-family: system-ui'));

  const analysis = parseCss('.a{color:red}.b,.a{color:blue}@keyframes spin{from{opacity:0}}');
  check('css rules parsed', analysis.rules.length === 2, String(analysis.rules.length));
  check('keyframes detected', analysis.keyframes.includes('spin'));
  check('multi-selector rule split', analysis.rules[1].selectors.length === 2);

  const originalCss = parseCss('.hero{padding:40px}@keyframes spin{from{opacity:0}}:root{--accent:red}');
  const incomingCss = parseCss('.hero{margin:0}@keyframes spin{to{opacity:1}}:root{--accent:blue}*{box-sizing:border-box}');
  const collisions = detectCssCollisions(originalCss, incomingCss);
  check('duplicate selector detected', collisions.some((c) => c.kind === 'selector' && c.value === '.hero'));
  check('keyframe collision detected', collisions.some((c) => c.kind === 'keyframes' && c.value === 'spin'));
  check('custom property collision detected', collisions.some((c) => c.kind === 'custom-property' && c.value === '--accent'));
  check('broad selector flagged', collisions.some((c) => c.kind === 'broad-selector'));

  const scoped = namespaceCss('.card{color:red}@keyframes pulse{to{opacity:1}}', 'artx-abc123');
  check('namespace prefixes selectors', scoped.css.includes('.artx-abc123 .card'));
  check('namespace renames keyframes', scoped.css.includes('@keyframes artx-abc123-pulse'));
  check('namespace mapping recorded', scoped.mapping.length >= 2);

  const namespaced = buildMergePlan(ORIGINAL, '<style>*{margin:0}</style><div>y</div>', {
    namespaceClasses: true,
  });
  check('namespace applied when requested', Boolean(namespaced.css.namespacePrefix));
  check('namespaced css is scoped', namespaced.merged.includes(`.${namespaced.css.namespacePrefix} *`));
}

console.log('\n== E. Duplicate ids ==');
{
  const originalDoc = parseDocument(ORIGINAL);
  const incomingDoc = parseDocument('<div id="hero">dup</div><label for="hero">label</label>');
  const collisions = detectIdCollisions(originalDoc, incomingDoc);
  check('duplicate id detected', collisions.length === 1 && collisions[0].id === 'hero');
  check('deterministic replacement proposed', collisions[0].proposed === 'hero-2');

  const renamed = applyIdRenames(
    '<div id="hero">dup</div><label for="hero">label</label><a href="#hero">jump</a><button aria-labelledby="hero title">b</button><script>document.getElementById("hero")</script>',
    [{ from: 'hero', to: 'hero-2' }]
  );
  check('id attribute renamed', renamed.fragment.includes('id="hero-2"'));
  check('for reference renamed', renamed.fragment.includes('for="hero-2"'));
  check('anchor reference renamed', renamed.fragment.includes('href="#hero-2"'));
  check('aria reference renamed', renamed.fragment.includes('aria-labelledby="hero-2 title"'));
  check('script reference renamed', renamed.fragment.includes('getElementById("hero-2")'));
  check('rewrite counted', renamed.rewritten >= 5, String(renamed.rewritten));
  check('no leftover warning for clean rewrite', renamed.warnings.length === 0);

  const risky = applyIdRenames('<div data-config="hero"></div>', [{ from: 'hero', to: 'hero-2' }]);
  check('unmappable reference warns instead of rewriting', risky.warnings.length === 1);

  const referenceCount = countIdReferences('<div id="hero"></div><label for="hero"></label><a href="#hero"></a>', 'hero');
  check('reference counting works', referenceCount === 3, String(referenceCount));
}

console.log('\n== F. JavaScript merge ==');
{
  const analysis = analyzeScript(`
    const counter = 0;
    function initHero() { return counter; }
    class Widget {}
    document.addEventListener('DOMContentLoaded', initHero);
  `);
  check('top-level function found', analysis.functions.includes('initHero'));
  check('top-level variable found', analysis.variables.includes('counter'));
  check('class found', analysis.classes.includes('Widget'));
  check('dom ready detected', analysis.domReady);

  const nested = analyzeScript('function outer(){ function inner(){} }');
  check('nested function not reported as top level', !nested.functions.includes('inner'));

  const strings = analyzeScript('const label = "function fake(){}"; // function ghost(){}');
  check('function names in strings ignored', !strings.functions.includes('fake'));
  check('function names in comments ignored', !strings.functions.includes('ghost'));

  const collisions = detectScriptCollisions(analysis, analyzeScript('function initHero(){}'));
  check('duplicate function detected', collisions.some((c) => c.kind === 'function' && c.value === 'initHero'));

  const plan = buildMergePlan(ORIGINAL, '<script>function initCountdown(){ return 1; }</script>');
  check('script appended inside the existing script block', plan.merged.indexOf('initCountdown') < plan.merged.indexOf('</script>'));
  check('script order preserved', plan.merged.indexOf('initHero') < plan.merged.indexOf('initCountdown'));

  const noScript = buildMergePlan('<html><body><p>plain</p></body></html>', '<script>window.x=1;</script>');
  check('script block created when none exists', noScript.merged.includes('<script>') && noScript.merged.includes('window.x=1'));
}

console.log('\n== G. Placeholders ==');
{
  const hits = findPlaceholders('<section>new</section><!-- ... existing code ... -->', 'html');
  check('placeholder recognised', hits.length === 1);
  check('placeholder label kept', hits[0].label.toLowerCase().includes('existing'));

  check(
    'ordinary comment is not a placeholder',
    findPlaceholders('<!-- TODO: polish spacing -->', 'html').length === 0
  );
  check('bare ellipsis comment is not a placeholder', findPlaceholders('<!-- ... -->', 'html').length === 0);
  check('js placeholder recognised', findPlaceholders('// ... rest of code ...', 'js').length === 1);
  check('css placeholder recognised', findPlaceholders('/* existing code */', 'css').length === 1);

  const ambiguous = buildMergePlan(
    ORIGINAL,
    '<section class="hero"><p>New hero</p></section><!-- ... existing code ... -->'
  );
  check('placeholder without target blocks the merge', !ambiguous.ok);
  check('blocked merge explains why', (ambiguous.blockedReason ?? '').length > 20);
  check('blocked merge leaves the document unchanged', ambiguous.merged === ORIGINAL);

  const resolved = buildMergePlan(
    ORIGINAL,
    '<section class="hero" id="hero"><p>New hero</p></section><!-- ... existing code ... -->',
    { target: { mode: 'replace', selector: '#hero' } }
  );
  check('placeholder with target resolves', resolved.ok, resolved.blockedReason);
  check('placeholder text never lands in the document', !resolved.merged.includes('existing code ...'));
  check('footer preserved through placeholder resolve', resolved.merged.includes('Original footer text'));

  const decision = resolvePlaceholders('<!-- rest of code -->', true);
  check('decision recorded for the plan', decision.decisions.length === 1 && !decision.ambiguous);
}

console.log('\n== H. Edge cases ==');
{
  const empty = buildMergePlan(ORIGINAL, '   ');
  check('empty snippet blocked', !empty.ok);
  check('empty snippet leaves the original', empty.merged === ORIGINAL);

  const big = `<section>${'<p>row</p>'.repeat(400)}</section>`;
  const large = buildMergePlan(ORIGINAL, big);
  check('large snippet merges', large.ok, large.blockedReason);
  check('large snippet is not truncated', (large.merged.match(/<p>row<\/p>/g) ?? []).length === 400);

  const invalid = buildMergePlan(ORIGINAL, '<div><span>unclosed');
  check('unclosed markup still merges or blocks honestly', invalid.ok || Boolean(invalid.blockedReason));

  const junk = buildMergePlan(ORIGINAL, '<style>.x{color:}</style>');
  check('malformed css does not crash', typeof junk.ok === 'boolean');

  const valid = validateMerge(buildMergePlan(ORIGINAL, '<section>ok</section>'));
  check('static validation passes for a normal merge', valid.ok, valid.problems.join('; '));

  const destructive = {
    ...buildMergePlan(ORIGINAL, '<section>ok</section>'),
    merged: '<html></html>',
    summary: { originalBytes: ORIGINAL.length, snippetBytes: 10, mergedBytes: 13, addedLines: 0, removedBytes: ORIGINAL.length },
  };
  const destructiveCheck = validateMerge(destructive);
  check('validation rejects a document that loses most content', !destructiveCheck.ok);

  const cancelled = buildMergePlan(ORIGINAL, '<section>x</section>');
  check('plan is a proposal, not a write', cancelled.merged !== ORIGINAL && ORIGINAL.includes('Original hero copy'));
}


console.log('\n== I. Partial acceptance ==');
{
  const snippet = '<section class="promo"><p>Promo</p></section><style>.promo{color:red}</style><script>document.getElementById("promo-btn").onclick = () => {};</script>';
  const plan = buildMergePlan(ORIGINAL, snippet);
  check('plan records an html edit', Boolean(plan.edits.html));
  check('plan records a css edit', Boolean(plan.edits.css));
  check('plan records a js edit', Boolean(plan.edits.js));

  const htmlOnly = composeMerge(ORIGINAL, plan, { html: true, css: false, js: false });
  check('html-only merge adds the markup', htmlOnly.includes('Promo'));
  check('html-only merge leaves styles alone', !htmlOnly.includes('.promo{color:red}'));
  check('html-only merge leaves script alone', !htmlOnly.includes('promo-btn'));

  const cssOnly = composeMerge(ORIGINAL, plan, { html: false, css: true, js: false });
  check('css-only merge adds the rule', cssOnly.includes('.promo{color:red}'));
  check('css-only merge leaves markup alone', !cssOnly.includes('<section class="promo">'));

  const jsOnly = composeMerge(ORIGINAL, plan, { html: false, css: false, js: true });
  check('js-only merge adds the script', jsOnly.includes('promo-btn'));
  check('js-only merge keeps the original hero', jsOnly.includes('Original hero copy'));

  const none = composeMerge(ORIGINAL, plan, { html: false, css: false, js: false });
  check('accepting nothing returns the original untouched', none === ORIGINAL);

  const all = composeMerge(ORIGINAL, plan, { html: true, css: true, js: true });
  check('accepting everything matches the plan', all === plan.merged);
}

console.log('\n== J. Static dependency signals ==');
{
  const missingId = buildMergePlan(ORIGINAL, '<script>document.getElementById("nope").textContent = "x";</script>');
  check('missing id reference is reported', missingId.js.dependencies.some((d) => d.includes('#nope') || d.includes('nope')));

  const missingClass = buildMergePlan(ORIGINAL, '<script>document.querySelector(".ghost-class");</script>');
  check('missing class query is reported', missingClass.js.dependencies.some((d) => d.includes('ghost-class')));

  const moduleSyntax = buildMergePlan(ORIGINAL, '<script>import { x } from "./y.js";</script>');
  check('module syntax is reported', moduleSyntax.js.dependencies.some((d) => /module syntax/i.test(d)));

  const clean = buildMergePlan(ORIGINAL, '<section class="promo">Clean</section>');
  check('no dependency noise for plain markup', clean.js.dependencies.length === 0);
}

console.log('\n== K. Namespace defaults ==');
{
  const colliding = '<style>body{background:#111} .card{color:red}</style>';
  const auto = buildMergePlan(ORIGINAL, colliding);
  check('colliding rules are scoped by default', Boolean(auto.css.namespacePrefix));

  const optedOut = buildMergePlan(ORIGINAL, colliding, { namespaceClasses: false });
  check('scoping can be turned off', !optedOut.css.namespacePrefix);
  check('opted-out css is inserted verbatim', optedOut.css.snippet.includes('.card{color:red}'));

  const clean = buildMergePlan(ORIGINAL, '<style>.brand-new-thing{color:blue}</style>');
  check('non-colliding rules are not scoped', !clean.css.namespacePrefix);
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(`Failures: ${failures.join(', ')}`);
  process.exit(1);
}
