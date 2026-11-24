/**
 * Phase 2 unit checks: source mapping, safe element edits and inspector message
 * validation. These are the pure parts of the visual bridge, so they run in
 * Node without a browser.
 */

import { buildSourceIndex, findSourceElement, lineForOffset } from '@/lib/preview/sourceMap';
import { buildElementEdit, validateCssValue } from '@/lib/preview/elementEdit';
import {
  INSPECTOR_TYPES,
  buildInspectorCommand,
  buildInspectorScript,
  parseValidatedInspectorMessage,
} from '@/lib/preview/inspector';
import { PREVIEW_CHANNEL } from '@/lib/preview/channel';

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

const SOURCE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Card</title>
  </head>
  <body>
    <main id="hero" class="panel wide">
      <h1 class="title">Hello</h1>
      <p class="copy">Body text</p>
      <img src="a.png" alt="dot">
    </main>
  </body>
</html>`;

console.log('\n== A. Source index ==');
const index = buildSourceIndex(SOURCE);
check('index finds elements', index.length >= 7, String(index.length));
const h1 = index.find((element) => element.tag === 'h1');
check('h1 found', Boolean(h1));
check('h1 line is reported', h1?.line === 9, String(h1?.line));
check('h1 carries its class', h1?.classes.includes('title') === true);
const main = index.find((element) => element.tag === 'main');
check('main keeps its id', main?.id === 'hero');
check('breadcrumb includes parents', (main?.path ?? '').includes('body'), main?.path);
check('self-closing img has no close range', index.find((e) => e.tag === 'img')?.end === index.find((e) => e.tag === 'img')?.openEnd);
check('comment offsets stay aligned', buildSourceIndex('<div><!-- x --><span>y</span></div>').find((e) => e.tag === 'span')?.line === 1);
check('lineForOffset counts newlines', lineForOffset('a\nb\nc', 4) === 3);

console.log('\n== B. Element matching ==');
const byClass = findSourceElement(index, { tag: 'h1', classes: ['title'] });
check('matches by tag and class', byClass.element?.tag === 'h1' && !byClass.ambiguous);
const byId = findSourceElement(index, { tag: 'main', id: 'hero' });
check('matches by id', byId.element?.id === 'hero');
const generated = findSourceElement(index, { tag: 'section', classes: ['x'] });
check('reports missing elements instead of guessing', generated.element === null && !generated.ambiguous);
check('explains the miss', typeof generated.reason === 'string' && generated.reason.length > 0);
const ambiguous = findSourceElement(
  buildSourceIndex('<div><p class="a">1</p><p class="a">2</p></div>'),
  { tag: 'p', classes: ['a'] }
);
check('flags ambiguous matches', ambiguous.ambiguous === true);
const ordinal = findSourceElement(
  buildSourceIndex('<div><p class="a">1</p><p class="a">2</p></div>'),
  { tag: 'p', classes: ['a'], ordinal: 1 }
);
check('ordinal disambiguates siblings', ordinal.element !== null && !ordinal.ambiguous);

console.log('\n== C. CSS value validation ==');
check('accepts hex colour', validateCssValue('color', '#ff0066').ok);
check('accepts rgb colour', validateCssValue('backgroundColor', 'rgba(0,0,0,0.5)').ok);
check('rejects script payload in colour', !validateCssValue('color', 'red;}</style><script>').ok);
check('accepts px length', validateCssValue('padding', '16px').ok);
check('accepts shorthand lengths', validateCssValue('margin', '8px 16px').ok);
check('rejects junk length', !validateCssValue('fontSize', 'big').ok);
check('accepts auto width', validateCssValue('width', 'auto').ok);
check('rejects overly long values', !validateCssValue('height', '1px'.repeat(40)).ok);

console.log('\n== D. Safe element edits ==');
const styleEdit = buildElementEdit(SOURCE, h1!, { styles: { color: '#ff0066', fontSize: '24px' } });
check('style edit targets the opening tag', styleEdit.ok && styleEdit.insert.startsWith('<h1'));
check('style edit writes a style attribute', styleEdit.insert.includes('style="color: #ff0066; font-size: 24px"'));
check('style edit leaves the text alone', !styleEdit.insert.includes('Hello'));
const merged = buildElementEdit('<p style="color: red">x</p>', buildSourceIndex('<p style="color: red">x</p>')[0], {
  styles: { color: '#000000' },
});
check('merges an existing style attribute', merged.insert.includes('style="color: #000000"'));
check('does not duplicate the style attribute', (merged.insert.match(/style=/g) ?? []).length === 1);
const textEdit = buildElementEdit(SOURCE, h1!, { text: 'Hi there' });
check('text edit replaces only the text run', textEdit.ok && textEdit.insert === 'Hi there');
check('text edit keeps the offsets inside the element', textEdit.from > h1!.start && textEdit.to === h1!.end);
const nested = buildElementEdit(SOURCE, main!, { text: 'nope' });
check('refuses text edits on containers', !nested.ok && nested.warnings.length > 0);
const badValue = buildElementEdit(SOURCE, h1!, { styles: { color: 'not a colour }' } });
check('refuses invalid values', !badValue.ok && Boolean(badValue.error));
const untouched = buildElementEdit(SOURCE, h1!, {});
check('reports when nothing changes', !untouched.ok);
check('never rewrites the whole document', styleEdit.to - styleEdit.from < SOURCE.length);

console.log('\n== E. Inspector protocol ==');
check('channel constant is shared', PREVIEW_CHANNEL === 'artifex-sandbox-preview');
const script = buildInspectorScript('tok-123');
check('inspector script embeds the token', script.includes('tok-123'));
check('inspector script has no parent DOM access', !/parent\.document/.test(script));
check('inspector script ignores foreign senders', script.includes('event.source !== window.parent'));
check('inspector script is scoped to its own document', script.includes('document.addEventListener'));
const command = buildInspectorCommand('tok-123', 'enable');
const parsedCommand = JSON.parse(command) as Record<string, unknown>;
check('command carries the channel', parsedCommand.channel === PREVIEW_CHANNEL);
check('command carries the token', parsedCommand.token === 'tok-123');
check('command uses the enable type', parsedCommand.type === INSPECTOR_TYPES.enable);

const fakeWindow = {} as Window;
const makeEvent = (data: unknown, source: unknown = fakeWindow) =>
  ({ source, data } as unknown as MessageEvent);

const validPayload = {
  channel: PREVIEW_CHANNEL,
  token: 'tok-123',
  type: INSPECTOR_TYPES.pick,
  payload: {
    tag: 'H1',
    id: 'hero',
    classes: ['title', 'big'],
    ordinal: 1,
    text: '  Hello   world ',
    styles: { color: 'rgb(1, 2, 3)', paddingTop: '8px', evil: 'x' },
    childCount: 0,
  },
};
const accepted = parseValidatedInspectorMessage(makeEvent(validPayload), fakeWindow, 'tok-123');
check('accepts a valid pick', accepted !== null);
check('normalises the tag name', accepted?.tag === 'h1');
check('keeps whitelisted styles only', accepted?.styles.color === 'rgb(1, 2, 3)' && accepted?.styles.evil === undefined);
check('collapses whitespace in text', accepted?.text === 'Hello world');
check('rejects a foreign window', parseValidatedInspectorMessage(makeEvent(validPayload, {}), fakeWindow, 'tok-123') === null);
check('rejects a wrong token', parseValidatedInspectorMessage(makeEvent(validPayload), fakeWindow, 'other') === null);
check('rejects a wrong channel', parseValidatedInspectorMessage(makeEvent({ ...validPayload, channel: 'x' }), fakeWindow, 'tok-123') === null);
check('rejects a wrong type', parseValidatedInspectorMessage(makeEvent({ ...validPayload, type: 'evil' }), fakeWindow, 'tok-123') === null);
check('rejects a missing payload', parseValidatedInspectorMessage(makeEvent({ ...validPayload, payload: null }), fakeWindow, 'tok-123') === null);
check('rejects a tag with markup', parseValidatedInspectorMessage(makeEvent({ ...validPayload, payload: { ...validPayload.payload, tag: '<script>' } }), fakeWindow, 'tok-123') === null);
check('rejects non-object data', parseValidatedInspectorMessage(makeEvent('nope'), fakeWindow, 'tok-123') === null);
check('rejects a null window', parseValidatedInspectorMessage(makeEvent(validPayload), null, 'tok-123') === null);
const oversized = parseValidatedInspectorMessage(
  makeEvent({ ...validPayload, payload: { ...validPayload.payload, text: 'x'.repeat(5000) } }),
  fakeWindow,
  'tok-123'
);
check('truncates oversized text', (oversized?.text.length ?? 0) <= 160);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(`Failures: ${failures.join(', ')}`);
  process.exit(1);
}
