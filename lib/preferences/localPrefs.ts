/**
 * Lightweight preference mirror in LocalStorage.
 *
 * IndexedDB (via Dexie) remains the source of truth for workspace settings, but
 * reading it is asynchronous - the first paint would otherwise happen before the
 * theme is known, which flashes a light page for dark-theme users. These values
 * are tiny, non-critical display preferences, so they are mirrored here and read
 * synchronously by the bootstrap script in app/layout.tsx.
 *
 * Nothing sensitive, and no artifact content, is ever written to LocalStorage.
 */

export const LOCAL_PREFS_KEY = 'artifex:prefs';

export interface LocalPrefs {
  theme?: 'dark' | 'light' | 'system';
  accent?: string;
  density?: string;
  editorFontSize?: number;
  editorLineWrap?: boolean;
  editorTabSize?: number;
}

export function readLocalPrefs(): LocalPrefs {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as LocalPrefs) : {};
  } catch {
    return {};
  }
}

export function writeLocalPrefs(patch: LocalPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    const next = { ...readLocalPrefs(), ...patch };
    window.localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable (private mode, blocked cookies). The app still
    // works - preferences simply fall back to the IndexedDB copy.
  }
}

/** Runs before first paint: applies the last known theme/accent to <html>. */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{
var raw=localStorage.getItem('${LOCAL_PREFS_KEY}');
var p=raw?JSON.parse(raw):{};
var t=p.theme||'dark';
var dark=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.classList.toggle('dark',dark);
if(p.accent){document.documentElement.setAttribute('data-accent',p.accent);}
if(p.density){document.documentElement.setAttribute('data-density',p.density);}
}catch(e){}})();`;
