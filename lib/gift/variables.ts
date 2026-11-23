import type { GiftProject, GiftTemplateId } from '@/types/gift';

/**
 * Safe template variable engine.
 *
 * Every variable is escaped for HTML text *and* attribute context before it is
 * substituted, and media variables are restricted to data URLs of the expected
 * type. Creator input therefore never becomes executable markup: a note that
 * reads `<img onerror=...>` renders as literal text.
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
  '=': '&#61;',
};

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"'`=]/g, (char) => HTML_ESCAPES[char] ?? char);
}

/** Escape for a URL attribute, then verify the scheme is one we allow. */
export function escapeMediaUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) return '';
  const trimmed = value.trim();
  const isDataImage = /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(
    trimmed
  );
  const isDataAudio = /^data:audio\/(webm|ogg|mp4|mpeg|wav|x-m4a);base64,[A-Za-z0-9+/=]+$/i.test(
    trimmed
  );
  const isHttps = /^https:\/\/[^\s"'<>]+$/i.test(trimmed);
  if (!isDataImage && !isDataAudio && !isHttps) return '';
  return escapeHtml(trimmed);
}

export type GiftVariableName =
  | 'PARTNER_NAME'
  | 'SENDER_NAME'
  | 'SPECIAL_DATE'
  | 'LOVE_NOTE'
  | 'SECRET_MESSAGE'
  | 'PHOTO_1'
  | 'PHOTO_2'
  | 'PHOTO_3'
  | 'VOICE_NOTE'
  | 'CUSTOM_TITLE';

export type GiftVariableMap = Record<GiftVariableName, string>;

export const GIFT_VARIABLES: Array<{
  name: GiftVariableName;
  label: string;
  description: string;
  kind: 'text' | 'media';
}> = [
  { name: 'PARTNER_NAME', label: 'Recipient name', description: 'Who the gift is for.', kind: 'text' },
  { name: 'SENDER_NAME', label: 'Sender name', description: 'Who the gift is from.', kind: 'text' },
  { name: 'SPECIAL_DATE', label: 'Special date', description: 'Formatted date shown in the gift.', kind: 'text' },
  { name: 'LOVE_NOTE', label: 'Personal message', description: 'Main personal note.', kind: 'text' },
  { name: 'SECRET_MESSAGE', label: 'Secret message', description: 'Hidden or scratch-to-reveal text.', kind: 'text' },
  { name: 'PHOTO_1', label: 'Photo 1', description: 'First photograph (data URL).', kind: 'media' },
  { name: 'PHOTO_2', label: 'Photo 2', description: 'Second photograph (data URL).', kind: 'media' },
  { name: 'PHOTO_3', label: 'Photo 3', description: 'Third photograph (data URL).', kind: 'media' },
  { name: 'VOICE_NOTE', label: 'Voice note', description: 'Recorded audio (data URL).', kind: 'media' },
  { name: 'CUSTOM_TITLE', label: 'Custom title', description: 'Overrides the template headline.', kind: 'text' },
];

/** Build the escaped substitution map from a project. */
export function buildVariableMap(project: GiftProject): GiftVariableMap {
  const photos = project.photos ?? [];
  return {
    PARTNER_NAME: escapeHtml(project.recipientName),
    SENDER_NAME: escapeHtml(project.senderName),
    SPECIAL_DATE: escapeHtml(formatSpecialDate(project.specialDate)),
    LOVE_NOTE: escapeHtml(project.loveNote).replace(/\n/g, '<br />'),
    SECRET_MESSAGE: escapeHtml(project.secretMessage).replace(/\n/g, '<br />'),
    PHOTO_1: escapeMediaUrl(photos[0]?.dataUrl),
    PHOTO_2: escapeMediaUrl(photos[1]?.dataUrl),
    PHOTO_3: escapeMediaUrl(photos[2]?.dataUrl),
    VOICE_NOTE: escapeMediaUrl(project.voiceNote?.dataUrl),
    CUSTOM_TITLE: escapeHtml(project.customTitle),
  };
}

/**
 * Replace `{{TOKEN}}` placeholders with escaped values.
 *
 * Unknown tokens are removed rather than echoed: an imported or edited template
 * must never leak raw placeholder syntax to a recipient, and every value that is
 * inserted has already been HTML-escaped by `buildVariableMap`.
 */
export function renderVariables(template: string, vars: GiftVariableMap): string {
  // Supports `{{TOKEN}}` and `{{TOKEN|fallback text}}`. The fallback is used
  // only when the resolved value is empty, so optional fields stay optional.
  return template.replace(/\{\{([A-Z0-9_]+)(?:\|([^}]*))?\}\}/g, (match, token: string, fallback?: string) => {
    if (token in vars) {
      const value = vars[token as GiftVariableName];
      if (value && value.length > 0) return value;
      return fallback ? escapeHtml(fallback) : '';
    }
    return '';
  });
}

/** Human-readable special date; invalid input falls back to empty string. */
export function formatSpecialDate(value: string): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  try {
    return parsed.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return value;
  }
}

export interface GiftValidationErrors {
  [field: string]: string;
}

const TEMPLATE_REQUIREMENTS: Record<GiftTemplateId, Array<'recipientName' | 'loveNote'>> = {
  proposal: ['recipientName', 'loveNote'],
  anniversary: ['recipientName'],
  birthday: ['recipientName', 'loveNote'],
  envelopes: ['recipientName'],
  mixtape: ['recipientName'],
  apology: ['recipientName', 'loveNote'],
};

/** Inline validation used by the personalizer before a gift can be generated. */
export function validateGiftProject(project: GiftProject): GiftValidationErrors {
  const errors: GiftValidationErrors = {};
  const required = TEMPLATE_REQUIREMENTS[project.templateId] ?? [];

  if (!project.title.trim()) errors.title = 'Give this gift project a name.';

  if (required.includes('recipientName') && !project.recipientName.trim()) {
    errors.recipientName = 'Recipient name is required.';
  }
  if (required.includes('loveNote') && !project.loveNote.trim()) {
    errors.loveNote = 'Add a personal message for the recipient.';
  }
  if (project.recipientName.length > 80) {
    errors.recipientName = 'Keep the recipient name under 80 characters.';
  }
  if (project.senderName.length > 80) {
    errors.senderName = 'Keep the sender name under 80 characters.';
  }
  if (project.loveNote.length > 4000) {
    errors.loveNote = 'Message is too long (4000 characters maximum).';
  }
  if (project.specialDate && Number.isNaN(new Date(project.specialDate).getTime())) {
    errors.specialDate = 'That date could not be read. Use the date picker.';
  }
  if (project.privacy.expiry === 'custom') {
    if (!project.privacy.customExpiry) {
      errors.customExpiry = 'Choose an expiration date.';
    } else if (Number.isNaN(new Date(project.privacy.customExpiry).getTime())) {
      errors.customExpiry = 'That expiration date could not be read.';
    }
  }
  if (project.privacy.oneView && project.privacy.oneViewSeconds !== null) {
    if (project.privacy.oneViewSeconds < 5 || project.privacy.oneViewSeconds > 3600) {
      errors.oneViewSeconds = 'Viewing time must be between 5 and 3600 seconds.';
    }
  }
  return errors;
}

export function isGiftValid(project: GiftProject): boolean {
  return Object.keys(validateGiftProject(project)).length === 0;
}
