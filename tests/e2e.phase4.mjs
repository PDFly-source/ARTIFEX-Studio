/**
 * Phase 4 browser checks: heartbeat unlock, voucher honesty, creator logo,
 * local license activation and receiver isolation.
 *
 * The gift used here is imported from a project file so the runtime under test
 * is exactly the document the app ships (same renderer, same script).
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = path.join(process.cwd(), 'out');
const PORT = 4177;
// Set GIFT_BASE_URL to run the identical checks against a deployed site.
const LIVE = process.env.GIFT_BASE_URL || '';
const BASE = LIVE || `http://127.0.0.1:${PORT}/ARTIFEX-Studio/`;
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

let passed = 0;
let failed = 0;
function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(ROOT, urlPath.replace('/ARTIFEX-Studio', ''));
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

/** Same public checksum as lib/gift/license.ts, duplicated for the test only. */
function licenseChecksum(edition, nonce) {
  const payload = `artifex-license-v1:${edition}:${nonce}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).toUpperCase().padStart(7, '0').slice(-7);
}

function fixture() {
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const project = {
    id: 'gift_phase4_fixture',
    title: 'Phase 4 Heart Gift',
    templateId: 'proposal',
    themeId: 'romantic-rose',
    customTheme: null,
    recipientName: 'Aria',
    senderName: 'Rohan',
    specialDate: '',
    customTitle: 'A heartbeat for you',
    loveNote: 'Hold the heart and see.',
    secretMessage: 'You are my favourite person.',
    photos: [],
    voiceNote: null,
    envelopes: [],
    songs: [],
    clues: [],
    privacy: { passcodeEnabled: false, oneView: false, oneViewSeconds: null, expiresAt: null },
    voucher: {
      enabled: true,
      title: 'One home-cooked dinner',
      code: 'DINNER-2026',
      note: 'Redeem any weekend this year',
    },
    branding: { watermark: true, creatorName: 'Rohan Studio', logoDataUrl: png, footer: 'Made for Aria' },
    options: { holdToUnlock: true, scratchCard: false, treasureHunt: false },
    tags: [],
    collection: '',
    collectionId: '',
    isFavorite: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastSharedAt: null,
    sharedCount: 0,
    exportHistory: [],
    lastPreviewedAt: null,
    schemaVersion: 2,
  };
  const file = '/tmp/phase4-gift.json';
  fs.writeFileSync(file, JSON.stringify({ format: 'artifex-gift-project', version: 2, project }, null, 2));
  return file;
}

async function clickText(page, text) {
  const handle = await page.evaluateHandle((needle) => {
    const nodes = Array.from(document.querySelectorAll('button, a, [role="button"]'));
    return (
      nodes.find((node) => {
        const label = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (node.offsetParent === null && getComputedStyle(node).position !== 'fixed') return false;
        return label.includes(needle);
      }) || null
    );
  }, text);
  const element = handle.asElement();
  if (!element) throw new Error(`No clickable element matching "${text}"`);
  await element.click();
  return element;
}

async function run() {
  const server = LIVE ? null : await serve();
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    protocolTimeout: 180000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const errors = [];
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  try {
    console.log('\n== 1. Import fixture and open the real preview ==');
    await page.goto(BASE, { waitUntil: 'networkidle2' });
    await page.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 20000 });
    await clickText(page, 'Gift Studio');
    await page.waitForFunction(() => document.body.innerText.includes('Create a New Surprise'), { timeout: 15000 });

    const fileInput = await page.$('input[type="file"][accept*="json"]');
    check('import control present', Boolean(fileInput));
    await fileInput.uploadFile(fixture());
    await page.waitForFunction(() => document.body.innerText.includes('Phase 4 Heart Gift'), { timeout: 15000 });
    check('imported project listed', true);

    const edit = await page.evaluateHandle(() => {
      const nodes = Array.from(document.querySelectorAll('button'));
      return nodes.find((n) => /^edit gift project phase 4 heart gift/i.test(n.getAttribute('aria-label') || '')) || null;
    });
    await edit.asElement().click();
    await page.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 15000 });
    await clickText(page, 'Preview');
    await sleep(2500);

    let frame = page.frames().find((f) => f !== page.mainFrame() && f.url() === 'about:srcdoc');
    check('preview frame renders the gift', Boolean(frame));
    const frameHtml = await frame.content();
    check('heartbeat hold control present', frameHtml.includes('data-hold="3000"'));
    check('voucher rendered in the gift', frameHtml.includes('One home-cooked dinner') && frameHtml.includes('DINNER-2026'));
    check('voucher denies ARTIFEX verification', /does not verify, redeem or guarantee/i.test(frameHtml));
    check('creator logo inlined', frameHtml.includes('class="g-logo"'));
    check('branding watermark present', frameHtml.includes('Made with'));

    console.log('\n== 2. Receiver isolation ==');
    const sandbox = await page.evaluate(() => {
      const node = document.querySelector('iframe');
      return node ? node.getAttribute('sandbox') : null;
    });
    check('iframe sandbox attribute present', Boolean(sandbox), String(sandbox));
    check('sandbox omits allow-same-origin', Boolean(sandbox) && !/allow-same-origin/.test(sandbox), String(sandbox));
    const idb = await frame.evaluate(() => {
      try {
        const request = indexedDB.open('artifex-probe');
        return request ? 'reachable' : 'blocked';
      } catch (error) {
        return 'blocked';
      }
    });
    check('gift content cannot reach IndexedDB', idb === 'blocked', idb);

    console.log('\n== 3. Accessible alternative ==');
    check('skip button exists for keyboard and screen readers', frameHtml.includes('data-hold-skip'));
    const beforeSkip = await frame.evaluate(
      () => document.querySelector('.g-screen[data-active="true"]')?.getAttribute('data-screen') || ''
    );
    await frame.evaluate(() => document.querySelector('[data-hold-skip]').click());
    await sleep(400);
    const afterSkip = await frame.evaluate(
      () => document.querySelector('.g-screen[data-active="true"]')?.getAttribute('data-screen') || ''
    );
    check('skip button moves to the same destination', afterSkip !== beforeSkip, `${beforeSkip} -> ${afterSkip}`);

    console.log('\n== 4. Heartbeat unlock behaviour ==');
    // Remount the preview so the gift starts from its first screen again.
    await clickText(page, 'Theme');
    await sleep(900);
    await clickText(page, 'Romantic Rose');
    await sleep(600);
    await clickText(page, 'Preview');
    await sleep(2200);
    frame = page
      .frames()
      .filter((f) => f !== page.mainFrame() && f.url() === 'about:srcdoc')
      .pop();
    check('preview remounts for a fresh interaction', Boolean(frame));

    const holdState = async () =>
      frame.evaluate(() => {
        const el = document.querySelector('[data-hold]');
        return {
          holding: el.getAttribute('data-holding'),
          progress: el.getAttribute('data-progress'),
          active: document.querySelector('.g-screen[data-active="true"]')?.getAttribute('data-screen') || '',
        };
      });
    const press = (type) =>
      frame.evaluate((eventType) => {
        const el = document.querySelector('[data-hold]');
        el.dispatchEvent(new PointerEvent(eventType, { bubbles: true, cancelable: true, pointerType: 'touch' }));
      }, type);

    const beforeHold = await holdState();
    await press('pointerdown');
    await sleep(900);
    const during = await holdState();
    check('holding state is exposed while pressed', during.holding === 'true', JSON.stringify(during));
    await press('pointerup');
    await sleep(300);
    const afterEarly = await holdState();
    check(
      'releasing early cancels the unlock',
      afterEarly.holding !== 'true' && afterEarly.progress === '0' && afterEarly.active === beforeHold.active,
      JSON.stringify(afterEarly)
    );

    await press('pointerdown');
    await sleep(3400);
    await press('pointerup');
    await sleep(500);
    const afterHold = await holdState();
    check('three-second hold unlocks the next screen', afterHold.active !== beforeHold.active, JSON.stringify(afterHold));

    console.log('\n== 5. Local license activation ==');
    await clickText(page, 'Settings');
    await page.waitForFunction(() => document.body.innerText.includes('License (local)'), { timeout: 15000 });
    const code = `ARTIFEX-CREATOR-ABCD1234-${licenseChecksum('creator', 'ABCD1234')}`;
    const licenseInput = await page.$('input[aria-label="License code"]');
    check('license input present', Boolean(licenseInput));
    await licenseInput.type('ARTIFEX-CREATOR-BADCODE1-ZZZZZZZ');
    await clickText(page, 'Activate');
    await sleep(600);
    let settingsText = await page.evaluate(() => document.body.innerText);
    check('invalid code is refused', !/Creator Edition/.test(settingsText));

    await licenseInput.click({ clickCount: 3 });
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await licenseInput.type(code);
    await clickText(page, 'Activate');
    await sleep(800);
    settingsText = await page.evaluate(() => document.body.innerText);
    check('valid code activates the edition', /Creator Edition/.test(settingsText));
    check('license copy denies payment proof', /never proof of purchase/i.test(settingsText));

    check('no unexpected console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
    if (server) server.close();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((error) => {
  console.error('Phase 4 e2e crashed:', error);
  process.exit(1);
});
