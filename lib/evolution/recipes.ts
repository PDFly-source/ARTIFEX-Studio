/**
 * Smart upgrade recipes.
 *
 * Every recipe builds real, working markup, styles and script. Nothing here
 * pretends to be interactive: if a recipe cannot be produced locally it is not
 * offered. Suggestions are always proposals and require approval.
 */
import { parseDocument } from '@/lib/merge/document';

export type TemplateKind = 'romantic' | 'portfolio' | 'dashboard' | 'commerce' | 'game' | 'general';

export interface RecipeContext {
  source: string;
  kind: TemplateKind;
  ids: Set<string>;
  classes: Set<string>;
  hasSearch: boolean;
}

export interface UpgradeRecipe {
  id: string;
  title: string;
  description: string;
  category: string;
  benefit: string;
  dependencies: string[];
  conflicts: string[];
  complexity: 'low' | 'medium' | 'high';
  risk: 'low' | 'medium' | 'high';
  templates: TemplateKind[];
  requires: string[];
  build: (context: RecipeContext) => string;
}

export interface Suggestion extends Omit<UpgradeRecipe, 'build'> {
  reason: string;
  snippet: string;
  alreadyPresent: boolean;
}

const SIGNALS: Array<{ kind: TemplateKind; pattern: RegExp; label: string }> = [
  { kind: 'romantic', pattern: /\b(love|valentine|marry|proposal|wedding|forever|anniversary|crush|romantic)\b/i, label: 'romantic copy' },
  { kind: 'portfolio', pattern: /\b(portfolio|projects?|case stud|resume|cv|about me|skills)\b/i, label: 'portfolio structure' },
  { kind: 'dashboard', pattern: /\b(dashboard|metrics|analytics|kpi|chart|report|sidebar)\b/i, label: 'dashboard structure' },
  { kind: 'commerce', pattern: /\b(cart|checkout|product|price|shop|store|wishlist|buy now)\b/i, label: 'commerce structure' },
  { kind: 'game', pattern: /\b(score|player|level|restart|game over|high score|moves)\b/i, label: 'game structure' },
];

/** Static classification only: it reads the document, it does not run it. */
export function classifyArtifact(source: string): { kind: TemplateKind; signals: string[] } {
  const text = source.replace(/<[^>]+>/g, ' ').slice(0, 40000);
  const signals: string[] = [];
  const scores = new Map<TemplateKind, number>();
  for (const signal of SIGNALS) {
    const matches = text.match(new RegExp(signal.pattern.source, 'gi'));
    if (matches) {
      scores.set(signal.kind, matches.length);
      signals.push(`${signal.label} (${matches.length} match${matches.length === 1 ? '' : 'es'})`);
    }
  }
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  return { kind: ranked[0]?.[0] ?? 'general', signals };
}

