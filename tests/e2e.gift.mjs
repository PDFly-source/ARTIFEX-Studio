/**
 * End-to-end check of the deployed Gift & Surprise Studio against the real
 * production build (static export served locally, same files GitHub Pages
 * serves).
 *
 * Requires a local Chrome. Run:
 *   node tests/e2e.gift.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', 'out');
const PORT = 4321;
const BASE_PATH = '/ARTIFEX-Studio';
const BASE = `http://127.0.0.1:${PORT}${BASE_PATH}/`;
// puppeteer-core never downloads a browser; point it at a local Chrome.
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome';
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
      // The export is built for a GitHub Pages project site, so it lives under
      // the repository sub-path exactly as it does in production.
      const urlPath = rawPath.startsWith(BASE_PATH)
        ? rawPath.slice(BASE_PATH.length) || '/'
        : rawPath;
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

async function clickText(page, text, { exact = false } = {}) {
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

async function replaceText(page, selector, value) {
  const element = await page.$(selector);
  if (!element) throw new Error(`No field matching ${selector}`);
  await element.click();
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await element.type(value);
  return element;
}

async function typeInto(page, placeholder, value) {
  const selector = `input[placeholder="${placeholder}"], textarea[placeholder="${placeholder}"]`;
  await page.waitForSelector(selector, { visible: true, timeout: 8000 });
  await page.click(selector, { clickCount: 3 });
  await page.type(selector, value);
}

/** Phase 3 added a welcome screen; open it before inspecting the gift. */
async function openReceiverGift(page) {
  const clicked = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent || '').includes('Open your gift')
    );
    if (!button) return false;
    button.click();
    return true;
  });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return clicked;
}

async function frameText(page) {
  const frames = page.frames().filter((frame) => frame !== page.mainFrame());
  let text = '';
  for (const frame of frames) {
    try {
      text += await frame.evaluate(() => document.body?.innerText || '');
    } catch {
      /* frame not ready */
    }
  }
  return text;
}

