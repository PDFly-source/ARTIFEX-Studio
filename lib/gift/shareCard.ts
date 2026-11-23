import QRCode from 'qrcode';
import type { GiftProject } from '@/types/gift';
import { resolveTheme } from '@/lib/gift/themes';
import { escapeHtml } from '@/lib/gift/variables';
import { formatDateLabel } from '@/lib/gift/templates';
import { downloadBlob } from '@/lib/gift/export';

/**
 * Digital gift pass / share card.
 *
 * The QR code always encodes the real share URL the creator generated — never a
 * placeholder. If the URL is missing or the payload was too large for a link,
 * callers must show the limitation instead of rendering a fake code.
 */

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1440;

export async function createQrDataUrl(url: string, size = 512): Promise<string> {
  return QRCode.toDataURL(url, {
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#101828', light: '#FFFFFF' },
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

export interface ShareCardInput {
  project: GiftProject;
  url: string;
  expiresAt: number | null;
}

export async function buildShareCardCanvas(input: ShareCardInput): Promise<HTMLCanvasElement> {
  const { project, url, expiresAt } = input;
  const theme = resolveTheme(project.themeId, project.customTheme);
  const canvas = document.createElement('canvas');
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot render the share card.');

  // Background
  const gradient = ctx.createLinearGradient(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
  gradient.addColorStop(0, theme.colors.background);
  gradient.addColorStop(1, theme.colors.backgroundAlt);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  // Decorative glow
  const glow = ctx.createRadialGradient(
    SHARE_CARD_WIDTH * 0.5,
    SHARE_CARD_HEIGHT * 0.12,
    40,
    SHARE_CARD_WIDTH * 0.5,
    SHARE_CARD_HEIGHT * 0.12,
    620
  );
  glow.addColorStop(0, `${theme.colors.primary}55`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  // Card panel
  const margin = 64;
  const panelTop = 120;
  const panelHeight = SHARE_CARD_HEIGHT - panelTop - 96;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = theme.colors.surface;
  const radius = 42;
  const x = margin;
  const y = panelTop;
  const w = SHARE_CARD_WIDTH - margin * 2;
  const h = panelHeight;
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Brand line
  ctx.fillStyle = theme.colors.textMuted;
  ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ARTIFEX STUDIO · GIFT & SURPRISE', SHARE_CARD_WIDTH / 2, 78);

  // Title
  ctx.fillStyle = theme.colors.text;
  ctx.font = '700 66px "Playfair Display", Georgia, serif';
  const titleLines = wrapText(ctx, project.customTitle || project.title || 'A Special Gift', w - 140, 3);
  let cursorY = panelTop + 130;
  titleLines.forEach((line) => {
    ctx.fillText(line, SHARE_CARD_WIDTH / 2, cursorY);
    cursorY += 78;
  });

  // Recipient
  if (project.recipientName) {
    ctx.fillStyle = theme.colors.primary;
    ctx.font = '600 40px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`For ${project.recipientName}`, SHARE_CARD_WIDTH / 2, cursorY + 18);
    cursorY += 62;
  }

  // Message
  ctx.fillStyle = theme.colors.textMuted;
  ctx.font = '400 30px "Plus Jakarta Sans", system-ui, sans-serif';
  const message = 'A Special Digital Surprise Is Waiting for You';
  const messageLines = wrapText(ctx, message, w - 200, 2);
  messageLines.forEach((line) => {
    ctx.fillText(line, SHARE_CARD_WIDTH / 2, cursorY + 30);
    cursorY += 42;
  });

  // QR
  const qrSize = 420;
  const qrDataUrl = await createQrDataUrl(url, qrSize * 2);
  const qrImage = new Image();
  await new Promise<void>((resolve, reject) => {
    qrImage.onload = () => resolve();
    qrImage.onerror = () => reject(new Error('The QR code could not be rendered.'));
    qrImage.src = qrDataUrl;
  });
  const qrY = Math.min(cursorY + 60, panelTop + h - qrSize - 150);
  ctx.fillStyle = '#FFFFFF';
  const pad = 18;
  ctx.beginPath();
  ctx.roundRect(SHARE_CARD_WIDTH / 2 - qrSize / 2 - pad, qrY - pad, qrSize + pad * 2, qrSize + pad * 2, 24);
  ctx.fill();
  ctx.drawImage(qrImage, SHARE_CARD_WIDTH / 2 - qrSize / 2, qrY, qrSize, qrSize);

  // Footer: sender, expiry, branding
  let footerY = qrY + qrSize + 74;
  ctx.fillStyle = theme.colors.text;
  ctx.font = '600 30px "Plus Jakarta Sans", system-ui, sans-serif';
  if (project.senderName) {
    ctx.fillText(`From ${project.senderName}`, SHARE_CARD_WIDTH / 2, footerY);
    footerY += 42;
  }
  ctx.fillStyle = theme.colors.textMuted;
  ctx.font = '400 24px "Plus Jakarta Sans", system-ui, sans-serif';
  if (expiresAt) {
    ctx.fillText(`Link expires ${formatDateLabel(new Date(expiresAt).toISOString())}`, SHARE_CARD_WIDTH / 2, footerY);
    footerY += 36;
  }
  if (project.branding.creatorName) {
    ctx.fillText(project.branding.creatorName, SHARE_CARD_WIDTH / 2, footerY);
  }

  // Watermark
  if (project.branding.watermark) {
    ctx.fillStyle = theme.colors.textMuted;
    ctx.font = '400 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Made with ARTIFEX Studio', SHARE_CARD_WIDTH / 2, SHARE_CARD_HEIGHT - 44);
  }

  return canvas;
}

export async function downloadShareCardPng(input: ShareCardInput): Promise<void> {
  const canvas = await buildShareCardCanvas(input);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The share card could not be encoded.');
  downloadBlob(`artifex-gift-pass-${slug(input.project)}.png`, blob);
}

export async function buildShareCardSvg(input: ShareCardInput): Promise<string> {
  const { project, url, expiresAt } = input;
  const theme = resolveTheme(project.themeId, project.customTheme);
  const qr = await createQrDataUrl(url, 512);
  const title = escapeHtml(project.customTitle || project.title || 'A Special Gift');
  const recipient = project.recipientName ? `For ${escapeHtml(project.recipientName)}` : '';
  const sender = project.senderName ? `From ${escapeHtml(project.senderName)}` : '';
  const expiry = expiresAt
    ? `Link expires ${escapeHtml(formatDateLabel(new Date(expiresAt).toISOString()))}`
    : '';
  const watermark = project.branding.watermark ? 'Made with ARTIFEX Studio' : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_CARD_WIDTH}" height="${SHARE_CARD_HEIGHT}" viewBox="0 0 ${SHARE_CARD_WIDTH} ${SHARE_CARD_HEIGHT}" role="img" aria-label="Gift pass for ${title}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${theme.colors.background}" />
      <stop offset="100%" stop-color="${theme.colors.backgroundAlt}" />
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)" />
  <rect x="64" y="120" width="${SHARE_CARD_WIDTH - 128}" height="${SHARE_CARD_HEIGHT - 216}" rx="42" fill="${theme.colors.surface}" />
  <text x="${SHARE_CARD_WIDTH / 2}" y="78" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="24" font-weight="600" fill="${theme.colors.textMuted}">ARTIFEX STUDIO · GIFT &amp; SURPRISE</text>
  <text x="${SHARE_CARD_WIDTH / 2}" y="250" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="62" font-weight="700" fill="${theme.colors.text}">${title}</text>
  <text x="${SHARE_CARD_WIDTH / 2}" y="316" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="38" font-weight="600" fill="${theme.colors.primary}">${recipient}</text>
  <text x="${SHARE_CARD_WIDTH / 2}" y="374" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="28" fill="${theme.colors.textMuted}">A Special Digital Surprise Is Waiting for You</text>
  <rect x="${SHARE_CARD_WIDTH / 2 - 246}" y="430" width="492" height="492" rx="24" fill="#FFFFFF" />
  <image href="${qr}" x="${SHARE_CARD_WIDTH / 2 - 228}" y="448" width="456" height="456" />
  <text x="${SHARE_CARD_WIDTH / 2}" y="1010" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="30" font-weight="600" fill="${theme.colors.text}">${sender}</text>
  <text x="${SHARE_CARD_WIDTH / 2}" y="1058" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="24" fill="${theme.colors.textMuted}">${expiry}</text>
  <text x="${SHARE_CARD_WIDTH / 2}" y="${SHARE_CARD_HEIGHT - 44}" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="20" fill="${theme.colors.textMuted}">${watermark}</text>
</svg>`;
}

export async function downloadShareCardSvg(input: ShareCardInput): Promise<void> {
  const svg = await buildShareCardSvg(input);
  downloadBlob(
    `artifex-gift-pass-${slug(input.project)}.svg`,
    new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  );
}

function slug(project: GiftProject): string {
  return (
    `${project.title || 'gift'}-${project.recipientName || project.templateId}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'gift'
  );
}

export async function copyShareUrl(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    // Clipboard API needs a secure context and permission; fall back to a
    // temporary selection so the creator can still copy manually.
    try {
      const area = document.createElement('textarea');
      area.value = url;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function canUseWebShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function shareGiftLink(data: { title: string; text: string; url: string }): Promise<boolean> {
  if (!canUseWebShare()) return false;
  try {
    await navigator.share(data);
    return true;
  } catch {
    return false;
  }
}
