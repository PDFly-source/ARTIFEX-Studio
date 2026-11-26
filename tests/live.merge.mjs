/**
 * Live production check for the Smart Update / Evolve engine.
 * Creates a real artifact, merges a real snippet through the UI and confirms
 * the merged source is what the app now stores.
 */
import puppeteer from 'puppeteer-core';

const BASE = process.env.MERGE_BASE || 'https://pdfly-source.github.io/ARTIFEX-Studio/';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 950 });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

const clickText = (label) =>
  page.evaluate((needle) => {
    const node = Array.from(document.querySelectorAll('button')).find(
      (button) => (button.textContent || '').trim() === needle
    );
    if (!node) return false;
    node.click();
    return true;
  }, label);

try {
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.body.innerText.includes('Dashboard'), { timeout: 30000 });

  console.log('\n== 1. Create a real artifact ==');
  await clickText('Create Artifact');
  await sleep(1500);
  await page.keyboard.press('Escape');
  await sleep(600);
  await clickText('Save Artifact');
  await sleep(900);
  const dialog = await page.evaluateHandle(() => {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
    return dialogs.find((node) => (node.textContent || '').includes('Artifact Title')) || null;
  });
  const dialogEl = dialog.asElement();
  check('save dialog opened', Boolean(dialogEl));
  if (dialogEl) {
    const input = await dialogEl.$('input');
    await input.type('Merge Target Artifact');
    await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      const target = dialogs.find((node) => (node.textContent || '').includes('Artifact Title'));
      const submit = Array.from(target.querySelectorAll('button')).find(
        (button) => (button.textContent || '').trim() === 'Create Artifact'
      );
      if (submit) submit.click();
    });
  }
  await sleep(3000);
  check('artifact saved', await page.evaluate(() => !document.querySelector('[role="dialog"]')));

  console.log('\n== 2. Open Smart Update ==');
  // The sidebar label carries a count badge, so match on the prefix.
  await page.evaluate(() => {
    const node = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').trim().startsWith('Artifact Library')
    );
    if (node) node.click();
  });
  await sleep(1600);
  await sleep(2000);
  const opened = await page.evaluate(async () => {
    const open = indexedDB.open('ArtifexStudioDB');
    const db = await new Promise((resolve) => { open.onsuccess = () => resolve(open.result); });
    const rows = await new Promise((resolve) => {
      const tx = db.transaction('artifacts', 'readonly');
      const request = tx.objectStore('artifacts').getAll();
      request.onsuccess = () => resolve(request.result);
    });
    const title = rows[0] ? rows[0].title : '';
    window.__mergeTitle = title;
    const card =
      document.querySelector(`button[aria-label="Open details for ${title}"]`) ||
      Array.from(document.querySelectorAll('button')).find(
        (node) => (node.textContent || '').trim() === 'Open'
      );
    if (!card) return false;
    card.click();
    return true;
  });
  check('artifact detail opened', opened);
  await sleep(1800);
  const probe = await page.evaluate(async () => {
    const open = indexedDB.open('ArtifexStudioDB');
    const db = await new Promise((resolve) => { open.onsuccess = () => resolve(open.result); });
    const rows = await new Promise((resolve) => {
      const tx = db.transaction('artifacts', 'readonly');
      const request = tx.objectStore('artifacts').getAll();
      request.onsuccess = () => resolve(request.result);
    });
    return {
      artifactCount: rows.length,
      titles: rows.map((row) => row.title),
      buttons: Array.from(document.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).filter(Boolean).slice(0, 40),
    };
  });
  console.log('probe:', JSON.stringify(probe).slice(0, 600));
  // Synthetic mouse clicks at the trigger position can land on the freshly
  // opened overlay and dismiss it, so the trigger uses a JS click.
  check(
    'smart update entry present',
    await page.evaluate(() => {
      const node = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'Smart Update'
      );
      if (!node) return false;
      node.click();
      return true;
    })
  );
  await sleep(1200);
  check(
    'merge dialog opened',
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('[role="dialog"]')).some((node) =>
        (node.textContent || '').includes('Smart Update / Evolve')
      )
    )
  );

  console.log('\n== 3. Plan a merge ==');
  const snippet = '<section class="artx-promo"><p>Live merge check</p></section>';
  const textarea = await page.$('[role="dialog"] textarea');
  check('snippet field present', Boolean(textarea));
  if (textarea) await textarea.type(snippet);
  await sleep(900);
  const planText = await page.evaluate(() => {
    const dialogNode = Array.from(document.querySelectorAll('[role="dialog"]')).find((node) =>
      (node.textContent || '').includes('Smart Update / Evolve')
    );
    return dialogNode ? dialogNode.innerText : '';
  });
  check('plan summary rendered', /Added lines/i.test(planText));
  check('diff rendered', planText.includes('+ ') || planText.includes('artx-promo'));

  check(
    'partial acceptance controls present',
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('input[type="checkbox"]')).length > 0 &&
      /Include in this merge/i.test(document.body.innerText)
    )
  );

  console.log('\n== 4. Accept and verify persistence ==');
  check('accept action available', await clickText('Accept merge'));
  await sleep(3500);
  const afterText = await page.evaluate(() => document.body.innerText);
  check('merge confirmed by the app', /Merged into/i.test(afterText));
  const stored = await page.evaluate(async () => {
    const open = indexedDB.open('ArtifexStudioDB');
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction('artifacts', 'readonly');
      const request = tx.objectStore('artifacts').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    // The dialog prefills the title, so the stored title is not a fixed string.
    const artifact = rows.sort((a, b) => b.updatedAt - a.updatedAt)[0];
    return artifact
      ? { title: artifact.title, hasSnippet: artifact.source.includes('Live merge check'), length: artifact.source.length }
      : null;
  });
  check('merged source persisted', Boolean(stored && stored.hasSnippet), JSON.stringify(stored));

  console.log('\n== 5. Cancellation leaves the artifact alone ==');
  await clickText('Smart Update');
  await sleep(1000);
  const cancelTextarea = await page.$('[role="dialog"] textarea');
  if (cancelTextarea) await cancelTextarea.type('<section class="ghost">ghost</section>');
  await sleep(600);
  await clickText('Cancel');
  await sleep(1200);
  const afterCancel = await page.evaluate(async () => {
    const open = indexedDB.open('ArtifexStudioDB');
    const db = await new Promise((resolve) => {
      open.onsuccess = () => resolve(open.result);
    });
    const rows = await new Promise((resolve) => {
      const tx = db.transaction('artifacts', 'readonly');
      const request = tx.objectStore('artifacts').getAll();
      request.onsuccess = () => resolve(request.result);
    });
    const artifact = rows.sort((a, b) => b.updatedAt - a.updatedAt)[0];
    return artifact ? artifact.source.includes('ghost') : true;
  });
  check('cancel did not modify the artifact', !afterCancel);
  check('no page errors during the run', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (error) {
  console.log(`Live merge check crashed: ${error}`);
  failures.push('crash');
} finally {
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) console.log(`Failures: ${failures.join(', ')}`);
  await browser.close();
  process.exit(failures.length ? 1 : 0);
}
