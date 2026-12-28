/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useState } from 'react';
import { Languages, Moon, Sun } from 'lucide-react';
import { LANGUAGES } from '@/i18n';
import { useLanguage } from '@/useLanguage';
import { type ThemeName } from '@/theme';
import { useTheme } from '@/useTheme';

const MODES: {
  id: ThemeName;
  labelKey: 'classicLight' | 'obsidianDark';
  icon: typeof Sun;
}[] = [
  { id: 'classic', labelKey: 'classicLight', icon: Sun },
  { id: 'obsidian', labelKey: 'obsidianDark', icon: Moon },
];

export default function HeaderTools({
  actionLabel,
  onAction,
}: {
  actionLabel: string;
  onAction: () => void;
}) {
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);

  return (
    <div className="header-tools">
      <div className="theme-switch" role="group" aria-label={t('colorTheme')}>
        {MODES.map((mode) => (
          <button
            key={mode.id}
            type="button"
            aria-pressed={theme === mode.id}
            aria-label={t(mode.labelKey)}
            title={t(mode.labelKey)}
            onClick={() => setTheme(mode.id)}
          >
            <mode.icon size={14} aria-hidden="true" />
            <span className="sr-only">{t(mode.labelKey)}</span>
          </button>
        ))}
      </div>
      <div className="language-control">
        <button
          type="button"
          className="language-toggle"
          aria-label={t('changeLanguage')}
          aria-expanded={languageMenuOpen}
          aria-haspopup="menu"
          onClick={() => setLanguageMenuOpen((open) => !open)}
        >
          <Languages size={16} aria-hidden="true" />
          <span>{language?.toUpperCase()}</span>
        </button>
        {languageMenuOpen && (
          <div
            className="language-menu"
            role="menu"
            aria-label={t('languageMenu')}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setLanguageMenuOpen(false);
            }}
          >
            {LANGUAGES.map(({ code, nativeName }) => (
              <button
                key={code}
                type="button"
                role="menuitemradio"
                aria-checked={language === code}
                onClick={() => {
                  setLanguage(code);
                  setLanguageMenuOpen(false);
                }}
              >
                {nativeName}
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" className="chat-link" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}

export function SilenceButton({ onSilence }: { onSilence: () => void }) {
  const { t } = useLanguage();
  return <button type="button" className="silence-button" onClick={onSilence}>{t('silence')}</button>;
}
