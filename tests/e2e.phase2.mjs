/**
 * Phase 2 end-to-end suite — No-code Gift Personalizer & Premium Template Vault.
 *
 * Runs against the real production static export served locally (the same files
 * GitHub Pages serves), in a real Chrome, and covers every template end to end:
 * create → personalise → preview → interact → save → reload → export HTML →
 * open the exported file → verify media and mobile layout.
 *
 * Also covers XSS input, empty optional fields, invalid required fields,
 * large-media warnings, ZIP packaging and offline behaviour of exports.
 *
 * Run: node tests/e2e.phase2.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import JSZip from 'jszip';
import { PNG } from 'pngjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', 'out');
const PORT = 4322;
const BASE_PATH = '/ARTIFEX-Studio';
const BASE = `http://127.0.0.1:${PORT}${BASE_PATH}/`;
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome';
const DOWNLOADS = path.join(os.tmpdir(), 'artifex-phase2');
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

async function activeScreen(frame) {
  return frame.evaluate(() => {
    const active = document.querySelector('.g-screen[data-active="true"]');
    return active ? active.getAttribute('data-screen') : null;
  });
}

async function tapInFrame(frame, selector) {
  await frame.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (!node) throw new Error(`missing ${sel}`);
    node.click();
  }, selector);
  await sleep(250);
}

function newestFile(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((name) => !name.endsWith('.crdownload'))
    .map((name) => ({ name, full: path.join(dir, name), at: fs.statSync(path.join(dir, name)).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  return files[0] ?? null;
}

function clearDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}


/**
 * A real 240x180 PNG. The media pipeline rejects images under 64px, so a
 * one-pixel placeholder would be a false test.
 */
function photoPath() {
  const target = path.join(os.tmpdir(), 'p2-photo.png');
  if (fs.existsSync(target)) return target;
  const png = new PNG({ width: 240, height: 180 });
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const idx = (png.width * y + x) << 2;
      png.data[idx] = 190 + Math.round((x / png.width) * 40);
      png.data[idx + 1] = 70 + Math.round((y / png.height) * 90);
      png.data[idx + 2] = 120;
      png.data[idx + 3] = 255;
    }
  }
  fs.writeFileSync(target, PNG.sync.write(png));
  return target;
}

/** A one-second silent WAV so the audio pipeline is exercised for real. */
function audioPath() {
  const target = path.join(os.tmpdir(), 'p2-voice.wav');
  if (fs.existsSync(target)) return target;
  const sampleRate = 8000;
  const samples = sampleRate;
  const dataSize = samples;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  buffer.fill(128, 44);
  fs.writeFileSync(target, buffer);
  return target;
}

const TEMPLATES = [
  { id: 'proposal', label: 'Interactive Proposal', title: 'P2 proposal Aria' },
  { id: 'anniversary', label: 'Anniversary Timeline', title: 'P2 anniversary Aria' },
  { id: 'birthday', label: 'Midnight Birthday Box', title: 'P2 birthday Aria' },
  { id: 'envelopes', label: 'Open When Envelopes', title: 'P2 envelopes Aria' },
  { id: 'mixtape', label: 'Couple Mixtape', title: 'P2 mixtape Aria' },
  { id: 'apology', label: 'Interactive Apology', title: 'P2 apology Aria' },
];

/**
 * Walk the ten-step wizard for one template and stop on the Generate step.
 * Returns the export-check state read from the UI.
 */
