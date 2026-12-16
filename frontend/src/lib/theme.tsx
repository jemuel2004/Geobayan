'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { THEME_COLOR, THEME_KEY } from './theme-script';

export type Theme = 'light' | 'dark';
/** What the person chose; "system" follows the phone or computer, also while it changes at sunset. */
export type ThemeChoice = Theme | 'system';

const DARK = '(prefers-color-scheme: dark)';
const listeners = new Set<() => void>();
let choice: ThemeChoice | null = null;

function storedChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

const currentChoice = (): ThemeChoice => (choice ??= storedChoice());
const resolve = (c: ThemeChoice): Theme => (c === 'system' ? (window.matchMedia(DARK).matches ? 'dark' : 'light') : c);
const currentTheme = (): Theme => resolve(currentChoice());

function apply(): void {
  const theme = currentTheme();
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => (m.content = THEME_COLOR[theme]));
  listeners.forEach((l) => l());
}

/** Changes the theme; the old page dissolves into the new one where the browser can do that. */
export function chooseTheme(next: ThemeChoice): void {
  const root = document.documentElement;
  const same = root.dataset.theme === resolve(next);
  choice = next;
  try {
    if (next === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
  if (same || !document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
  root.dataset.themeChange = '';
  const done = () => delete root.dataset.themeChange;
  document.startViewTransition(() => flushSync(apply)).finished.then(done, done);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The theme on screen and what was chosen. On the server and during hydration it is the light one. */
export function useTheme(): { theme: Theme; choice: ThemeChoice } {
  return {
    theme: useSyncExternalStore(subscribe, currentTheme, () => 'light'),
    choice: useSyncExternalStore(subscribe, currentChoice, () => 'system'),
  };
}

/** Keeps the page on the right theme: the device changes it, or another tab does. */
export function ThemeSync(): null {
  useLayoutEffect(() => {
    apply();
    const media = window.matchMedia(DARK);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY && e.key !== null) return;
      choice = null;
      apply();
    };
    media.addEventListener('change', apply);
    window.addEventListener('storage', onStorage);
    return () => {
      media.removeEventListener('change', apply);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return null;
}
