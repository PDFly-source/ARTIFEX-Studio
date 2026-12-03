/**
 * Editor lifecycle regression: tab switch and close must not cause React/DOM
 * removeChild errors or detach the CodeMirror host unexpectedly.
 *
 * Run against the static production build:
 *   npm run build && npm run test:e2e:editor
 * Set PUPPETEER_EXECUTABLE_PATH when Chrome is not at /usr/bin/google-chrome.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = path.join(process.cwd(), 'out');
const PORT = 4189;
const BASE = `http://127.0.0.1:${PORT}/ARTIFEX-Studio/`;
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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

function serve() {
  return new Promise((resolve) => {
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
    const server = http.createServer((req, res) => {
      const pathname = decodeURIComponent((req.url || '/').split('?')[0]).replace('/ARTIFEX-Studio', '') || '/';
      let file = path.join(ROOT, pathname);
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!fs.existsSync(file)) file = path.join(ROOT, 'index.html');
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

async function clickButton(page, selectorOrLabel) {
  const handle = await page.evaluateHandle((value) => {
    if (value.startsWith('selector:')) return document.querySelector(value.slice(9));
    return Array.from(document.querySelectorAll('button')).find((button) =>
      (button.getAttribute('aria-label') || '') === value ||
      (button.textContent || '').replace(/\s+/g, ' ').trim() === value
    ) || null;
  }, selectorOrLabel);
  const element = handle.asElement();
  if (!element) throw new Error(`Button not found: ${selectorOrLabel}`);
  await element.click();
}

const server = await serve();
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  protocolTimeout: 120000,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
const page = await browser.newPage();
const errors = [];
const failedRequests = [];
const badResponses = [];
page.on('requestfailed', (request) => failedRequests.push({ url: request.url(), error: request.failure()?.errorText || 'unknown' }));
page.on('response', (response) => { if (response.status() >= 400) badResponses.push({ url: response.url(), status: response.status() }); });
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

try {
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  try {
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((button) =>
      (button.getAttribute('aria-label') || '') === 'Create Artifact' ||
      (button.textContent || '').trim() === 'Create project' ||
      (button.textContent || '').replace(/\s+/g, ' ').trim() === 'Create Artifact'
    ), { timeout: 25000 });
  } catch (error) {
    console.error('Initial page diagnostic:', JSON.stringify({
      url: page.url(),
      title: await page.title(),
      body: (await page.$$eval('body', (node) => node.innerText)).slice(0, 2000),
      navs: await page.$$eval('nav', (nodes) => nodes.map((node) => node.getAttribute('aria-label'))),
      errors,
      failedRequests,
      badResponses,
      scripts: await page.$$eval('script[src]', (nodes) => nodes.map((node) => node.src)),
      stylesheets: await page.$$eval('link[rel="stylesheet"]', (nodes) => nodes.map((node) => node.href)),
    }));
    await page.screenshot({ path: '/tmp/artifex-editor-e2e-failure.png', fullPage: true });
    throw error;
  }
  await clickButton(page, 'Create project');
  await page.waitForSelector('.cm-editor', { timeout: 20000 });
  const galleryClose = await page.$('button[aria-label="Close dialog"]');
  if (galleryClose) await galleryClose.click();
  await sleep(500);
  check('Create Artifact mounts CodeMirror editor', Boolean(await page.$('.cm-editor')));

  const tabCount = async () => page.$$eval('.artifex-editor-tabs > .group', (items) => items.length);
  const closeCount = async () => page.$$eval('.artifex-editor-tabs button[aria-label^="Close "]', (items) => items.length);
  await clickButton(page, 'New blank artifact tab');
  await clickButton(page, 'New blank artifact tab');
  await sleep(400);
  check('two additional tabs mount', (await tabCount()) === 4 && (await closeCount()) === 4,
    'tabs: ' + await tabCount() + ', close controls: ' + await closeCount());

  // Switch to the middle tab, then close the first (inactive) tab.
  await page.$$eval('.artifex-editor-tabs > .group', (items) => {
    const middleTabButton = items[1]?.querySelector('button');
    if (!middleTabButton) throw new Error(`Expected middle editor tab button; found ${items.length} tab containers`);
    middleTabButton.click();
  });
  await sleep(250);
  await page.$$eval('.artifex-editor-tabs button[aria-label^="Close "]', (items) => items[0].click());
  await sleep(500);
  check('closing a non-active tab preserves editor host and selected tab',
    Boolean(await page.$('.cm-editor')) && (await tabCount()) === 3 && (await closeCount()) === 3,
    'editor=' + Boolean(await page.$('.cm-editor')) + ', tabs=' + await tabCount() + ', closeButtons=' + await closeCount());

  // Switch to the active last tab and close it; the previous tab must become active.
  await clickButton(page, 'New blank artifact tab');
  await sleep(300);
  await page.$$eval('.artifex-editor-tabs > .group', (items) => {
    const lastTabButton = items[items.length - 1]?.querySelector('button');
    if (!lastTabButton) throw new Error(`Expected last editor tab button; found ${items.length} tab containers`);
    lastTabButton.click();
  });
  await sleep(200);
  await page.$$eval('.artifex-editor-tabs button[aria-label^="Close "]', (items) => items[items.length - 1].click());
  await sleep(600);
  check('closing the active tab selects a remaining editor',
    Boolean(await page.$('.cm-editor')) && (await tabCount()) === 3 && (await closeCount()) === 3);

  const fatal = errors.filter((error) => /removeChild|NotFoundError|Failed to execute/i.test(error));
  check('no React removeChild/DOM detach errors', fatal.length === 0, fatal.slice(0, 3).join(' | '));
  check('no uncaught browser errors during tab lifecycle', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  server.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