export function buildContext(source: string): RecipeContext {
  const doc = parseDocument(source);
  return {
    source,
    kind: classifyArtifact(source).kind,
    ids: new Set(doc.elements.map((element) => element.id).filter(Boolean) as string[]),
    classes: new Set(doc.elements.flatMap((element) => element.classes)),
    hasSearch: /type\s*=\s*["']search["']/i.test(source) || /role\s*=\s*["']search["']/i.test(source),
  };
}

export const RECIPES: UpgradeRecipe[] = [
  {
    id: 'theme-switcher',
    title: 'Theme switcher',
    description: 'Adds a labelled toggle that flips a data-theme attribute and remembers the choice locally.',
    category: 'Interface',
    benefit: 'Visitors can pick light or dark without touching the source.',
    dependencies: ['A --bg / --text custom property pair (falls back to sensible defaults)'],
    conflicts: ['An existing theme toggle would create two controls'],
    complexity: 'low',
    risk: 'low',
    templates: ['general', 'portfolio', 'dashboard', 'commerce'],
    requires: ['Nothing'],
    build: () => `<button id="artx-theme-toggle" type="button" aria-pressed="false" class="artx-theme-toggle">Switch theme</button>
<style>
.artx-theme-toggle { position: fixed; right: 16px; bottom: 16px; z-index: 60; padding: 10px 14px; border-radius: 999px; border: 1px solid rgba(128,128,128,.45); background: rgba(20,20,24,.85); color: #f5f5f5; font: inherit; cursor: pointer; }
html[data-theme="light"] { --bg: #ffffff; --text: #111318; }
html[data-theme="dark"] { --bg: #0b1020; --text: #e8eef8; }
</style>
<script>
(function () {
  var root = document.documentElement;
  var button = document.getElementById('artx-theme-toggle');
  if (!button) return;
  var stored = null;
  try { stored = localStorage.getItem('artx-theme'); } catch (error) { stored = null; }
  var initial = stored || (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  root.setAttribute('data-theme', initial);
  button.setAttribute('aria-pressed', String(initial === 'light'));
  button.addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    root.setAttribute('data-theme', next);
    button.setAttribute('aria-pressed', String(next === 'light'));
    try { localStorage.setItem('artx-theme', next); } catch (error) {}
  });
})();
</script>`,
  },
  {
    id: 'confetti-celebration',
    title: 'Confetti celebration',
    description: 'A canvas confetti burst on a button click, with reduced-motion handling and no external library.',
    category: 'Motion',
    benefit: 'Adds a celebratory moment without a dependency.',
    dependencies: ['A canvas element', 'requestAnimationFrame'],
    conflicts: ['Existing full-screen canvas overlays'],
    complexity: 'medium',
    risk: 'low',
    templates: ['romantic', 'general', 'game'],
    requires: ['Nothing'],
    build: () => `<button id="artx-confetti" type="button" class="artx-confetti-btn">Celebrate</button>
<canvas id="artx-confetti-canvas" aria-hidden="true" class="artx-confetti-canvas"></canvas>
<style>
.artx-confetti-btn { padding: 10px 16px; border-radius: 10px; border: 1px solid currentColor; background: transparent; font: inherit; cursor: pointer; }
.artx-confetti-canvas { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 70; }
</style>
<script>
(function () {
  var button = document.getElementById('artx-confetti');
  var canvas = document.getElementById('artx-confetti-canvas');
  if (!button || !canvas) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  button.addEventListener('click', function () {
    if (reduce) return;
    var context = canvas.getContext('2d');
    if (!context) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    var pieces = [];
    for (var i = 0; i < 120; i += 1) {
      pieces.push({ x: canvas.width / 2, y: canvas.height / 2, vx: (Math.random() - 0.5) * 8, vy: Math.random() * -7 - 2, size: 4 + Math.random() * 5, life: 90 });
    }
    var frame = 0;
    function step() {
      frame += 1;
      context.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(function (piece) {
        piece.x += piece.vx; piece.y += piece.vy; piece.vy += 0.16; piece.life -= 1;
        context.fillStyle = 'hsl(' + ((frame + piece.size * 12) % 360) + ',85%,62%)';
        context.fillRect(piece.x, piece.y, piece.size, piece.size);
      });
      pieces = pieces.filter(function (piece) { return piece.life > 0; });
      if (pieces.length) window.requestAnimationFrame(step);
      else context.clearRect(0, 0, canvas.width, canvas.height);
    }
    window.requestAnimationFrame(step);
  });
})();
</script>`,
  },
];

RECIPES.push(
  {
    id: 'back-to-top',
    title: 'Back to top',
    description: 'A button that appears after scrolling and returns to the top of the page.',
    category: 'Navigation',
    benefit: 'Long pages become easier to navigate on mobile.',
    dependencies: ['scroll event'],
    conflicts: ['A fixed dock already occupying the same corner'],
    complexity: 'low',
    risk: 'low',
    templates: ['general', 'portfolio', 'commerce'],
    requires: ['Nothing'],
    build: () => `<button id="artx-top" type="button" class="artx-top" aria-label="Back to top">↑ Top</button>
<style>
.artx-top { position: fixed; left: 16px; bottom: 16px; z-index: 60; padding: 9px 13px; border-radius: 999px; border: 1px solid rgba(128,128,128,.45); background: rgba(20,20,24,.85); color: #f5f5f5; font: inherit; cursor: pointer; opacity: 0; pointer-events: none; transition: opacity .2s ease; }
.artx-top[data-visible="true"] { opacity: 1; pointer-events: auto; }
@media (prefers-reduced-motion: reduce) { .artx-top { transition: none; } }
</style>
<script>
(function () {
  var button = document.getElementById('artx-top');
  if (!button) return;
  function sync() { button.setAttribute('data-visible', String(window.scrollY > 400)); }
  window.addEventListener('scroll', sync, { passive: true });
  button.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  sync();
})();
</script>`,
  },
  {
    id: 'scroll-reveal',
    title: 'Scroll reveal',
    description: 'Fades sections in as they enter the viewport, using IntersectionObserver and respecting reduced motion.',
    category: 'Motion',
    benefit: 'Adds depth without a library or layout shift.',
    dependencies: ['IntersectionObserver'],
    conflicts: ['Existing reveal animations on the same elements'],
    complexity: 'low',
    risk: 'low',
    templates: ['general', 'portfolio', 'romantic'],
    requires: ['Nothing'],
    build: () => `<style>
.artx-reveal { opacity: 0; transform: translateY(14px); transition: opacity .5s ease, transform .5s ease; }
.artx-reveal[data-shown="true"] { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) { .artx-reveal { opacity: 1; transform: none; transition: none; } }
</style>
<script>
(function () {
  if (!('IntersectionObserver' in window)) return;
  var targets = document.querySelectorAll('main > *, body > section');
  if (!targets.length) return;
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) { entry.target.setAttribute('data-shown', 'true'); observer.unobserve(entry.target); }
    });
  }, { threshold: 0.15 });
  targets.forEach(function (node) { node.classList.add('artx-reveal'); observer.observe(node); });
})();
</script>`,
  },
  {
    id: 'countdown-timer',
    title: 'Countdown timer',
    description: 'A live countdown to a deadline stored on the element itself.',
    category: 'Engagement',
    benefit: 'Builds anticipation for an event or launch.',
    dependencies: ['setInterval'],
    conflicts: ['Another countdown writing to the same container'],
    complexity: 'low',
    risk: 'low',
    templates: ['romantic', 'general', 'commerce'],
    requires: ['A deadline (edit data-deadline)'],
    build: () => `<div id="artx-countdown" class="artx-countdown" data-deadline="" role="timer" aria-live="polite">Setting up…</div>
<style>
.artx-countdown { display: inline-flex; gap: 10px; padding: 12px 16px; border-radius: 12px; border: 1px solid rgba(128,128,128,.35); font-variant-numeric: tabular-nums; }
</style>
<script>
(function () {
  var node = document.getElementById('artx-countdown');
  if (!node) return;
  var raw = node.getAttribute('data-deadline');
  var target = raw ? new Date(raw).getTime() : Date.now() + 30 * 24 * 60 * 60 * 1000;
  if (Number.isNaN(target)) { node.textContent = 'Set data-deadline to a date to start the countdown.'; return; }
  function tick() {
    var diff = Math.max(0, target - Date.now());
    var days = Math.floor(diff / 86400000);
    var hours = Math.floor((diff % 86400000) / 3600000);
    var minutes = Math.floor((diff % 3600000) / 60000);
    var seconds = Math.floor((diff % 60000) / 1000);
    node.textContent = days + 'd ' + hours + 'h ' + minutes + 'm ' + seconds + 's';
    if (diff === 0) { node.textContent = "It's time."; window.clearInterval(timer); }
  }
  var timer = window.setInterval(tick, 1000);
  tick();
})();
</script>`,
  },
  {
    id: 'list-filter',
    title: 'Search filter',
    description: 'A search box that filters list items by their visible text.',
    category: 'Interaction',
    benefit: 'Makes longer lists usable without a backend.',
    dependencies: ['An existing list of items'],
    conflicts: ['An existing search input'],
    complexity: 'low',
    risk: 'low',
    templates: ['portfolio', 'commerce', 'dashboard'],
    requires: ['Nothing'],
    build: () => `<label class="artx-filter-label" for="artx-filter">Filter</label>
<input id="artx-filter" class="artx-filter" type="search" placeholder="Type to filter…" autocomplete="off" />
<style>
.artx-filter { display: block; width: 100%; max-width: 320px; margin: 6px 0 14px; padding: 9px 12px; border-radius: 10px; border: 1px solid rgba(128,128,128,.4); font: inherit; }
.artx-filter-label { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; opacity: .7; }
</style>
<script>
(function () {
  var input = document.getElementById('artx-filter');
  if (!input) return;
  var items = document.querySelectorAll('main li, body li, .card, .project');
  if (!items.length) return;
  input.addEventListener('input', function () {
    var query = input.value.trim().toLowerCase();
    items.forEach(function (item) {
      var text = (item.textContent || '').toLowerCase();
      item.hidden = query.length > 0 && text.indexOf(query) === -1;
    });
  });
})();
</script>`,
  },
  {
    id: 'keyboard-shortcuts',
    title: 'Keyboard shortcuts',
    description: 'Press / to focus search and Escape to leave it.',
    category: 'Accessibility',
    benefit: 'Faster navigation for keyboard users.',
    dependencies: ['A search input or text field'],
    conflicts: ['Existing global key handlers'],
    complexity: 'low',
    risk: 'low',
    templates: ['dashboard', 'general', 'commerce'],
    requires: ['Nothing'],
    build: () => `<script>
(function () {
  document.addEventListener('keydown', function (event) {
    var target = event.target;
    var typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if (event.key === '/' && !typing) {
      var field = document.querySelector('input[type="search"], input[type="text"]');
      if (field) { event.preventDefault(); field.focus(); }
    }
    if (event.key === 'Escape' && typing) { target.blur(); }
  });
})();
</script>`,
  },
  {
    id: 'reduced-motion-guard',
    title: 'Reduced-motion guard',
    description: 'Honours prefers-reduced-motion across animations and transitions.',
    category: 'Accessibility',
    benefit: 'Prevents motion discomfort without removing the animation for everyone.',
    dependencies: ['None'],
    conflicts: ['None'],
    complexity: 'low',
    risk: 'low',
    templates: ['general', 'romantic', 'portfolio', 'dashboard', 'commerce', 'game'],
    requires: ['Nothing'],
    build: () => `<style>
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; scroll-behavior: auto !important; }
}
</style>`,
  }
);

export function suggestRecipes(source: string, limit = 6): Suggestion[] {
  const context = buildContext(source);
  const lower = source.toLowerCase();
  const suggestions = RECIPES.filter((recipe) => recipe.templates.includes(context.kind) || recipe.templates.includes('general'))
    .map((recipe) => {
      const alreadyPresent = lower.includes(`artx-${recipe.id}`) || (recipe.id === 'theme-switcher' && /data-theme/.test(lower)) || (recipe.id === 'list-filter' && context.hasSearch);
      const reasons: string[] = [];
      if (recipe.templates.includes(context.kind)) reasons.push(`${context.kind} artifact detected`);
      if (recipe.id === 'reduced-motion-guard' && !/prefers-reduced-motion/.test(lower)) reasons.push('no reduced-motion handling found');
      if (recipe.id === 'list-filter' && !context.hasSearch) reasons.push('no search field found');
      if (recipe.id === 'theme-switcher' && !/data-theme/.test(lower)) reasons.push('no theme switch found');
      if (recipe.id === 'countdown-timer' && context.kind === 'romantic') reasons.push('event pages benefit from a countdown');
      const { build, ...meta } = recipe;
      return {
        ...meta,
        reason: reasons.join('; ') || `matches the ${context.kind} template profile`,
        snippet: alreadyPresent ? '' : build(context),
        alreadyPresent,
      };
    })
    .filter((suggestion) => !suggestion.alreadyPresent)
    .slice(0, limit);
  return suggestions;
}
