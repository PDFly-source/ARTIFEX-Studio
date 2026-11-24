import type { GiftEnvelope, GiftProject, GiftTemplateId } from '@/types/gift';
import { escapeHtml, escapeMediaUrl, type GiftVariableMap } from '@/lib/gift/variables';

/**
 * The template vault.
 *
 * Each template returns a self-contained HTML fragment built from the
 * documented `{{VARIABLE}}` placeholders plus escaped dynamic blocks (envelopes,
 * songs, clues). All personalisation is escaped before substitution, so creator
 * text can never become executable markup.
 *
 * Phase 2 adds the interactive depth the vault promised: a real gift box that
 * opens, a cake whose candles go out, an apology meter that moves with the
 * recipient's answers, envelope availability states, and a decline path that
 * plays but never traps.
 */

export interface GiftTemplateMeta {
  id: GiftTemplateId;
  name: string;
  tagline: string;
  category: 'Romantic' | 'Birthday' | 'Anniversary' | 'Friendship' | 'Long-Distance' | 'Apology';
  description: string;
  supports: string[];
  accent: string;
}

export const GIFT_TEMPLATES: GiftTemplateMeta[] = [
  {
    id: 'proposal',
    name: 'Interactive Proposal',
    tagline: 'A question, a heartbeat, a yes.',
    category: 'Romantic',
    description:
      'Romantic opening, animated proposal card, hold-to-unlock, confetti celebration and a scratch-to-reveal confession. The playful “not right now” button still works on the first try, and a plain decline path is always visible.',
    supports: ['Hold to unlock', 'Scratch card', 'Confetti', 'Date invitation', 'Escapable decline'],
    accent: '#C9436B',
  },
  {
    id: 'anniversary',
    name: 'Anniversary Timeline',
    tagline: 'Every day since, counted.',
    category: 'Anniversary',
    description:
      'Live elapsed-time counter in days, hours, minutes and seconds, polaroid gallery, memory timeline, countdown to the next special date, hidden message and an optional voice note.',
    supports: ['Live counter', 'Polaroid gallery', 'Memory timeline', 'Countdown'],
    accent: '#A9762F',
  },
  {
    id: 'birthday',
    name: 'Midnight Birthday Box',
    tagline: 'A box that opens at midnight.',
    category: 'Birthday',
    description:
      'An animated gift box with a lifting lid, a virtual cake whose candles go out on tap or by blowing, confetti, a personalised wish card and photo memories.',
    supports: ['Gift box', 'Cake + candles', 'Mic or tap', 'Confetti', 'Voice note'],
    accent: '#FF5E7A',
  },
  {
    id: 'envelopes',
    name: 'Open When Envelopes',
    tagline: 'Six letters for the days in between.',
    category: 'Long-Distance',
    description:
      'Customisable envelopes for missing you, sad days, sleepless nights, motivation and your special day, with photos, audio availability states and optional date-based unlocking.',
    supports: ['6 envelopes', 'Photos & audio', 'Date locks', 'Custom titles'],
    accent: '#8B7BFF',
  },
  {
    id: 'mixtape',
    name: 'Couple Mixtape',
    tagline: 'Side A: us.',
    category: 'Friendship',
    description:
      'Cover art, playlist cards, your own audio files, play and pause controls, an animated playback indicator and a memory note per song. Only user-supplied audio is embedded.',
    supports: ['Playlist', 'Your audio', 'Memory notes', 'Cover art'],
    accent: '#22D3B8',
  },
  {
    id: 'apology',
    name: 'Interactive Apology',
    tagline: 'Say it properly this time.',
    category: 'Apology',
    description:
      'A personal apology, an emotional progress meter that moves as questions are answered, honest response buttons, an optional voice note and a closing screen that never demands forgiveness.',
    supports: ['Live progress meter', 'Question cards', 'Voice note', 'No pressure'],
    accent: '#7657FF',
  },
];

export function getTemplateMeta(id: GiftTemplateId): GiftTemplateMeta {
  return GIFT_TEMPLATES.find((t) => t.id === id) ?? GIFT_TEMPLATES[0];
}

/* ------------------------------------------------------------------ blocks */

function photoBlock(project: GiftProject, index: number, caption: string): string {
  const placeholder = `{{PHOTO_${index + 1}}}`;
  const photo = project.photos[index];
  if (!photo) return '';
  return `<figure class="g-polaroid">
      <img src="${placeholder}" alt="${escapeHtml(caption)}" loading="lazy" />
      <figcaption class="g-polaroid-cap">${escapeHtml(caption)}</figcaption>
    </figure>`;
}

