/**
 * Phase 2 — Gift Personalizer & Premium Template Vault self-test.
 *
 * Node-only coverage for the parts of Phase 2 that are pure logic:
 *   · the safe variable engine (including an XSS matrix)
 *   · all six templates (structure, interactivity hooks, escaping)
 *   · date handling for the anniversary counter
 *   · export validation (size, offline-safety, unresolved placeholders)
 *   · media helpers used by the wizard
 *
 * Browser behaviour (sandboxed iframe, canvas, MediaRecorder, downloads) is
 * exercised against the production build in tests/e2e.phase2.mjs.
 *
 * Run: npx esbuild tests/gift.phase2.test.ts --bundle --platform=node \
 *        --format=esm --outfile=/tmp/gift.phase2.mjs && node /tmp/gift.phase2.mjs
 */

import { createEmptyGiftProject } from '@/lib/gift/giftService';
import { buildVariableMap, escapeHtml, escapeMediaUrl, renderVariables } from '@/lib/gift/variables';
import { buildTemplateMarkup, nextAnniversaryISO, templateVariablesUsed } from '@/lib/gift/templates';
import { buildGiftStyles, GIFT_RUNTIME_SCRIPT } from '@/lib/gift/runtime';
import { renderGiftDocument, renderGiftPreviewDocument } from '@/lib/gift/render';
import {
  LARGE_EXPORT_WARNING_BYTES,
  MAX_EXPORT_BYTES,
  validateGiftExport,
} from '@/lib/gift/export';
import { dataUrlByteSize, formatBytes } from '@/lib/gift/media';
import type { GiftProject, GiftTemplateId } from '@/types/gift';

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string) {
  console.log(`\n== ${title} ==`);
}

const ALL_TEMPLATES: GiftTemplateId[] = [
  'proposal',
  'anniversary',
  'birthday',
  'envelopes',
  'mixtape',
  'apology',
];

/** A fully populated project so every dynamic block renders. */
function richProject(templateId: GiftTemplateId): GiftProject {
  return createEmptyGiftProject(templateId, {
    title: `Phase 2 ${templateId}`,
    recipientName: 'Aria',
    senderName: 'Rohan',
    specialDate: '2023-02-14',
    customTitle: 'A custom headline',
    loveNote: 'A personal note that runs across\ntwo lines.',
    secretMessage: 'The hidden part.',
    photos: [1, 2, 3].map((n) => ({
      id: `photo-${n}`,
      kind: 'photo' as const,
      name: `photo-${n}.png`,
      mimeType: 'image/png',
      dataUrl:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      byteSize: 70,
      width: 1,
      height: 1,
      createdAt: Date.now(),
    })),
    voiceNote: {
      id: 'voice-1',
      kind: 'audio',
      name: 'voice.webm',
      mimeType: 'audio/webm',
      dataUrl: 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECgfOAZwEAAAAAAA==',
      byteSize: 42,
      durationMs: 4200,
      createdAt: Date.now(),
    },
    songs: [
      {
        id: 'song-1',
        title: 'Our song',
        artist: 'Us',
        note: 'The one from that drive.',
        audioDataUrl: 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECgfOAZwEAAAAAAA==',
        photoDataUrl: null,
      },
    ],
    options: { holdToUnlock: true, scratchCard: true, treasureHunt: true },
  });
}

/* ------------------------------------------------------- variable engine */

section('A. Safe variable engine — XSS matrix');

const XSS_PAYLOADS = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  "' onmouseover='alert(1)",
  '<svg/onload=alert(1)>',
  'javascript:alert(1)',
  '<iframe src="javascript:alert(1)"></iframe>',
  '`${alert(1)}`',
  '{{SECRET_MESSAGE}}',
  '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">click</a>',
  '<!-- comment --><style>body{display:none}</style>',
];

for (const payload of XSS_PAYLOADS) {
  const escaped = escapeHtml(payload);
  const safe =
    !escaped.includes('<') &&
    !escaped.includes('>') &&
    !escaped.includes('"') &&
    !escaped.includes("'") &&
    !escaped.includes('`') &&
    !escaped.includes('=');
  check(`escapeHtml neutralises ${JSON.stringify(payload).slice(0, 42)}`, safe, escaped.slice(0, 60));
}

