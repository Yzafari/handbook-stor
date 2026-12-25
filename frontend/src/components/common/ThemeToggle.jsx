import React from 'react';
import { useTheme } from '../../context/ThemeContext';

// Cycles between the three manual states: light -> dark -> auto (system).
const NEXT_LABEL = { light: 'تیره', dark: 'خودکار (سیستم)', auto: 'روشن' };

export const ThemeToggle = () => {
  const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();

  // A single click toggles light/dark (keeps the old behavior); long-press or
  // the profile selector can also pick auto.
  const handleClick = () => {
    if (theme === 'auto') {
      // First click switches away from auto to the opposite of the system theme.
      setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
      return;
    }
    toggleTheme();
  };

  const handleAuto = () => setTheme('auto');

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={handleClick}
        className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        title={`تغییر حالت روشن/تاریک (فعلی: ${theme === 'auto' ? 'خودکار' : theme === 'dark' ? 'تیره' : 'روشن'})`}
        aria-label="تغییر حالت روشن/تاریک"
      >
        {resolvedTheme === 'dark' ? '☀️' : '🌙'}
      </button>
      <button
        type="button"
        onClick={handleAuto}
        className={`rounded-lg border px-2 py-2 text-[11px] font-bold transition-colors ${
          theme === 'auto'
            ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-200'
            : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
        }`}
        title={`همگام با سیستم؛ بعدی: ${NEXT_LABEL[theme] || ''}`}
      >
        خودکار
      </button>
    </span>
  );
};

export default ThemeToggle;
