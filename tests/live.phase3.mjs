/**
 * Live Phase 3 smoke test against the deployed GitHub Pages site.
 *
 * Unlike the other suites this does not serve a local build: it drives the real
 * production URL, creates a real gift, and opens the generated link in fresh
 * browser contexts. Run it after a deployment.
 *
 *   node tests/live.phase3.mjs
 */
import puppeteer from 'puppeteer-core';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const CHROME = '/usr/bin/google-chrome';
const BASE = 'https://pdfly-source.github.io/ARTIFEX-Studio/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function clickText(page, text, exact = false) {
  const handle = await page.evaluateHandle(
    (needle, isExact) => {
      const nodes = Array.from(document.querySelectorAll('button, a, [role="button"]'));
      return (
        nodes.find((node) => {
          const label = (node.textContent || '').replace(/\s+/g, ' ').trim();
          if (node.offsetParent === null && getComputedStyle(node).position !== 'fixed') return false;
          return isExact ? label === needle : label.includes(needle);
        }) || null
      );
    },
    text,
    exact
  );
  const element = handle.asElement();
  if (!element) throw new Error(`No clickable element matching "${text}"`);
  await element.click();
}

async function clickInDialog(page, text) {
  const handle = await page.evaluateHandle((needle) => {
    const dialog = document.querySelector('[role="dialog"]');
    if (!dialog) return null;
    return (
      Array.from(dialog.querySelectorAll('button')).find((node) =>
        (node.textContent || '').replace(/\s+/g, ' ').trim().includes(needle)
      ) || null
    );
  }, text);
  const element = handle.asElement();
  if (!element) throw new Error(`No dialog button matching "${text}"`);
  await element.click();
}

async function typeInto(page, placeholder, value) {
  const handle = await page.evaluateHandle((p) => {
    const input = Array.from(document.querySelectorAll('input, textarea')).find(
      (node) => (node.getAttribute('placeholder') || '').includes(p)
    );
    return input || null;
  }, placeholder);
  const element = handle.asElement();
  if (!element) throw new Error(`No field with placeholder "${placeholder}"`);
  await element.click();
  await element.type(value);
}

async function setInputValue(page, selector, value) {
  await page.waitForSelector(selector, { visible: true, timeout: 15000 });
  await page.$eval(
    selector,
    (el, next) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, next);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    },
    value
  );
  await sleep(250);
}

async function clickSwitch(page, label) {
  const selector = `[role="switch"][aria-label="${label}"], button[aria-label="${label}"]`;
  await page.waitForSelector(selector, { visible: true, timeout: 15000 });
  await page.click(selector);
  await sleep(350);
}

async function giftFrame(page) {
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      const isGift = await frame.evaluate(() => !!document.querySelector('.g-stage'));
      if (isGift) return frame;
    } catch {
      /* cross-origin or detached */
    }
  }
  return null;
}

async function openGift(page) {
  await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent || '').includes('Open your gift')
    );
    if (button) button.click();
  });
  await sleep(2000);
}

