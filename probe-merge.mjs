import puppeteer from 'puppeteer-core';
const BASE = 'http://127.0.0.1:4190/ARTIFEX-Studio/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'] });
const p = await b.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await p.setViewport({ width: 1440, height: 900 });
await p.goto(BASE, { waitUntil: 'networkidle2' });
await p.waitForFunction(() => document.body.innerText.includes('Dashboard'), { timeout: 25000 });
await p.evaluate(() => Array.from(document.querySelectorAll('button')).find((x) => (x.textContent||'').trim() === 'Create Artifact').click());
await sleep(1200);
await p.keyboard.press('Escape');
await sleep(600);
await p.evaluate(() => Array.from(document.querySelectorAll('button')).find((x) => (x.textContent||'').trim() === 'Save Artifact').click());
await sleep(900);
const input = await p.$('[role="dialog"] input');
if (input) { await input.type('Probe Artifact'); }
await p.evaluate(() => {
  const d = Array.from(document.querySelectorAll('[role="dialog"]')).find((x) => (x.textContent||'').includes('Artifact Title'));
  if (d) { const s = Array.from(d.querySelectorAll('button')).find((b) => (b.textContent||'').trim() === 'Create Artifact'); if (s) s.click(); }
});
await sleep(2500);
await p.evaluate(() => { const n = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent||'').trim().startsWith('Artifact Library')); if (n) n.click(); });
await sleep(1500);
await p.evaluate(() => { const c = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent||'').trim() === 'Open'); if (c) c.click(); });
await sleep(1800);
const beforeClick = await p.evaluate(() => Array.from(document.querySelectorAll('button')).map((b) => (b.textContent||'').trim()).filter((t) => t.includes('Smart')).slice(0,3));
await p.evaluate(() => { const n = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent||'').trim() === 'Smart Update'); if (n) n.click(); });
await sleep(1500);
const after = await p.evaluate(() => ({ dialogs: document.querySelectorAll('[role="dialog"]').length, hasTitle: document.body.innerText.includes('Smart Update / Evolve'), bodyTail: document.body.innerText.slice(-160) }));
console.log('smart buttons before click:', JSON.stringify(beforeClick));
console.log('after click:', JSON.stringify(after));
console.log('errors:', JSON.stringify(errors.slice(0, 4)));
await b.close();