function gallery(project: GiftProject): string {
  const count = Math.min(3, project.photos.length);
  if (count === 0) return '';
  const captions = ['Us', 'That day', 'Always'];
  const items = Array.from({ length: count }, (_, i) => photoBlock(project, i, captions[i] ?? '')).join('');
  return `<div class="g-gallery">${items}</div>`;
}

function audioBlock(project: GiftProject, label: string): string {
  if (!project.voiceNote) return '';
  return `<div class="g-card g-mt">
      <p class="g-eyebrow">${escapeHtml(label)}</p>
      <div class="g-song">
        <button class="g-play" type="button" data-play="voice" aria-label="Play voice note">▶</button>
        <div class="g-song-meta">
          <span class="g-song-title">A voice note for you</span>
          <span class="g-song-artist">${escapeHtml(project.voiceNote.durationMs ? `${Math.round((project.voiceNote.durationMs ?? 0) / 1000)}s recording` : 'Recorded message')}</span>
        </div>
        <div class="g-bars" data-bars="voice" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      </div>
      <audio data-audio="voice" preload="metadata" src="{{VOICE_NOTE}}"></audio>
    </div>`;
}

function holdToUnlockBlock(project: GiftProject, target: string): string {
  if (!project.options.holdToUnlock) {
    return `<div class="g-actions"><button class="g-btn g-btn-primary g-btn-wide" type="button" data-next="${target}">Continue</button></div>`;
  }
  return `<p class="g-sub g-center">Press and hold the heart for three seconds.</p>
    <div class="g-hold" data-hold="3000" data-hold-target="${target}" role="button" tabindex="0" aria-label="Press and hold to unlock the gift">
      <svg class="g-hold-ring" viewBox="0 0 132 132" aria-hidden="true">
        <circle cx="66" cy="66" r="62"></circle>
      </svg>
      <span class="g-hold-heart" aria-hidden="true">💗</span>
    </div>
    <div class="g-actions g-center">
      <button class="g-btn g-btn-ghost g-btn-wide" type="button" data-hold-skip="${target}">Unlock without holding</button>
    </div>`;
}

function scratchBlock(project: GiftProject): string {
  if (!project.options.scratchCard) {
    return `<div class="g-card g-mt">
      <p class="g-eyebrow">One more thing</p>
      <p class="g-body">{{SECRET_MESSAGE|A secret message lives here.}}</p>
    </div>`;
  }
  return `<div class="g-scratch-wrap" data-scratch data-surface="gold">
      <div class="g-scratch-content">
        <p class="g-eyebrow">Hidden underneath</p>
        <p class="g-body g-center">{{SECRET_MESSAGE}}</p>
      </div>
      <canvas class="g-scratch-canvas" aria-label="Scratch surface covering the hidden message"></canvas>
    </div>
    <button class="g-btn g-btn-ghost g-btn-wide" type="button" data-scratch-reveal>Reveal without scratching</button>`;
}

function treasureHuntBlock(project: GiftProject): string {
  if (!project.options.treasureHunt) return '';
  const clues = project.clues.length
    ? project.clues
    : [
        { id: 'c1', clue: 'Where we first met', reveal: 'Clue one lives in the place it started.' },
        { id: 'c2', clue: 'Where we laughed hardest', reveal: 'Clue two is hidden in that memory.' },
        { id: 'c3', clue: 'Where we said it out loud', reveal: 'Clue three is the one you kept.' },
      ];
  const items = clues
    .slice(0, 3)
    .map(
      (clue, index) => `<button class="g-clue" type="button" data-clue data-reveal="${escapeHtml(
        clue.reveal
      )}" data-hint="${escapeHtml(clue.clue)}" aria-label="Reveal clue ${index + 1}">
        <span aria-hidden="true">${['💗', '⭐', '🎁'][index] ?? '💗'}</span>
      </button>`
    )
    .join('');

  return `<div data-hunt class="g-card g-mt">
      <p class="g-eyebrow">Three clues</p>
      <h2 class="g-title g-title-sm">Find all three</h2>
      <div class="g-progress" aria-hidden="true"><span data-hunt-progress></span></div>
      <div class="g-clue-grid">${items}</div>
      <button class="g-btn g-btn-ghost g-btn-wide" type="button" data-hunt-hint>Give me a hint</button>
      <div class="g-mt" data-hunt-final hidden>
        <p class="g-badge">Unlocked</p>
        <p class="g-body">You found them all. The last surprise is yours.</p>
      </div>
    </div>`;
}

