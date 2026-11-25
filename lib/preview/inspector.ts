import { PREVIEW_CHANNEL } from '@/lib/preview/channel';

/**
 * Visual inspector bridge.
 *
 * The inspector runs inside the same opaque-origin sandbox as the preview. It
 * can read its own document and nothing else: no parent DOM, no IndexedDB, no
 * application state. Every message is validated on both ends.
 */

export const INSPECTOR_TYPES = {
  enable: 'inspector:enable',
  disable: 'inspector:disable',
  pick: 'inspector:pick',
} as const;

export interface InspectedElement {
  tag: string;
  id: string | null;
  classes: string[];
  /** Ordinal among siblings with the same tag, for disambiguation. */
  ordinal: number;
  text: string;
  /** Computed values for the properties the quick editor can change. */
  styles: Record<string, string>;
  /** Child element count, for the breadcrumb summary. */
  childCount: number;
}

const STYLE_KEYS = [
  'color',
  'backgroundColor',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomLeftRadius',
  'borderBottomRightRadius',
  'fontSize',
  'width',
  'height',
  'display',
] as const;

const MAX_TEXT = 160;
const MAX_CLASSES = 24;
const MAX_STYLE_VALUE = 80;

function str(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.slice(0, limit) : '';
}

/**
 * Validates a message coming from the preview iframe.
 * Rejects wrong window, channel, token, type or schema.
 */
export function parseValidatedInspectorMessage(
  event: MessageEvent,
  expectedWindow: Window | null | undefined,
  expectedToken: string
): InspectedElement | null {
  if (!expectedWindow || event.source !== expectedWindow) return null;
  const data = event.data as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') return null;
  if (data.channel !== PREVIEW_CHANNEL) return null;
  if (data.token !== expectedToken) return null;
  if (data.type !== INSPECTOR_TYPES.pick) return null;

  const payload = data.payload;
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as Record<string, unknown>;

  // Reject rather than sanitise: a tag that is not a plain element name means
  // the message is not what the inspector sends.
  const tag = str(raw.tag, 40).toLowerCase();
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null;

  const classes = Array.isArray(raw.classes)
    ? raw.classes
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.slice(0, 60))
        .slice(0, MAX_CLASSES)
    : [];

  const styles: Record<string, string> = {};
  const rawStyles = raw.styles;
  if (rawStyles && typeof rawStyles === 'object') {
    for (const key of STYLE_KEYS) {
      const value = (rawStyles as Record<string, unknown>)[key];
      if (typeof value === 'string' && value.length <= MAX_STYLE_VALUE) {
        styles[key] = value;
      }
    }
  }

  const ordinal = typeof raw.ordinal === 'number' && raw.ordinal >= 0 ? Math.floor(raw.ordinal) : 0;
  const childCount =
    typeof raw.childCount === 'number' && raw.childCount >= 0 ? Math.floor(raw.childCount) : 0;

  return {
    tag,
    id: str(raw.id, 80) || null,
    classes,
    ordinal,
    text: str(raw.text, MAX_TEXT).replace(/\s+/g, ' ').trim(),
    styles,
    childCount,
  };
}

/**
 * Parent-to-iframe inspector toggle. Sent with the preview's per-mount token so
 * the iframe ignores anything that did not come from this exact preview.
 */
export function buildInspectorCommand(token: string, type: 'enable' | 'disable'): string {
  return JSON.stringify({ channel: PREVIEW_CHANNEL, token, type: INSPECTOR_TYPES[type] });
}

/**
 * Inspector script injected into the sandboxed document.
 *
 * It only reads its own DOM. Outline drawing uses a single overlay div so the
 * page layout is never modified, and picking never mutates the document.
 */
