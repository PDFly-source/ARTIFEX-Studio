import type { PreviewConsoleEntry, ScriptPermissionMode } from '@/types';
import { PREVIEW_CHANNEL } from '@/lib/preview/channel';
import { buildInspectorScript } from '@/lib/preview/inspector';

export { PREVIEW_CHANNEL };

/**
 * Computes the strict iframe sandbox attribute.
 * SECURITY INVARIANT: Never combine allow-scripts and allow-same-origin.
 * This guarantees the preview document executes in an opaque (null) origin
 * and cannot read or mutate the host application's IndexedDB, localStorage, or DOM.
 */
export function getSandboxAttribute(mode: ScriptPermissionMode): string {
  if (mode === 'sandboxed-scripts') {
    return 'allow-scripts allow-forms allow-modals';
  }
  return 'allow-forms';
}

function buildConsoleBridgeScript(token: string): string {
  // Self-contained, rate-limited console & runtime error reporter inside the opaque iframe.
  return `<script data-artifex-bridge="true">
(function() {
  var TOKEN = ${JSON.stringify(token)};
  var CHANNEL = ${JSON.stringify(PREVIEW_CHANNEL)};
  var sentCount = 0;
  var MAX_MESSAGES = 200;

  function safeStringify(val) {
    if (typeof val === 'string') return val.slice(0, 1200);
    if (val instanceof Error) return (val.name + ': ' + val.message).slice(0, 1200);
    try {
      return JSON.stringify(val).slice(0, 1200);
    } catch (e) {
      return String(val).slice(0, 1200);
    }
  }

  function post(level, args, source) {
    if (sentCount >= MAX_MESSAGES) return;
    sentCount++;
    try {
      var message = Array.prototype.slice.call(args).map(safeStringify).join(' ');
      window.parent.postMessage({
        channel: CHANNEL,
        token: TOKEN,
        level: level,
        message: message,
        source: source || 'preview',
        timestamp: Date.now()
      }, '*');
    } catch (e) {}
  }

  ['log', 'info', 'warn', 'error'].forEach(function(lvl) {
    var orig = console[lvl];
    console[lvl] = function() {
      post(lvl, arguments, 'console.' + lvl);
      if (typeof orig === 'function') {
        try { orig.apply(console, arguments); } catch (e) {}
      }
    };
  });

  window.addEventListener('error', function(ev) {
    var loc = ev.lineno ? ' (line ' + ev.lineno + ')' : '';
    post('error', [(ev.message || 'Runtime error') + loc], 'window.onerror');
  });

  window.addEventListener('unhandledrejection', function(ev) {
    post('error', ['Unhandled Promise Rejection: ' + safeStringify(ev.reason)], 'unhandledrejection');
  });
})();
</script>`;
}

/**
 * Wraps untrusted user HTML into a hardened srcDoc string.
 * - Optional strict CSP meta tag blocking external network loads when blockExternalResources is true.
 * - Optional console/error bridge script ONLY when scriptMode === 'sandboxed-scripts'.
 */
export function buildSandboxedSrcDoc(params: {
  source: string;
  scriptMode: ScriptPermissionMode;
  blockExternalResources: boolean;
  nonceToken: string;
  /** Arms the visual inspector inside the frame when scripts are allowed. */
  inspect?: boolean;
}): string {
  const { source, scriptMode, blockExternalResources, nonceToken, inspect = false } = params;
  const trimmed = source.trim();

  if (!trimmed) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
      body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0B1020;color:#A6B2C8;font-family:system-ui,sans-serif;font-size:14px;text-align:center;padding:24px}
    </style></head><body><div>Preview canvas is ready. Enter HTML in the editor to render it here.</div></body></html>`;
  }

  const cspMeta = blockExternalResources
    ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src ${
        scriptMode === 'sandboxed-scripts' ? "'unsafe-inline'" : "'none'"
      }; img-src data: blob:; font-src data:; media-src data: blob:;">`
    : scriptMode === 'safe-static'
      ? `<meta http-equiv="Content-Security-Policy" content="script-src 'none';">`
      : '';

  const bridge =
    scriptMode === 'sandboxed-scripts' ? buildConsoleBridgeScript(nonceToken) : '';
  // Inspect mode is baked into the document so the inspector is armed at load.
  // A parent postMessage still toggles it live, but arming does not depend on
  // the frame being addressable at the moment the toggle is pressed.
  const inspector =
    scriptMode === 'sandboxed-scripts' ? buildInspectorScript(nonceToken, inspect) : '';

  const injection = `${cspMeta}${bridge}${inspector}`;
  if (!injection) return source;

  if (/<head(\s[^>]*)?>/i.test(source)) {
    return source.replace(/<head(\s[^>]*)?>/i, (match) => `${match}\n${injection}\n`);
  }
  if (/<html(\s[^>]*)?>/i.test(source)) {
    return source.replace(/<html(\s[^>]*)?>/i, (match) => `${match}\n<head>${injection}</head>\n`);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${injection}</head><body>${source}</body></html>`;
}

/**
 * Validates incoming postMessage events from a sandboxed preview iframe.
 * Rejects messages that do not match the expected iframe Window, channel, token, or schema.
 */
export function parseValidatedPreviewMessage(
  event: MessageEvent,
  expectedWindow: Window | null | undefined,
  expectedToken: string
): PreviewConsoleEntry | null {
  if (!expectedWindow || event.source !== expectedWindow) return null;
  const data = event.data;
  if (!data || typeof data !== 'object') return null;
  if (data.channel !== PREVIEW_CHANNEL) return null;
  if (data.token !== expectedToken) return null;

  const validLevels = new Set(['log', 'info', 'warn', 'error']);
  const level = validLevels.has(data.level)
    ? (data.level as PreviewConsoleEntry['level'])
    : 'log';

  const message =
    typeof data.message === 'string' ? data.message.slice(0, 1200) : String(data.message ?? '');
  const source = typeof data.source === 'string' ? data.source.slice(0, 64) : 'preview';
  const timestamp = typeof data.timestamp === 'number' ? data.timestamp : Date.now();

  return {
    id: `${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
    level,
    message,
    source,
    timestamp,
  };
}