function footerBlock(project: GiftProject): string {
  const branding = project.branding;
  if (!branding.watermark && !branding.creatorName && !branding.footer) return '';
  const logo = branding.logoDataUrl
    ? `<img class="g-logo" src="${escapeMediaUrl(branding.logoDataUrl)}" alt="${escapeHtml(
        branding.creatorName || 'Creator logo'
      )}" />`
    : '';
  const creator = branding.creatorName
    ? `<div>From <strong>${escapeHtml(branding.creatorName)}</strong></div>`
    : '';
  const footer = branding.footer ? `<div>${escapeHtml(branding.footer)}</div>` : '';
  const watermark = branding.watermark
    ? `<div class="g-mt">Made with <strong>ARTIFEX Studio</strong> — Gift &amp; Surprise Studio</div>`
    : '';
  return `<footer class="g-footer">${logo}${creator}${footer}${watermark}</footer>`;
}

/**
 * Closing voucher / final surprise. Rendered only when the creator enabled it,
 * and always with a line that makes clear ARTIFEX issues and verifies nothing.
 */
function voucherBlock(project: GiftProject): string {
  const voucher = project.voucher;
  if (!voucher || !voucher.enabled || (!voucher.title && !voucher.code)) return '';
  const sender = project.senderName ? escapeHtml(project.senderName) : 'the sender';
  const title = voucher.title ? `<h2 class="g-title">${escapeHtml(voucher.title)}</h2>` : '';
  const code = voucher.code
    ? `<p class="g-voucher-code"><span>Code</span> <strong>${escapeHtml(voucher.code)}</strong></p>`
    : '';
  const note = voucher.note ? `<p class="g-sub">${escapeHtml(voucher.note)}</p>` : '';
  return `<div class="g-voucher">
      <p class="g-eyebrow">Final surprise</p>
      ${title}
      ${note}
      ${code}
      <p class="g-voucher-note">This voucher is offered by ${sender}. ARTIFEX Studio does not verify, redeem or guarantee any value, and nothing here is a payment.</p>
    </div>`;
}

function screen(id: string, content: string, active = false): string {
  return `<section class="g-screen" data-screen="${id}" data-active="${active ? 'true' : 'false'}" aria-label="${escapeHtml(
    id
  )}">${content}</section>`;
}

/** Availability chip so an envelope never promises audio it does not carry. */
function audioAvailability(audioDataUrl: string | null): string {
  const available = Boolean(audioDataUrl);
  return `<span class="g-env-status" data-available="${available ? 'true' : 'false'}">${
    available ? 'Voice note attached' : 'No voice note'
  }</span>`;
}

function envelopeBody(envelope: GiftEnvelope): string {
  const photo = envelope.photoDataUrl
    ? `<img class="g-photo g-mt" src="${escapeMediaUrl(envelope.photoDataUrl)}" alt="${escapeHtml(
        envelope.title || 'Envelope photo'
      )}" loading="lazy" />`
    : '';
  const audio = envelope.audioDataUrl
    ? `<audio class="g-audio g-env-audio" controls preload="none" src="${escapeMediaUrl(envelope.audioDataUrl)}"></audio>`
    : '<p class="g-locked-note">No audio was attached to this letter.</p>';
  return `<div class="g-envelope-body">
      <p class="g-body">${escapeHtml(envelope.body).replace(/\n/g, '<br />')}</p>
      ${photo}
      ${audio}
    </div>`;
}

/* --------------------------------------------------------------- templates */