check('escapeHtml keeps ordinary text intact', escapeHtml('Aria & Rohan, 2026') === 'Aria &amp; Rohan, 2026');
check('escapeHtml handles null', escapeHtml(null) === '');

check(
  'javascript: is rejected as a media URL',
  escapeMediaUrl('javascript:alert(1)') === '',
  escapeMediaUrl('javascript:alert(1)')
);
check('http:// is rejected as a media URL', escapeMediaUrl('http://example.com/a.png') === '');
check('data:text/html is rejected as a media URL', escapeMediaUrl('data:text/html;base64,PHNjcmlwdD4=') === '');
check(
  'valid image data URL survives',
  escapeMediaUrl('data:image/png;base64,AAAA') === 'data:image/png;base64,AAAA'
);
check(
  'data URL with a quote payload is escaped',
  !escapeMediaUrl('data:image/png;base64,AAAA" onerror="alert(1)').includes('"')
);

const hostile = richProject('proposal');
hostile.recipientName = '<script>alert("xss")</script>';
hostile.loveNote = '"><img src=x onerror=alert(2)>\nsecond line';
hostile.secretMessage = '<svg/onload=alert(3)>';
hostile.customTitle = "';alert(4);//";

const hostileVars = buildVariableMap(hostile);
check('recipient name is escaped in the variable map', !hostileVars.PARTNER_NAME.includes('<script'));
check('love note keeps line breaks but no tags', hostileVars.LOVE_NOTE.includes('<br />') && !hostileVars.LOVE_NOTE.includes('<img'));
check('secret message has no executable markup', !hostileVars.SECRET_MESSAGE.includes('<svg'));
check('custom title has no quote break-out', !hostileVars.CUSTOM_TITLE.includes("'"));

const hostileDoc = renderGiftDocument(hostile, { standalone: true });
check('rendered document contains no <script>alert', !hostileDoc.includes('<script>alert'));
check('rendered document contains no onerror attribute', !hostileDoc.toLowerCase().includes('onerror=alert'));
check('rendered document keeps the literal text visible', hostileDoc.includes('&lt;script&gt;'));
check('only the runtime script tag is present', (hostileDoc.match(/<script>/g) ?? []).length === 1);

check(
  'unknown variables are removed, not echoed',
  renderVariables('a {{NOT_A_VARIABLE}} b', hostileVars) === 'a  b'
);
check(
  'fallback text is used for empty values',
  renderVariables('{{SECRET_MESSAGE|fallback}}', { ...hostileVars, SECRET_MESSAGE: '' }) === 'fallback'
);
check(
  'fallback text is escaped too',
  renderVariables('{{SECRET_MESSAGE|<b>x</b>}}', { ...hostileVars, SECRET_MESSAGE: '' }) === '&lt;b&gt;x&lt;/b&gt;'
);

/* ------------------------------------------------------------ templates */

section('B. Six templates — structure and interactivity');

const MARKERS: Record<GiftTemplateId, string[]> = {
  proposal: [
    'data-next="unlock"',
    'data-hold="3000"',
    'data-dodge',
    'data-next="decline"',
    'data-next="celebrate"',
    'data-confetti',
    'data-scratch',
    'data-screen="final"',
  ],
  anniversary: [
    'data-elapsed-parts="2023-02-14"',
    'data-part="days"',
    'data-part="seconds"',
    'data-countdown=',
    'g-polaroid',
    'data-screen="timeline"',
    'data-audio="voice"',
  ],
  birthday: [
    'data-giftbox',
    'data-box-target="cake"',
    'data-candle-wrap="cake"',
    'data-candle-tap',
    'data-candle-mic="cake"',
    'g-cake',
    'data-confetti',
    'data-screen="final"',
  ],
  envelopes: [
    'data-envelope="env-0"',
    'data-envelope="env-5"',
    'g-env-status',
    'g-envelope-body',
    'data-next="letters"',
  ],
  mixtape: ['data-play="song-0"', 'data-audio="song-0"', 'data-bars="song-0"', 'g-song-note'],
  apology: [
    'data-apology',
    'data-emotion-fill',
    'data-emotion-label',
    'data-answer="I need time"',
    'data-answer-note="q0"',
    'data-question="q1"',
    'data-audio="voice"',
  ],
};

