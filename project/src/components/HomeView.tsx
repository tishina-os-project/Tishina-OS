/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useState, useRef } from 'react';
import Wordmark from '@/components/Wordmark';
import HeaderTools from '@/components/HeaderTools';
import { useLanguage } from '@/useLanguage';
import type { Route } from '@/router';
import { toDirectUrl } from '@/lib/directUrl';

export default function HomeView({
  onOpenChat,
  initialTerm = '',
}: {
  onNavigate: (to: Route) => void;
  onOpenChat: () => void;
  initialTerm?: string;
}) {
  const [term, setTerm] = useState(initialTerm);
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { t } = useLanguage();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = term.trim();
    if (!raw) {
      setInvalid(false);
      inputRef.current?.focus();
      return;
    }
    const direct = toDirectUrl(raw);
    if (direct) {
      window.location.href = direct;
      return;
    }
    setInvalid(true);
    inputRef.current?.focus();
  };

  return (
    <div className="home">
      <div className="home-top">
        <HeaderTools actionLabel={t('chatLabel')} onAction={onOpenChat} />
      </div>

      <main className="home-main">
        <Wordmark size="home" />

        <form onSubmit={handleSearch} className="search-form">
          <div className="search-pill">
            <input
              ref={inputRef}
              type="text"
              value={term}
              onChange={(e) => {
                const next = e.target.value;
                setTerm(next);
                if (!next.trim() || toDirectUrl(next)) setInvalid(false);
              }}
              placeholder={t('addressPlaceholder')}
              aria-label={t('addressPlaceholder')}
              aria-invalid={invalid}
              aria-describedby={invalid ? 'address-error' : undefined}
              autoFocus
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          {invalid && <p id="address-error" className="address-error" role="alert">{t('addressError')}</p>}
          <div className="home-actions">
            <button type="submit" className="gbtn">
              {t('openAddress')}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
