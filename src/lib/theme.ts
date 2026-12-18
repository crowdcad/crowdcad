'use client';

import { useCallback, useEffect, useState } from 'react';
import { THEME_KEY as KEY, THEME_QUERY as QUERY } from './themeScript';

/**
 * Light, dark, or the device's setting. Kept per browser in localStorage("ccad-theme") and applied as the
 * `dark` class plus data-theme on <html>, before paint by THEME_INIT_SCRIPT (both root layouts). Dark when
 * nothing is saved. Picked in Profile > Preferences, or the mobile menu.
 */
export type ThemePref = 'light' | 'dark' | 'system';

const CHANGED = 'ccad-theme-change';

export const THEME_OPTIONS: { value: ThemePref; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'system' ? v : 'dark';
  } catch {
    return 'dark';
  }
}

function applyTheme(pref: ThemePref) {
  const dark = pref === 'system' ? window.matchMedia(QUERY).matches : pref !== 'light';
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
}

export function setThemePref(pref: ThemePref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    // Private mode / restricted storage: applies for this page only.
  }
  applyTheme(pref);
  window.dispatchEvent(new Event(CHANGED));
}

/** The saved choice, kept current (another tab's change too). */
export function useThemePref(): [ThemePref, (pref: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>('dark');
  useEffect(() => {
    const read = () => setPref(getThemePref());
    const fromOtherTab = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      applyTheme(getThemePref());
      read();
    };
    read();
    window.addEventListener(CHANGED, read);
    window.addEventListener('storage', fromOtherTab);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener('storage', fromOtherTab);
    };
  }, []);
  const set = useCallback((p: ThemePref) => setThemePref(p), []);
  return [pref, set];
}