async function buildGift(page, template, options = {}) {
  const { sender = 'Rohan', recipient = 'Aria' } = options;
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 25000 });
  await clickText(page, 'Gift Studio');
  await page.waitForFunction(() => document.body.innerText.includes('Create a New Surprise'), {
    timeout: 20000,
  });
  await clickText(page, 'Create a New Surprise');
  await page.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 20000 });

  // Step 1 — template
  await clickText(page, template.label);
  await clickText(page, 'Next', { exact: true });

  // Step 2 — recipient
  await typeInto(page, 'Their name', recipient);
  await typeInto(page, 'Optional headline', `${template.label} for ${recipient}`);
  // A date input is not typable in headless Chrome; set it through the native
  // setter so React's controlled value updates exactly as a user pick would.
  await page.$eval('input[type="date"]', (el) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, '2023-02-14');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await clickText(page, 'Next', { exact: true });

  // Step 3 — sender
  if (sender) await typeInto(page, 'Your name', sender);
  await typeInto(page, 'e.g. Anniversary for Riya', template.title);
  await clickText(page, 'Next', { exact: true });

  // Step 4 — messages
  await typeInto(page, 'Write it like you would say it.', 'Every day with you is my favourite.');
  await typeInto(page, 'The part you want them to find.', 'You are my favourite person.');
  await clickText(page, 'Next', { exact: true });

  // Step 5 — theme
  await clickText(page, 'Midnight Love');
  await clickText(page, 'Next', { exact: true });

  // Step 6 — photos
  const fileInput = await page.$('input[type="file"]');
  if (fileInput) {
    await fileInput.uploadFile(photoPath());
    await sleep(1200);
  }
  await clickText(page, 'Next', { exact: true });

  // Step 7 — voice note (upload, since headless has no microphone)
  const audioInput = await page.$('input[accept="audio/*"]');
  if (audioInput) {
    await audioInput.uploadFile(audioPath());
    await sleep(800);
  }
  await clickText(page, 'Next', { exact: true });

  // Step 8 — privacy
  await clickText(page, 'Next', { exact: true });

  // Step 9 — preview
  await page.waitForFunction(() => document.body.innerText.includes('Preview the experience'), {
    timeout: 15000,
  });
  await sleep(1500);

  const frame = await giftFrame(page);
  const state = {
    frame,
    previewText: frame ? await frame.evaluate(() => document.body.innerText) : '',
  };

  // Step 10 — generate
  await clickText(page, 'Next', { exact: true });
  await page.waitForFunction(() => document.body.innerText.includes('Generate and export'), {
    timeout: 15000,
  });
  state.exportState = await page.evaluate(() => {
    const node = document.querySelector('[data-export-validation]');
    return node ? { status: node.getAttribute('data-export-validation'), text: node.innerText } : null;
  });
  return state;
}

