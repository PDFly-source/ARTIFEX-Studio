/**
 * Phase 3 engine checks: feature extraction, transplant packages, changelog and
 * upgrade recipes. These run the shipping modules, not copies of them.
 */
import 'fake-indexeddb/auto';
import { extractFeatures } from '@/lib/evolution/extract';
import { buildTransplant } from '@/lib/evolution/transplant';
import { summarizeChange, newElementSelectors, recordChangelog, listChangelog, buildHighlightScript } from '@/lib/evolution/changelog';
import { classifyArtifact, suggestRecipes, RECIPES } from '@/lib/evolution/recipes';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean, detail?: string) {
  if (condition) { passed += 1; console.log(`  PASS  ${name}`); }
  else { failures.push(name); console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
}

const SOURCE = `<!doctype html><html><head><title>Yamato App</title><style>
:root { --accent: #22d3ee; }
#theme-dock { position: fixed; right: 12px; }
.theme-pill { background: var(--accent); }
</style></head><body>
<header id="top"><h1>Yamato</h1></header>
<section id="hero"><p>Original hero copy</p></section>
<div id="theme-dock" class="theme-pill"><button onclick="toggleTheme()">Theme</button></div>
<footer id="site-footer"><p>Footer stays</p></footer>
<script>
function toggleTheme() { var dock = document.getElementById('theme-dock'); dock.dataset.on = dock.dataset.on === '1' ? '0' : '1'; }
</script></body></html>`;

console.log('\n== A. Feature extraction ==');
const features = extractFeatures(SOURCE);
check('finds more than one candidate', features.length > 1, String(features.length));
check('never returns the whole document', features.every((f) => f.html.length < SOURCE.length));
check('finds the theme dock', features.some((f) => f.selector === '#theme-dock'));
check('finds the footer', features.some((f) => f.selector === '#site-footer'));
const dock = features.find((f) => f.selector === '#theme-dock');
check('dock carries its CSS', Boolean(dock && dock.css.includes('.theme-pill')), dock?.css);
check('dock carries its JS', Boolean(dock && dock.js.includes('toggleTheme')), dock?.js);
check('dock lists ids and classes as dependencies', Boolean(dock && dock.dependencies.some((d) => d.startsWith('#')) && dock.dependencies.some((d) => d.startsWith('.'))));
check('dock lists custom properties', Boolean(dock && dock.dependencies.some((d) => d.startsWith('--'))));

console.log('\n== B. Transplant ==');
const TARGET = `<!doctype html><html><head><title>Will You Be Mine</title><style>.hero { color: #fff; }</style></head><body><section id="hero" class="hero"><h1>Will you be mine?</h1></section></body></html>`;
const transplant = buildTransplant({ sourceArtifact: SOURCE, feature: dock!, targetSource: TARGET, mode: 'with-dependencies' });
check('transplant produces a plan', transplant.plan.ok, transplant.blockedReason);
check('source artifact is untouched', SOURCE.includes('Original hero copy') && SOURCE.includes('toggleTheme'));
check('target is untouched by planning', TARGET.includes('Will you be mine?') && !TARGET.includes('artx'));
check('snippet carries HTML, CSS and JS', /theme-dock/.test(transplant.snippet) && /<style>/.test(transplant.snippet) && /<script>/.test(transplant.snippet));
check('dependency manifest is populated', transplant.manifest.length > 0, String(transplant.manifest.length));
check('with-dependencies copies root variables', /--accent/.test(transplant.snippet));
const isolated = buildTransplant({ sourceArtifact: SOURCE, feature: dock!, targetSource: TARGET, mode: 'isolated' });
check('isolated mode namespaces classes', /artx-theme-dock--theme-pill/.test(isolated.snippet));
check('isolated mode keeps ids', /id="theme-dock"/.test(isolated.snippet));
check('isolated mode explains id decision', isolated.notes.some((note) => /ids were left alone/.test(note)));
const empty = buildTransplant({ sourceArtifact: SOURCE, feature: { ...dock!, html: '', css: '', js: '' }, targetSource: TARGET, mode: 'copy' });
check('an empty feature is refused', !empty.ok);

console.log('\n== C. Changelog ==');
const AFTER = TARGET.replace('</section>', '</section><div id="artx-new"><p>New</p></div>').replace('</head>', '<style>.artx-new { color: red; }</style></head>');
const summary = summarizeChange(TARGET, AFTER);
check('summary counts new selectors', summary.addedSelectors.includes('.artx-new'));
check('summary mentions new ids', /#artx-new/.test(summary.htmlSummary));
check('highlight candidates use stable ids', newElementSelectors(TARGET, AFTER).includes('#artx-new'));
const script = buildHighlightScript(['#artx-new'], 3000);
check('highlight script targets the selector', script.includes('#artx-new'));
check('highlight script honours reduced motion', /prefers-reduced-motion/.test(script));
check('highlight script clamps duration', buildHighlightScript(['#x'], 999999).includes('15000'));
check('highlight script has no parent access', !/parent\.|top\./.test(script));

const stored = await recordChangelog({
  artifactId: 'art_1', versionId: 'ver_1', versionNumber: 3, updateId: 'upd_1',
  featureName: 'Theme switcher', description: 'Added a theme dock', kind: 'transplant',
  htmlSummary: summary.htmlSummary, cssSummary: summary.cssSummary, jsSummary: summary.jsSummary,
  changedSelectors: summary.addedSelectors, changedFunctions: summary.addedFunctions,
  checkpointId: 'cp_1', verification: 'static-only', highlightSelectors: ['#artx-new'], status: 'active',
});
const listed = await listChangelog('art_1');
check('changelog entry persists', listed.length === 1 && listed[0].id === stored.id);
check('changelog filters by query', (await listChangelog('art_1', { query: 'theme' })).length === 1);
check('changelog filters out non-matches', (await listChangelog('art_1', { query: 'zzz' })).length === 0);
check('changelog is scoped per artifact', (await listChangelog('art_2')).length === 0);

console.log('\n== D. Upgrade recipes ==');
check('romantic page is classified', classifyArtifact('<h1>Will you be mine? I love you</h1>').kind === 'romantic');
check('portfolio page is classified', classifyArtifact('<h2>Projects</h2><p>My portfolio and skills</p>').kind === 'portfolio');
check('unknown page falls back to general', classifyArtifact('<div>hello</div>').kind === 'general');
check('at least eight recipes exist', RECIPES.length >= 8, String(RECIPES.length));
check('recipe ids are unique', new Set(RECIPES.map((r) => r.id)).size === RECIPES.length);
check('every recipe declares templates and risk', RECIPES.every((r) => r.templates.length > 0 && r.risk.length > 0));
const romanticSuggestions = suggestRecipes('<h1>Will you be mine? I love you forever</h1>');
check('suggestions are produced', romanticSuggestions.length > 0);
check('suggestions carry a reason', romanticSuggestions.every((s) => s.reason.length > 0));
check('suggestions never include build functions', romanticSuggestions.every((s) => typeof (s as { build?: unknown }).build === 'undefined'));
check('every suggestion snippet is real markup', romanticSuggestions.every((s) => s.snippet.includes('<') && s.snippet.length > 40));
const withTheme = suggestRecipes('<html data-theme="dark"><h1>Dashboard</h1></html>');
check('existing theme switch is not re-suggested', !withTheme.some((s) => s.id === 'theme-switcher'));
check('reduced-motion recipe is skipped when present', !suggestRecipes('<style>@media (prefers-reduced-motion: reduce){*{animation:none}}</style>').some((s) => s.id === 'reduced-motion-guard'));

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log(`Failures: ${failures.join(', ')}`); process.exit(1); }
