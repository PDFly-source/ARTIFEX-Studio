/**
 * Live production check for the Phase 2 visual inspector.
 * The preview iframe carries data-artifex-preview so automation cannot pick a
 * quick-start gallery preview by mistake.
 */
import puppeteer from 'puppeteer-core';

const BASE = process.env.ARTIFEX_BASE_URL || 'https://pdfly-source.github.io/ARTIFEX-Studio/';
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
const failures = [];
const check = (name, ok, detail = '') => {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const clickExact = (page, label) =>
  page.evaluate((needle) => {
    const node = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === needle
    );
    if (!node) return false;
    node.click();
    return true;
  }, label);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  protocolTimeout: 180000,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));

try {
  console.log('\n== 1. Inspector availability ==');
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.body.innerText.includes('Dashboard'), { timeout: 30000 });
  await clickExact(page, 'Create Artifact');
  await sleep(1800);
  await page.keyboard.press('Escape');
  await sleep(600);
  const toggle = await page.evaluate(() => {
    const node = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Inspect'
    );
    return node ? { found: true, pressed: node.getAttribute('aria-pressed'), disabled: node.disabled } : { found: false };
  });
  check('inspect toggle present', toggle.found === true);
  check('inspect disabled in Safe Static mode', toggle.disabled === true, JSON.stringify(toggle));

  console.log('\n== 2. Sandboxed scripts + isolation ==');
  const opened = await page.evaluate(() => {
    const node = Array.from(document.querySelectorAll('button')).find((b) =>
      /safe static/i.test(b.textContent || '')
    );
    if (!node) return false;
    node.click();
    return true;
  });
  check('script mode toggle found', opened);
  await sleep(800);
  const confirmed = await clickExact(page, 'Allow Sandboxed Scripts');
  check('script mode confirmation accepted', confirmed);
  await sleep(2600);
  const handle = await page.$('iframe[data-artifex-preview]');
  check('tagged preview iframe exists', Boolean(handle));
  const frame = handle ? await handle.contentFrame() : null;
  check('preview frame reachable', Boolean(frame));
  const sandboxAttr = await page.evaluate(() => {
    const node = document.querySelector('iframe[data-artifex-preview]');
    return node ? node.getAttribute('sandbox') : null;
  });
  check(
    'sandbox omits allow-same-origin',
    Boolean(sandboxAttr) && !/allow-same-origin/.test(sandboxAttr),
    String(sandboxAttr)
  );

  console.log('\n== 3. Pick an element ==');
  check('inspect mode enabled', await clickExact(page, 'Inspect'));
  // Enabling inspect rebuilds the preview with the inspector armed, so the
  // frame handle has to be re-acquired before clicking inside it.
  await sleep(2200);
  const armedHandle = await page.$('iframe[data-artifex-preview]');
  const armedFrame = armedHandle ? await armedHandle.contentFrame() : null;
  check('armed preview frame reachable', Boolean(armedFrame));
  const picked = armedFrame
    ? await frame.evaluate(() => {
        const target =
          document.querySelector('h1') || document.querySelector('p') || document.body.firstElementChild;
        if (!target) return null;
        target.click();
        return target.tagName.toLowerCase();
      })
    : null;
  check('clicked an element in the preview', Boolean(picked), String(picked));
  await sleep(1200);
  const inspector = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="Quick element editor"]');
    return { editor: Boolean(dialog), breadcrumb: /line \d+/i.test(document.body.innerText) };
  });
  check('quick editor opened', inspector.editor);
  check('breadcrumb shows a source line', inspector.breadcrumb);

  console.log('\n== 4. Apply a text edit ==');
  const field = await page.$('[role="dialog"][aria-label="Quick element editor"] input[aria-label="Element text"]');
  check('text field present', Boolean(field));
  if (field) {
    await field.click({ clickCount: 3 });
    await page.keyboard.type('Inspector edit check');
  }
  const applied = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="Quick element editor"]');
    if (!dialog) return false;
    const button = Array.from(dialog.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Apply edit'
    );
    if (!button) return false;
    button.click();
    return true;
  });
  check('apply action available', applied);
  await sleep(1600);
  const landed = await page.evaluate(() => {
    const content = document.querySelector('.cm-content');
    return content ? content.textContent.includes('Inspector edit check') : false;
  });
  check('edit landed in the editor source', landed);

  console.log('\n== 5. Clear selection ==');
  await page.evaluate(() => {
    const button = document.querySelector(
      '[role="dialog"][aria-label="Quick element editor"] button[aria-label="Clear selection"]'
    );
    if (button) button.click();
  });
  await sleep(500);
  check(
    'selection cleared',
    await page.evaluate(() => !document.querySelector('[role="dialog"][aria-label="Quick element editor"]'))
  );
  check('no page errors on live', errors.length === 0, errors.slice(0, 2).join(' | '));
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(`Failures: ${failures.join(', ')}`);
  process.exit(1);
}