export function buildInspectorScript(token: string, armed = false): string {
  return `<script data-artifex-inspector="true">
(function() {
  var TOKEN = ${JSON.stringify(token)};
  var CHANNEL = ${JSON.stringify(PREVIEW_CHANNEL)};
  var ARMED = ${armed ? 'true' : 'false'};
  var PICK = ${JSON.stringify(INSPECTOR_TYPES.pick)};
  var ENABLE = ${JSON.stringify(INSPECTOR_TYPES.enable)};
  var DISABLE = ${JSON.stringify(INSPECTOR_TYPES.disable)};
  var STYLE_KEYS = ${JSON.stringify(STYLE_KEYS)};
  var enabled = false;
  var hoverBox = null;
  var selectedBox = null;
  var lastTarget = null;

  function box(color, width) {
    var el = document.createElement('div');
    el.setAttribute('data-artifex-inspector-ui', 'true');
    el.style.position = 'fixed';
    el.style.pointerEvents = 'none';
    el.style.zIndex = '2147483647';
    el.style.border = width + 'px solid ' + color;
    el.style.borderRadius = '3px';
    el.style.transition = 'all 60ms linear';
    el.style.display = 'none';
    el.style.boxSizing = 'border-box';
    document.documentElement.appendChild(el);
    return el;
  }

  function ensureBoxes() {
    if (!hoverBox || !hoverBox.isConnected) hoverBox = box('#4f8cff', 1);
    if (!selectedBox || !selectedBox.isConnected) selectedBox = box('#ff4f8b', 2);
  }

  function place(el, target) {
    if (!target || !target.getBoundingClientRect) {
      el.style.display = 'none';
      return;
    }
    var r = target.getBoundingClientRect();
    el.style.display = 'block';
    el.style.left = Math.max(0, r.left) + 'px';
    el.style.top = Math.max(0, r.top) + 'px';
    el.style.width = Math.max(0, r.width) + 'px';
    el.style.height = Math.max(0, r.height) + 'px';
  }

  function ordinalOf(el) {
    var index = 0;
    var node = el;
    while (node && node.previousElementSibling) {
      node = node.previousElementSibling;
      if (node.tagName && node.tagName.toLowerCase() === el.tagName.toLowerCase()) index++;
    }
    return index;
  }

  function describe(target) {
    var computed = window.getComputedStyle(target);
    var styles = {};
    for (var i = 0; i < STYLE_KEYS.length; i++) {
      styles[STYLE_KEYS[i]] = String(computed[STYLE_KEYS[i]] || '').slice(0, 80);
    }
    return {
      tag: String(target.tagName || '').toLowerCase(),
      id: target.id || null,
      classes: Array.prototype.slice.call(target.classList || []).slice(0, 24),
      ordinal: ordinalOf(target),
      text: String(target.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 160),
      styles: styles,
      childCount: target.children ? target.children.length : 0
    };
  }

  function onMove(event) {
    if (!enabled) return;
    var target = event.target;
    if (!target || target.nodeType !== 1) return;
    if (target.getAttribute && target.getAttribute('data-artifex-inspector-ui')) return;
    ensureBoxes();
    lastTarget = target;
    place(hoverBox, target);
  }

  function onClick(event) {
    if (!enabled) return;
    var target = event.target;
    if (!target || target.nodeType !== 1) return;
    if (target.getAttribute && target.getAttribute('data-artifex-inspector-ui')) return;
    event.preventDefault();
    event.stopPropagation();
    ensureBoxes();
    place(selectedBox, target);
    try {
      window.parent.postMessage(
        { channel: CHANNEL, token: TOKEN, type: PICK, payload: describe(target) },
        '*'
      );
    } catch (error) {
      /* posting is best effort; the parent validates everything anyway */
    }
  }

  function setEnabled(next) {
    enabled = next;
    ensureBoxes();
    if (!next) {
      hoverBox.style.display = 'none';
      selectedBox.style.display = 'none';
      lastTarget = null;
    }
    document.documentElement.style.cursor = next ? 'crosshair' : '';
  }

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.channel !== CHANNEL || data.token !== TOKEN) return;
    if (data.type === ENABLE) setEnabled(true);
    else if (data.type === DISABLE) setEnabled(false);
  });

  if (ARMED) setEnabled(true);

  window.addEventListener('scroll', function () {
    if (!enabled) return;
    if (hoverBox && lastTarget) place(hoverBox, lastTarget);
  }, true);
})();
</script>`;
}
