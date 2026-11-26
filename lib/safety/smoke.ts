/**
 * Sandboxed runtime smoke test.
 *
 * The candidate document runs in a disposable, opaque-origin iframe with the
 * same sandbox flags as the preview (never allow-same-origin). The parent only
 * receives validated, whitelisted messages. A short run is a smoke test, not
 * proof of correctness.
 */
export const SMOKE_CHANNEL = 'artifex-safety-smoke';

export interface SmokeAction {
  label: string;
  ok: boolean;
}

export interface SmokeResult {
  status: 'passed' | 'failed' | 'timeout' | 'unavailable';
  durationMs: number;
  timedOut: boolean;
  errors: string[];
  rejections: string[];
  consoleErrors: string[];
  loadFailures: string[];
  actions: SmokeAction[];
  note: string;
}

export interface SmokeOptions {
  durationMs?: number;
  interactions?: boolean;
  maxActions?: number;
}

const DESTRUCTIVE = /(delete|remove|trash|pay|buy|checkout|purchase|subscribe|submit|reset|clear|wipe|send)/i;

function buildInstrumented(source: string, token: string, options: Required<SmokeOptions>): string {
  const bridge = `
<script data-artifex-smoke="true">
(function () {
  var CHANNEL = ${JSON.stringify(SMOKE_CHANNEL)};
  var TOKEN = ${JSON.stringify(token)};
  var MAX_ACTIONS = ${options.maxActions};
  function send(kind, payload) {
    try {
      window.parent.postMessage({ channel: CHANNEL, token: TOKEN, kind: kind, payload: payload }, '*');
    } catch (error) {
      /* posting is best effort */
    }
  }
  window.addEventListener('error', function (event) {
    if (event && event.target && event.target !== window && event.target.tagName) {
      send('load-failure', { message: String(event.target.tagName) + ' failed to load' });
      return;
    }
    send('error', { message: String((event && event.message) || 'Script error') });
  }, true);
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason;
    send('rejection', { message: String((reason && reason.message) || reason || 'Unhandled rejection') });
  });
  var nativeError = console.error;
  console.error = function () {
    send('console-error', { message: Array.prototype.map.call(arguments, String).join(' ').slice(0, 400) });
    return nativeError.apply(console, arguments);
  };
  function interact() {
    if (!${options.interactions ? 'true' : 'false'}) return;
    var nodes = Array.prototype.slice
      .call(document.querySelectorAll('button, [role="button"], input[type="button"], a[href^="#"]'))
      .filter(function (node) {
        var label = (node.textContent || node.getAttribute('aria-label') || '').trim();
        if (!label || node.disabled) return false;
        return !${DESTRUCTIVE.toString()}.test(label);
      })
      .slice(0, MAX_ACTIONS);
    var done = [];
    nodes.forEach(function (node) {
      var label = (node.textContent || node.getAttribute('aria-label') || '').trim().slice(0, 60);
      var ok = true;
      try { node.click(); } catch (error) { ok = false; }
      done.push({ label: label, ok: ok });
    });
    send('actions', { items: done });
  }
  window.addEventListener('load', function () {
    send('loaded', { readyState: document.readyState });
    setTimeout(interact, 250);
  });
})();
</script>`;

  if (/<head(\s[^>]*)?>/i.test(source)) {
    return source.replace(/<head(\s[^>]*)?>/i, (match) => `${match}\n${bridge}`);
  }
  if (/<html(\s[^>]*)?>/i.test(source)) {
    return source.replace(/<html(\s[^>]*)?>/i, (match) => `${match}\n<head>${bridge}</head>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${bridge}</head><body>${source}</body></html>`;
}

function isValidMessage(event: MessageEvent, frameWindow: Window | null, token: string): boolean {
  if (!frameWindow || event.source !== frameWindow) return false;
  const data = event.data as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') return false;
  return data.channel === SMOKE_CHANNEL && data.token === token;
}

/**
 * Runs the candidate document for a bounded period and reports what the browser
 * actually did. Never mounts into the app DOM: the frame is created offscreen,
 * isolated, and removed afterwards.
 */
export async function runSmokeTest(source: string, options: SmokeOptions = {}): Promise<SmokeResult> {
  const started = Date.now();
  const settings: Required<SmokeOptions> = {
    durationMs: Math.min(Math.max(options.durationMs ?? 3000, 500), 30000),
    interactions: options.interactions ?? false,
    maxActions: Math.min(Math.max(options.maxActions ?? 6, 0), 20),
  };

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      status: 'unavailable',
      durationMs: 0,
      timedOut: false,
      errors: [],
      rejections: [],
      consoleErrors: [],
      loadFailures: [],
      actions: [],
      note: 'Runtime testing needs a browser.',
    };
  }

  const token = `smoke_${Math.random().toString(36).slice(2)}_${Date.now()}`;
  const errors: string[] = [];
  const rejections: string[] = [];
  const consoleErrors: string[] = [];
  const loadFailures: string[] = [];
  const actions: SmokeAction[] = [];
  let loaded = false;

  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('title', 'Artifact smoke test');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1024px;height:768px;opacity:0;pointer-events:none;border:0;';
  frame.srcdoc = buildInstrumented(source, token, settings);

  const onMessage = (event: MessageEvent) => {
    if (!isValidMessage(event, frame.contentWindow, token)) return;
    const data = event.data as { kind?: string; payload?: Record<string, unknown> };
    const message = String(data.payload?.message ?? '').slice(0, 400);
    if (data.kind === 'loaded') loaded = true;
    else if (data.kind === 'error') errors.push(message);
    else if (data.kind === 'rejection') rejections.push(message);
    else if (data.kind === 'console-error') consoleErrors.push(message);
    else if (data.kind === 'load-failure') loadFailures.push(message);
    else if (data.kind === 'actions') {
      const items = (data.payload?.items as SmokeAction[] | undefined) ?? [];
      for (const item of items.slice(0, settings.maxActions)) {
        if (typeof item?.label === 'string') actions.push({ label: item.label, ok: Boolean(item.ok) });
      }
    }
  };

  window.addEventListener('message', onMessage);
  document.body.appendChild(frame);

  await new Promise<void>((resolve) => {
    window.setTimeout(resolve, settings.durationMs);
  });

  window.removeEventListener('message', onMessage);
  frame.remove();

  const durationMs = Date.now() - started;
  const timedOut = !loaded;
  const failed = errors.length > 0 || rejections.length > 0 || loadFailures.length > 0;
  const status: SmokeResult['status'] = failed ? 'failed' : timedOut ? 'timeout' : 'passed';

  const note =
    status === 'failed'
      ? 'The candidate threw errors during the smoke run.'
      : status === 'timeout'
        ? 'The document never signalled load within the smoke window.'
        : `No errors during a ${Math.round(durationMs / 100) / 10}s smoke run. Short runs cannot prove every interaction works.`;

  return {
    status,
    durationMs,
    timedOut,
    errors,
    rejections,
    consoleErrors,
    loadFailures,
    actions,
    note,
  };
}