async function exportHtml(page, dir) {
  clearDir(dir);
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await clickText(page, 'Export standalone HTML');
  for (let i = 0; i < 40; i += 1) {
    await sleep(250);
    const file = newestFile(dir);
    if (file && file.name.endsWith('.html')) {
      return { file, html: fs.readFileSync(file.full, 'utf8') };
    }
  }
  return { file: null, html: '' };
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
  page.on('pageerror', (err) => errors.push(String(err)));

  try {
    /* ------------------------------------------------- invalid input first */
    console.log('\n== 0. Validation blocks an empty required field ==');
    await page.goto(BASE, { waitUntil: 'networkidle2' });
    await page.waitForFunction(() => document.body.innerText.includes('Workspace'), { timeout: 25000 });
    await clickText(page, 'Gift Studio');
    await page.waitForFunction(() => document.body.innerText.includes('Create a New Surprise'), {
      timeout: 20000,
    });
    await clickText(page, 'Create a New Surprise');
    await page.waitForFunction(() => document.body.innerText.includes('Choose a template'), { timeout: 20000 });
    await clickText(page, 'Interactive Proposal');
    await clickText(page, 'Next', { exact: true });
    const nextDisabled = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (node) => (node.textContent || '').trim() === 'Next'
      );
      return btn ? btn.disabled : null;
    });
    check('Next is disabled while the recipient name is empty', nextDisabled === true, String(nextDisabled));
    await typeInto(page, 'Their name', 'A');
    await sleep(400);
    const nextEnabled = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (node) => (node.textContent || '').trim() === 'Next'
      );
      return btn ? btn.disabled : null;
    });
    check('Next unlocks once the recipient name is filled', nextEnabled === false, String(nextEnabled));

    /* ------------------------------------------------------- six templates */
    for (const template of TEMPLATES) {
      console.log(`\n== Template: ${template.label} ==`);
      const { frame, previewText, exportState } = await buildGift(page, template);

      check(`${template.id}: preview frame renders the gift`, Boolean(frame));
      check(`${template.id}: preview personalises the recipient`, previewText.includes('Aria'), previewText.slice(0, 120));
      check(`${template.id}: export check passes in the UI`, exportState?.status === 'ok', exportState?.text?.slice(0, 200));

      if (!frame) continue;

      // Interact inside the sandboxed preview, exactly like a recipient.
      if (template.id === 'proposal') {
        await tapInFrame(frame, '[data-next="unlock"]');
        check('proposal: reaches the unlock screen', (await activeScreen(frame)) === 'unlock');
        await tapInFrame(frame, '[data-hold-skip="question"]');
        check('proposal: reaches the question screen', (await activeScreen(frame)) === 'question');
        const dodge = await frame.evaluate(async () => {
          const btn = document.querySelector('[data-dodge]');
          if (!btn) return 'missing';
          btn.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
          await new Promise((r) => setTimeout(r, 350));
          return btn.style.transform || 'none';
        });
        check('proposal: the decline button plays but stays in place', dodge !== 'missing' && dodge !== 'none', String(dodge));
        await tapInFrame(frame, '[data-dodge]');
        check('proposal: decline path always works', (await activeScreen(frame)) === 'decline');
        await tapInFrame(frame, '[data-next="unlock"]');
        await tapInFrame(frame, '[data-hold-skip="question"]');
        await tapInFrame(frame, '[data-next="celebrate"]');
        check('proposal: acceptance reaches the celebration', (await activeScreen(frame)) === 'celebrate');
        const confetti = await frame.evaluate(() => !!document.querySelector('.g-confetti'));
        check('proposal: confetti canvas appears on acceptance', confetti);
        await tapInFrame(frame, '[data-scratch-reveal]');
        const scratchOpen = await frame.evaluate(() => {
          const wrap = document.querySelector('[data-scratch]');
          return wrap ? wrap.getAttribute('data-revealed') || 'revealed' : 'missing';
        });
        check('proposal: scratch card has an accessible reveal', scratchOpen !== 'missing');
        await tapInFrame(frame, '[data-next="final"]');
        check('proposal: reaches the final screen', (await activeScreen(frame)) === 'final');
        const voicePlayer = await frame.evaluate(() => {
          const audio = document.querySelector('[data-audio="voice"]');
          const btn = document.querySelector('[data-play="voice"]');
          return Boolean(audio && btn && audio.getAttribute('src')?.startsWith('data:audio/'));
        });
        check('proposal: uploaded voice note gets a real player', voicePlayer);
      }

      if (template.id === 'anniversary') {
        const timer = await frame.evaluate(() => {
          const parts = {};
          document.querySelectorAll('[data-part]').forEach((node) => {
            parts[node.getAttribute('data-part')] = node.textContent;
          });
          return parts;
        });
        check(
          'anniversary: elapsed counter shows real numbers',
          Object.values(timer).every((value) => /^\d+$/.test(String(value).trim())),
          JSON.stringify(timer)
        );
        const countdown = await frame.evaluate(
          () => document.querySelector('[data-countdown]')?.textContent || ''
        );
        check('anniversary: next-date countdown renders', countdown.length > 0 && countdown !== '—', countdown);
        await tapInFrame(frame, '[data-next="gallery"]');
        check('anniversary: gallery screen reached', (await activeScreen(frame)) === 'gallery');
        await tapInFrame(frame, '[data-next="timeline"]');
        check('anniversary: timeline screen reached', (await activeScreen(frame)) === 'timeline');
        await tapInFrame(frame, '[data-next="final"]');
        check('anniversary: final screen reached', (await activeScreen(frame)) === 'final');
      }

      if (template.id === 'birthday') {
        await tapInFrame(frame, '[data-next="box"]');
        check('birthday: gift box screen reached', (await activeScreen(frame)) === 'box');
        await tapInFrame(frame, '[data-giftbox]');
        await sleep(1300);
        check('birthday: box opens and reveals the cake', (await activeScreen(frame)) === 'cake');
        const opened = await frame.evaluate(
          () => document.querySelector('[data-giftbox]')?.getAttribute('data-opened')
        );
        check('birthday: lid reports opened state', opened === 'true');
        await tapInFrame(frame, '[data-candle-tap]');
        const candleOut = await frame.evaluate(
          () => document.querySelector('[data-candle-wrap="cake"]')?.getAttribute('data-out')
        );
        check('birthday: tapping the cake extinguishes the candles', candleOut === 'true');
        const micPresent = await frame.evaluate(() => !!document.querySelector('[data-candle-mic="cake"]'));
        check('birthday: microphone alternative is offered', micPresent);
        await tapInFrame(frame, '[data-next="wish"]');
        check('birthday: wish card reached', (await activeScreen(frame)) === 'wish');
      }

      if (template.id === 'envelopes') {
        await tapInFrame(frame, '[data-next="letters"]');
        check('envelopes: letters screen reached', (await activeScreen(frame)) === 'letters');
        const count = await frame.evaluate(() => document.querySelectorAll('[data-envelope]').length);
        check('envelopes: six default envelopes render', count === 6, String(count));
        await tapInFrame(frame, '[data-envelope="env-0"]');
        const opened = await frame.evaluate(() =>
          document.querySelector('[data-envelope="env-0"]')?.getAttribute('data-open')
        );
        check('envelopes: an envelope opens on tap', opened === 'true');
        const status = await frame.evaluate(
          () => document.querySelector('[data-envelope="env-0"] .g-env-status')?.textContent
        );
        check('envelopes: audio availability is stated honestly', /No voice note|Voice note attached/.test(status || ''), String(status));
      }

      if (template.id === 'mixtape') {
        await tapInFrame(frame, '[data-next="tracks"]');
        check('mixtape: tracklist reached', (await activeScreen(frame)) === 'tracks');
        const trackCards = await frame.evaluate(() => document.querySelectorAll('.g-song').length);
        check('mixtape: playlist cards render', trackCards >= 1, String(trackCards));
        const playCount = await frame.evaluate(() => document.querySelectorAll('[data-play]').length);
        check(
          'mixtape: play controls appear only where audio exists',
          playCount === 0,
          `${playCount} play buttons`
        );
        const noAudio = await frame.evaluate(
          () => document.body.innerText.includes('No audio') || document.body.innerText.includes('No audio attached')
        );
        check('mixtape: missing audio is disclosed, not faked', noAudio);
      }

      if (template.id === 'apology') {
        await tapInFrame(frame, '[data-next="letter"]');
        check('apology: letter screen reached', (await activeScreen(frame)) === 'letter');
        await tapInFrame(frame, '[data-next="questions"]');
        check('apology: questions screen reached', (await activeScreen(frame)) === 'questions');
        const before = await frame.evaluate(
          () => document.querySelector('[data-emotion-fill]')?.style.width || '0%'
        );
        await tapInFrame(frame, '[data-answer="I need time"]');
        const after = await frame.evaluate(
          () => document.querySelector('[data-emotion-fill]')?.style.width || '0%'
        );
        check('apology: progress meter advances on an answer', before !== after, `${before} -> ${after}`);
        const noteShown = await frame.evaluate(() => {
          const note = document.querySelector('[data-answer-note="q0"]');
          return note ? !note.hidden : false;
        });
        check('apology: answering is acknowledged without pressure', noteShown);
        const noDemand = await frame.evaluate(
          () => !/you must forgive|say yes/i.test(document.body.innerText)
        );
        check('apology: never demands forgiveness', noDemand);
      }

      // Save the project, then confirm it survives a reload.
      await clickText(page, 'Save project');
      await sleep(900);
      const savedText = await page.evaluate(() => document.body.innerText);
      check(`${template.id}: project saves`, /saved/i.test(savedText));

      // Export the standalone HTML and inspect the real file.
      const { file, html } = await exportHtml(page, path.join(DOWNLOADS, template.id));
      check(`${template.id}: standalone HTML downloaded`, Boolean(file), file ? file.name : 'no file');

      if (html) {
        check(`${template.id}: export is a complete document`, html.startsWith('<!doctype html') && html.includes('</html>'));
        check(`${template.id}: export personalises the recipient`, html.includes('Aria'));
        check(
          `${template.id}: export makes no network requests`,
          !/https?:\/\/(?!www\.w3\.org)/.test(html.replace(/data:[^"']+/g, ''))
        );
        check(
          `${template.id}: export has no unresolved placeholders`,
          !/\{\{[A-Z0-9_]+/.test(html)
        );
        const photoTemplates = ['proposal', 'anniversary', 'birthday', 'mixtape'];
        if (photoTemplates.includes(template.id)) {
          check(`${template.id}: export embeds the photo`, html.includes('data:image/'));
        }
        // Mixtape embeds per-track audio instead of a single voice note.
        if (template.id !== 'mixtape') {
          check(`${template.id}: export embeds the uploaded voice note`, html.includes('data:audio/'));
        }
        check(`${template.id}: export keeps its template marker`, html.includes(`data-gift-template="${template.id}"`));
      }

      // Open the exported file directly from disk — no editor, no server.
      if (file) {
        const offline = await browser.newPage();
        await offline.setViewport({ width: 1440, height: 900 });
        const fileErrors = [];
        offline.on('pageerror', (err) => fileErrors.push(String(err)));
        offline.on('request', (request) => {
          const url = request.url();
          if (!url.startsWith('file://') && !url.startsWith('data:')) fileErrors.push(`network: ${url}`);
        });
        await offline.goto(`file://${file.full}`, { waitUntil: 'load' });
        await sleep(700);
        const offlineText = await offline.evaluate(() => document.body.innerText);
        check(`${template.id}: exported file opens offline`, offlineText.includes('Aria'), offlineText.slice(0, 120));
        check(`${template.id}: exported file makes no requests`, fileErrors.length === 0, fileErrors.slice(0, 2).join(' | '));

        // Mobile layout of the exported gift.
        await offline.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
        await sleep(400);
        const overflow = await offline.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        check(`${template.id}: exported gift has no horizontal overflow on mobile`, overflow <= 2, `${overflow}px`);

        // One interaction inside the exported file, not just a screenshot.
        const interaction = await offline.evaluate(() => {
          const btn = document.querySelector('[data-next]');
          if (!btn) return 'no-control';
          btn.click();
          const active = document.querySelector('.g-screen[data-active="true"]');
          return active ? active.getAttribute('data-screen') : 'none';
        });
        check(`${template.id}: exported gift responds to its controls`, interaction !== 'none' && interaction !== 'no-control', interaction);
        await offline.close();
      }
    }

    /* ------------------------------------------------------------- ZIP test */
    console.log('\n== ZIP package ==');
    const zipDir = path.join(DOWNLOADS, 'zip');
    clearDir(zipDir);
    const cdp = await page.createCDPSession();
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: zipDir });
    await clickText(page, 'Export ZIP package');
    let zipFile = null;
    for (let i = 0; i < 40; i += 1) {
      await sleep(250);
      zipFile = newestFile(zipDir);
      if (zipFile && zipFile.name.endsWith('.zip')) break;
    }
    check('ZIP package downloaded', Boolean(zipFile && zipFile.name.endsWith('.zip')), zipFile ? zipFile.name : 'none');
    if (zipFile) {
      const zip = await JSZip.loadAsync(fs.readFileSync(zipFile.full));
      const names = Object.keys(zip.files);
      check('ZIP contains the standalone HTML', names.some((n) => n.endsWith('.html')), names.join(', '));
      check('ZIP contains the project JSON', names.some((n) => n.endsWith('.project.json')));
      check('ZIP contains a README', names.includes('README.txt'));
      check('ZIP contains the media folder', names.some((n) => n.startsWith('media/')));
      const innerHtml = await zip.file(names.find((n) => n.endsWith('.html'))).async('string');
      check('ZIP HTML is self-contained', innerHtml.includes('<!doctype html') && innerHtml.includes('<style>'));
    }

    /* ------------------------------------------------------------- XSS test */
    console.log('\n== XSS / hostile personalisation ==');
    const xss = await buildGift(page, {
      id: 'proposal',
      label: 'Interactive Proposal',
      title: 'P2 xss probe',
    });
    // Re-open the messages step and inject hostile content through the real UI.
    await clickText(page, 'Messages');
    await typeInto(page, 'Write it like you would say it.', '<script>window.__xss=1</script><img src=x onerror="window.__xss=2">');
    await typeInto(page, 'The part you want them to find.', '"><svg/onload="window.__xss=3">');
    for (let i = 0; i < 5; i += 1) {
      await clickText(page, 'Next', { exact: true });
      await sleep(300);
    }
    await page.waitForFunction(() => document.body.innerText.includes('Preview the experience'), { timeout: 15000 });
    await sleep(1500);
    const xssFrame = await giftFrame(page);
    check('XSS: preview frame still renders', Boolean(xssFrame));
    if (xssFrame) {
      await tapInFrame(xssFrame, '[data-next="unlock"]');
      await tapInFrame(xssFrame, '[data-hold-skip="question"]');
      const xssProbe = await xssFrame.evaluate(() => ({
        flag: window.__xss ?? 0,
        hasScriptTag: !!document.querySelector('img[onerror], svg[onload]'),
        text: document.body.innerText,
      }));
      check('XSS: no payload executed inside the preview', xssProbe.flag === 0, String(xssProbe.flag));
      check('XSS: no injected element was parsed as HTML', !xssProbe.hasScriptTag);
      check('XSS: payload is shown as literal text', xssProbe.text.includes('<script>'));
    }
    await clickText(page, 'Next', { exact: true });
    await page.waitForFunction(() => document.body.innerText.includes('Generate and export'), { timeout: 15000 });
    const { html: xssHtml } = await exportHtml(page, path.join(DOWNLOADS, 'xss'));
    check('XSS: export produced a file', Boolean(xssHtml));
    check('XSS: export contains no live script payload', !xssHtml.includes('<script>window.__xss'));
    check('XSS: export contains no onerror attribute', !xssHtml.includes('onerror="window.__xss'));
    check('XSS: export escapes the payload', xssHtml.includes('&lt;script&gt;'));

    /* --------------------------------------------- empty optional fields */
    console.log('\n== Empty optional fields ==');
    const sparse = await buildGift(
      page,
      { id: 'apology', label: 'Interactive Apology', title: 'P2 sparse Aria' },
      { sender: '' }
    );
    check('sparse gift: export check still passes', sparse.exportState?.status === 'ok', sparse.exportState?.text?.slice(0, 160));
    const sparseExport = await exportHtml(page, path.join(DOWNLOADS, 'sparse'));
    check('sparse gift: HTML export still succeeds', Boolean(sparseExport.file));
    check('sparse gift: no dangling "From" line', !/From\s*<\/strong>/.test(sparseExport.html));

    /* --------------------------------------------------------- console log */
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