function proposalTemplate(project: GiftProject): string {
  const title = '{{CUSTOM_TITLE|Will you be mine?}}';
  return `
${screen(
  'intro',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">💌</span>
      <p class="g-eyebrow">A question for</p>
      <h1 class="g-title">{{PARTNER_NAME}}</h1>
      <p class="g-sub">There is something I have been meaning to ask you.</p>
      <div class="g-actions g-center">
        <button class="g-btn g-btn-primary" type="button" data-next="unlock">Open the envelope</button>
      </div>
    </div>`,
  true
)}
${screen(
  'unlock',
  `<div class="g-card g-center">
      <p class="g-eyebrow">Sealed with intent</p>
      <h2 class="g-title g-title-sm">Unlock the question</h2>
      ${holdToUnlockBlock(project, 'question')}
    </div>`
)}
${screen(
  'question',
  `<div class="g-card g-center">
      <p class="g-eyebrow">{{SPECIAL_DATE|Just between us}}</p>
      <h2 class="g-title">${title}</h2>
      <p class="g-note">{{LOVE_NOTE}}</p>
      <div class="g-actions" style="justify-content:center">
        <button class="g-btn g-btn-primary" type="button" data-next="celebrate" data-confetti>Yes</button>
        <button class="g-btn g-btn-ghost g-dodge" type="button" data-dodge data-next="decline">Not right now</button>
      </div>
      <p class="g-locked-note">The second button may move once or twice, but it always works — and either answer is completely okay.</p>
    </div>`
)}
${screen(
  'celebrate',
  `<div class="g-card g-center">
      <p class="g-eyebrow">Celebrating</p>
      <h1 class="g-title">You said yes.</h1>
      <p class="g-sub">I had a feeling. Let us make it official on <span class="g-countdown">{{SPECIAL_DATE|a date we pick}}</span>.</p>
      ${scratchBlock(project)}
      ${gallery(project)}
      ${audioBlock(project, 'Press play')}
      <div class="g-actions g-center">
        <button class="g-btn g-btn-primary" type="button" data-next="final">One last thing</button>
      </div>
    </div>`
)}
${screen(
  'final',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">💞</span>
      <h1 class="g-title">Yours, {{SENDER_NAME}}</h1>
      <p class="g-sub">This little page will keep existing for as long as the file or link works. So will I.</p>
      ${voucherBlock(project)}${footerBlock(project)}
    </div>`
)}
${screen(
  'decline',
  `<div class="g-card g-center">
      <p class="g-eyebrow">Thank you for reading</p>
      <h2 class="g-title g-title-sm">That is a complete answer.</h2>
      <p class="g-body">No explanation needed, and nothing changes between us. Close this page whenever you like — {{SENDER_NAME}}.</p>
      ${footerBlock(project)}
    </div>`
)}`;
}

function anniversaryTemplate(project: GiftProject): string {
  const memories = project.envelopes.length
    ? project.envelopes
    : [
        { id: 'm1', title: 'The beginning', body: 'The day everything started.', photoDataUrl: null, audioDataUrl: null, availableFrom: null },
        { id: 'm2', title: 'The ordinary days', body: 'The ones that turned out to matter most.', photoDataUrl: null, audioDataUrl: null, availableFrom: null },
        { id: 'm3', title: 'Still counting', body: 'And here we are.', photoDataUrl: null, audioDataUrl: null, availableFrom: null },
      ];

  const timeline = memories
    .slice(0, 6)
    .map(
      (memory, index) => `<div class="g-card g-mt">
        <p class="g-eyebrow">Memory ${index + 1}</p>
        <h3 class="g-title g-title-sm">${escapeHtml(memory.title || 'A memory')}</h3>
        <p class="g-body">${escapeHtml(memory.body).replace(/\n/g, '<br />')}</p>
        ${
          memory.photoDataUrl
            ? `<img class="g-photo g-mt" src="${escapeMediaUrl(memory.photoDataUrl)}" alt="${escapeHtml(
                memory.title || 'Memory photo'
              )}" loading="lazy" />`
            : ''
        }
      </div>`
    )
    .join('');

  return `
