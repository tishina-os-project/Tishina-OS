/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useState, type ReactNode } from 'react';
import { ThemeContext, type ThemeName } from '@/theme';

function readTheme(): ThemeName {
  return document.documentElement.dataset.theme === 'obsidian' ? 'obsidian' : 'classic';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(readTheme);

  const setTheme = (next: ThemeName) => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('tishina-theme', next);
    } catch {
      /* preference stays for this tab only */
    }
    setThemeState(next);
  };

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}
