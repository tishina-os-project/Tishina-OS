/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LANGUAGES, translate, type LanguageCode, type MessageKey, type TranslationValues } from '@/i18n';
import { LanguageContext } from '@/language-context';

const STORAGE_KEY = 'tishina-language';
const LANGUAGE_CODES = new Set<string>(LANGUAGES.map(({ code }) => code));

function readSavedLanguage(): LanguageCode | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved && LANGUAGE_CODES.has(saved) ? saved as LanguageCode : null;
  } catch {
    return null;
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode | null>(readSavedLanguage);
  const languageRef = useRef<LanguageCode | null>(language);
  languageRef.current = language;

  const setLanguage = useCallback((next: LanguageCode) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch (error) {
      console.warn('Could not save the language preference.', error);
    }
    languageRef.current = next;
    setLanguageState(next);
  }, []);

  const t = useCallback((key: MessageKey, values?: TranslationValues) => (
    translate(languageRef.current ?? 'en', key, values)
  ), []);

  useEffect(() => {
    document.documentElement.lang = language ?? 'en';
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