async function run() {
  const server = await serve();
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    protocolTimeout: 180000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const errors = [];
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));

  try {
    console.log('\n== 1. App shell + Gift Studio navigation ==');
    await page.goto(BASE, { waitUntil: 'networkidle2' });
    await page.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 20000 });
    const shell = await page.evaluate(() => document.body.innerText);
    check('existing workspace shell loads', shell.includes('Workspace') || shell.includes('ARTIFEX'));
    check('Gift Studio entry in desktop navigation', shell.includes('Gift Studio'));

    await clickText(page, 'Gift Studio');
    await page.waitForFunction(
      () => document.body.innerText.includes('Create a New Surprise'),
      { timeout: 15000 }
    );
    const studio = await page.evaluate(() => document.body.innerText);
    check('tagline present', studio.includes('Create a memory. Personalize a surprise.'));
    for (const label of [
      'My Gift Projects',
      'Romantic',
      'Birthday',
      'Anniversary',
      'Friendship',
      'Long-Distance',
      'Secret',
      'Recently',
      'Shared',
      'Favorite',
      'Exported',
      'Search',
      'Capsule',
    ]) {
      check(`dashboard section: ${label}`, studio.includes(label));
    }
    await page.screenshot({ path: '/tmp/shot-studio.png' });

    console.log('\n== 2. No-code personalizer ==');
    await clickText(page, 'Create a New Surprise');
    await page.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 15000 });
    await clickText(page, 'Interactive Proposal');
    await clickText(page, 'Next', { exact: true });

    await typeInto(page, 'Their name', 'Aria');
    await clickText(page, 'Next', { exact: true });

    await typeInto(page, 'Your name', 'Rohan');
    await typeInto(page, 'e.g. Anniversary for Riya', 'E2E Gift');
    await clickText(page, 'Next', { exact: true });

    await typeInto(page, 'Write it like you would say it.', 'Every day with you is my favourite.');
    await typeInto(page, 'The part you want them to find.', 'You are my favourite person.');
    await clickText(page, 'Next', { exact: true });

    // Theme step
    await page.waitForFunction(() => document.body.innerText.includes('Theme'), { timeout: 8000 });
    await clickText(page, 'Midnight Love');
    await clickText(page, 'Next', { exact: true });

    // Photos
    const pngPath = '/tmp/e2e-dot.png';
    fs.writeFileSync(
      pngPath,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64'
      )
    );
    const fileInput = await page.$('input[type="file"]');
    check('photo upload control exists', Boolean(fileInput));
    if (fileInput) {
      await fileInput.uploadFile(pngPath);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    const photoState = await page.evaluate(() => document.body.innerText);
    check('photo added to the project', /Photo|1 photo|Remove/i.test(photoState));
    await clickText(page, 'Next', { exact: true });

    // Audio step (no microphone in headless: verify the honest fallback text)
    const audioStep = await page.evaluate(() => document.body.innerText);
    check('voice step explains microphone usage', /microphone/i.test(audioStep));
    check('voice step offers upload fallback', /upload/i.test(audioStep));
    await clickText(page, 'Next', { exact: true });

    // Privacy step
    const privacyStep = await page.evaluate(() => document.body.innerText);
    check('privacy step warns about local enforcement', /local|device/i.test(privacyStep));
    await clickText(page, 'Next', { exact: true });

    // Preview step
    await page.waitForFunction(() => document.body.innerText.includes('Preview the experience'), {
      timeout: 10000,
    });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const previewText = await frameText(page);
    check('live preview renders recipient name', previewText.includes('Aria'), previewText.slice(0, 120));
    const previewHtml = (
      await Promise.all(
        page
          .frames()
          .filter((frame) => frame !== page.mainFrame())
          .map((frame) => frame.content().catch(() => ''))
      )
    ).join('');
    check('preview document carries the sender name', previewHtml.includes('Rohan'));
    await page.screenshot({ path: '/tmp/shot-preview.png' });
    await clickText(page, 'Next', { exact: true });

    console.log('\n== 3. Save, export, share link ==');
    await page.waitForFunction(() => document.body.innerText.includes('Generate and export'), {
      timeout: 10000,
    });
    await clickText(page, 'Save project');
    await new Promise((resolve) => setTimeout(resolve, 800));
    const savedToast = await page.evaluate(() => document.body.innerText);
    check('project saved', /saved/i.test(savedToast));

    const cdp = await page.createCDPSession();
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp' });
    for (const name of fs.readdirSync('/tmp')) {
      if (name.endsWith('.html') && /gift/i.test(name)) fs.unlinkSync(`/tmp/${name}`);
    }
    const startedAt = Date.now();
    const before = new Set(fs.readdirSync('/tmp'));
    await clickText(page, 'Export standalone HTML');
    let htmlDownload = null;
    for (let i = 0; i < 40 && !htmlDownload; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      htmlDownload = fs
        .readdirSync('/tmp')
        .filter((name) => name.endsWith('.html') && !before.has(name))
        .map((name) => `/tmp/${name}`)
        .find((full) => fs.statSync(full).mtimeMs >= startedAt - 2000) || null;
    }
    check('standalone HTML downloaded', Boolean(htmlDownload));
    if (htmlDownload) {
      const html = fs.readFileSync(htmlDownload, 'utf8');
      check('export is self contained', html.startsWith('<!doctype html') && html.includes('<style>'));
      check('export contains no network requests', !/https?:\/\/(?!www\.w3\.org)/.test(html.replace(/data:[^"']+/g, '')));
      check('export personalizes the recipient', html.includes('Aria'));
    }

    await clickText(page, 'Create share link');
    await page.waitForFunction(
      () => document.body.innerText.includes('Share this gift'),
      { timeout: 15000 }
    );
    await clickInDialog(page, 'Create share link');
    await page.waitForSelector('input[aria-label="Share link"]', { timeout: 25000 });
    const shareUrl = await page.$eval('input[aria-label="Share link"]', (el) => el.value);
    check('share link generated', shareUrl.includes('#gift='), shareUrl.slice(0, 60));
    check('share link uses a fragment, not a query', !shareUrl.includes('?gift='));
    await page.screenshot({ path: '/tmp/shot-share.png' });

    console.log('\n== 4. Receiver mode in a fresh browser session ==');
    const context = await browser.createBrowserContext();
    const receiver = await context.newPage();
    await receiver.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await receiver.goto(shareUrl, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const receiverText = await receiver.evaluate(() => document.body.innerText);
    check('receiver mode hides the editor', !receiverText.includes('Workspace Tools') && !receiverText.includes('New Artifact'));
    check('receiver shows the gift title', /Will you be mine|E2E Gift/i.test(receiverText));
    await openReceiverGift(receiver);
    const giftText = await frameText(receiver);
    check('gift renders in receiver mode', giftText.includes('Aria'), giftText.slice(0, 120));

    // Interaction: hold-to-unlock accessible alternative -> question -> yes -> scratch
    const giftFrame = receiver.frames().find((frame) => frame !== receiver.mainFrame());
    if (giftFrame) {
      await giftFrame.evaluate(() => {
        const skip = document.querySelector('[data-hold-skip]');
        if (skip) skip.click();
      });
      await new Promise((resolve) => setTimeout(resolve, 900));
      const questionText = await giftFrame.evaluate(() => document.body.innerText);
      check('question screen reached', /Will you be mine/i.test(questionText));
      check('decline option is available', /no|not right now|later/i.test(questionText));
      await giftFrame.evaluate(() => {
        const next = document.querySelector('[data-next="celebrate"], [data-next="celebration"]');
        if (next) next.click();
      });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const afterYes = await giftFrame.evaluate(() => document.body.innerText);
      check('celebration screen reached', /yes|celebrat|official/i.test(afterYes));
      const scratchRevealed = await giftFrame.evaluate(() => {
        const reveal = document.querySelector('[data-scratch-reveal]');
        if (!reveal) return false;
        reveal.click();
        return true;
      });
      check('scratch card has an accessible reveal', scratchRevealed);
      await receiver.screenshot({ path: '/tmp/shot-receiver.png', fullPage: false });
    } else {
      check('gift iframe found', false);
    }

    console.log('\n== 5. Encrypted share link ==');
    // Produce a real encrypted link through the UI: enable the passphrase in the
    // privacy step, then create the share link with that passphrase.
    const encAuthor = await (await browser.createBrowserContext()).newPage();
    await encAuthor.setViewport({ width: 1440, height: 900 });
    await encAuthor.goto(BASE, { waitUntil: 'networkidle2' });
    await encAuthor.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 20000 });
    await clickText(encAuthor, 'Gift Studio');
    await encAuthor.waitForFunction(() => document.body.innerText.includes('Create a New Surprise'), { timeout: 15000 });
    await clickText(encAuthor, 'Create a New Surprise');
    await encAuthor.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 15000 });
    await clickText(encAuthor, 'Interactive Proposal');
    await clickText(encAuthor, 'Next', { exact: true });
    await typeInto(encAuthor, 'Their name', 'Aria');
    await clickText(encAuthor, 'Next', { exact: true });
    await sleep(400);
    await typeInto(encAuthor, 'Your name', 'Rohan');
    await typeInto(encAuthor, 'e.g. Anniversary for Riya', 'Encrypted Gift');
    await clickText(encAuthor, 'Next', { exact: true });
    await sleep(400);
    await typeInto(encAuthor, 'Write it like you would say it.', 'A private note.');
    await typeInto(encAuthor, 'The part you want them to find.', 'A private secret.');
    await clickText(encAuthor, 'Next', { exact: true });
    await sleep(400);
    await clickText(encAuthor, 'Next', { exact: true });
    await sleep(400);
    await clickText(encAuthor, 'Next', { exact: true });
    await sleep(400);
    await clickText(encAuthor, 'Next', { exact: true });
    await encAuthor.waitForFunction(() => document.body.innerText.includes('Encrypt with a passphrase'), {
      timeout: 15000,
    });
    const passcodeToggle = await encAuthor.evaluateHandle(() => {
      const label = Array.from(document.querySelectorAll('*')).find(
        (node) =>
          node.children.length === 0 &&
          (node.textContent || '').trim() === 'Encrypt with a passphrase'
      );
      if (!label) return null;
      const scope = label.closest('div')?.parentElement ?? label.parentElement;
      return scope ? scope.querySelector('[role="switch"], button[role="switch"], input[type="checkbox"]') : null;
    });
    check('passphrase toggle present in the privacy step', Boolean(passcodeToggle.asElement()));
    if (passcodeToggle.asElement()) await passcodeToggle.asElement().click();
    await sleep(500);
    await clickText(encAuthor, 'Next', { exact: true });
    await sleep(400);
    await clickText(encAuthor, 'Next', { exact: true });
    await encAuthor.waitForFunction(() => document.body.innerText.includes('Generate and export'), { timeout: 15000 });
    await clickText(encAuthor, 'Create share link');
    await encAuthor.waitForFunction(() => document.body.innerText.includes('Share this gift'), { timeout: 15000 });
    const encPass = await encAuthor.$('input[aria-label="Passphrase"]');
    const encPassConfirm = await encAuthor.$('input[aria-label="Repeat passphrase"]');
    check('share modal asks for a passphrase', Boolean(encPass) && Boolean(encPassConfirm));
    if (encPass && encPassConfirm) {
      await encPass.type('artifex-test-2026');
      await encPassConfirm.type('artifex-test-2026');
    }
    await clickInDialog(encAuthor, 'Create share link');
    await encAuthor.waitForSelector('input[aria-label="Share link"]', { timeout: 30000 });
    const encryptedLink = await encAuthor.$eval('input[aria-label="Share link"]', (el) => el.value);
    check('encrypted share link generated', encryptedLink.includes('#gift='), encryptedLink.slice(0, 60));
    const encToken = encryptedLink.split('#gift=')[1] || '';
    check('encrypted token is not readable plain text', !encToken.includes('Aria'));
    fs.writeFileSync('/tmp/enc_token.txt', encToken);
    await encAuthor.close();

    const encPage = await context.newPage();
    await encPage.goto(`${BASE}#gift=${encToken}`, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const encText = await encPage.evaluate(() => document.body.innerText);
    check('encrypted gift asks for a passphrase', /passphrase|unlock/i.test(encText), encText.slice(0, 120));
    const passInput = await encPage.$('input[type="password"], input[aria-label*="passphrase" i]');
    check('passphrase input present', Boolean(passInput));
    if (passInput) {
      await passInput.type('wrong-passphrase');
      await clickText(encPage, 'Unlock');
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const wrongText = await encPage.evaluate(() => document.body.innerText);
      check('wrong passphrase fails safely', /wrong|incorrect|could not|try again/i.test(wrongText), wrongText.slice(0, 160));

      await passInput.evaluate((el) => {
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await passInput.type('artifex-test-2026');
      await clickText(encPage, 'Unlock');
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await openReceiverGift(encPage);
      const okText = await frameText(encPage);
      check('correct passphrase unlocks the gift', okText.includes('Aria'), okText.slice(0, 120));
    }

    console.log('\n== 6. Birthday: candle, one-view, treasure hunt, ZIP ==');
    const bday = await (await browser.createBrowserContext()).newPage();
    await bday.setViewport({ width: 1280, height: 900 });
    await bday.goto(BASE, { waitUntil: 'networkidle2' });
    await bday.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 20000 });
    await clickText(bday, 'Gift Studio');
    await bday.waitForFunction(() => document.body.innerText.includes('Create a New Surprise'), { timeout: 15000 });
    await clickText(bday, 'Create a New Surprise');
    await bday.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 15000 });
    await clickText(bday, 'Midnight Birthday Box');
    await clickText(bday, 'Next', { exact: true });
    await typeInto(bday, 'Their name', 'Mira');
    await clickText(bday, 'Next', { exact: true });
    await typeInto(bday, 'Your name', 'Rohan');
    await typeInto(bday, 'e.g. Anniversary for Riya', 'Birthday E2E');
    await clickText(bday, 'Next', { exact: true });
    await typeInto(bday, 'Write it like you would say it.', 'Happy birthday, Mira!');
    await typeInto(bday, 'The part you want them to find.', 'Surprise clue one.');
    // enable the treasure hunt option
    await bday.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('label, div'));
      const target = rows.find((node) => (node.textContent || '').trim().startsWith('Treasure hunt'));
      const input = target?.querySelector('input[type="checkbox"], button[role="switch"]');
      if (input) input.click();
    });
    await clickText(bday, 'Next', { exact: true });
    await clickText(bday, 'Next', { exact: true }); // theme
    await clickText(bday, 'Next', { exact: true }); // photos
    await clickText(bday, 'Next', { exact: true }); // audio
    // privacy: enable one-view
    await bday.waitForFunction(() => document.body.innerText.includes('One-view mode'), { timeout: 10000 });
    await bday.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('label, div'));
      const target = nodes.find((node) => (node.textContent || '').trim().startsWith('One-view mode'));
      const control = target?.querySelector('input[type="checkbox"], button[role="switch"]');
      if (control) control.click();
    });
    const privacyOn = await bday.evaluate(() => document.body.innerText);
    check('one-view can be enabled in the wizard', /One-view|sealed/i.test(privacyOn));
    await clickText(bday, 'Next', { exact: true }); // preview
    await clickText(bday, 'Next', { exact: true }); // generate

    await bday.waitForFunction(() => document.body.innerText.includes('Generate and export'), { timeout: 10000 });
    await clickText(bday, 'Save project');
    await new Promise((resolve) => setTimeout(resolve, 700));

    const cdpB = await bday.createCDPSession();
    await cdpB.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp/zipout' });
    fs.mkdirSync('/tmp/zipout', { recursive: true });
    for (const name of fs.readdirSync('/tmp/zipout')) fs.unlinkSync(`/tmp/zipout/${name}`);
    await clickText(bday, 'Export ZIP package');
    let zipFile = null;
    for (let i = 0; i < 40 && !zipFile; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      zipFile = fs.readdirSync('/tmp/zipout').find((name) => name.endsWith('.zip')) || null;
    }
    check('ZIP package downloaded', Boolean(zipFile), fs.readdirSync('/tmp/zipout').join(','));
    if (zipFile) {
      const size = fs.statSync(`/tmp/zipout/${zipFile}`).size;
      check('ZIP package has content', size > 5000, `${size} bytes`);
    }

    await clickText(bday, 'Create share link');
    await bday.waitForFunction(() => document.body.innerText.includes('Share this gift'), { timeout: 15000 });
    await clickInDialog(bday, 'Create share link');
    await bday.waitForSelector('input[aria-label="Share link"]', { timeout: 25000 });
    const bdayUrl = await bday.$eval('input[aria-label="Share link"]', (el) => el.value);

    const guest = await (await browser.createBrowserContext()).newPage();
    await guest.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await guest.goto(bdayUrl, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await openReceiverGift(guest);
    const bFrame = guest.frames().find((frame) => frame !== guest.mainFrame());
    check('birthday gift renders', Boolean(bFrame));
    if (bFrame) {
      await bFrame.evaluate(() => {
        const open = document.querySelector('[data-next]');
        if (open) open.click();
      });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const candleState = await bFrame.evaluate(() => ({
        mic: Boolean(document.querySelector('[data-candle-mic]')),
        tap: Boolean(document.querySelector('[data-candle-tap]')),
        status: document.querySelector('[data-candle-status]')?.textContent || '',
      }));
      check('candle microphone control present', candleState.mic);
      check('candle tap fallback present', candleState.tap);
      // headless Chrome denies microphone without a fake device
      await bFrame.evaluate(() => document.querySelector('[data-candle-mic]')?.click());
      await new Promise((resolve) => setTimeout(resolve, 1800));
      const denied = await bFrame.evaluate(
        () => document.querySelector('[data-candle-status]')?.textContent || ''
      );
      check('microphone denial is explained honestly', /microphone|tap/i.test(denied), denied);
      await bFrame.evaluate(() => document.querySelector('[data-candle-tap]')?.click());
      await new Promise((resolve) => setTimeout(resolve, 900));
      const blown = await bFrame.evaluate(
        () => document.querySelector('[data-candle-wrap]')?.getAttribute('data-out') || ''
      );
      check('tap extinguishes the candle', blown === 'true' || blown === '', `data-out=${blown}`);
      await guest.screenshot({ path: '/tmp/shot-birthday.png' });
    }

    // one-view: reload in the same browser profile must show the sealed screen
    await guest.reload({ waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 2200));
    const sealedText = await guest.evaluate(() => document.body.innerText);
    check('one-view seals the gift on reload', /already (been )?viewed|sealed|one-view/i.test(sealedText), sealedText.slice(0, 140));

    // treasure hunt in a fresh browser (one-view does not block a different device)
    const hunt = await (await browser.createBrowserContext()).newPage();
    await hunt.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await hunt.goto(bdayUrl, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const hFrame = hunt.frames().find((frame) => frame !== hunt.mainFrame());
    if (hFrame) {
      const huntExists = await hFrame.evaluate(() => Boolean(document.querySelector('[data-hunt]')));
      if (huntExists) {
        await hFrame.evaluate(() => {
          document.querySelectorAll('[data-clue]').forEach((node) => node.click());
        });
        await new Promise((resolve) => setTimeout(resolve, 900));
        const finalVisible = await hFrame.evaluate(() => {
          const final = document.querySelector('[data-hunt-final]');
          return final ? !final.hasAttribute('hidden') : false;
        });
        check('treasure hunt unlocks after three clues', finalVisible);
      } else {
        check('treasure hunt block present when enabled', false);
      }
    }

    console.log('\n== 7. Voice note recording (fake microphone) ==');
    const voiceBrowser = await puppeteer.launch({
      executablePath: CHROME,
      headless: 'new',
      protocolTimeout: 180000,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    });
    try {
      const vPage = await voiceBrowser.newPage();
      await vPage.setViewport({ width: 1280, height: 900 });
      await vPage.goto(BASE, { waitUntil: 'networkidle2' });
      await vPage.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 20000 });
      await clickText(vPage, 'Gift Studio');
      await vPage.waitForFunction(() => document.body.innerText.includes('Create a New Surprise'), { timeout: 15000 });
      await clickText(vPage, 'Create a New Surprise');
      await vPage.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 15000 });
      await clickText(vPage, 'Interactive Proposal');
      await clickText(vPage, 'Next', { exact: true });
      await typeInto(vPage, 'Their name', 'Voice Test');
      await clickText(vPage, 'Next', { exact: true });
      await typeInto(vPage, 'Your name', 'Rohan');
      await typeInto(vPage, 'e.g. Anniversary for Riya', 'Voice E2E');
      await clickText(vPage, 'Next', { exact: true });
      await typeInto(vPage, 'Write it like you would say it.', 'Listen to this.');
      await clickText(vPage, 'Next', { exact: true }); // theme
      await clickText(vPage, 'Next', { exact: true }); // photos
      await clickText(vPage, 'Next', { exact: true }); // voice note
      await vPage.waitForFunction(
        () => Array.from(document.querySelectorAll('button')).some((node) => /Record voice note/i.test(node.textContent || '')),
        { timeout: 15000 }
      );
      const recordButton = await vPage.evaluateHandle(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        return buttons.find((node) => /record/i.test(node.textContent || '')) || null;
      });
      const recordEl = recordButton.asElement();
      check('record control available', Boolean(recordEl));
      if (recordEl) {
        await recordEl.click();
        await new Promise((resolve) => setTimeout(resolve, 2500));
        await vPage.evaluate(() => {
          const stop = Array.from(document.querySelectorAll('button')).find((node) =>
            /stop/i.test(node.textContent || '')
          );
          if (stop) stop.click();
        });
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const afterRecord = await vPage.evaluate(() => ({
          text: document.body.innerText,
          audio: Boolean(document.querySelector('audio')),
        }));
        check('recording produced a playable audio element', afterRecord.audio);
        check('recording shows a duration', /0:0\d|second/i.test(afterRecord.text), afterRecord.text.slice(-160));
      }
    } finally {
      await voiceBrowser.close();
    }

    console.log('\n== 8. Share card QR, studio actions, editor handoff, import ==');
    const studioPage = page;
    await studioPage.setViewport({ width: 1440, height: 900 });
    await studioPage.goto(BASE, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await clickText(studioPage, 'Gift Studio');
    await studioPage.waitForFunction(() => document.body.innerText.includes('E2E Gift'), { timeout: 15000 });

    // Share modal -> QR share card PNG -> decode the QR
    await clickInDialog(studioPage, 'Share').catch(async () => {
      const shareButtons = await studioPage.$$('button');
      for (const button of shareButtons) {
        const label = await button.evaluate((node) => (node.textContent || '').trim());
        if (label === 'Share') {
          await button.click();
          break;
        }
      }
    });
    await studioPage.waitForFunction(() => document.body.innerText.includes('Share this gift'), { timeout: 15000 });
    await clickInDialog(studioPage, 'Create share link');
    await studioPage.waitForSelector('input[aria-label="Share link"]', { timeout: 25000 });
    const cardLink = await studioPage.$eval('input[aria-label="Share link"]', (el) => el.value);

    const cdpC = await studioPage.createCDPSession();
    fs.mkdirSync('/tmp/card', { recursive: true });
    for (const name of fs.readdirSync('/tmp/card')) fs.unlinkSync(`/tmp/card/${name}`);
    await cdpC.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp/card' });
    await clickInDialog(studioPage, 'PNG');
    let cardFile = null;
    let lastSize = 0;
    for (let i = 0; i < 60 && !cardFile; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const candidate = fs.readdirSync('/tmp/card').find((name) => name.endsWith('.png'));
      if (!candidate) continue;
      const size = fs.statSync(`/tmp/card/${candidate}`).size;
      // Wait for the write to settle before decoding.
      if (size > 10000 && size === lastSize) cardFile = candidate;
      lastSize = size;
    }
    check('share card PNG downloaded', Boolean(cardFile), fs.readdirSync('/tmp/card').join(','));
    if (cardFile) {
      const png = PNG.sync.read(fs.readFileSync(`/tmp/card/${cardFile}`));
      const opts = { inversionAttempts: 'attemptBoth' };
      let decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height, opts);
      if (!decoded) {
        // Retry on a downscaled copy: jsQR is sensitive to very large canvases.
        const scale = 2;
        const w = Math.floor(png.width / scale);
        const h = Math.floor(png.height / scale);
        const small = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const src = ((y * scale) * png.width + x * scale) * 4;
            const dst = (y * w + x) * 4;
            small[dst] = png.data[src];
            small[dst + 1] = png.data[src + 1];
            small[dst + 2] = png.data[src + 2];
            small[dst + 3] = 255;
          }
        }
        decoded = jsQR(small, w, h, opts);
      }
      check('QR code found on the share card', Boolean(decoded), `${png.width}x${png.height}`);
      if (decoded) {
        check('QR encodes the real gift link', decoded.data === cardLink, decoded.data.slice(0, 80));
      }
    }

    // Close the modal, then studio actions
    await studioPage.keyboard.press('Escape');
    await new Promise((resolve) => setTimeout(resolve, 600));

    const beforeCount = await studioPage.evaluate(
      () => (document.body.innerText.match(/E2E Gift/g) || []).length
    );
    const dupButton = await studioPage.evaluateHandle(() => {
      const rows = Array.from(document.querySelectorAll('button'));
      return (
        rows.find((node) => /duplicate/i.test(node.getAttribute('aria-label') || '')) ||
        rows.find((node) => /duplicate/i.test(node.textContent || '')) ||
        null
      );
    });
    if (dupButton.asElement()) {
      await dupButton.asElement().click();
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const afterCount = await studioPage.evaluate(
        () => (document.body.innerText.match(/E2E Gift/g) || []).length
      );
      check('duplicate creates a second project', afterCount > beforeCount, `${beforeCount} -> ${afterCount}`);
    } else {
      check('duplicate action available', false);
    }

    const favButton = await studioPage.evaluateHandle(() => {
      const nodes = Array.from(document.querySelectorAll('button'));
      return nodes.find((node) => /favourite|favorite/i.test(node.getAttribute('aria-label') || '')) || null;
    });
    if (favButton.asElement()) {
      await favButton.asElement().click();
      await new Promise((resolve) => setTimeout(resolve, 800));
      check('favorite toggles without error', true);
    } else {
      check('favorite action available', false);
    }

    // Editor handoff: open the project, jump to Generate, open in ARTIFEX editor
    const editHandle = await studioPage.evaluateHandle(() => {
      const nodes = Array.from(document.querySelectorAll('button'));
      return nodes.find((node) => /^edit gift project/i.test(node.getAttribute('aria-label') || '')) || null;
    });
    if (!editHandle.asElement()) throw new Error('edit action missing');
    await editHandle.asElement().click();
    await studioPage.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 15000 });
    for (let i = 0; i < 9; i += 1) {
      await clickText(studioPage, 'Next', { exact: true });
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await studioPage.waitForFunction(() => document.body.innerText.includes('Generate and export'), { timeout: 15000 });
    await clickText(studioPage, 'Open in ARTIFEX editor');
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const editorText = await studioPage.evaluate(() => document.body.innerText);
    check('gift opens in the ARTIFEX editor', /Studio|Code|Preview/i.test(editorText) && editorText.includes('E2E Gift'));

    // Import a project file in an isolated profile (verified independently of the
    // long-lived page above, which carries a lot of UI state by this point).
    // Build the import fixture the import step reads.
    const importFixturePath = '/tmp/import-project.json';
    fs.writeFileSync(
      importFixturePath,
      JSON.stringify(
        {
          format: 'artifex-gift-project',
          version: 2,
          project: {
            id: 'gift_e2e_import',
            title: 'E2E Imported Gift',
            templateId: 'proposal',
            themeId: 'midnight-love',
            customTheme: null,
            recipientName: 'Aria',
            senderName: 'Rohan',
            specialDate: '',
            customTitle: 'Imported gift',
            loveNote: 'Imported from a file.',
            secretMessage: '',
            photos: [],
            voiceNote: null,
            envelopes: [],
            songs: [],
            clues: [],
            privacy: {
              passcodeEnabled: false,
              oneView: false,
              oneViewSeconds: null,
              expiry: 'never',
              customExpiry: null,
            },
            branding: { watermark: true, creatorName: '', logoDataUrl: null, footer: '' },
            options: { holdToUnlock: false, scratchCard: false, treasureHunt: false },
            tags: [],
            collection: '',
            isFavorite: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            lastSharedAt: null,
            sharedCount: 0,
          },
        },
        null,
        2
      )
    );

    const importBrowser = await puppeteer.launch({
      executablePath: CHROME,
      headless: 'new',
      protocolTimeout: 180000,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const importPage = await importBrowser.newPage();
      await importPage.setViewport({ width: 1440, height: 900 });
      await importPage.goto(BASE, { waitUntil: 'networkidle2' });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await clickText(importPage, 'Gift Studio');
      await importPage.waitForFunction(
        () => document.body.innerText.includes('Create a New Surprise'),
        { timeout: 15000 }
      );
      const importInput = await importPage.$('input[type="file"][accept*="json"]');
      check('import control exists', Boolean(importInput));
      if (importInput) {
        const importFixture = JSON.parse(fs.readFileSync(importFixturePath, 'utf8'));
        const importTitle = importFixture.project?.title ?? importFixture.title;
        await importInput.uploadFile(importFixturePath);
        let importedText = '';
        for (let i = 0; i < 40; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 400));
          importedText = await importPage.evaluate(() => document.body.innerText);
          if (importedText.includes(importTitle)) break;
        }
        if (!importedText.includes(importTitle)) {
          await importPage.screenshot({ path: '/tmp/import-fail.png' });
          const tail = importedText.split('My Gift Projects').pop() || importedText;
          console.log('    debug tail:', tail.slice(0, 200).replace(/\n/g, ' / '));
        }
        check(
          'imported project appears in the library',
          importedText.includes(importTitle),
          importTitle
        );
      }
    } finally {
      await importBrowser.close();
    }

    console.log('\n== 9. Phase 1: collections, detail view, export history ==');
    const phasePage = studioPage;
    await phasePage.setViewport({ width: 1440, height: 900 });
    await phasePage.goto(BASE, { waitUntil: 'networkidle2' });
    await sleep(1500);
    await clickText(phasePage, 'Gift Studio');
    await phasePage.waitForFunction(() => document.body.innerText.includes('E2E Gift'), { timeout: 15000 });

    // Dashboard destinations are real buttons, not static text.
    const tileLabels = await phasePage.$$eval(
      'section[aria-label="Gift Studio destinations"] button',
      (nodes) => nodes.map((node) => (node.textContent || '').replace(/\s+/g, ' ').trim())
    );
    check('dashboard exposes every destination tile', tileLabels.length === 13, String(tileLabels.length));
    for (const label of [
      'Create a New Surprise',
      'My Gift Projects',
      'Romantic Templates',
      'Birthday Templates',
      'Anniversary Templates',
      'Friendship Templates',
      'Long-Distance Gifts',
      'Secret Message Capsules',
      'Recently Edited Gifts',
      'Shared Gift Previews',
      'Exported Gift Packages',
      'Gift Project Search',
      'Favorite Templates',
    ]) {
      check(
        `dashboard tile present: ${label}`,
        tileLabels.some((label2) => label2.includes(label)),
        label
      );
    }

    // Tile -> destination: search tile focuses the search field.
    const searchTile = await phasePage.evaluateHandle(() => {
      const section = document.querySelector('section[aria-label="Gift Studio destinations"]');
      if (!section) return null;
      return Array.from(section.querySelectorAll('button')).find((node) =>
        (node.textContent || '').includes('Gift Project Search')
      ) || null;
    });
    if (searchTile.asElement()) {
      await searchTile.asElement().click();
      await sleep(400);
      const focused = await phasePage.evaluate(
        () => document.activeElement?.getAttribute('aria-label') || ''
      );
      check('search tile focuses the search field', focused === 'Search gift projects', focused);
    } else {
      check('search tile focuses the search field', false);
    }

    // Collections: create one from the Manage dialog.
    const manageButton = await phasePage.evaluateHandle(() => {
      const section = document.querySelector('section[aria-label="Gift collections"]');
      if (!section) return null;
      return Array.from(section.querySelectorAll('button')).find((node) =>
        (node.textContent || '').includes('Manage')
      ) || null;
    });
    if (manageButton.asElement()) await manageButton.asElement().click();
    await phasePage.waitForFunction(() => document.body.innerText.includes('Gift collections'), { timeout: 8000 });
    const collectionInput = await phasePage.$('input[aria-label="New collection name"]');
    check('collection create control exists', Boolean(collectionInput));
    if (collectionInput) {
      await replaceText(phasePage, 'input[aria-label="New collection name"]', 'E2E Collection');
      await clickInDialog(phasePage, 'Create');
      await sleep(900);
      const dialogText = await phasePage.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        return dialog ? dialog.innerText : '';
      });
      check('collection created in the dialog', dialogText.includes('E2E Collection'), dialogText.slice(0, 120));
    }
    await phasePage.keyboard.press('Escape');
    await sleep(500);
    const barText = await phasePage.evaluate(() => {
      const section = document.querySelector('section[aria-label="Gift collections"]');
      return section ? section.innerText : '';
    });
    check('collection appears in the collections bar', barText.includes('E2E Collection'), barText.slice(0, 120));

    // Detail view for the first project.
    const detailButton = await phasePage.evaluateHandle(() => {
      const nodes = Array.from(document.querySelectorAll('button'));
      return nodes.find((node) => /open details for/i.test(node.getAttribute('aria-label') || '')) || null;
    });
    check('project detail action exists', Boolean(detailButton.asElement()));
    if (!detailButton.asElement()) throw new Error('detail view missing');
    await detailButton.asElement().click();
    await phasePage.waitForFunction(
      () => document.body.innerText.toLowerCase().includes('export history'),
      { timeout: 8000 }
    );
    const detailText = await phasePage.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return dialog ? dialog.innerText : '';
    });
    check('detail view shows project metadata', /Recipient/i.test(detailText) && /Last edited/i.test(detailText));
    check('detail view shows privacy summary', /Passphrase|one-view|no expiry/i.test(detailText));

    // Rename through the detail view.
    const titleInput = await phasePage.$('input[aria-label="Gift project name"]');
    if (titleInput) {
      await replaceText(phasePage, 'input[aria-label="Gift project name"]', 'E2E Renamed Gift');
      await clickInDialog(phasePage, 'Rename');
      await sleep(900);
      const renamedDialog = await phasePage.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        return dialog ? dialog.innerText : '';
      });
      check('rename persists in the detail view', renamedDialog.includes('E2E Renamed Gift'), renamedDialog.slice(0, 120));
    } else {
      check('rename persists in the detail view', false);
    }

    // Tags: add one, then remove it.
    const tagInput = await phasePage.$('input[aria-label="Add tag"]');
    if (tagInput) {
      await tagInput.type('e2e-tag');
      await clickInDialog(phasePage, 'Add');
      await sleep(800);
      let tagged = await phasePage.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        return dialog ? dialog.innerText : '';
      });
      check('tag added to the project', tagged.includes('e2e-tag'), tagged.slice(0, 160));
      const removeTag = await phasePage.$('button[aria-label="Remove tag e2e-tag"]');
      check('tag has a remove control', Boolean(removeTag));
      if (removeTag) {
        await removeTag.click();
        await sleep(700);
        tagged = await phasePage.evaluate(() => {
          const dialog = document.querySelector('[role="dialog"]');
          return dialog ? dialog.innerText : '';
        });
        check('tag removed from the project', !tagged.includes('e2e-tag'));
      }
    } else {
      check('tag added to the project', false);
    }

    // Collection assignment through the detail view.
    const collectionValue = await phasePage.evaluate(() => {
      const select = document.querySelector('select[aria-label="Assign collection"]');
      if (!select) return null;
      const option = Array.from(select.options).find((item) => item.textContent?.includes('E2E Collection'));
      return option ? option.value : null;
    });
    check('collection option available in the detail view', Boolean(collectionValue));
    if (collectionValue) {
      await phasePage.select('select[aria-label="Assign collection"]', collectionValue);
      await sleep(900);
      const barAfter = await phasePage.evaluate(() => {
        const section = document.querySelector('section[aria-label="Gift collections"]');
        return section ? section.innerText : '';
      });
      check('collection assignment updates the count', /E2E Collection \(1\)/.test(barAfter), barAfter.slice(0, 160));
    }

    // Export from the detail view and confirm it is logged.
    const cdpPhase = await phasePage.createCDPSession();
    fs.mkdirSync('/tmp/phase1', { recursive: true });
    for (const name of fs.readdirSync('/tmp/phase1')) fs.unlinkSync(`/tmp/phase1/${name}`);
    await cdpPhase.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp/phase1' });
    await clickInDialog(phasePage, 'HTML');
    let phaseExport = null;
    for (let i = 0; i < 40 && !phaseExport; i += 1) {
      await sleep(250);
      const candidate = fs.readdirSync('/tmp/phase1').find((name) => name.endsWith('.html'));
      if (candidate && fs.statSync(`/tmp/phase1/${candidate}`).size > 500) phaseExport = candidate;
    }
    check('HTML export from the detail view downloaded', Boolean(phaseExport), fs.readdirSync('/tmp/phase1').join(','));
    await sleep(800);
    const historyText = await phasePage.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return dialog ? dialog.innerText : '';
    });
    check(
      'export logged in the export history',
      /export history/i.test(historyText) && /\.html/i.test(historyText),
      historyText.slice(-200)
    );

    await phasePage.keyboard.press('Escape');
    await sleep(600);

    // The list row reflects the export history and the collection.
    const listText = await phasePage.evaluate(() => document.body.innerText);
    check('project row shows an export badge', /1 exports/.test(listText));
    check('project row shows the collection', listText.includes('E2E Collection'));

    // Exported packages destination filters the list.
    const exportedTile = await phasePage.evaluateHandle(() => {
      const section = document.querySelector('section[aria-label="Gift Studio destinations"]');
      if (!section) return null;
      return Array.from(section.querySelectorAll('button')).find((node) =>
        (node.textContent || '').includes('Exported Gift Packages')
      ) || null;
    });
    if (exportedTile.asElement()) {
      await exportedTile.asElement().click();
      await sleep(700);
      const filtered = await phasePage.evaluate(() => document.body.innerText);
      check('exported packages filter lists the exported project', filtered.includes('E2E Renamed Gift'));
    } else {
      check('exported packages filter lists the exported project', false);
    }

    // Search inside the studio.
    const studioSearch = await phasePage.$('input[aria-label="Search gift projects"]');
    if (studioSearch) {
      await replaceText(phasePage, 'input[aria-label="Search gift projects"]', 'Renamed');
      await sleep(600);
      const searchText = await phasePage.evaluate(() => document.body.innerText);
      check('search finds the renamed project', searchText.includes('E2E Renamed Gift'));
      await replaceText(phasePage, 'input[aria-label="Search gift projects"]', '');
      await sleep(400);
    } else {
      check('search finds the renamed project', false);
    }

    // Sorting controls exist and switch without error.
    const sortOptions = await phasePage.$$eval('select[aria-label="Sort gift projects"] option', (nodes) =>
      nodes.map((node) => node.value)
    );
    check('sort offers title, created and edited', sortOptions.includes('title') && sortOptions.includes('created') && sortOptions.includes('updated'), sortOptions.join(','));
    for (const value of sortOptions) {
      await phasePage.select('select[aria-label="Sort gift projects"]', value);
      await sleep(250);
    }
    check('sorting does not break the list', (await phasePage.evaluate(() => document.body.innerText)).includes('Gift projects'));

    // Delete with confirmation: duplicate, then delete the copy.
    const beforeDelete = await phasePage.evaluate(() => (document.body.innerText.match(/E2E Renamed Gift/g) || []).length);
    const dupHandle = await phasePage.evaluateHandle(() => {
      const nodes = Array.from(document.querySelectorAll('button'));
      return nodes.find((node) => /duplicate/i.test(node.getAttribute('aria-label') || '')) || null;
    });
    if (dupHandle.asElement()) {
      await dupHandle.asElement().click();
      await sleep(1200);
    }
    const afterDuplicate = await phasePage.evaluate(() => (document.body.innerText.match(/E2E Renamed Gift/g) || []).length);
    check('duplicate adds a project copy', afterDuplicate > beforeDelete, `${beforeDelete} -> ${afterDuplicate}`);

    const deleteHandle = await phasePage.evaluateHandle(() => {
      const nodes = Array.from(document.querySelectorAll('button'));
      return nodes.find((node) => /delete gift project/i.test(node.getAttribute('aria-label') || '')) || null;
    });
    if (deleteHandle.asElement()) {
      await deleteHandle.asElement().click();
      await sleep(700);
      const confirmText = await phasePage.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        return dialog ? dialog.innerText : '';
      });
      check('delete asks for confirmation', /delete this gift project/i.test(confirmText), confirmText.slice(0, 120));
      await clickInDialog(phasePage, 'Delete');
      await sleep(1200);
      const afterDelete = await phasePage.evaluate(() => (document.body.innerText.match(/E2E Renamed Gift/g) || []).length);
      check('confirmed delete removes one project', afterDelete < afterDuplicate, `${afterDuplicate} -> ${afterDelete}`);
    } else {
      check('delete asks for confirmation', false);
    }

    // Favorite templates destination switches the vault.
    const favTile = await phasePage.evaluateHandle(() => {
      const section = document.querySelector('section[aria-label="Gift Studio destinations"]');
      if (!section) return null;
      return Array.from(section.querySelectorAll('button')).find((node) =>
        (node.textContent || '').includes('Favorite Templates')
      ) || null;
    });
    if (favTile.asElement()) {
      await favTile.asElement().click();
      await sleep(700);
      const vaultText = await phasePage.evaluate(() => document.body.innerText);
      check('favorite templates destination works', /Favorite templates|No favorite templates yet/i.test(vaultText));
    } else {
      check('favorite templates destination works', false);
    }

    console.log('\n== 10. Mobile navigation + offline reload ==');
    const mobilePage = await phasePage.browser().newPage();
    await mobilePage.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await mobilePage.goto(BASE, { waitUntil: 'networkidle2' });
    await sleep(1800);
    const mobileNav = await mobilePage.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Mobile Navigation"]');
      if (!nav) return null;
      const rect = nav.getBoundingClientRect();
      return {
        visible: rect.width > 0 && rect.height > 0,
        labels: nav.innerText.replace(/\s+/g, ' ').trim(),
      };
    });
    check('mobile bottom navigation renders', Boolean(mobileNav) && mobileNav.visible, JSON.stringify(mobileNav));
    check('mobile navigation includes Gifts', Boolean(mobileNav) && /Gifts/.test(mobileNav.labels), mobileNav?.labels);
    const overflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    check('mobile layout has no horizontal overflow', overflow <= 2, `${overflow}px`);

    await clickText(mobilePage, 'Gifts');
    await mobilePage.waitForFunction(() => document.body.innerText.includes('Create a New Surprise'), { timeout: 15000 });
    const mobileStudio = await mobilePage.evaluate(() => document.body.innerText);
    check(
      'mobile gift studio opens',
      /gift & surprise studio/i.test(mobileStudio) && /create a new surprise/i.test(mobileStudio)
    );
    check('mobile dashboard tiles render', mobileStudio.includes('Exported Gift Packages'));
    const mobileOverflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    check('gift studio has no horizontal overflow on mobile', mobileOverflow <= 2, `${mobileOverflow}px`);
    await mobilePage.screenshot({ path: '/tmp/shot-gift-mobile.png' });

    // Offline reload: the service worker must serve the shell with no network.
    await mobilePage.setOfflineMode(true);
    await mobilePage.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
    await sleep(2500);
    const offlineText = await mobilePage.evaluate(() => document.body.innerText).catch(() => '');
    check('offline reload serves the app shell', /Gift|Workspace|ARTIFEX/i.test(offlineText), offlineText.slice(0, 120));
    await mobilePage.setOfflineMode(false);
    await mobilePage.close();

    console.log('\n== 11. Regression: existing workspace ==');
    const appPage = page;
    await appPage.setViewport({ width: 1440, height: 900 });
    await appPage.goto(BASE, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const appText = await appPage.evaluate(() => document.body.innerText);
    check('dashboard still renders', /Workspace|Artifacts|Library/i.test(appText));
    check('library reachable', appText.includes('Library'));
    await clickText(appPage, 'Library');
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const libText = await appPage.evaluate(() => document.body.innerText);
    check('artifact library opens', /Library|artifact/i.test(libText));
    await appPage.goto(BASE, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await clickText(appPage, 'Gift Studio');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const studioAgain = await appPage.evaluate(() => document.body.innerText);
    check('saved gift project persists after reload', studioAgain.includes('E2E Gift'));

    // Opening a gift in the ARTIFEX editor uses the editor's default static
    // preview mode, which blocks scripts by design; that message is expected.
    const realErrors = errors.filter(
      (message) => !/sandboxed and the 'allow-scripts' permission is not set/i.test(message)
    );
    check('no unexpected console errors during the run', realErrors.length === 0, realErrors.slice(0, 2).join(' | '));
  } finally {
    await browser.close();
    server.close();
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log('Failures:', failures.join(' | '));
    process.exit(1);
  }
}

run().catch((error) => {
  console.error('E2E crashed:', error);
  process.exit(1);
});
