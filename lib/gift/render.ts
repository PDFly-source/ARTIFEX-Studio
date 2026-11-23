import type { GiftProject } from '@/types/gift';
import { resolveTheme } from '@/lib/gift/themes';
import { buildGiftStyles, GIFT_RUNTIME_SCRIPT } from '@/lib/gift/runtime';
import { buildTemplateMarkup } from '@/lib/gift/templates';
import { buildVariableMap, escapeHtml, renderVariables } from '@/lib/gift/variables';

/**
 * Turns a Gift Project into a complete, self-contained HTML5 document.
 *
 * The same function feeds the live preview, the sandboxed receiver and the
 * exported file, so what the creator previews is exactly what the recipient
 * gets. Nothing is fetched at runtime: styles, script and media are inline.
 */

export interface RenderGiftOptions {
  /** Adds the standalone export banner comment and full document wrapper. */
  standalone?: boolean;
  /** Rendered inside the document for screen readers before hydration. */
  documentTitle?: string;
}

export function renderGiftMarkup(project: GiftProject): string {
  const theme = resolveTheme(project.themeId, project.customTheme);
  const vars = buildVariableMap(project);
  const markup = buildTemplateMarkup(project);
  return renderVariables(markup, vars);
}

export function renderGiftDocument(project: GiftProject, options: RenderGiftOptions = {}): string {
  const theme = resolveTheme(project.themeId, project.customTheme);
  const title = escapeHtml(project.customTitle || project.title || 'A Special Gift');
  const body = renderGiftMarkup(project);
  const footerNote = options.standalone
    ? '<!-- Standalone ARTIFEX Studio gift. No network requests, no tracking. -->'
    : '';

  return `<!doctype html>
<html lang="en" data-gift-template="${escapeHtml(project.templateId)}" data-gift-theme="${escapeHtml(
    project.themeId
  )}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="robots" content="noindex, nofollow" />
<meta name="color-scheme" content="light dark" />
<meta name="theme-color" content="${escapeHtml(theme.colors.background)}" />
<title>${title}</title>
${footerNote}
<style>${buildGiftStyles(theme)}</style>
</head>
<body>
<main class="g-stage">
  <div class="g-stage-inner">
${body}
  </div>
</main>
<script>${GIFT_RUNTIME_SCRIPT}</script>
</body>
</html>`;
}

/** Inline preview HTML for an iframe `srcDoc`. Identical to the exported file. */
export function renderGiftPreviewDocument(project: GiftProject): string {
  return renderGiftDocument(project, { standalone: false });
}

/** Short, filesystem-safe name used for exports and downloads. */
export function giftFileSlug(project: GiftProject): string {
  const base = `${project.title || 'gift'}-${project.recipientName || project.templateId}`;
  return (
    base
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'artifex-gift'
  );
}