${screen(
  'intro',
  `<div class="g-hero">
      <p class="g-eyebrow">Together since</p>
      <h1 class="g-title">{{PARTNER_NAME}} &amp; {{SENDER_NAME}}</h1>
      <p class="g-sub">Every second of it, counted honestly.</p>
      <div class="g-card g-mt">
        <p class="g-eyebrow">Elapsed</p>
        <div class="g-timer g-timer-4" data-elapsed-parts="${escapeHtml(project.specialDate)}" role="timer" aria-label="Time elapsed since the relationship started">
          <div class="g-timer-cell"><span class="g-timer-num" data-part="days">—</span><span class="g-timer-label">Days</span></div>
          <div class="g-timer-cell"><span class="g-timer-num" data-part="hours">—</span><span class="g-timer-label">Hours</span></div>
          <div class="g-timer-cell"><span class="g-timer-num" data-part="minutes">—</span><span class="g-timer-label">Minutes</span></div>
          <div class="g-timer-cell"><span class="g-timer-num" data-part="seconds">—</span><span class="g-timer-label">Seconds</span></div>
        </div>
        <p class="g-locked-note" data-elapsed-warning hidden>That start date could not be read, so the counter stays blank. Edit the gift and pick a real date.</p>
        <div class="g-timer">
          <div class="g-timer-cell"><span class="g-timer-num" data-countdown="${escapeHtml(
            nextAnniversaryISO(project.specialDate)
          )}">—</span><span class="g-timer-label">Next</span></div>
          <div class="g-timer-cell"><span class="g-timer-num">{{SPECIAL_DATE}}</span><span class="g-timer-label">Started</span></div>
        </div>
        <p class="g-locked-note">Counted from your device clock, so time zones can shift the exact seconds.</p>
        <div class="g-actions g-center">
          <button class="g-btn g-btn-primary" type="button" data-next="gallery">Walk through it</button>
        </div>
      </div>
    </div>`,
  true
)}
${screen(
  'gallery',
  `<div class="g-card">
      <p class="g-eyebrow">Polaroids</p>
      <h2 class="g-title g-title-sm">Our small museum</h2>
      ${gallery(project) || '<p class="g-sub">No photographs were added to this gift.</p>'}
      <p class="g-note">{{LOVE_NOTE}}</p>
      <div class="g-actions"><button class="g-btn g-btn-primary g-btn-wide" type="button" data-next="timeline">The timeline</button></div>
    </div>`
)}
${screen(
  'timeline',
  `<div class="g-card">
      <p class="g-eyebrow">Timeline</p>
      <h2 class="g-title g-title-sm">The moments I kept</h2>
    </div>
    ${timeline}
    <div class="g-card g-mt">
      <p class="g-eyebrow">Hidden until you look</p>
      <p class="g-body">{{SECRET_MESSAGE}}</p>
      <div class="g-actions"><button class="g-btn g-btn-primary g-btn-wide" type="button" data-next="final">Finish</button></div>
    </div>`
)}
${screen(
  'final',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">🕰️</span>
      <h1 class="g-title">Here is to the next one.</h1>
      <p class="g-sub">With {{SENDER_NAME}}, still counting.</p>
      ${audioBlock(project, 'A voice note')}
      ${voucherBlock(project)}${footerBlock(project)}
    </div>`
)}`;
}

function birthdayTemplate(project: GiftProject): string {
  return `
${screen(
  'intro',
  `<div class="g-hero">
      <p class="g-eyebrow">A box for</p>
      <h1 class="g-title">{{PARTNER_NAME}}</h1>
      <p class="g-sub">Do not open it early. Well, open it now.</p>
      <div class="g-actions g-center">
        <button class="g-btn g-btn-primary" type="button" data-next="box" data-confetti>Go to the box</button>
      </div>
    </div>`,
  true
)}
${screen(
  'box',
  `<div class="g-card g-center">
      <p class="g-eyebrow">Happy birthday</p>
      <h2 class="g-title g-title-sm">{{CUSTOM_TITLE|Make a wish}}</h2>
      <button class="g-giftbox" type="button" data-giftbox data-opened="false" data-box-target="cake" aria-expanded="false" aria-label="Open the gift box">
        <span class="g-giftbox-base" aria-hidden="true"></span>
        <span class="g-giftbox-ribbon" aria-hidden="true"></span>
        <span class="g-giftbox-lid" aria-hidden="true"></span>
        <span class="g-giftbox-bow" aria-hidden="true">🎀</span>
      </button>
      <p class="g-giftbox-hint">Tap the box, or press Enter, to lift the lid.</p>
      <div class="g-actions" style="justify-content:center">
        <button class="g-btn g-btn-ghost" type="button" data-next="cake">Skip the box</button>
      </div>
    </div>`
)}
${screen(
  'cake',
  `<div class="g-card g-center">
      <p class="g-eyebrow">The cake</p>
      <h2 class="g-title g-title-sm">Blow out the candles</h2>
      <div class="g-cake" data-candle-wrap="cake" data-candle-tap data-out="false" data-threshold="0.14" tabindex="0" role="button" aria-label="Tap the cake to blow out the candles">
        <span class="g-cake-tier" aria-hidden="true"></span>
        <span class="g-cake-icing" aria-hidden="true"></span>
        <span class="g-cake-candles" aria-hidden="true">
          <span class="g-candle-mini"></span>
          <span class="g-candle-mini"></span>
          <span class="g-candle-mini"></span>
        </span>
      </div>
      <p class="g-sub" data-candle-status="cake">Tap the cake to blow out the candles, or use your microphone.</p>
      <div class="g-actions" style="justify-content:center">
        <button class="g-btn g-btn-primary" type="button" data-candle-mic="cake">Use microphone</button>
        <button class="g-btn g-btn-ghost" type="button" data-next="wish">Skip to the wish</button>
      </div>
      <p class="g-locked-note">The microphone is only requested when you tap the button, audio is analysed on your device and never recorded or uploaded. Tapping always works.</p>
    </div>`
)}
${screen(
  'wish',
  `<div class="g-card">
      <p class="g-eyebrow">Your wish card</p>
      <h2 class="g-title g-title-sm">Dear {{PARTNER_NAME}}</h2>
      <p class="g-body">{{LOVE_NOTE}}</p>
      ${gallery(project)}
      <p class="g-note">{{SECRET_MESSAGE}}</p>
      <div class="g-actions"><button class="g-btn g-btn-primary g-btn-wide" type="button" data-next="final">One more thing</button></div>
    </div>`
)}
${screen(
  'final',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">🎂</span>
      <h1 class="g-title">Happy birthday, {{PARTNER_NAME}}</h1>
      <p class="g-sub">From {{SENDER_NAME}}, with confetti.</p>
      ${audioBlock(project, 'Listen')}
      ${treasureHuntBlock(project)}
      ${voucherBlock(project)}${footerBlock(project)}
    </div>`
)}`;
}

function envelopesTemplate(project: GiftProject): string {
  const defaults = [
    { title: 'Open when you miss me', body: 'Close your eyes. I am probably missing you at the same time.' },
    { title: 'Open when you feel sad', body: 'You do not have to fix it today. Just let this sit with you.' },
    { title: 'Open when you cannot sleep', body: 'Put the phone down after this one. I will be there in the morning.' },
    { title: 'Open when you need motivation', body: 'You have done harder things than this, and you did them without applause.' },
    { title: 'Open on our special day', body: 'Happy our-day. Same time next year.' },
    { title: 'Open when you just want a voice', body: 'Press play. That is me, saying it out loud.' },
  ];

  const source = project.envelopes.length
    ? project.envelopes
    : defaults.map((d, i) => ({
        id: `default-${i}`,
        title: d.title,
        body: d.body,
        photoDataUrl: null,
        audioDataUrl: null,
        availableFrom: null,
      }));

  const cards = source
    .slice(0, 8)
    .map((envelope, index) => {
      const locked = isFutureDate(envelope.availableFrom);
      const lockNote = locked
        ? `<p class="g-env-lock">Sealed until ${escapeHtml(formatDateLabel(envelope.availableFrom))}</p>`
        : envelope.availableFrom
          ? `<p class="g-env-lock">Available since ${escapeHtml(formatDateLabel(envelope.availableFrom))}</p>`
          : '';
      return `<div class="g-envelope" role="button" tabindex="0" data-envelope="env-${index}" data-open="false" data-locked="${
        locked ? 'true' : 'false'
      }" aria-expanded="false" aria-label="${escapeHtml(envelope.title || `Envelope ${index + 1}`)}${
        locked ? ' — sealed until its date' : ''
      }">
        <span class="g-envelope-title">${escapeHtml(envelope.title || `Envelope ${index + 1}`)}</span>
        <span class="g-envelope-hint">${locked ? 'Not yet — come back on the date.' : 'Tap to open'}</span>
        ${audioAvailability(envelope.audioDataUrl)}
        ${lockNote}
        ${envelopeBody(envelope)}
      </div>`;
    })
    .join('');

  return `
