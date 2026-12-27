/*! Създадено от Георги Пенчев / Created by Georgi Penchev */
import { createContext } from 'react';
import type { LanguageCode, MessageKey, TranslationValues } from '@/i18n';

export interface LanguageContextValue {
  language: LanguageCode | null;
  setLanguage: (language: LanguageCode) => void;
  t: (key: MessageKey, values?: TranslationValues) => string;
}

export const LanguageContext = createContext<LanguageContextValue | null>(null);
