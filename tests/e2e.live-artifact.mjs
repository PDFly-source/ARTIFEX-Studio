import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
const ROOT = path.join(process.cwd(), 'out');
const PORT = 4190;
const BASE = `http://127.0.0.1:${PORT}/ARTIFEX-Studio/`;
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome';
let passed = 0; let failed = 0; const errors = [];
function check(name, ok, detail = '') { if (ok) { passed++; console.log('  PASS  ' + name); } else { failed++; console.log('  FAIL  ' + name + (detail ? ' — ' + detail : '')); } }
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
const payload = { schema: 'artifex-live-artifact', version: 1, title: 'Live Browser QA Artifact', description: 'Portable live artifact smoke test', source: '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>QA App</title></head><body><main id="qa-app">Live artifact content rendered</main></body></html>', splashScreen: { enabled: true, imageDataUrl: 'data:image/png;base64,aGVsbG8=', backgroundColor: '#102030', durationMs: 1000 } };
const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
const server = await serve();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 120000, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
const page = await browser.newPage();
page.on('pageerror', (error) => errors.push(String(error)));
try {
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(BASE + 'live/#v=1&compression=plain&data=' + encoded, { waitUntil: 'networkidle2' });
  await page.waitForSelector('iframe[title="Live Browser QA Artifact"]', { timeout: 15000 });
  const headerTitle = await page.$eval('header', (node) => node.textContent || '');
  const frameData = await page.$eval('iframe', (frame) => ({ srcdoc: frame.srcdoc, sandbox: frame.getAttribute('sandbox') }));
  check('GitHub Pages /live/ route loads', page.url().includes('/ARTIFEX-Studio/live/'));
  check('fragment payload is decoded into viewer title', headerTitle.includes('Live Browser QA Artifact'));
  check('artifact source is rendered in isolated iframe', frameData.srcdoc.includes('Live artifact content rendered') && frameData.sandbox.includes('allow-scripts'));
  check('per-artifact splash is included in live preview', frameData.srcdoc.includes('artifex-launch-splash') && frameData.srcdoc.includes('#102030'));
  await page.click('header button');
  check('source inspection toggle opens', await page.$eval('pre', (node) => node.textContent.includes('Live artifact content rendered')));
  check('live viewer has no uncaught browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally { await browser.close(); server.close(); }
console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
