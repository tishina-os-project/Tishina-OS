/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { createContext } from 'react';
import type { LanguageCode, MessageKey, TranslationValues } from '@/i18n';

export interface LanguageContextValue {
  language: LanguageCode | null;
  setLanguage: (language: LanguageCode) => void;
  t: (key: MessageKey, values?: TranslationValues) => string;
}

export const LanguageContext = createContext<LanguageContextValue | null>(null);
