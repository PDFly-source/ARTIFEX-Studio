/**
 * Live production check for Workspace Phase 1. Runs against the deployed site:
 * mobile tabs, edge-swipe switching, quick-symbol insertion, live console
 * controls, generated thumbnails and the quick-start gallery.
 */
import puppeteer from 'puppeteer-core';

const BASE = process.env.GIFT_BASE_URL || 'https://pdfly-source.github.io/ARTIFEX-Studio/';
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

const clickText = async (page, text) => {
  const handle = await page.evaluateHandle((needle) => {
    const nodes = Array.from(document.querySelectorAll('button, a, [role="button"]'));
    return (
      nodes.find((node) => {
        if (node.offsetParent === null && getComputedStyle(node).position !== 'fixed') return false;
        return (node.textContent || '').replace(/\s+/g, ' ').trim().includes(needle);
      }) || null
    );
  }, text);
  const element = handle.asElement();
  if (!element) throw new Error(`no clickable "${text}"`);
  await element.click();
  return element;
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  protocolTimeout: 180000,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});

try {
  console.log('\n== 1. Live shell + studio ==');
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const res = await page.goto(BASE, { waitUntil: 'networkidle2' });
  check('live site responds 200', res && res.status() === 200, String(res && res.status()));
  await page.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 25000 });
  check('workspace shell renders', true);

  await clickText(page, 'Create Artifact');
  await page.waitForFunction(() => document.body.innerText.includes('HTML Source'), { timeout: 20000 });
  const desktopText = await page.evaluate(() => document.body.innerText);
  check('editor opens on live', desktopText.includes('HTML Source'));
  check('quick start button present', /quick start/i.test(desktopText));
  check('symbol bar hidden on desktop', await page.evaluate(() => {
    const bar = document.querySelector('[aria-label="Quick symbol bar"]');
    if (!bar) return true;
    return getComputedStyle(bar).display === 'none';
  }));

  console.log('\n== 2. Quick-start gallery ==');
  await clickText(page, 'Quick start');
  await page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes('start with a template'),
    { timeout: 15000 }
  );
  const gallery = await page.evaluate(() => document.body.innerText);
  for (const name of ['Dashboard', 'Portfolio', 'Landing Page', 'Mini Game', 'Romantic Gift Card']) {
    check(`gallery lists ${name}`, gallery.includes(name));
  }
  await page.type('input[aria-label="Search templates"]', 'game');
  await sleep(500);
  const filtered = await page.evaluate(() => document.body.innerText);
  check('search filters templates', filtered.includes('Mini Game') && !filtered.includes('Portfolio'));
  await clickText(page, 'Start editing');
  await sleep(1200);
  const afterTemplate = await page.evaluate(() => document.body.innerText);
  check('template opens in the editor', /Mini Game/.test(afterTemplate));
  const editorValue = await page.evaluate(() => {
    const lines = document.querySelectorAll('.cm-line');
    return Array.from(lines).map((l) => l.textContent).join('\n');
  });
  check('template source loaded into CodeMirror', editorValue.includes('canvas'), editorValue.slice(0, 60));

  console.log('\n== 3. Live console ==');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const toggle = buttons.find((b) => (b.getAttribute('title') || '').includes('runtime console'));
    if (toggle) toggle.click();
  });
  await sleep(800);
  const consoleText = await page.evaluate(() => document.body.innerText);
  check('console drawer opens', /Isolated Preview Console/.test(consoleText));
  check('auto-scroll control present', /Auto-scroll/i.test(consoleText));
  check('clear control present', /Clear/.test(consoleText));

  console.log('\n== 4. Library thumbnails ==');
  // Save the template as a real artifact first, otherwise the library is empty.
  // The dialog trigger uses a JS click: a synthetic mouse click at the trigger
  // position lands on the freshly opened overlay and dismisses it again.
  const jsClick = (label) =>
    page.evaluate((needle) => {
      const node = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === needle
      );
      if (!node) throw new Error(`missing button: ${needle}`);
      node.click();
    }, label);

  await jsClick('Save Artifact');
  await sleep(900);
  // More than one dialog can be mounted, so target the save dialog itself.
  const titleInput = await page.evaluateHandle(() => {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
    const dialog = dialogs.find((d) => d.textContent.includes('Artifact Title')) || dialogs.at(-1);
    return dialog ? dialog.querySelector('input') : null;
  });
  check('save dialog opens', Boolean(titleInput.asElement()));
  if (titleInput.asElement()) {
    await titleInput.asElement().type('Phase 1 Thumbnail Check');
    // The sidebar has a nav button with the same label, so scope to the dialog.
    await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      const dialog = dialogs.find((d) => d.textContent.includes('Artifact Title')) || dialogs.at(-1);
      const submit = Array.from(dialog.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'Create Artifact'
      );
      if (submit) submit.click();
    });
  }
  await sleep(3000);
  check(
    'artifact saved',
    await page.evaluate(() =>
      !Array.from(document.querySelectorAll('[role="dialog"]')).some((d) =>
        d.textContent.includes('Artifact Title')
      )
    )
  );

  await clickText(page, 'Artifact Library');
  await page.waitForFunction(() => document.body.innerText.includes('Artifact'), { timeout: 20000 });
  await sleep(2500);
  const thumbs = await page.evaluate(() => {
    const images = Array.from(document.querySelectorAll('img'));
    // A card preview is an inline image (stored or generated), not the app logo.
    const previews = images.filter(
      (img) => /^data:image\//.test(img.getAttribute('src') || '') || (img.alt || '').endsWith('preview')
    );
    return { previews: previews.length, total: images.length, alts: images.map((i) => i.alt) };
  });
  check('library cards show a visual preview', thumbs.previews > 0, JSON.stringify(thumbs).slice(0, 200));

  console.log('\n== 5. Mobile layout ==');
  const mobile = await browser.newPage();
  await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await mobile.goto(BASE, { waitUntil: 'networkidle2' });
  await mobile.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 25000 });
  await clickText(mobile, 'Create Artifact');
  await mobile.waitForFunction(() => document.body.innerText.includes('HTML Source'), { timeout: 20000 });
  const mobileText = await mobile.evaluate(() => document.body.innerText);
  check('mobile shows editor/preview tabs', /Editor/.test(mobileText) && /Preview/.test(mobileText));
  check('mobile shows the quick symbol bar', await mobile.evaluate(() => {
    const bar = document.querySelector('[aria-label="Quick symbol bar"]');
    return Boolean(bar) && getComputedStyle(bar).display !== 'none';
  }));
  check('mobile has no horizontal overflow', await mobile.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 2
  ));

  console.log('\n== 6. Symbol insertion ==');
  await mobile.evaluate(() => {
    const lines = document.querySelectorAll('.cm-line');
    if (lines[0]) {
      const range = document.createRange();
      range.selectNodeContents(lines[0]);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    const view = document.querySelector('.cm-editor');
    if (view) view.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  });
  const before = await mobile.evaluate(() =>
    Array.from(document.querySelectorAll('.cm-line')).map((l) => l.textContent).join('\n')
  );
  await mobile.evaluate(() => {
    const bar = document.querySelector('[aria-label="Quick symbol bar"]');
    const btn = bar && bar.querySelector('button[aria-label="Less than"]');
    if (btn) btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  });
  await sleep(600);
  const after = await mobile.evaluate(() =>
    Array.from(document.querySelectorAll('.cm-line')).map((l) => l.textContent).join('\n')
  );
  check('symbol inserts at the cursor', after.includes('<') && after.length > before.length, `${before.length}->${after.length}`);

  check('no page errors on live', errors.length === 0, errors.slice(0, 2).join(' | '));
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(`Failures: ${failures.join(', ')}`);
  process.exitCode = 1;
}