${screen(
  'intro',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">✉️</span>
      <p class="g-eyebrow">Letters for the distance</p>
      <h1 class="g-title">For {{PARTNER_NAME}}</h1>
      <p class="g-sub">{{LOVE_NOTE}}</p>
      <div class="g-actions g-center">
        <button class="g-btn g-btn-primary" type="button" data-next="letters">Open the letters</button>
      </div>
    </div>`,
  true
)}
${screen(
  'letters',
  `<div class="g-card">
      <p class="g-eyebrow">Open when</p>
      <h2 class="g-title g-title-sm">Pick the one you need</h2>
      <div class="g-envelope-grid">${cards}</div>
    </div>
    <div class="g-actions g-center">
      <button class="g-btn g-btn-primary" type="button" data-next="final">I have read enough for now</button>
    </div>`
)}
${screen(
  'final',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">🌙</span>
      <h1 class="g-title">Always, {{SENDER_NAME}}</h1>
      <p class="g-sub">{{SECRET_MESSAGE}}</p>
      ${audioBlock(project, 'One voice note')}
      ${voucherBlock(project)}${footerBlock(project)}
    </div>`
)}`;
}

function mixtapeTemplate(project: GiftProject): string {
  const songs = project.songs.length
    ? project.songs
    : [
        { id: 's1', title: 'Track one', artist: 'Add your own audio', note: 'A memory note lives here.', audioDataUrl: null, photoDataUrl: null },
      ];

  const cards = songs
    .slice(0, 10)
    .map((song, index) => {
      const id = `song-${index}`;
      return `<div class="g-song">
        ${
          song.photoDataUrl
            ? `<img class="g-song-cover" src="${escapeMediaUrl(song.photoDataUrl)}" alt="" loading="lazy" />`
            : '<div class="g-song-cover" aria-hidden="true"></div>'
        }
        <div class="g-song-meta">
          <span class="g-song-title">${escapeHtml(song.title || `Track ${index + 1}`)}</span>
          <span class="g-song-artist">${escapeHtml(song.artist)}</span>
          ${song.note ? `<div class="g-song-note">${escapeHtml(song.note)}</div>` : ''}
          <span class="g-env-status" data-available="${song.audioDataUrl ? 'true' : 'false'}">${
            song.audioDataUrl ? 'Audio attached' : 'No audio'
          }</span>
          ${
            song.audioDataUrl
              ? `<audio class="g-audio" controls preload="none" data-audio="${id}" src="${escapeMediaUrl(
                  song.audioDataUrl
                )}"></audio>`
              : '<div class="g-locked-note">No audio attached to this track.</div>'
          }
        </div>
        ${
          song.audioDataUrl
            ? `<button class="g-play" type="button" data-play="${id}" aria-label="Play ${escapeHtml(
                song.title || `track ${index + 1}`
              )}">▶</button>
               <div class="g-bars" data-bars="${id}" aria-hidden="true"><span></span><span></span><span></span><span></span></div>`
            : ''
        }
      </div>`;
    })
    .join('');

  return `
