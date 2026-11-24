/**
 * Phase 4 unit checks: heartbeat unlock markup, voucher honesty, branding in
 * exports and the local license architecture.
 *
 * These run in Node with no browser. Rendering checks read the real document
 * that the receiver and the standalone export use.
 */

import { renderGiftDocument } from '@/lib/gift/render';
import { createEmptyGiftProject } from '@/lib/gift/giftService';
import {
  LICENSE_DISCLOSURE,
  buildLicenseCode,
  clearLicense,
  loadLicense,
  licenseChecksum,
  normaliseLicenseCode,
  saveLicense,
  verifyLicenseCode,
} from '@/lib/gift/license';
import type { GiftProject } from '@/types/gift';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function project(overrides: Partial<GiftProject> = {}): GiftProject {
  return { ...createEmptyGiftProject('proposal'), recipientName: 'Aria', senderName: 'Rohan', ...overrides };
}

// --- Storage stub so license helpers work outside a browser ---------------
const store = new Map<string, string>();
const storageStub = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
  clear: () => store.clear(),
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  get length() {
    return store.size;
  },
} as Storage;
(globalThis as unknown as { window: { localStorage: Storage } }).window = { localStorage: storageStub };

console.log('\n== A. Heartbeat hold-to-unlock markup ==');
{
  const html = renderGiftDocument(project({ options: { holdToUnlock: true, scratchCard: false, treasureHunt: false } }), {
    standalone: true,
  });
  check('hold control is rendered', html.includes('data-hold="3000"'));
  check('progress ring is rendered', html.includes('g-hold-ring'));
  check('heart glyph is rendered', html.includes('g-hold-heart'));
  check('keyboard alternative exists', html.includes('data-hold-skip'));
  check('vibration is feature-detected', html.includes('navigator.vibrate'));
  check('reduced motion is respected', html.includes('prefers-reduced-motion'));
  check('scroll is blocked only while holding', html.includes('data-holding') && html.includes('blockScroll'));
  check('no biometric APIs are referenced', !/fingerprint|webauthn|credentials\.get/i.test(html));
}

console.log('\n== B. Voucher honesty ==');
{
  const disabled = renderGiftDocument(project(), { standalone: true });
  check('voucher absent when disabled', !disabled.includes('class="g-voucher"'));

  const enabled = renderGiftDocument(
    project({
      voucher: { enabled: true, title: 'One home-cooked dinner', code: 'DINNER-2026', note: 'Any weekend this year' },
    }),
    { standalone: true }
  );
  check('voucher title rendered', enabled.includes('One home-cooked dinner'));
  check('voucher code rendered', enabled.includes('DINNER-2026'));
  check('voucher note rendered', enabled.includes('Any weekend this year'));
  check('voucher states the sender issues it', /offered by Rohan/i.test(enabled));
  check('voucher denies ARTIFEX verification', /does not verify, redeem or guarantee/i.test(enabled));
  check('voucher is not called a payment', !/paid|payment received|payment successful/i.test(enabled));
}

console.log('\n== C. Branding in exports ==');
{
  const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const html = renderGiftDocument(
    project({ branding: { watermark: true, creatorName: 'Rohan Studio', logoDataUrl: logo, footer: 'Made for Aria' } }),
    { standalone: true }
  );
  check('watermark rendered', /Made with/.test(html) && html.includes('ARTIFEX Studio'));
  check('creator name rendered', html.includes('Rohan Studio'));
  check(
    'creator logo inlined',
    html.includes('class="g-logo"') && html.includes('src="data:image/png;base64,')
  );
  check('custom footer rendered', html.includes('Made for Aria'));
  check('logo is not an external request', !/src="https?:/i.test(html.replace(/data:[^"']+/g, '')));
}

console.log('\n== D. Local license architecture ==');
{
  const code = buildLicenseCode('creator', 'ABCD1234');
  check('code has four parts', code.split('-').length === 4);
  check('code verifies', verifyLicenseCode(code).ok);
  check('verified edition is creator', verifyLicenseCode(code).edition === 'creator');
  check('lowercase code still verifies', verifyLicenseCode(code.toLowerCase()).ok);
  check('spaces are normalised', normaliseLicenseCode(` ${code} `) === code);

  const tampered = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  check('tampered checksum rejected', !verifyLicenseCode(tampered).ok);
  check('wrong prefix rejected', !verifyLicenseCode(code.replace('ARTIFEX', 'OTHERUS')).ok);
  check('unknown edition rejected', !verifyLicenseCode(buildLicenseCode('creator', 'ABCD1234').replace('CREATOR', 'PLATINUM')).ok);
  check('empty code rejected', !verifyLicenseCode('').ok);
  check('checksum is deterministic', licenseChecksum('studio', 'ABCD1234') === licenseChecksum('studio', 'ABCD1234'));
  check('different editions differ', licenseChecksum('studio', 'ABCD1234') !== licenseChecksum('creator', 'ABCD1234'));

  check('no license before activation', loadLicense() === null);
  const saved = saveLicense(code);
  check('valid code saves', saved !== null && saved.edition === 'creator');
  check('license reloads from storage', loadLicense()?.code === code);
  check('invalid code does not save', saveLicense('ARTIFEX-CREATOR-BAD-CODE') === null);
  clearLicense();
  check('license can be removed', loadLicense() === null);
  check('disclosure denies payment proof', /never proof of purchase/i.test(LICENSE_DISCLOSURE));
}

console.log('\n== E. Scratch card and treasure hunt markup ==');
{
  const scratch = renderGiftDocument(
    project({ options: { holdToUnlock: false, scratchCard: true, treasureHunt: false } }),
    { standalone: true }
  );
  check('scratch canvas rendered', scratch.includes('data-scratch') && scratch.includes('<canvas'));
  check('scratch has an accessible reveal', scratch.includes('data-scratch-reveal'));
  check('scratch is not called encryption', !/cryptograph/i.test(scratch));

  const hunt = renderGiftDocument(
    project({ options: { holdToUnlock: false, scratchCard: false, treasureHunt: true } }),
    { standalone: true }
  );
  check('treasure hunt rendered', hunt.includes('data-hunt'));
  check('treasure hunt has a final reveal', hunt.includes('data-hunt-final'));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log(`Failures: ${failed}`);
  process.exit(1);
}
