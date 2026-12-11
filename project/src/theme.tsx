import { createContext, useContext, useState, type ReactNode } from 'react';

export type ThemeName = 'classic' | 'obsidian';

type ThemeContextValue = {
  theme: ThemeName;
  setTheme: (theme: ThemeName) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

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

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
