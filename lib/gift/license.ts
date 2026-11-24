/**
 * Local license architecture — deliberately small, deliberately honest.
 *
 * ARTIFEX Studio has no backend, no payment server and no account system, so
 * nothing here can prove that anyone paid. A license code is a local
 * convenience: it records an edition on this device so a future paid build can
 * offer extra surfaces without a login.
 *
 * What this module does NOT do:
 *  - it does not verify UPI, cards or any transaction;
 *  - it does not enforce expiry in a way a user cannot edit;
 *  - it does not contain, or need, a private signing key.
 *
 * The checksum below is a public, deterministic function of the code itself.
 * Anyone reading this file can mint a code, which is exactly why it must never
 * be described to a buyer as payment proof. A real signed-license system would
 * ship a public verification key here and keep the private signing key outside
 * this repository (in a release pipeline or a payment provider's webhook).
 */

export const LICENSE_STORAGE_KEY = 'artifex.gift.license.v1';
export const LICENSE_CODE_PREFIX = 'ARTIFEX';
export const LICENSE_SCHEME_VERSION = 1;

export type LicenseEdition = 'creator' | 'studio';

export interface LicenseState {
  code: string;
  edition: LicenseEdition;
  activatedAt: number;
  schemeVersion: number;
}

export interface LicenseVerification {
  ok: boolean;
  edition: LicenseEdition | null;
  code: string;
  reason: string;
}

const EDITION_LABEL: Record<LicenseEdition, string> = {
  creator: 'Creator Edition',
  studio: 'Studio Edition',
};

export function licenseEditionLabel(edition: LicenseEdition): string {
  return EDITION_LABEL[edition];
}

/** Uppercase, strip separators and spaces the user may have copied along. */
export function normaliseLicenseCode(input: string): string {
  return (input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Deterministic, public checksum. Not a signature: see the module comment.
 * Implemented with a tiny synchronous FNV-1a so verification works offline in
 * any browser without Web Crypto being available.
 */
export function licenseChecksum(edition: LicenseEdition, nonce: string): string {
  const payload = `artifex-license-v${LICENSE_SCHEME_VERSION}:${edition}:${nonce}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).toUpperCase().padStart(7, '0').slice(-7);
}

/** Builds a code for local testing and for documented manual issuance. */
export function buildLicenseCode(edition: LicenseEdition, nonce: string): string {
  const clean = nonce.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8).padEnd(8, '0');
  return `${LICENSE_CODE_PREFIX}-${edition.toUpperCase()}-${clean}-${licenseChecksum(edition, clean)}`;
}

export function verifyLicenseCode(input: string): LicenseVerification {
  const code = normaliseLicenseCode(input);
  const fail = (reason: string): LicenseVerification => ({ ok: false, edition: null, code, reason });

  if (!code) return fail('Enter a license code first.');
  const parts = code.split('-');
  if (parts.length !== 4) return fail('A code has four parts, like ARTIFEX-CREATOR-ABCD1234-XXXXXXX.');
  const [prefix, editionPart, nonce, checksum] = parts;
  if (prefix !== LICENSE_CODE_PREFIX) return fail('This code was not issued for ARTIFEX Studio.');

  const edition = editionPart.toLowerCase();
  if (edition !== 'creator' && edition !== 'studio') {
    return fail('Unknown edition in this code.');
  }
  if (!/^[A-Z0-9]{8}$/.test(nonce)) return fail('The code body is malformed.');
  if (licenseChecksum(edition, nonce) !== checksum) {
    return fail('This code does not match its checksum. Check for typos.');
  }
  return {
    ok: true,
    edition,
    code,
    reason: `${licenseEditionLabel(edition)} activated on this device.`,
  };
}

export function loadLicense(): LicenseState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LicenseState>;
    if (!parsed || typeof parsed.code !== 'string') return null;
    const verified = verifyLicenseCode(parsed.code);
    if (!verified.ok || !verified.edition) return null;
    return {
      code: verified.code,
      edition: verified.edition,
      activatedAt: typeof parsed.activatedAt === 'number' ? parsed.activatedAt : Date.now(),
      schemeVersion: LICENSE_SCHEME_VERSION,
    };
  } catch {
    return null;
  }
}

export function saveLicense(code: string): LicenseState | null {
  const verified = verifyLicenseCode(code);
  if (!verified.ok || !verified.edition) return null;
  const state: LicenseState = {
    code: verified.code,
    edition: verified.edition,
    activatedAt: Date.now(),
    schemeVersion: LICENSE_SCHEME_VERSION,
  };
  try {
    window.localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    return null;
  }
  return state;
}

export function clearLicense(): void {
  try {
    window.localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // ignore: nothing stored
  }
}

/**
 * Copy shown wherever a license is entered or displayed. Keeping it in one
 * place stops any screen from implying that a local code proves payment.
 */
export const LICENSE_DISCLOSURE =
  'License codes are stored on this device only. ARTIFEX Studio cannot check a payment, a UPI reference or a subscription, so a code is never proof of purchase and can be removed by clearing browser data.';
