import puppeteer from 'puppeteer-core';

const BASE = 'https://pdfly-source.github.io/ARTIFEX-Studio/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const logs = [];
page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e}`));

const clickExact = (label) =>
  page.evaluate((needle) => {
    const node = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === needle
    );
    if (!node) return false;
    node.click();
    return true;
  }, label);

await page.goto(BASE, { waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.body.innerText.includes('Dashboard'), { timeout: 30000 });
await clickExact('Create Artifact');
await sleep(1800);
await page.keyboard.press('Escape');
await sleep(500);
await page.evaluate(() => {
  const node = Array.from(document.querySelectorAll('button')).find((b) => /safe static/i.test(b.textContent || ''));
  if (node) node.click();
});
await sleep(700);
await clickExact('Allow Sandboxed Scripts');
await sleep(2500);

const before = await page.evaluate(() => {
  const f = document.querySelector('iframe[data-artifex-preview]');
  const srcdoc = f ? f.getAttribute('srcdoc') || '' : '';
  return {
    len: srcdoc.length,
    hasInspector: srcdoc.includes('artifex-inspector'),
    hasBridge: srcdoc.includes('data-artifex-bridge'),
    sandbox: f ? f.getAttribute('sandbox') : null,
  };
});
console.log('srcdoc:', JSON.stringify(before));

await page.evaluate(() => {
  window.__captured = [];
  window.addEventListener('message', (event) => {
    const d = event.data;
    if (d && typeof d === 'object' && d.channel) {
      window.__captured.push({ channel: d.channel, type: d.type, token: String(d.token).slice(0, 6), level: d.level });
    }
  });
});

const stateBefore = await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Inspect');
  return b ? { disabled: b.disabled, pressed: b.getAttribute('aria-pressed'), title: b.title } : null;
});
console.log('inspect before click:', JSON.stringify(stateBefore));
const enabled = await clickExact('Inspect');
await sleep(600);
console.log('inspect after click:', JSON.stringify(await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Inspect');
  return b ? { disabled: b.disabled, pressed: b.getAttribute('aria-pressed') } : null;
})));
const handle = await page.$('iframe[data-artifex-preview]');
const frame = handle ? await handle.contentFrame() : null;
const clicked = frame
  ? await frame.evaluate(() => {
      const t = document.querySelector('h1') || document.body.firstElementChild;
      if (!t) return null;
      t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return t.tagName;
    })
  : null;
await sleep(1200);
console.log('enabled:', enabled, 'clicked:', clicked);
console.log('captured:', JSON.stringify(await page.evaluate(() => window.__captured || [])));
console.log('dialog:', await page.evaluate(() => Boolean(document.querySelector('[role="dialog"][aria-label="Quick element editor"]'))));
console.log('logs:', logs.slice(0, 6).join(' | '));
await browser.close();
