import { useState, useRef } from 'react';
import { Search, Globe } from 'lucide-react';
import Wordmark from '@/components/Wordmark';
import HeaderTools from '@/components/HeaderTools';
import { useLanguage } from '@/i18n';
import { searchRoute, type Route } from '@/router';
import { toDirectUrl } from '@/lib/directUrl';

export default function HomeView({
  onNavigate,
  onOpenChat,
}: {
  onNavigate: (to: Route) => void;
  onOpenChat: () => void;
}) {
  const [term, setTerm] = useState('');
  const [luckyLoading, setLuckyLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { t } = useLanguage();

  const handleSearch = (e?: React.FormEvent, lucky = false) => {
    if (e) e.preventDefault();
    const raw = term.trim();
    if (!raw) {
      inputRef.current?.focus();
      return;
    }
    const direct = toDirectUrl(raw);
    if (direct) {
      window.location.href = direct;
      return;
    }
    if (lucky) {
      setLuckyLoading(true);
      onNavigate(searchRoute(raw, 'general', 1, true));
      return;
    }
    onNavigate(searchRoute(raw, 'general', 1, false));
  };

  return (
    <div className="home">
      <div className="home-top">
        <HeaderTools actionLabel="Bezglas Chat" onAction={onOpenChat} />
      </div>

      <main className="home-main">
        <Wordmark size="home" />

        <form onSubmit={(e) => handleSearch(e, false)} className="search-form">
          <div className="search-pill">
            <span className="search-icon-btn">
              <Search size={18} />
            </span>
            <input
              ref={inputRef}
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={t('searchPlaceholder')}
              autoFocus
              spellCheck={false}
              autoComplete="off"
            />
          </div>

          <div className="home-actions">
            <button type="submit" className="gbtn">
              {t('searchAction')}
            </button>
            <button
              type="button"
              className="gbtn"
              disabled={luckyLoading}
              onClick={() => handleSearch(undefined, true)}
            >
              {luckyLoading ? t('opening') : t('luckyAction')}
            </button>
          </div>
          <p className="home-note">{t('privacyTip')}</p>
        </form>

        <div className="home-note">
          <p className="flex items-center justify-center gap-2">
            <Globe size={14} className="text-emerald-500" />
            {t('localEngineNote')}
          </p>
        </div>
      </main>

      <footer className="home-footer">
        <span>
          <strong>Tishina Search</strong>
          <span className="hidden sm:inline">· {t('localMetasearch')}</span>
        </span>
        <span>
          <a href="https://searxng.org" target="_blank" rel="noreferrer" className="hover:underline">
            SearXNG Core
          </a>
          <a href="#privacy" onClick={(e) => { e.preventDefault(); alert(t('privacyNotice')); }} className="hover:underline">
            {t('privacy')}
          </a>
        </span>
        <span className="creator-credit">{t('createdBy')}</span>
      </footer>
    </div>
  );
}
