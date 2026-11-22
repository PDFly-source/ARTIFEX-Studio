import type {
  CssAnalysisResult,
  DependencyItem,
  DocumentOutlineNode,
  HtmlAnalysisReport,
  HtmlIssue,
  JsAnalysisResult,
} from '@/types';

/**
 * Deterministic fast normalized fingerprint (FNV-1a 64-bit hex pair) so duplicate detection
 * works synchronously offline even if subtle crypto is unavailable in non-HTTPS local contexts.
 */
export function computeSourceFingerprint(source: string): string {
  const normalized = source
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export async function computeSha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return computeSourceFingerprint(text);
}

export function classifyUrlScope(rawUrl: string): DependencyItem['scope'] {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'inline';
  if (/^data:/i.test(trimmed)) return 'data-uri';
  if (/^(https?:)?\/\//i.test(trimmed)) return 'external';
  return 'local';
}

export function computeTextStats(source: string) {
  const byteSize = new TextEncoder().encode(source).length;
  const lineCount = source.length === 0 ? 0 : source.split(/\r\n|\r|\n/).length;
  const trimmed = source.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charCount = source.length;
  return { byteSize, lineCount, wordCount, charCount };
}

/**
 * Parses untrusted HTML inertly using DOMParser (scripts never execute inside DOMParser documents).
 */
export function analyzeHtmlDocument(source: string): HtmlAnalysisReport {
  const qualityIssues: HtmlIssue[] = [];
  const accessibilityIssues: HtmlIssue[] = [];
  const manualA11yChecklist: HtmlIssue[] = [
    {
      id: 'manual-contrast',
      severity: 'info',
      category: 'accessibility',
      title: 'Verify foreground/background color contrast',
      detail:
        'Automated static parsing cannot reliably compute rendered contrast across CSS variables, images, and overlays. Confirm at least 4.5:1 for normal text and 3:1 for large text.',
      checkType: 'manual-review',
    },
    {
      id: 'manual-keyboard',
      severity: 'info',
      category: 'accessibility',
      title: 'Test full keyboard navigation and focus order',
      detail:
        'Tab through interactive controls in Live Preview to verify logical focus order, visible focus outlines, and escape behavior for custom widgets.',
      checkType: 'manual-review',
    },
    {
      id: 'manual-screenreader',
      severity: 'info',
      category: 'accessibility',
      title: 'Check meaningful alt text and ARIA announcements',
      detail:
        'Confirm that non-empty alt text accurately describes image intent and that decorative images use empty alt="" attributes.',
      checkType: 'manual-review',
    },
  ];

  const dependencies: DependencyItem[] = [];
  const outline: DocumentOutlineNode[] = [];

  const trimmed = source.trim();
  const hasDoctype = /^<!doctype\s+html/i.test(trimmed);

  if (!trimmed) {
    return {
      isValidSyntax: false,
      hasDoctype: false,
      detectedTitle: '',
      langAttribute: null,
      elementCount: 0,
      qualityIssues: [
        {
          id: 'empty-source',
          severity: 'warning',
          category: 'structure',
          title: 'HTML source is empty',
          detail: 'Paste or write HTML markup to inspect structure, dependencies, and accessibility.',
          checkType: 'automated',
        },
      ],
      accessibilityIssues: [],
      manualA11yChecklist,
      dependencies: [],
      outline: [],
      css: {
        styleBlockCount: 0,
        inlineStyleCount: 0,
        totalRules: 0,
        importantCount: 0,
        repeatedDeclarations: [],
        issues: [],
      },
      js: {
        inlineScriptCount: 0,
        externalScriptCount: 0,
        scripts: [],
        issues: [],
      },
    };
  }

  if (!hasDoctype) {
    qualityIssues.push({
      id: 'missing-doctype',
      severity: 'warning',
      category: 'structure',
      title: 'Missing <!DOCTYPE html> declaration',
      detail:
        'Without a standard HTML5 DOCTYPE, browsers may render the artifact in quirks mode with inconsistent box-model layout.',
      checkType: 'automated',
    });
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(source, 'text/html');
  const allElements = Array.from(doc.querySelectorAll('*'));
  const htmlEl = doc.documentElement;
  const langAttribute = htmlEl?.getAttribute('lang')?.trim() || null;
  const detectedTitle = doc.querySelector('title')?.textContent?.trim() || '';

  // Basic structural & metadata checks
  if (!detectedTitle) {
    qualityIssues.push({
      id: 'missing-title',
      severity: 'warning',
      category: 'metadata',
      title: 'Missing <title> element',
      detail: 'Add a descriptive <title> inside <head> for standalone HTML exports and accessibility.',
      checkType: 'automated',
    });
    accessibilityIssues.push({
      id: 'a11y-missing-title',
      severity: 'warning',
      category: 'accessibility',
      title: 'Document lacks a descriptive <title>',
      detail: 'Screen readers announce the document title first when opening a standalone HTML file.',
      checkType: 'automated',
    });
  }

  const charsetMeta = doc.querySelector('meta[charset], meta[http-equiv="Content-Type" i]');
  if (!charsetMeta) {
    qualityIssues.push({
      id: 'missing-charset',
      severity: 'info',
      category: 'metadata',
      title: 'Missing <meta charset="utf-8">',
      detail: 'Explicitly declaring UTF-8 encoding prevents character corruption when exported.',
      checkType: 'automated',
    });
  }

  const viewportMeta = doc.querySelector('meta[name="viewport" i]');
  if (!viewportMeta) {
    qualityIssues.push({
      id: 'missing-viewport',
      severity: 'warning',
      category: 'metadata',
      title: 'Missing responsive viewport meta tag',
      detail: 'Add <meta name="viewport" content="width=device-width, initial-scale=1.0"> so mobile previews scale properly.',
      checkType: 'automated',
    });
  }

  if (!langAttribute) {
    accessibilityIssues.push({
      id: 'a11y-missing-lang',
      severity: 'error',
      category: 'accessibility',
      title: 'Missing lang attribute on <html>',
      detail: 'Specify e.g. <html lang="en"> so assistive technologies select the correct pronunciation engine.',
      checkType: 'automated',
    });
  }

  // Duplicate ID detection
  const idCounts = new Map<string, number>();
  allElements.forEach((el) => {
    const id = el.getAttribute('id')?.trim();
    if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
  });
  const duplicateIds = Array.from(idCounts.entries()).filter(([, c]) => c > 1);
  if (duplicateIds.length > 0) {
    qualityIssues.push({
      id: 'duplicate-ids',
      severity: 'error',
      category: 'markup',
      title: `Duplicate element IDs detected (${duplicateIds.length})`,
      detail: `IDs must be unique in a document: ${duplicateIds.map(([id, c]) => `#${id} (${c}×)`).join(', ')}`,
      checkType: 'automated',
    });
  }

  // Deprecated HTML elements
  const deprecatedTags = ['font', 'center', 'marquee', 'blink', 'big', 'strike', 'tt', 'frame', 'frameset'];
  const foundDeprecated = deprecatedTags.filter((tag) => doc.querySelector(tag));
  if (foundDeprecated.length > 0) {
    qualityIssues.push({
      id: 'deprecated-tags',
      severity: 'warning',
      category: 'markup',
      title: `Deprecated HTML elements used: ${foundDeprecated.map((t) => `<${t}>`).join(', ')}`,
      detail: 'Replace legacy presentational tags with modern semantic HTML and CSS.',
      checkType: 'automated',
    });
  }

  // Unbalanced basic tag heuristic
  const openBodyCount = (source.match(/<body[\s>]/gi) || []).length;
  const closeBodyCount = (source.match(/<\/body>/gi) || []).length;
  const isValidSyntax = openBodyCount === closeBodyCount;
  if (!isValidSyntax) {
    qualityIssues.push({
      id: 'unbalanced-body',
      severity: 'error',
      category: 'markup',
      title: 'Unbalanced <body> opening/closing tags',
      detail: `Found ${openBodyCount} opening <body> tag(s) and ${closeBodyCount} closing </body> tag(s).`,
      checkType: 'automated',
    });
  }

  // Images alt check & dependency collection
  const images = Array.from(doc.querySelectorAll('img'));
  let missingAltCount = 0;
  images.forEach((img) => {
    if (!img.hasAttribute('alt')) missingAltCount++;
    const src = img.getAttribute('src');
    if (src) {
      dependencies.push({
        type: 'image',
        url: src,
        scope: classifyUrlScope(src),
        tag: 'img',
        attributes: [img.getAttribute('loading') ? `loading=${img.getAttribute('loading')}` : ''].filter(Boolean),
      });
    }
  });
  if (missingAltCount > 0) {
    accessibilityIssues.push({
      id: 'a11y-img-alt',
      severity: 'error',
      category: 'accessibility',
      title: `${missingAltCount} <img> element${missingAltCount > 1 ? 's' : ''} missing alt attribute`,
      detail: 'Every <img> must include a descriptive alt attribute, or alt="" if purely decorative.',
      checkType: 'automated',
    });
  }

  // Form controls missing accessible labels
  const inputs = Array.from(
    doc.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]), select, textarea')
  );
  let unlabeledInputs = 0;
  inputs.forEach((input) => {
    const id = input.getAttribute('id');
    const hasForLabel = id ? Boolean(doc.querySelector(`label[for="${CSS.escape(id)}"]`)) : false;
    const wrappedInLabel = Boolean(input.closest('label'));
    const hasAria = Boolean(input.getAttribute('aria-label') || input.getAttribute('aria-labelledby'));
    if (!hasForLabel && !wrappedInLabel && !hasAria) unlabeledInputs++;
  });
  if (unlabeledInputs > 0) {
    accessibilityIssues.push({
      id: 'a11y-unlabeled-inputs',
      severity: 'error',
      category: 'accessibility',
      title: `${unlabeledInputs} form control${unlabeledInputs > 1 ? 's' : ''} missing accessible label`,
      detail: 'Associate every input, select, and textarea with a <label for="..."> or aria-label.',
      checkType: 'automated',
    });
  }

  // Empty buttons and links
  const emptyInteractive = Array.from(doc.querySelectorAll('button, a')).filter((el) => {
    const text = el.textContent?.trim() || '';
    const aria = el.getAttribute('aria-label')?.trim() || el.getAttribute('title')?.trim() || '';
    const imgAlt = el.querySelector('img[alt]:not([alt=""])');
    return !text && !aria && !imgAlt;
  });
  if (emptyInteractive.length > 0) {
    accessibilityIssues.push({
      id: 'a11y-empty-interactive',
      severity: 'error',
      category: 'accessibility',
      title: `${emptyInteractive.length} button or link element${emptyInteractive.length > 1 ? 's have' : ' has'} no accessible name`,
      detail: 'Icon-only buttons and links require text content or an aria-label attribute.',
      checkType: 'automated',
    });
  }

  // Heading hierarchy & Document Outline (headings + landmarks)
  const outlineNodes = Array.from(
    doc.querySelectorAll('h1, h2, h3, h4, h5, h6, header, nav, main, section, article, aside, footer')
  );
  let prevHeadingLevel = 0;
  let skippedHeading = false;
  let h1Count = 0;

  outlineNodes.forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      if (level === 1) h1Count++;
      if (prevHeadingLevel > 0 && level > prevHeadingLevel + 1) {
        skippedHeading = true;
      }
      prevHeadingLevel = level;
      outline.push({
        tag,
        level,
        text: el.textContent?.trim().slice(0, 80) || '(empty heading)',
        kind: 'heading',
        idAttr: el.getAttribute('id') || undefined,
      });
    } else {
      const label =
        el.getAttribute('aria-label') ||
        el.querySelector('h1, h2, h3')?.textContent?.trim().slice(0, 60) ||
        el.getAttribute('id') ||
        '';
      outline.push({
        tag,
        level: 0,
        text: label || `<${tag}> landmark`,
        kind: 'landmark',
        idAttr: el.getAttribute('id') || undefined,
      });
    }
  });

  if (skippedHeading) {
    accessibilityIssues.push({
      id: 'a11y-heading-skip',
      severity: 'warning',
      category: 'accessibility',
      title: 'Heading hierarchy skips levels',
      detail: 'Maintain sequential heading order (h1 → h2 → h3) without jumping levels for clear screen-reader navigation.',
      checkType: 'automated',
    });
  }

  if (h1Count === 0 && allElements.length > 6) {
    accessibilityIssues.push({
      id: 'a11y-no-h1',
      severity: 'info',
      category: 'accessibility',
      title: 'No top-level <h1> heading found',
      detail: 'Consider including a single primary <h1> landmark heading describing the page content.',
      checkType: 'automated',
    });
  } else if (h1Count > 1) {
    accessibilityIssues.push({
      id: 'a11y-multi-h1',
      severity: 'info',
      category: 'accessibility',
      title: `Multiple <h1> elements detected (${h1Count})`,
      detail: 'Using one primary <h1> per document generally creates a clearer document outline.',
      checkType: 'automated',
    });
  }

  if (!doc.querySelector('main') && allElements.length > 8) {
    accessibilityIssues.push({
      id: 'a11y-no-main',
      severity: 'info',
      category: 'accessibility',
      title: 'No <main> semantic landmark',
      detail: 'Wrap primary content inside <main> so keyboard and screen-reader users can jump directly to it.',
      checkType: 'automated',
    });
  }

  // Dependencies: <link>, <script>, <iframe>, <audio>, <video>, <source>
  Array.from(doc.querySelectorAll('link[href]')).forEach((link) => {
    const href = link.getAttribute('href') || '';
    const rel = (link.getAttribute('rel') || '').toLowerCase();
    const isFont = rel.includes('font') || /fonts\.googleapis|fonts\.gstatic|\.woff2?|\.ttf|\.otf/i.test(href);
    const type: DependencyItem['type'] = rel.includes('stylesheet')
      ? isFont
        ? 'font'
        : 'stylesheet'
      : isFont
        ? 'font'
        : 'link';
    dependencies.push({
      type,
      url: href,
      scope: classifyUrlScope(href),
      tag: 'link',
      attributes: [rel ? `rel="${rel}"` : ''].filter(Boolean),
    });
  });

  Array.from(doc.querySelectorAll('iframe[src]')).forEach((frame) => {
    const src = frame.getAttribute('src') || '';
    dependencies.push({
      type: 'iframe',
      url: src,
      scope: classifyUrlScope(src),
      tag: 'iframe',
      attributes: [frame.hasAttribute('sandbox') ? 'sandbox' : 'no-sandbox'],
    });
  });

  Array.from(doc.querySelectorAll('video[src], audio[src], source[src]')).forEach((media) => {
    const src = media.getAttribute('src') || '';
    dependencies.push({
      type: 'media',
      url: src,
      scope: classifyUrlScope(src),
      tag: media.tagName.toLowerCase(),
      attributes: [],
    });
  });

  // CSS Inspector
  const styleBlocks = Array.from(doc.querySelectorAll('style'));
  const inlineStyleEls = Array.from(doc.querySelectorAll('[style]'));
  const cssIssues: HtmlIssue[] = [];
  const declCounts = new Map<string, number>();
  let totalRules = 0;
  let importantCount = 0;

  styleBlocks.forEach((styleEl) => {
    const cssText = styleEl.textContent || '';
    // Detect @import external URLs inside CSS
    const importMatches = cssText.matchAll(/@import\s+(?:url\()?['"]?([^'")\s]+)['"]?\)?/gi);
    for (const match of importMatches) {
      if (match[1]) {
        dependencies.push({
          type: /fonts/i.test(match[1]) ? 'font' : 'stylesheet',
          url: match[1],
          scope: classifyUrlScope(match[1]),
          tag: 'style @import',
          attributes: [],
        });
      }
    }

    const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
    const ruleBlocks = stripped.match(/[^{}]+\{[^{}]*\}/g) || [];
    totalRules += ruleBlocks.length;

    ruleBlocks.forEach((block) => {
      const bodyMatch = block.match(/\{([\s\S]*)\}/);
      if (!bodyMatch) return;
      const decls = bodyMatch[1]
        .split(';')
        .map((d) => d.trim())
        .filter(Boolean);
      decls.forEach((decl) => {
        if (/!important/i.test(decl)) importantCount++;
        const normalized = decl.replace(/\s+/g, ' ').toLowerCase();
        if (normalized.includes(':')) {
          declCounts.set(normalized, (declCounts.get(normalized) || 0) + 1);
        }
      });
    });
  });

  inlineStyleEls.forEach((el) => {
    const st = el.getAttribute('style') || '';
    if (/!important/i.test(st)) importantCount++;
  });

  const repeatedDeclarations = Array.from(declCounts.entries())
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([declaration, count]) => ({ declaration, count }));

  if (inlineStyleEls.length > 10) {
    cssIssues.push({
      id: 'css-many-inline',
      severity: 'info',
      category: 'css',
      title: `${inlineStyleEls.length} elements use inline style attributes`,
      detail: 'Moving repeated inline styles into a <style> block improves maintainability and reduces document size.',
      checkType: 'automated',
    });
  }
  if (importantCount > 4) {
    cssIssues.push({
      id: 'css-important-overuse',
      severity: 'warning',
      category: 'css',
      title: `Frequent !important usage (${importantCount} occurrences)`,
      detail: 'Excessive !important declarations make CSS specificity harder to debug and override.',
      checkType: 'automated',
    });
  }
  if (repeatedDeclarations.length > 0) {
    cssIssues.push({
      id: 'css-repeated-decls',
      severity: 'info',
      category: 'css',
      title: `${repeatedDeclarations.length} CSS declaration(s) repeated 3+ times`,
      detail: 'Consider extracting repeated values into CSS custom properties (:root variables) or shared utility classes.',
      checkType: 'automated',
    });
  }

  const css: CssAnalysisResult = {
    styleBlockCount: styleBlocks.length,
    inlineStyleCount: inlineStyleEls.length,
    totalRules,
    importantCount,
    repeatedDeclarations,
    issues: cssIssues,
  };

  // JavaScript Resource Inspector (pure static analysis, never executes code)
  const scriptEls = Array.from(doc.querySelectorAll('script'));
  const jsIssues: HtmlIssue[] = [];
  const scripts: JsAnalysisResult['scripts'] = [];
  let inlineScriptCount = 0;
  let externalScriptCount = 0;

  scriptEls.forEach((script, idx) => {
    const src = script.getAttribute('src') || undefined;
    const type = script.getAttribute('type') || 'text/javascript';
    const isAsync = script.hasAttribute('async');
    const isDefer = script.hasAttribute('defer');
    const code = script.textContent || '';
    const flags: string[] = [];

    if (src) {
      externalScriptCount++;
      dependencies.push({
        type: 'script',
        url: src,
        scope: classifyUrlScope(src),
        tag: 'script',
        attributes: [isAsync ? 'async' : '', isDefer ? 'defer' : '', type !== 'text/javascript' ? `type=${type}` : ''].filter(Boolean),
      });
      if (!isAsync && !isDefer && type !== 'module' && script.closest('head')) {
        flags.push('render-blocking-head');
      }
      if (!script.hasAttribute('integrity') && classifyUrlScope(src) === 'external') {
        flags.push('no-sri-integrity');
      }
    } else {
      inlineScriptCount++;
      if (/\beval\s*\(/.test(code)) flags.push('uses-eval');
      if (/document\.write\s*\(/.test(code)) flags.push('uses-document-write');
      if (/\.innerHTML\s*=/.test(code)) flags.push('writes-innerHTML');
      if (/\bfetch\s*\(|XMLHttpRequest/.test(code)) flags.push('network-api');
      if (/localStorage|sessionStorage|indexedDB/.test(code)) flags.push('storage-api');
    }

    scripts.push({
      index: idx + 1,
      kind: src ? 'external' : 'inline',
      src,
      type,
      async: isAsync,
      defer: isDefer,
      byteSize: new TextEncoder().encode(code).length,
      flags,
    });
  });

  if (scripts.some((s) => s.flags.includes('render-blocking-head'))) {
    jsIssues.push({
      id: 'js-render-blocking',
      severity: 'warning',
      category: 'script',
      title: 'Render-blocking <script> in <head>',
      detail: 'External scripts inside <head> without defer, async, or type="module" block HTML parsing.',
      checkType: 'automated',
    });
  }
  if (scripts.some((s) => s.flags.includes('uses-eval') || s.flags.includes('uses-document-write'))) {
    jsIssues.push({
      id: 'js-risky-api',
      severity: 'warning',
      category: 'script',
      title: 'Potentially unsafe JavaScript pattern detected (eval / document.write)',
      detail: 'Avoid eval() and document.write() for safer, predictable execution inside sandboxed artifacts.',
      checkType: 'automated',
    });
  }
  if (scripts.some((s) => s.flags.includes('no-sri-integrity'))) {
    jsIssues.push({
      id: 'js-no-sri',
      severity: 'info',
      category: 'privacy',
      title: 'External script lacks Subresource Integrity (integrity attribute)',
      detail: 'Third-party scripts loaded from remote URLs will not work offline and cannot be verified without SRI.',
      checkType: 'automated',
    });
  }

  const js: JsAnalysisResult = {
    inlineScriptCount,
    externalScriptCount,
    scripts,
    issues: jsIssues,
  };

  return {
    isValidSyntax,
    hasDoctype,
    detectedTitle,
    langAttribute,
    elementCount: allElements.length,
    qualityIssues,
    accessibilityIssues,
    manualA11yChecklist,
    dependencies,
    outline,
    css,
    js,
  };
}

/**
 * Clean client-side HTML formatter (indents HTML tags cleanly while preserving <pre>, <style>, <script> contents).
 */
export function formatHtmlSource(source: string, tabSize: 2 | 4 = 2): string {
  const indentUnit = ' '.repeat(tabSize);
  const voidTags = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr',
  ]);

  const preserved: string[] = [];
  const placeholderSource = source.replace(
    /<(script|style|pre|textarea)(\b[^>]*)>([\s\S]*?)<\/\1>/gi,
    (match) => {
      const idx = preserved.push(match) - 1;
      return `\n__ARTIFEX_PRESERVE_${idx}__\n`;
    }
  );

  const tokens = placeholderSource
    .replace(/>\s+</g, '>\n<')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  let depth = 0;
  const output: string[] = [];

  for (const token of tokens) {
    if (token.startsWith('__ARTIFEX_PRESERVE_') && token.endsWith('__')) {
      const idx = Number(token.slice('__ARTIFEX_PRESERVE_'.length, -2));
      const original = preserved[idx] ?? '';
      output.push(`${indentUnit.repeat(depth)}${original.trim()}`);
      continue;
    }

    const isClosing = /^<\/[a-zA-Z]/.test(token);
    if (isClosing && depth > 0) {
      depth--;
    }

    output.push(`${indentUnit.repeat(depth)}${token}`);

    const openMatch = token.match(/^<([a-zA-Z0-9-]+)(?:\s[^>]*)?>/);
    const isSelfClosing = /\/>$/.test(token) || /^<!/.test(token) || /^<\?/.test(token);
    const hasInlineClose =
      openMatch && new RegExp(`</${openMatch[1]}\\s*>$`, 'i').test(token);

    if (openMatch && !isClosing && !isSelfClosing && !hasInlineClose) {
      const tagName = openMatch[1].toLowerCase();
      if (!voidTags.has(tagName)) {
        depth++;
      }
    }
  }

  return output.join('\n') + '\n';
}

