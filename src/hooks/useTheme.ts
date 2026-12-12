import { useCallback, useEffect, useState } from 'react';
import {
  THEME_EVENT_NAME,
  THEME_STORAGE_KEY,
  applyTheme,
  getActiveTheme,
  toggleTheme,
  type ThemeMode,
} from '../utils/theme';

export function useTheme(): {
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggle: () => void;
} {
  const [theme, setThemeState] = useState<ThemeMode>(() => getActiveTheme());

  useEffect(() => {
    const current = getActiveTheme();
    applyTheme(current, false);
    setThemeState(current);

    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<ThemeMode>).detail;
      if (detail === 'light' || detail === 'dark') {
        setThemeState(detail);
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY && (event.newValue === 'light' || event.newValue === 'dark')) {
        applyTheme(event.newValue, false);
        setThemeState(event.newValue);
      }
    };

    window.addEventListener(THEME_EVENT_NAME, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT_NAME, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(applyTheme(next, true));
  }, []);

  const toggle = useCallback(() => {
    setThemeState(toggleTheme());
  }, []);

  return { theme, setTheme, toggle };
}
