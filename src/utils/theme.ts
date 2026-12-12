export type ThemeMode = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'tell-them-theme';
export const THEME_EVENT_NAME = 'tell-them-theme-change';

/**
 * Pure resolution helper for initial theme selection:
 * 1. Explicit persisted preference ('light' | 'dark') wins.
 * 2. Otherwise respect OS prefers-color-scheme: light when true.
 * 3. Default to Tell Them Studio's signature obsidian dark mode.
 */
export function resolveInitialTheme(
  storageValue?: string | null,
  prefersLight = false,
): ThemeMode {
  if (storageValue === 'light' || storageValue === 'dark') {
    return storageValue;
  }
  return prefersLight ? 'light' : 'dark';
}

export function getSystemPrefersLight(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches;
}

export function readStoredTheme(): ThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === 'light' || raw === 'dark' ? raw : null;
  } catch {
    return null;
  }
}

export function getActiveTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (attr === 'light' || attr === 'dark') return attr;
  }
  return resolveInitialTheme(readStoredTheme(), getSystemPrefersLight());
}

export function applyTheme(mode: ThemeMode, persist = true): ThemeMode {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = mode;
    root.classList.toggle('dark', mode === 'dark');
    root.style.colorScheme = mode;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) {
      meta.content = mode === 'light' ? '#f8f9fc' : '#0b1120';
    }
  }
  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      /* private mode / blocked storage */
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ThemeMode>(THEME_EVENT_NAME, { detail: mode }));
  }
  return mode;
}

export function initTheme(): ThemeMode {
  const mode = resolveInitialTheme(readStoredTheme(), getSystemPrefersLight());
  return applyTheme(mode, false);
}

export function toggleTheme(): ThemeMode {
  const next: ThemeMode = getActiveTheme() === 'dark' ? 'light' : 'dark';
  return applyTheme(next, true);
}

/**
 * Tiny synchronous inline script stamped into <head> on static pages & studio.html
 * so the user's light/dark preference applies before first paint (zero FOUC).
 */
export const THEME_INIT_INLINE_SCRIPT =
  `(function(){try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');var m=(s==='light'||s==='dark')?s:(window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');var r=document.documentElement;r.dataset.theme=m;r.classList.toggle('dark',m==='dark');r.style.colorScheme=m;}catch(e){document.documentElement.dataset.theme='dark';document.documentElement.classList.add('dark');}})();`;