async function createGiftWithLink(page, { title, oneView = false, passphrase = null }) {
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await clickText(page, 'Gift Studio');
  await sleep(900);
  await clickText(page, 'Create a New Surprise');
  await page.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 20000 });
  await clickText(page, 'Interactive Proposal');
  await clickText(page, 'Next', true);
  await typeInto(page, 'Their name', 'Aria');
  await clickText(page, 'Next', true);
  await typeInto(page, 'Your name', 'Rohan');
  await typeInto(page, 'e.g. Anniversary for Riya', title);
  await clickText(page, 'Next', true);
  await typeInto(page, 'Write it like you would say it.', 'A note for you, Aria.');
  await clickText(page, 'Next', true);
  await clickText(page, 'Next', true);
  await clickText(page, 'Next', true);
  await clickText(page, 'Next', true);
  await page.waitForFunction(() => document.body.innerText.includes('Privacy and access'), { timeout: 15000 });
  if (oneView) await clickSwitch(page, 'One-view mode');
  if (passphrase) await clickSwitch(page, 'Encrypt with a passphrase');
  await clickText(page, 'Next', true);
  await clickText(page, 'Next', true);
  await page.waitForFunction(() => document.body.innerText.includes('Generate and export'), { timeout: 15000 });
  await clickText(page, 'Create share link');
  await page.waitForSelector('[role="dialog"]', { timeout: 15000 });
  await sleep(700);
  if (passphrase) {
    const fields = await page.$$('input[type="password"]');
    await fields[0].click();
    await fields[0].type(passphrase);
    await fields[1].click();
    await fields[1].type(passphrase);
    await sleep(300);
    await clickInDialog(page, 'Create share link');
    await sleep(1600);
  } else {
    const already = await page.$('input[aria-label="Share link"]');
    if (!already) {
      await clickInDialog(page, 'Create share link');
      await sleep(1600);
    }
  }
  const link = await page.$eval('input[aria-label="Share link"]', (el) => el.value);
  const qr = await page.$eval('canvas, img[alt*="QR"], img[src^="data:image/png"]', (el) => {
    if (el.tagName === 'CANVAS') return el.toDataURL('image/png');
    return el.src;
  }).catch(() => null);
  return { link, qr };
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const creator = await browser.newPage();
    await creator.setViewport({ width: 1440, height: 950 });

    console.log('\n== 1. Live: create a real gift link ==');
    const { link, qr } = await createGiftWithLink(creator, { title: 'Live Phase 3 check' });
    check('live: share link was generated', link.startsWith(BASE), link.slice(0, 80));
    check('live: link uses the fragment', link.includes('#gift=') && !link.includes('?gift='));
    check('live: link points at the deployed site', link.startsWith('https://pdfly-source.github.io/ARTIFEX-Studio/'));

    console.log('\n== 2. Live: receiver mode in a fresh session ==');
    const ctx = await browser.createBrowserContext();
    const receiver = await ctx.newPage();
    await receiver.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await receiver.goto(link, { waitUntil: 'networkidle2' });
    await sleep(2500);
    const welcome = await receiver.evaluate(() => document.body.innerText);
    check('live: dashboard is hidden', !/Workspace Tools|New Artifact|Artifact Library/.test(welcome));
    check('live: welcome screen appears', /Open your gift/i.test(welcome), welcome.slice(0, 120));
    check('live: recipient is personalised', welcome.includes('Aria'));
    check('live: sender is shown', welcome.includes('Rohan'));
    await openGift(receiver);
    const frame = await giftFrame(receiver);
    check('live: gift renders after opening', Boolean(frame));
    if (frame) {
      const text = await frame.evaluate(() => document.body.innerText);
      check('live: gift is personalised with the note', /Aria/.test(text) && /ask|question|envelope/i.test(text), text.slice(0, 100));
      const sandbox = await receiver.$eval('iframe', (el) => el.getAttribute('sandbox'));
      check('live: iframe is sandboxed without same-origin', sandbox.includes('allow-scripts') && !sandbox.includes('allow-same-origin'), sandbox);
      const isolated = await frame.evaluate(() => {
        let db = 'blocked';
        try {
          indexedDB.open('probe');
          db = 'allowed';
        } catch {
          db = 'blocked';
        }
        let parent = 'blocked';
        try {
          if (window.parent.document) parent = 'allowed';
        } catch {
          parent = 'blocked';
        }
        return { db, parent };
      });
      check('live: gift cannot reach IndexedDB', isolated.db === 'blocked');
      check('live: gift cannot reach the parent DOM', isolated.parent === 'blocked');
    }
    const overflow = await receiver.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check('live: receiver has no horizontal overflow on mobile', overflow);

    console.log('\n== 3. Live: encrypted gift ==');
    const enc = await createGiftWithLink(creator, { title: 'Live encrypted', passphrase: 'orchid-lantern-42' });
    check('live: encrypted link is marked encrypted', /#gift=2\.e\./.test(enc.link), enc.link.slice(0, 60));
    check('live: passphrase absent from the URL', !enc.link.includes('orchid-lantern-42'));
    check('live: recipient name absent from the URL', !decodeURIComponent(enc.link).includes('Aria'));
    const encCtx = await browser.createBrowserContext();
    const encPage = await encCtx.newPage();
    await encPage.goto(enc.link, { waitUntil: 'networkidle2' });
    await sleep(2500);
    const locked = await encPage.evaluate(() => document.body.innerText);
    check('live: encrypted gift asks for the passphrase', /passphrase/i.test(locked));
    check('live: encrypted gift hides content', !locked.includes('Aria'));
    await setInputValue(encPage, 'input[type="password"]', 'definitely-wrong');
    await clickText(encPage, 'Unlock');
    await sleep(2500);
    const wrong = await encPage.evaluate(() => document.body.innerText);
    check('live: wrong passphrase is rejected', /wrong|could not|incorrect|not right/i.test(wrong), wrong.slice(0, 140));
    check('live: wrong passphrase never reveals the gift', !wrong.includes('Open your gift'));
    await setInputValue(encPage, 'input[type="password"]', 'orchid-lantern-42');
    await clickText(encPage, 'Unlock');
    await sleep(3500);
    const unlocked = await encPage.evaluate(() => document.body.innerText);
    check('live: correct passphrase unlocks the welcome', /Open your gift/i.test(unlocked), unlocked.slice(0, 140));
    await openGift(encPage);
    const encFrame = await giftFrame(encPage);
    check('live: decrypted gift renders', Boolean(encFrame));
    if (encFrame) {
      const text = await encFrame.evaluate(() => document.body.innerText);
      check('live: decrypted gift is the real content', /Aria/.test(text) && /ask|question|envelope/i.test(text), text.slice(0, 100));
    }

    console.log('\n== 4. Live: one-view mode ==');
    const ov = await createGiftWithLink(creator, { title: 'Live one view', oneView: true });
    const ovCtx = await browser.createBrowserContext();
    const ovPage = await ovCtx.newPage();
    await ovPage.goto(ov.link, { waitUntil: 'networkidle2' });
    await sleep(2500);
    const ovWelcome = await ovPage.evaluate(() => document.body.innerText);
    check('live: one-view warns before opening', /once|one view|one-view|single/i.test(ovWelcome));
    await openGift(ovPage);
    check('live: one-view opens the first time', Boolean(await giftFrame(ovPage)));
    await ovPage.reload({ waitUntil: 'networkidle2' });
    await sleep(2500);
    const sealed = await ovPage.evaluate(() => document.body.innerText);
    check('live: reload shows the sealed screen', /already|sealed|viewed|closed/i.test(sealed), sealed.slice(0, 140));
    check('live: sealed screen renders no gift', !(await giftFrame(ovPage)));
    const freshCtx = await browser.createBrowserContext();
    const freshPage = await freshCtx.newPage();
    await freshPage.goto(ov.link, { waitUntil: 'networkidle2' });
    await sleep(2500);
    const freshText = await freshPage.evaluate(() => document.body.innerText);
    check('live: another device storage can still open it (documented)', /Open your gift/i.test(freshText));

    console.log('\n== 5. Live: QR code scans back to the link ==');
    check('live: a QR image is rendered', Boolean(qr && qr.startsWith('data:image/png')));
    if (qr) {
      const png = PNG.sync.read(Buffer.from(qr.split(',')[1], 'base64'));
      const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
      check('live: QR decodes', Boolean(decoded));
      check('live: QR encodes the real link', decoded?.data === link, decoded ? decoded.data.slice(0, 70) : 'no data');
      if (decoded) {
        const scanCtx = await browser.createBrowserContext();
        const scanPage = await scanCtx.newPage();
        await scanPage.goto(decoded.data, { waitUntil: 'networkidle2' });
        await sleep(2500);
        const scanText = await scanPage.evaluate(() => document.body.innerText);
        check('live: scanning opens the intended gift', /Open your gift/i.test(scanText) && scanText.includes('Aria'));
      }
    }

    console.log('\n== 6. Live: exit and workspace intact ==');
    await receiver.evaluate(() => {
      const button = Array.from(document.querySelectorAll('button')).find((node) =>
        /close|exit/i.test(node.getAttribute('aria-label') || '')
      );
      if (button) button.click();
    });
    await sleep(3000);
    const afterExit = await receiver.evaluate(() => ({ url: window.location.href, text: document.body.innerText }));
    check('live: exit returns to the workspace', /Artifact Library|Gift Studio|Create Artifact|ARTIFEX Studio/.test(afterExit.text), afterExit.text.slice(0, 120));
    check('live: exit clears the fragment', !afterExit.url.includes('#gift='));
  } finally {
    await browser.close();
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log('Failures:\n  - ' + failures.join('\n  - '));
    process.exitCode = 1;
  }
}

run().catch((error) => {
  console.error('Live run crashed:', error);
  process.exitCode = 1;
});