/**
 * Generates an inert, zero-script SVG data-URL preview thumbnail reflecting the artifact's
 * real structure, title, palette hints, and element metrics.
 */
export function generateArtifactThumbnail(title: string, source: string): string {
  const safeEsc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const colorMatches = source.match(/#[0-9a-fA-F]{6}\b/g) || [];
  const uniqueColors = Array.from(new Set(colorMatches.map((c) => c.toUpperCase()))).slice(0, 3);
  const accentA = uniqueColors[0] || '#7657FF';
  const accentB = uniqueColors[1] || '#28D7E5';

  const headingMatch = source.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const cleanHeading = headingMatch
    ? headingMatch[1].replace(/<[^>]+>/g, '').trim().slice(0, 34)
    : title.slice(0, 34) || 'Untitled Artifact';

  const lines = source.split(/\r\n|\r|\n/).length;
  const hasStyle = /<style[\s>]/i.test(source);
  const hasScript = /<script[\s>]/i.test(source);
  const tagBadge = [hasStyle ? 'CSS' : null, hasScript ? 'JS' : null, `${lines}L`]
    .filter(Boolean)
    .join(' · ');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#10182A"/>
      <stop offset="100%" stop-color="#0B1020"/>
    </linearGradient>
    <linearGradient id="a" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${safeEsc(accentA)}"/>
      <stop offset="100%" stop-color="${safeEsc(accentB)}"/>
    </linearGradient>
  </defs>
  <rect width="480" height="270" fill="url(#g)"/>
  <rect x="20" y="20" width="440" height="230" rx="12" fill="#141E32" stroke="#26334B" stroke-width="1.5"/>
  <rect x="20" y="20" width="440" height="30" rx="12" fill="#1A2740"/>
  <rect x="20" y="38" width="440" height="12" fill="#1A2740"/>
  <circle cx="38" cy="35" r="4" fill="#F16C7A" opacity="0.8"/>
  <circle cx="52" cy="35" r="4" fill="#F5B94C" opacity="0.8"/>
  <circle cx="66" cy="35" r="4" fill="#25C58A" opacity="0.8"/>
  <text x="444" y="39" text-anchor="end" fill="#A6B2C8" font-family="monospace" font-size="11">${safeEsc(tagBadge)}</text>
  <rect x="40" y="72" width="120" height="6" rx="3" fill="url(#a)"/>
  <text x="40" y="106" fill="#F4F6FC" font-family="sans-serif" font-weight="600" font-size="18">${safeEsc(cleanHeading)}</text>
  <rect x="40" y="128" width="240" height="10" rx="4" fill="#26334B"/>
  <rect x="40" y="148" width="185" height="10" rx="4" fill="#1E2B45"/>
  <rect x="40" y="180" width="124" height="48" rx="8" fill="#1A2740" stroke="#26334B"/>
  <rect x="178" y="180" width="124" height="48" rx="8" fill="#1A2740" stroke="#26334B"/>
  <rect x="316" y="180" width="124" height="48" rx="8" fill="#1A2740" stroke="#26334B"/>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
