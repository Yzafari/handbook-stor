import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const ThemeContext = createContext();

const THEME_VALUES = ['light', 'dark', 'auto'];

function systemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredTheme() {
  if (typeof window === 'undefined') return 'auto';
  const saved = window.localStorage.getItem('theme');
  return THEME_VALUES.includes(saved) ? saved : 'auto';
}

export const ThemeProvider = ({ children }) => {
  // `theme` is the user's choice: light | dark | auto.
  const [theme, setThemeState] = useState(readStoredTheme);
  const [resolvedTheme, setResolvedTheme] = useState(() => (
    readStoredTheme() === 'auto' ? systemTheme() : readStoredTheme()
  ));

  // Follow the operating system theme while the user choice is "auto".
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => setResolvedTheme(theme === 'auto' ? (media.matches ? 'dark' : 'light') : theme);
    apply();
    media.addEventListener?.('change', apply);
    return () => media.removeEventListener?.('change', apply);
  }, [theme]);

  // Apply the theme to <html>: data-theme carries the manual choice, the
  // `dark` class keeps Tailwind's dark: variants in sync.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = window.document.documentElement;
    root.dataset.theme = theme;
    root.classList.remove('light', 'dark');
    root.classList.add(resolvedTheme);
    root.style.colorScheme = resolvedTheme;
    window.localStorage.setItem('theme', theme);
  }, [theme, resolvedTheme]);

  const setTheme = useCallback((next) => {
    if (THEME_VALUES.includes(next)) setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const current = prev === 'auto' ? systemTheme() : prev;
      return current === 'light' ? 'dark' : 'light';
    });
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, isDark: resolvedTheme === 'dark', setTheme, toggleTheme }),
    [theme, resolvedTheme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);
