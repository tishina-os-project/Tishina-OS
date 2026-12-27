/*! Създадено от Георги Пенчев / Created by Georgi Penchev */
import { createContext } from 'react';

export type ThemeName = 'classic' | 'obsidian';

export type ThemeContextValue = {
  theme: ThemeName;
  setTheme: (theme: ThemeName) => void;
};

export const ThemeContext = createContext<ThemeContextValue | null>(null);