${screen(
  'intro',
  `<div class="g-hero">
      <p class="g-eyebrow">Side A</p>
      <h1 class="g-title">{{CUSTOM_TITLE|Our mixtape}}</h1>
      <p class="g-sub">For {{PARTNER_NAME}}, from {{SENDER_NAME}}.</p>
      ${photoBlock(project, 0, 'Cover')}
      <div class="g-actions g-center">
        <button class="g-btn g-btn-primary" type="button" data-next="tracks">Open the tracklist</button>
      </div>
    </div>`,
  true
)}
${screen(
  'tracks',
  `<div class="g-card">
      <p class="g-eyebrow">Tracklist</p>
      <h2 class="g-title g-title-sm">Every song is a place</h2>
      <p class="g-note">{{LOVE_NOTE}}</p>
      ${cards}
      <p class="g-locked-note">Only audio the creator supplied is included. Nothing is streamed from a third-party service.</p>
      <div class="g-actions"><button class="g-btn g-btn-primary g-btn-wide" type="button" data-next="final">End of side A</button></div>
    </div>`
)}
${screen(
  'final',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">🎧</span>
      <h1 class="g-title">Side B is us, later.</h1>
      <p class="g-sub">{{SECRET_MESSAGE}}</p>
      ${gallery(project)}
      ${voucherBlock(project)}${footerBlock(project)}
    </div>`
)}`;
}

function apologyTemplate(project: GiftProject): string {
  const questionCards = [
    {
      question: 'Can we talk when you are ready?',
      options: ['I need time', 'Yes, later today', 'Not yet'],
    },
    {
      question: 'Would it help if I explained what I understood?',
      options: ['Yes', 'No', 'Maybe in person'],
    },
  ];

  const cards = questionCards
    .map(
      (card, index) => `<div class="g-card g-mt">
        <p class="g-eyebrow">Question ${index + 1}</p>
        <h3 class="g-title g-title-sm">${escapeHtml(card.question)}</h3>
        <div class="g-actions">
          ${card.options
            .map(
              (option) =>
                `<button class="g-btn g-btn-ghost" type="button" data-answer="${escapeHtml(
                  option
                )}" data-question="q${index}" aria-pressed="false">${escapeHtml(option)}</button>`
            )
            .join('')}
        </div>
        <p class="g-answer-chosen" data-answer-note="q${index}" hidden></p>
      </div>`
    )
    .join('');

  return `
