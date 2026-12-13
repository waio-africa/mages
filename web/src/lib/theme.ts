/**
 * Light (default) or dark theme, chosen by the visitor and remembered in this browser.
 * The theme is the `data-theme` attribute on <html>; CSS reacts to it.
 */
export type ThemePref = 'light' | 'dark';

const KEY = 'waio-theme';

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'dark' || v === 'light') return v;
  } catch {
    /* storage unavailable */
  }
  return 'light'; // light by default; dark only when the visitor chooses it
}

export function resolvedTheme(pref: ThemePref = getThemePref()): ThemePref {
  return pref;
}

export function applyTheme(pref: ThemePref = getThemePref()): void {
  document.documentElement.setAttribute('data-theme', pref);
}

export function setThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* ignore */
  }
  applyTheme(pref);
  window.dispatchEvent(new CustomEvent('waio-theme-change', { detail: pref }));
}
