/**
 * Phase 3 end-to-end suite — Magic link, receiver mode & privacy engine.
 *
 * Runs against the real production static export in a real Chrome and covers
 * the whole sharing path: create a gift, generate a magic link, open it in a
 * fresh browser context, and verify every receiver screen, failure mode and
 * privacy rule. Encrypted gifts, expiry, one-view, QR scanning and the sandbox
 * boundary are all exercised for real.
 *
 * Run: node tests/e2e.phase3.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', 'out');
const PORT = 4323;
const BASE_PATH = '/ARTIFEX-Studio';
const BASE = `http://127.0.0.1:${PORT}${BASE_PATH}/`;
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome';
const DOWNLOADS = path.join(os.tmpdir(), 'artifex-phase3');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rawPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const urlPath = rawPath.startsWith(BASE_PATH) ? rawPath.slice(BASE_PATH.length) || '/' : rawPath;
      let filePath = path.join(ROOT, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) filePath = path.join(ROOT, 'index.html');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

/* ------------------------------------------------------------------ helpers */

async function clickText(page, text, { exact = false } = {}) {
  const handle = await page.evaluateHandle(
    (needle, isExact) => {
      const nodes = Array.from(document.querySelectorAll('button, a, [role="button"]'));
      return (
        nodes.find((node) => {
          const label = (node.textContent || '').replace(/\s+/g, ' ').trim();
          if (node.offsetParent === null && getComputedStyle(node).position !== 'fixed') return false;
          if (node.disabled) return false;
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
  return element;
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

/** Set a controlled React input value the way a user would, then verify it. */
async function setInputValue(page, selector, value) {
  await page.waitForSelector(selector, { visible: true, timeout: 10000 });
  await page.$eval(
    selector,
    (element, next) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(element, next);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    },
    value
  );
  const actual = await page.$eval(selector, (element) => element.value);
  if (actual !== value) throw new Error(`input did not accept the value (${actual.length} chars)`);
}

async function clickSwitch(page, label) {
  const selector = `[role="switch"][aria-label="${label}"], button[aria-label="${label}"]`;
  await page.waitForSelector(selector, { visible: true, timeout: 10000 });
  await page.click(selector);
  await sleep(350);
}

async function typeInto(page, placeholder, value) {
  const selector = `input[placeholder="${placeholder}"], textarea[placeholder="${placeholder}"]`;
  await page.waitForSelector(selector, { visible: true, timeout: 10000 });
  await page.click(selector, { clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.type(selector, value);
}

async function giftFrame(page) {
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      const isGift = await frame.evaluate(
        () => !!document.querySelector('[data-gift-template]') || !!document.querySelector('.g-stage')
      );
      if (isGift) return frame;
    } catch {
      /* frame navigating */
    }
  }
  return null;
}

function newestFile(dir, extension) {
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(extension) && !name.endsWith('.crdownload'))
    .map((name) => ({ name, full: path.join(dir, name), at: fs.statSync(path.join(dir, name)).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  return files[0] ?? null;
}

function clearDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

/** Walk the wizard and return a generated share link. */
async function createGiftWithLink(page, options = {}) {
  const {
    title = 'P3 gift',
    oneView = false,
    oneViewSeconds = null,
    expiry = 'never',
    passphrase = null,
    leaveModalOpen = false,
  } = options;
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 25000 });
  await clickText(page, 'Gift Studio');
  await page.waitForFunction(() => document.body.innerText.includes('Create a New Surprise'), { timeout: 20000 });
  await clickText(page, 'Create a New Surprise');
  await page.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 20000 });
  await clickText(page, 'Interactive Proposal');
  await clickText(page, 'Next', { exact: true });

  await typeInto(page, 'Their name', 'Aria');
  await clickText(page, 'Next', { exact: true });
  await typeInto(page, 'Your name', 'Rohan');
  await typeInto(page, 'e.g. Anniversary for Riya', title);
  await clickText(page, 'Next', { exact: true });
  await typeInto(page, 'Write it like you would say it.', 'Every day with you is my favourite.');
  await typeInto(page, 'The part you want them to find.', 'You are my favourite person.');
  await clickText(page, 'Next', { exact: true });

  // theme → photos → audio
  await clickText(page, 'Next', { exact: true });
  await clickText(page, 'Next', { exact: true });
  await clickText(page, 'Next', { exact: true });

  // privacy step
  await page.waitForFunction(() => document.body.innerText.includes('Privacy and access'), { timeout: 15000 });
  if (oneView) {
    await clickSwitch(page, 'One-view mode');
    if (oneViewSeconds) {
      const changed = await page.evaluate((seconds) => {
        const selects = Array.from(document.querySelectorAll('select'));
        const target = selects.find((select) =>
          Array.from(select.options).some((option) => option.value === String(seconds))
        );
        if (!target) return false;
        target.value = String(seconds);
        target.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, oneViewSeconds);
      if (!changed) throw new Error('one-view countdown select not found');
      await sleep(300);
    }
  }
  if (passphrase) {
    await clickSwitch(page, 'Encrypt with a passphrase');
  }
  if (expiry !== 'never') {
    const applied = await page.evaluate((value) => {
      const selects = Array.from(document.querySelectorAll('select'));
      const target = selects.find((select) =>
        Array.from(select.options).some((option) => option.value === value)
      );
      if (!target) return false;
      target.value = value;
      target.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, expiry);
    if (!applied) throw new Error(`expiry option ${expiry} not found`);
    await sleep(300);
    if (expiry === 'custom') {
      await page.evaluate(() => {
        const input = document.querySelector('input[type="datetime-local"]');
        if (!input) throw new Error('no custom expiry field');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        // A clearly past timestamp: this gift is already expired.
        setter.call(input, '2020-01-01T10:00');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await sleep(300);
    }
  }
  await clickText(page, 'Next', { exact: true });

  // preview → generate
  await page.waitForFunction(() => document.body.innerText.includes('Preview the experience'), { timeout: 15000 });
  await clickText(page, 'Next', { exact: true });
  await page.waitForFunction(() => document.body.innerText.includes('Generate and export'), { timeout: 15000 });
  await clickText(page, 'Create share link');
  await page.waitForSelector('[role="dialog"]', { timeout: 15000 });
  await sleep(600);

  if (passphrase) {
    await page.waitForFunction(
      () => document.body.innerText.includes('Set the passphrase'),
      { timeout: 10000 }
    );
    const fields = await page.$$('[role="dialog"] input[type="password"]');
    if (fields.length < 2) throw new Error('passphrase fields not found');
    await fields[0].click();
    await fields[0].type(passphrase);
    await fields[1].click();
    await fields[1].type(passphrase);
    await sleep(300);
    await clickInDialog(page, 'Create share link');
    await sleep(1200);
  } else {
    const already = await page.$('input[aria-label="Share link"]');
    if (!already) {
      await clickInDialog(page, 'Create share link');
      await sleep(1200);
    }
  }

  await page.waitForFunction(
    () => {
      const input = document.querySelector('input[aria-label="Share link"]');
      return !!input && input.value.includes('#gift=');
    },
    { timeout: 20000 }
  );
  const link = await page.$eval('input[aria-label="Share link"]', (el) => el.value);
  if (!leaveModalOpen) {
    await page.keyboard.press('Escape');
    await sleep(300);
  }
  return link;
}

/** Open a URL in a brand new browser context (fresh storage, fresh session). */
async function openFresh(browser, url, viewport = { width: 1440, height: 900 }) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport(viewport);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 });
  await sleep(1200);
  return { context, page, errors };
}

/* --------------------------------------------------------------------- run */

async function run() {
  const server = await serve();
  fs.mkdirSync(DOWNLOADS, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    protocolTimeout: 240000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const errors = [];
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));

  try {
    /* ------------------------------------------------- 1. plain magic link */
    console.log('\n== 1. Generate a plain magic link ==');
    const link = await createGiftWithLink(page, { title: 'P3 plain gift' });
    check('share link uses the URL fragment', link.includes('#gift='), link.slice(0, 80));
    check('share link has no query payload', !link.includes('?gift='));
    check('share link points at the app path', link.startsWith(`${BASE}#gift=`), link.slice(0, 60));
    check('share link is not absurdly long', link.length < 20000, `${link.length} chars`);

    /* ---------------------------------------------- 2. receiver in fresh session */
    console.log('\n== 2. Receiver mode in a fresh browser session ==');
    const receiver = await openFresh(browser, link);
    const receiverText = await receiver.page.evaluate(() => document.body.innerText);
    check('receiver: dashboard is hidden', !/Workspace Tools|New Artifact|My Artifacts/i.test(receiverText), receiverText.slice(0, 120));
    check('receiver: welcome screen appears', /A special digital surprise/i.test(receiverText));
    check('receiver: recipient is personalised', receiverText.includes('Aria'), receiverText.slice(0, 200));
    check('receiver: sender is shown', receiverText.includes('Rohan'));
    check('receiver: open control is present', /Open your gift/i.test(receiverText));
    check('receiver: exit control is present', Boolean(await receiver.page.$('[aria-label="Close this gift"]')));

    await clickText(receiver.page, 'Open your gift');
    await sleep(1800);
    const receiverFrame = await giftFrame(receiver.page);
    check('receiver: gift renders after opening', Boolean(receiverFrame));
    const receiverGiftText = receiverFrame
      ? await receiverFrame.evaluate(() => document.body.innerText)
      : '';
    check('receiver: gift is the real template', receiverGiftText.includes('Aria'), receiverGiftText.slice(0, 120));

    /* ------------------------------------------------------ 3. sandbox review */
    console.log('\n== 3. Sandbox boundary ==');
    const sandbox = await receiver.page.evaluate(() => {
      const frame = document.querySelector('iframe');
      return frame ? frame.getAttribute('sandbox') : null;
    });
    check('sandbox: iframe is sandboxed', typeof sandbox === 'string', String(sandbox));
    check('sandbox: scripts are allowed for gift interactions', (sandbox || '').includes('allow-scripts'));
    check('sandbox: same-origin is NOT granted', !(sandbox || '').includes('allow-same-origin'), String(sandbox));
    check('sandbox: no top navigation permission', !(sandbox || '').includes('allow-top-navigation'));

    if (receiverFrame) {
      const isolation = await receiverFrame.evaluate(() => {
        const result = { indexedDB: 'unknown', parent: 'unknown' };
        try {
          void window.indexedDB.open('probe');
          result.indexedDB = 'reachable';
        } catch {
          result.indexedDB = 'blocked';
        }
        try {
          void window.parent.document.title;
          result.parent = 'reachable';
        } catch {
          result.parent = 'blocked';
        }
        return result;
      });
      check('sandbox: gift cannot reach IndexedDB', isolation.indexedDB === 'blocked', isolation.indexedDB);
      check('sandbox: gift cannot reach the parent DOM', isolation.parent === 'blocked', isolation.parent);
    }

    /* ------------------------------------------------------ 4. invalid links */
    console.log('\n== 4. Invalid, missing, unsupported and corrupted links ==');

    const noPayload = await openFresh(browser, `${BASE}#`);
    const noPayloadText = await noPayload.page.evaluate(() => document.body.innerText);
    check('missing payload: normal app loads, no receiver error', /Workspace|ARTIFEX/i.test(noPayloadText) && !/No gift in this link/i.test(noPayloadText));
    await noPayload.context.close();

    const emptyGift = await openFresh(browser, `${BASE}#gift=`);
    const emptyText = await emptyGift.page.evaluate(() => document.body.innerText);
    check('empty gift fragment: clear error screen', /No gift in this link/i.test(emptyText), emptyText.slice(0, 120));
    await emptyGift.context.close();

    const garbage = await openFresh(browser, `${BASE}#gift=2.r.%%%%`);
    const garbageText = await garbage.page.evaluate(() => document.body.innerText);
    check('corrupted payload: clear error screen', /cannot be opened|damaged|incomplete/i.test(garbageText), garbageText.slice(0, 140));
    await garbage.context.close();

    const futureVersion = await openFresh(browser, `${BASE}#gift=9.z.abcdef`);
    const futureText = await futureVersion.page.evaluate(() => document.body.innerText);
    check('unsupported version: says a newer app is needed', /newer app|different version/i.test(futureText), futureText.slice(0, 140));
    await futureVersion.context.close();

    const truncated = await openFresh(browser, `${link.slice(0, link.length - 40)}`);
    const truncatedText = await truncated.page.evaluate(() => document.body.innerText);
    check('truncated link: never renders a broken gift', !/Open your gift/i.test(truncatedText));
    check('truncated link: explains the problem', /cannot be opened|damaged|incomplete|decoded/i.test(truncatedText), truncatedText.slice(0, 140));
    await truncated.context.close();

    /* --------------------------------------------------------- 5. encryption */
    console.log('\n== 5. Encrypted gift ==');
    const passphrase = 'violet-lantern-42';
    const encryptedLink = await createGiftWithLink(page, {
      title: 'P3 encrypted gift',
      passphrase,
    });
    check('encrypted link is marked encrypted', encryptedLink.includes('#gift=2.e.'), encryptedLink.slice(-40));
    check('passphrase never appears in the URL', !encryptedLink.includes(passphrase));
    check('recipient name never appears in the encrypted URL', !encryptedLink.toLowerCase().includes('aria'));

    const locked = await openFresh(browser, encryptedLink);
    const lockedText = await locked.page.evaluate(() => document.body.innerText);
    check('encrypted gift asks for the passphrase', /encrypted|passphrase/i.test(lockedText), lockedText.slice(0, 120));
    check('encrypted gift hides the content before unlocking', !lockedText.includes('Open your gift'));

    await setInputValue(locked.page, 'input[type="password"]', 'wrong-passphrase-here');
    await clickText(locked.page, 'Unlock gift');
    await sleep(1500);
    const wrongText = await locked.page.evaluate(() => document.body.innerText);
    check('wrong passphrase is rejected with feedback', /did not unlock|wrong|try again/i.test(wrongText), wrongText.slice(0, 160));
    check('wrong passphrase never reveals the gift', !wrongText.includes('Open your gift'));

    await setInputValue(locked.page, 'input[type="password"]', passphrase);
    await clickText(locked.page, 'Unlock gift');
    await sleep(2000);
    const unlockedText = await locked.page.evaluate(() => document.body.innerText);
    check('correct passphrase unlocks the gift', /Open your gift/i.test(unlockedText), unlockedText.slice(0, 140));
    await clickText(locked.page, 'Open your gift');
    await sleep(1500);
    const unlockedFrame = await giftFrame(locked.page);
    const unlockedGift = unlockedFrame ? await unlockedFrame.evaluate(() => document.body.innerText) : '';
    check('decrypted gift renders its real content', unlockedGift.includes('Aria'), unlockedGift.slice(0, 120));
    await locked.context.close();

    /* ------------------------------------------------------------- 6. expiry */
    console.log('\n== 6. Expiry ==');
    const expiredLink = await createGiftWithLink(page, { title: 'P3 expired gift', expiry: 'custom' });
    const expired = await openFresh(browser, expiredLink);
    const expiredText = await expired.page.evaluate(() => document.body.innerText);
    check('expired gift shows the expiry screen', /expired/i.test(expiredText), expiredText.slice(0, 160));
    check('expired gift explains the device-clock limitation', /device clock|your clock/i.test(expiredText), expiredText.slice(0, 200));
    check('expired gift does not render the experience', !(await giftFrame(expired.page)));
    await expired.context.close();

    const noExpiry = await openFresh(browser, link);
    const noExpiryText = await noExpiry.page.evaluate(() => document.body.innerText);
    check('no-expiry gift says there is no expiry', /no expiry/i.test(noExpiryText), noExpiryText.slice(0, 200));
    await noExpiry.context.close();

    /* ------------------------------------------------------------ 7. one-view */
    console.log('\n== 7. One-view mode ==');
    const oneViewLink = await createGiftWithLink(page, { title: 'P3 one-view gift', oneView: true });
    const firstView = await openFresh(browser, oneViewLink);
    const firstText = await firstView.page.evaluate(() => document.body.innerText);
    check('one-view: welcome warns about the single view', /one-view/i.test(firstText), firstText.slice(0, 200));
    await clickText(firstView.page, 'Open your gift');
    await sleep(1600);
    check('one-view: gift opens the first time', Boolean(await giftFrame(firstView.page)));

    await firstView.page.reload({ waitUntil: 'networkidle2' });
    await sleep(1500);
    const sealedText = await firstView.page.evaluate(() => document.body.innerText);
    check('one-view: reload shows the sealed screen', /already|opened/i.test(sealedText), sealedText.slice(0, 160));
    check('one-view: sealed screen does not render the gift', !(await giftFrame(firstView.page)));
    check('one-view: states the local-only limitation', /local record|this device|forwarded/i.test(sealedText), sealedText.slice(0, 220));
    await firstView.context.close();

    const otherDevice = await openFresh(browser, oneViewLink);
    const otherText = await otherDevice.page.evaluate(() => document.body.innerText);
    check(
      'one-view: a different browser storage can still open it (documented limitation)',
      /Open your gift/i.test(otherText),
      otherText.slice(0, 140)
    );
    await otherDevice.context.close();

    /* ---------------------------------------------------------------- 8. QR */
    console.log('\n== 8. QR share card ==');
    const qrLink = await createGiftWithLink(page, { title: 'P3 qr gift', leaveModalOpen: true });
    check('QR: share modal exposes the real link', qrLink.includes('#gift='), qrLink.slice(0, 60));

    const qrVisible = await page.evaluate(() => {
      const img = document.querySelector('img[alt="QR code for this gift link"]');
      return img ? img.src.startsWith('data:image/png;base64,') : false;
    });
    check('QR: a real PNG QR is rendered in the modal', qrVisible);

    const qrDir = path.join(DOWNLOADS, 'qr');
    clearDir(qrDir);
    const cdp = await page.createCDPSession();
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: qrDir });

    await clickText(page, 'Gift pass PNG');
    let pngFile = null;
    for (let i = 0; i < 40; i += 1) {
      await sleep(250);
      pngFile = newestFile(qrDir, '.png');
      if (pngFile) break;
    }
    check('QR: PNG download produced a file', Boolean(pngFile), pngFile ? pngFile.name : 'none');
    let scannedUrl = null;
    if (pngFile) {
      const png = PNG.sync.read(fs.readFileSync(pngFile.full));
      check(
        'QR: downloaded PNG has the expected size',
        png.width === 1080 && png.height === 1440,
        `${png.width}x${png.height}`
      );
      const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
      check('QR: the downloaded card contains a scannable code', Boolean(decoded));
      if (decoded) {
        scannedUrl = decoded.data;
        check('QR: the scan matches the real share link', decoded.data === qrLink, decoded.data.slice(0, 70));
      }
    }

    clearDir(qrDir);
    await clickText(page, 'SVG');
    let svgFile = null;
    for (let i = 0; i < 40; i += 1) {
      await sleep(250);
      svgFile = newestFile(qrDir, '.svg');
      if (svgFile) break;
    }
    check('QR: SVG download produced a file', Boolean(svgFile), svgFile ? svgFile.name : 'none');
    if (svgFile) {
      const svg = fs.readFileSync(svgFile.full, 'utf8');
      check('QR: SVG is a real vector document', svg.startsWith('<svg') && svg.includes('</svg>'));
      check('QR: SVG carries the gift title', /Gift pass|ARTIFEX|Surprise/i.test(svg));
    }

    // The scanned link must actually open the gift.
    if (scannedUrl) {
      const scanned = await openFresh(browser, scannedUrl);
      const scannedText = await scanned.page.evaluate(() => document.body.innerText);
      check(
        'QR: scanning the code opens the intended gift',
        /Open your gift/i.test(scannedText),
        scannedText.slice(0, 120)
      );
      await scanned.context.close();
    }
    await page.keyboard.press('Escape');
    await sleep(300);

    /* ------------------------------------------------------- 9. mobile receiver */
    console.log('\n== 9. Mobile receiver ==');
    const mobile = await openFresh(browser, link, { width: 390, height: 844, isMobile: true, hasTouch: true });
    const mobileText = await mobile.page.evaluate(() => document.body.innerText);
    check('mobile receiver: welcome renders', /Open your gift/i.test(mobileText));
    const mobileOverflow = await mobile.page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    check('mobile receiver: no horizontal overflow', mobileOverflow <= 2, `${mobileOverflow}px`);
    await clickText(mobile.page, 'Open your gift');
    await sleep(1600);
    const mobileFrame = await giftFrame(mobile.page);
    check('mobile receiver: gift renders', Boolean(mobileFrame));
    if (mobileFrame) {
      const giftOverflow = await mobileFrame.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      check('mobile receiver: gift has no horizontal overflow', giftOverflow <= 2, `${giftOverflow}px`);
    }
    await mobile.context.close();

    /* --------------------------------------------------- 10. exit + back to app */
    console.log('\n== 10. Exit from receiver ==');
    const exitTest = await openFresh(browser, link);
    await exitTest.page.click('[aria-label="Close this gift"]');
    await sleep(1200);
    const afterExit = await exitTest.page.evaluate(() => document.body.innerText);
    check('exit returns to the workspace', /Workspace|ARTIFEX Studio/i.test(afterExit), afterExit.slice(0, 120));
    check('exit clears the gift from the address bar', !exitTest.page.url().includes('#gift='), exitTest.page.url());
    await exitTest.context.close();

    /* --------------------------------------------------------- 11. console log */
    const unexpected = errors.filter(
      (text) =>
        !/favicon|Download the React DevTools|manifest|Failed to load resource: the server responded with a status of 404/i.test(
          text
        )
    );
    check('no unexpected console errors during the run', unexpected.length === 0, unexpected.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
    server.close();
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log('Failures:');
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
  }
}

run().catch((error) => {
  console.error('\nE2E run crashed:', error);
  process.exit(1);
});