${screen(
  'intro',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">🕊️</span>
      <p class="g-eyebrow">From {{SENDER_NAME}}</p>
      <h1 class="g-title">I owe you an apology, {{PARTNER_NAME}}.</h1>
      <p class="g-sub">No excuses in here. Just what I actually think.</p>
      <div class="g-actions g-center">
        <button class="g-btn g-btn-primary" type="button" data-next="letter">Read it</button>
        <button class="g-btn g-btn-ghost" type="button" data-next="close">Not right now</button>
      </div>
    </div>`,
  true
)}
${screen(
  'letter',
  `<div class="g-card">
      <p class="g-eyebrow">The part I got wrong</p>
      <h2 class="g-title g-title-sm">Straight, without the spin</h2>
      <p class="g-body">{{LOVE_NOTE}}</p>
      <div class="g-progress" aria-hidden="true"><span style="width:100%"></span></div>
      <p class="g-locked-note">You can stop reading at any point. That is allowed.</p>
      <div class="g-actions"><button class="g-btn g-btn-primary g-btn-wide" type="button" data-next="questions">If you want to answer</button></div>
    </div>`
)}
${screen(
  'questions',
  `<div class="g-card">
      <p class="g-eyebrow">Your call</p>
      <h2 class="g-title g-title-sm">Two questions, no pressure</h2>
      <p class="g-sub">Answering is optional. So is forgiving me.</p>
      <div data-apology data-questions="2">
        <div class="g-emotion">
          <div class="g-emotion-track" role="progressbar" aria-label="How far you have read" aria-valuemin="0" aria-valuemax="2" aria-valuenow="0">
            <span class="g-emotion-fill" data-emotion-fill></span>
          </div>
          <span class="g-emotion-label" data-emotion-label>0 / 2 answered</span>
        </div>
        ${cards}
      </div>
    </div>
    <div class="g-card g-mt">
      <p class="g-eyebrow">One more thing</p>
      <p class="g-body">{{SECRET_MESSAGE}}</p>
      ${audioBlock(project, 'A voice note, if you want it')}
      <div class="g-actions"><button class="g-btn g-btn-primary g-btn-wide" type="button" data-next="final">Close</button></div>
    </div>`
)}
${screen(
  'final',
  `<div class="g-hero">
      <span class="g-heart-emoji" aria-hidden="true">🌱</span>
      <h1 class="g-title">Whatever you decide is fine.</h1>
      <p class="g-sub">I will not ask you to say it back. — {{SENDER_NAME}}</p>
      ${voucherBlock(project)}${footerBlock(project)}
    </div>`
)}
${screen(
  'close',
  `<div class="g-card g-center">
      <h2 class="g-title g-title-sm">Understood.</h2>
      <p class="g-body">This will still be here if you ever want it. Take care of yourself first.</p>
      ${footerBlock(project)}
    </div>`
)}`;
}

const TEMPLATE_BUILDERS: Record<GiftTemplateId, (project: GiftProject) => string> = {
  proposal: proposalTemplate,
  anniversary: anniversaryTemplate,
  birthday: birthdayTemplate,
  envelopes: envelopesTemplate,
  mixtape: mixtapeTemplate,
  apology: apologyTemplate,
};

export function buildTemplateMarkup(project: GiftProject): string {
  const builder = TEMPLATE_BUILDERS[project.templateId] ?? proposalTemplate;
  return builder(project);
}

/* ----------------------------------------------------------------- helpers */

export function nextAnniversaryISO(specialDate: string): string {
  const start = new Date(specialDate);
  if (Number.isNaN(start.getTime())) return specialDate;
  const now = new Date();
  const next = new Date(now.getFullYear(), start.getMonth(), start.getDate());
  if (next.getTime() < now.getTime()) next.setFullYear(next.getFullYear() + 1);
  return next.toISOString();
}

export function isFutureDate(value: string | null): boolean {
  if (!value) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() > Date.now();
}

export function formatDateLabel(value: string | null): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Exposed for the personalizer's variable help panel. */
export function templateVariablesUsed(templateId: GiftTemplateId): string[] {
  const common = ['{{PARTNER_NAME}}', '{{SENDER_NAME}}', '{{LOVE_NOTE}}', '{{SECRET_MESSAGE}}'];
  switch (templateId) {
    case 'proposal':
      return [...common, '{{SPECIAL_DATE}}', '{{CUSTOM_TITLE}}', '{{PHOTO_1}}', '{{VOICE_NOTE}}'];
    case 'anniversary':
      return [...common, '{{SPECIAL_DATE}}', '{{PHOTO_1}}', '{{PHOTO_2}}', '{{PHOTO_3}}', '{{VOICE_NOTE}}'];
    case 'birthday':
      return [...common, '{{CUSTOM_TITLE}}', '{{PHOTO_1}}', '{{VOICE_NOTE}}'];
    case 'envelopes':
      return [...common, '{{PHOTO_1}}', '{{VOICE_NOTE}}'];
    case 'mixtape':
      return [...common, '{{CUSTOM_TITLE}}', '{{PHOTO_1}}', '{{PHOTO_2}}'];
    default:
      return [...common, '{{VOICE_NOTE}}'];
  }
}

export type { GiftVariableMap };