for (const templateId of ALL_TEMPLATES) {
  const project = richProject(templateId);
  const doc = renderGiftDocument(project, { standalone: true });

  check(`${templateId}: renders a complete document`, doc.startsWith('<!doctype html') && doc.includes('</html>'));
  check(`${templateId}: template marker present`, doc.includes(`data-gift-template="${templateId}"`));
  const placeholder = /\{\{[A-Z0-9_]+(?:\|[^}]*)?\}\}/.exec(doc);
  check(
    `${templateId}: no unresolved placeholders`,
    placeholder === null,
    placeholder ? JSON.stringify(doc.slice(Math.max(0, placeholder.index - 120), placeholder.index + 60)) : ''
  );
  check(`${templateId}: recipient name personalised`, doc.includes('Aria'));
  check(`${templateId}: sender name personalised`, doc.includes('Rohan'));
  const mediaBearing = ['proposal', 'anniversary', 'birthday', 'mixtape'];
  check(
    `${templateId}: media embedded as data URLs`,
    mediaBearing.includes(templateId)
      ? doc.includes('data:image/png;base64,')
      : doc.includes('data:audio/webm;base64,')
  );
  check(`${templateId}: no external network references`, !/https?:\/\/(?!www\.w3\.org)/.test(doc.replace(/data:[^"']+/g, '')));

  for (const marker of MARKERS[templateId]) {
    check(`${templateId}: has ${marker}`, doc.includes(marker));
  }

  check(`${templateId}: declares its variables`, templateVariablesUsed(templateId).length >= 5);
}

const emptyDoc = renderGiftDocument(createEmptyGiftProject('mixtape'), { standalone: true });
check('empty project still renders without placeholders', !/\{\{[A-Z0-9_]+/.test(emptyDoc));
check('empty project states there is no audio', emptyDoc.includes('No audio attached to this track.'));

const previewDoc = renderGiftPreviewDocument(richProject('proposal'));
const standaloneDoc = renderGiftDocument(richProject('proposal'), { standalone: true });
check('preview and export share the same markup body', previewDoc.replace(/<!--.*?-->/g, '').length === standaloneDoc.replace(/<!--.*?-->/g, '').length);

section('C. Envelope date locking and availability');

const lockedProject = createEmptyGiftProject('envelopes', {
  recipientName: 'Aria',
  loveNote: 'Letters.',
  envelopes: [
    {
      id: 'env-future',
      title: 'Open when you miss me',
      body: 'Sealed until later.',
      photoDataUrl: null,
      audioDataUrl: null,
      availableFrom: '2099-01-01',
    },
    {
      id: 'env-now',
      title: 'Open when you feel sad',
      body: 'Read this now.',
      photoDataUrl: null,
      audioDataUrl: 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECgfOAZwEAAAAAAA==',
      availableFrom: '2020-01-01',
    },
  ],
});
const lockedDoc = renderGiftDocument(lockedProject, { standalone: true });
check('future envelope is locked', lockedDoc.includes('data-locked="true"'));
check('future envelope shows its unlock date', lockedDoc.includes('Sealed until 1 January 2099'));
check('open envelope is not locked', lockedDoc.includes('data-locked="false"'));
check('envelope with audio advertises it', lockedDoc.includes('Voice note attached'));
check('envelope without audio says so', lockedDoc.includes('No voice note'));

section('D. Anniversary date handling');

check(
  'next anniversary is always in the future',
  new Date(nextAnniversaryISO('2023-02-14')).getTime() > Date.now()
);
check('invalid date is returned unchanged', nextAnniversaryISO('not-a-date') === 'not-a-date');

const badDateDoc = renderGiftDocument(
  createEmptyGiftProject('anniversary', { recipientName: 'Aria', specialDate: 'nonsense' }),
  { standalone: true }
);
check('invalid start date does not throw', badDateDoc.includes('data-gift-template="anniversary"'));
check('invalid start date shows a warning slot', badDateDoc.includes('data-elapsed-warning'));

/* ---------------------------------------------------------------- export */

section('E. Export validation');

const validExport = validateGiftExport(richProject('proposal'));
check('valid gift passes validation', validExport.ok, validExport.errors.join('; '));
check('validation reports a real byte size', validExport.bytes > 1000);
check('validation counts embedded media', validExport.mediaCount >= 4, String(validExport.mediaCount));
check('valid gift is not flagged as large', !validExport.isLarge);

const noRecipient = validateGiftExport(createEmptyGiftProject('apology'));
check('missing recipient name is a warning, not a block', noRecipient.ok && noRecipient.warnings.length > 0);

const externalProject = richProject('proposal');
externalProject.branding.logoDataUrl = 'https://example.com/logo.png';
const externalCheck = validateGiftExport(externalProject);
check('external asset reference blocks export', !externalCheck.ok);
check(
  'external reference is named in the errors',
  externalCheck.errors.some((e) => e.includes('external URL')),
  externalCheck.errors.join('; ')
);

// A synthetic oversized photo proves the large-package warning is real.
const bigProject = richProject('proposal');
const bigBytes = LARGE_EXPORT_WARNING_BYTES + 512 * 1024;
bigProject.photos = [
  {
    id: 'big',
    kind: 'photo',
    name: 'big.png',
    mimeType: 'image/png',
    dataUrl: `data:image/png;base64,${'A'.repeat(Math.ceil((bigBytes * 4) / 3))}`,
    byteSize: bigBytes,
    width: 1600,
    height: 1600,
    createdAt: Date.now(),
  },
];
const bigCheck = validateGiftExport(bigProject);
check('oversized gift is flagged as large', bigCheck.isLarge);
check('oversized gift warns the creator', bigCheck.warnings.some((w) => w.includes('MB')));
check('oversized but under the hard limit still exports', bigCheck.ok);
check(
  'hard limit is above the warning threshold',
  MAX_EXPORT_BYTES > LARGE_EXPORT_WARNING_BYTES
);

/* ---------------------------------------------------------------- media */

section('F. Media helpers');

check(
  'data URL byte size is measured from base64',
  dataUrlByteSize('data:image/png;base64,AAAA') === 3,
  String(dataUrlByteSize('data:image/png;base64,AAAA'))
);
check('data URL without a comma is zero bytes', dataUrlByteSize('nonsense') === 0);
check('formatBytes renders bytes', formatBytes(512) === '512 B');
check('formatBytes renders kilobytes', formatBytes(2048) === '2.0 KB');
check('formatBytes renders megabytes', formatBytes(3 * 1024 * 1024) === '3.00 MB');

section('G. Runtime and accessibility');

const styles = buildGiftStyles({
  id: 'romantic-rose',
  name: 'Romantic Rose',
  colors: {
    background: '#0b0b10',
    backgroundAlt: '#12121a',
    surface: '#171722',
    surfaceStrong: '#1e1e2c',
    primary: '#c9436b',
    primarySoft: 'rgba(201,67,107,.18)',
    secondary: '#ffd166',
    text: '#f7f4f8',
    textMuted: '#a9a3b3',
    border: 'rgba(255,255,255,.12)',
  },
  fonts: { display: 'Georgia, serif', body: 'system-ui, sans-serif' },
} as never);

check('styles include reduced-motion support', styles.includes('prefers-reduced-motion'));
check('styles include the gift box animation', styles.includes('.g-giftbox-lid'));
check('styles include the cake candles', styles.includes('.g-candle-mini'));
check('styles include the apology meter', styles.includes('.g-emotion-fill'));
check('styles include focus-visible outlines', styles.includes(':focus-visible'));
check('runtime exposes the gift box behaviour', GIFT_RUNTIME_SCRIPT.includes('data-giftbox'));
check('runtime exposes the dodge behaviour', GIFT_RUNTIME_SCRIPT.includes('data-dodge'));
check('runtime exposes the apology meter', GIFT_RUNTIME_SCRIPT.includes('data-emotion-fill'));
check('runtime exposes elapsed parts', GIFT_RUNTIME_SCRIPT.includes('data-elapsed-parts'));
check('runtime honours reduced motion', GIFT_RUNTIME_SCRIPT.includes('prefers-reduced-motion'));
check('runtime reports through the validated channel', GIFT_RUNTIME_SCRIPT.includes('artifex-gift'));

/* --------------------------------------------------------------- summary */

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  console.log('Failures:');
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}
