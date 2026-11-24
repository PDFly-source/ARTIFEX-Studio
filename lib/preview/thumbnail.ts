/**
 * Deterministic artifact thumbnails.
 *
 * A thumbnail is derived from the artifact's HTML source with plain string
 * inspection: no iframe, no script execution, no screenshots. The browser
 * cannot screenshot an opaque-origin sandbox, so this is a safe *representation*
 * (title, structure, palette) rather than a pixel-accurate render. When the
 * source cannot be understood the caller falls back to a plain file icon.
 */

export const THUMBNAIL_VERSION = 1;

export interface ArtifactThumbnailModel {
  version: number;
  hash: string;
  title: string;
  lines: string[];
  background: string;
  accent: string;
  badge: string | null;
  svg: string;
}

/** FNV-1a: stable, dependency-free content hash used for cache invalidation. */
export function hashSource(source: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function firstMatch(source: string, pattern: RegExp): string {
  const match = source.match(pattern);
  return match ? stripTags(match[1] ?? '') : '';
}

function pickColor(source: string, fallback: string): string {
  const hex = source.match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/i);
  if (hex) {
    const raw = hex[1];
    return raw.length === 3
      ? `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
      : `#${raw}`;
  }
  return fallback;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function buildArtifactThumbnail(source: string): ArtifactThumbnailModel {
  const html = source || '';
  const title =
    firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i) ||
    firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
    'Untitled artifact';

  const headings = Array.from(html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi))
    .map((match) => stripTags(match[1] ?? ''))
    .filter(Boolean);
  const paragraphs = Array.from(html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi))
    .map((match) => stripTags(match[1] ?? ''))
    .filter((text) => text.length > 12);

  const lines = [...headings.slice(1), ...paragraphs].slice(0, 3).map((text) => truncate(text, 46));

  const canvasCount = (html.match(/<canvas/gi) ?? []).length;
  const imgCount = (html.match(/<img/gi) ?? []).length;
  const badge = canvasCount
    ? 'Interactive canvas'
    : imgCount > 0
      ? `${imgCount} image${imgCount === 1 ? '' : 's'}`
      : null;

  const background = pickColor(html, '#0F172A');
  const accent = pickColor(html.replace(background, ''), '#6366F1');

  const body = lines
    .map(
      (line, index) =>
        `<text x="22" y="${104 + index * 26}" font-size="13" fill="#CBD5E1" font-family="system-ui, sans-serif">${escapeXml(
          line
        )}</text>`
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" width="320" height="200" role="img" aria-label="${escapeXml(
    title
  )} thumbnail">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="${escapeXml(background)}"/>
    <stop offset="100%" stop-color="${escapeXml(accent)}"/>
  </linearGradient></defs>
  <rect width="320" height="200" fill="url(#g)" opacity="0.92"/>
  <rect x="0" y="0" width="320" height="34" fill="rgba(0,0,0,0.28)"/>
  <circle cx="16" cy="17" r="4" fill="#F87171"/><circle cx="30" cy="17" r="4" fill="#FBBF24"/><circle cx="44" cy="17" r="4" fill="#34D399"/>
  <text x="22" y="72" font-size="20" font-weight="700" fill="#FFFFFF" font-family="system-ui, sans-serif">${escapeXml(
    truncate(title, 26)
  )}</text>
  ${body}
  ${
    badge
      ? `<text x="298" y="188" text-anchor="end" font-size="10" fill="rgba(255,255,255,0.75)" font-family="system-ui, sans-serif">${escapeXml(
          badge
        )}</text>`
      : ''
  }
</svg>`;

  return {
    version: THUMBNAIL_VERSION,
    hash: hashSource(html),
    title,
    lines,
    background,
    accent,
    badge,
    svg,
  };
}

/** Inline data URL for the generated SVG (used as an <img> src). */
export function thumbnailDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
