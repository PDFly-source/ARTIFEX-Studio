/**
 * Workspace Phase 1 unit checks: thumbnail generation and cache keys, quick-start
 * templates, onboarding persistence and preview message validation.
 *
 * These run in Node. Anything that needs a real browser (swipe, live console,
 * thumbnails rendered in the library) is covered by tests/e2e.phase1.mjs.
 */

import {
  THUMBNAIL_VERSION,
  buildArtifactThumbnail,
  hashSource,
  thumbnailDataUrl,
} from '@/lib/preview/thumbnail';
import { QUICK_START_TEMPLATES, findQuickStartTemplate } from '@/lib/utils/quickStartTemplates';
import {
  ONBOARDING_KEY,
  completeOnboarding,
  markOnboardingSeen,
  readOnboarding,
  resetOnboarding,
} from '@/lib/utils/onboarding';
import { PREVIEW_CHANNEL, parseValidatedPreviewMessage } from '@/lib/preview/sandbox';

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

// Minimal localStorage so onboarding can be exercised outside a browser.
const store = new Map<string, string>();
const storage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
  clear: () => store.clear(),
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  get length() {
    return store.size;
  },
} as Storage;
(globalThis as unknown as { window: { localStorage: Storage } }).window = { localStorage: storage };

console.log('\n== A. Thumbnail generation ==');
const sample = `<!doctype html><html><head><title>Riya Birthday</title></head>
<body style="background:#123456"><h1>Happy birthday</h1><h2>Make a wish</h2>
<p>This is a longer paragraph that should appear as a supporting line.</p>
<canvas id="c"></canvas><img src="x.png"></body></html>`;

const model = buildArtifactThumbnail(sample);
check('title comes from the document title', model.title === 'Riya Birthday', model.title);
check('generates an svg document', model.svg.startsWith('<svg'));
check('svg is 320x200', model.svg.includes('viewBox="0 0 320 200"'));
check('canvas is detected as a badge', model.badge === 'Interactive canvas', String(model.badge));
check('palette is taken from the source', model.background === '#123456', model.background);
check('supporting lines are extracted', model.lines.length > 0, String(model.lines.length));
check('schema version stamped', model.version === THUMBNAIL_VERSION);

const again = buildArtifactThumbnail(sample);
check('generation is deterministic', again.svg === model.svg && again.hash === model.hash);
check('hash changes with content', buildArtifactThumbnail(`${sample}<!-- x -->`).hash !== model.hash);
check('hash is stable for identical input', hashSource('abc') === hashSource('abc'));
check('empty source still yields a thumbnail', buildArtifactThumbnail('').svg.includes('<svg'));
check(
  'title text is escaped in the svg',
  buildArtifactThumbnail('<title>A & B < C</title>').svg.includes('&amp;')
);
check(
  'data url is inline and self contained',
  thumbnailDataUrl(model.svg).startsWith('data:image/svg+xml;charset=utf-8,')
);

console.log('\n== B. Quick-start templates ==');
check('five templates shipped', QUICK_START_TEMPLATES.length === 5, String(QUICK_START_TEMPLATES.length));
check(
  'template ids are unique',
  new Set(QUICK_START_TEMPLATES.map((t) => t.id)).size === QUICK_START_TEMPLATES.length
);
check(
  'every template is a full html document',
  QUICK_START_TEMPLATES.every(
    (t) => t.source.trim().toLowerCase().startsWith('<!doctype html') && t.source.includes('</html>')
  )
);
check(
  'every template has a viewport meta',
  QUICK_START_TEMPLATES.every((t) => t.source.includes('name="viewport"'))
);
check(
  'every template has a title',
  QUICK_START_TEMPLATES.every((t) => /<title>[^<]+<\/title>/.test(t.source))
);
check(
  'gallery covers the required set',
  ['dashboard', 'portfolio', 'landing', 'mini-game', 'romantic-gift'].every((id) =>
    Boolean(findQuickStartTemplate(id))
  )
);
check('unknown template id returns null', findQuickStartTemplate('nope') === null);
check(
  'templates reference no external network resources',
  QUICK_START_TEMPLATES.every((t) => !/https?:\/\//i.test(t.source.replace(/w3\.org/g, '')))
);

console.log('\n== C. Onboarding persistence ==');
resetOnboarding();
check('starts incomplete', readOnboarding().completed === false);
markOnboardingSeen();
check('visit is counted', readOnboarding().visits === 1, String(readOnboarding().visits));
completeOnboarding();
check('completion persists', readOnboarding().completed === true);
check('completion timestamp recorded', typeof readOnboarding().completedAt === 'number');
check('stored under one key', store.has(ONBOARDING_KEY));
resetOnboarding();
check('reset clears completion', readOnboarding().completed === false);

console.log('\n== D. Preview message validation ==');
const fakeWindow = {} as Window;
const validEvent = {
  source: fakeWindow,
  data: { channel: PREVIEW_CHANNEL, token: 'tok', level: 'log', message: 'hi', timestamp: 1 },
} as unknown as MessageEvent;
check('valid message accepted', parseValidatedPreviewMessage(validEvent, fakeWindow, 'tok') !== null);
check(
  'wrong token rejected',
  parseValidatedPreviewMessage(validEvent, fakeWindow, 'other') === null
);
check(
  'foreign window rejected',
  parseValidatedPreviewMessage(validEvent, {} as Window, 'tok') === null
);
check(
  'wrong channel rejected',
  parseValidatedPreviewMessage(
    { source: fakeWindow, data: { channel: 'evil', token: 'tok', level: 'log' } } as unknown as MessageEvent,
    fakeWindow,
    'tok'
  ) === null
);
check(
  'non-object payload rejected',
  parseValidatedPreviewMessage(
    { source: fakeWindow, data: 'log me' } as unknown as MessageEvent,
    fakeWindow,
    'tok'
  ) === null
);
check(
  'oversized message is truncated',
  (parseValidatedPreviewMessage(
    {
      source: fakeWindow,
      data: { channel: PREVIEW_CHANNEL, token: 'tok', level: 'error', message: 'x'.repeat(5000) },
    } as unknown as MessageEvent,
    fakeWindow,
    'tok'
  )?.message.length ?? 0) <= 1200
);
check(
  'unknown level falls back to log',
  parseValidatedPreviewMessage(
    {
      source: fakeWindow,
      data: { channel: PREVIEW_CHANNEL, token: 'tok', level: 'debug', message: 'x' },
    } as unknown as MessageEvent,
    fakeWindow,
    'tok'
  )?.level === 'log'
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(`Failures: ${failures.join(', ')}`);
  process.exitCode = 1;
}
