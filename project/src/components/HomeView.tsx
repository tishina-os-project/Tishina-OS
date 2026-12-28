/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useEffect, useState, useRef } from 'react';
import Wordmark from '@/components/Wordmark';
import HeaderTools, { SilenceButton } from '@/components/HeaderTools';
import { useLanguage } from '@/useLanguage';
import type { Route } from '@/router';
import { searchWeb, type SearchHit } from '@/lib/searxng';

export default function HomeView({
  onOpenChat,
  onSilence,
  initialTerm = '',
}: {
  onNavigate: (to: Route) => void;
  onOpenChat: () => void;
  onSilence: () => void;
  initialTerm?: string;
}) {
  const [term, setTerm] = useState(initialTerm);
  const [results, setResults] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const { t } = useLanguage();

  useEffect(() => () => requestRef.current?.abort(), []);

  const clearResults = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    setResults(null);
    setSearchError(false);
    setSearching(false);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = term.trim();
    if (!raw) {
      clearResults();
      inputRef.current?.focus();
      return;
    }
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    setResults(null);
    setSearchError(false);
    setSearching(true);
    try {
      const payload = await searchWeb(raw, 'general', 1, request.signal);
      if (!request.signal.aborted) setResults(payload.results);
    } catch (error) {
      if (!request.signal.aborted) {
        console.error('Local search failed.', error);
        setSearchError(true);
      }
    } finally {
      if (requestRef.current === request) {
        requestRef.current = null;
        setSearching(false);
      }
    }
  };

  return (
    <div className="home">
      <div className="home-top">
        <SilenceButton onSilence={onSilence} />
        <HeaderTools actionLabel={t('chatLabel')} onAction={onOpenChat} />
      </div>

      <main className="home-main">
        <Wordmark size="home" />

        <form onSubmit={(event) => { void handleSearch(event); }} className="search-form">
          <div className="search-pill">
            <input
              ref={inputRef}
              type="text"
              value={term}
              onChange={(e) => {
                const next = e.target.value;
                setTerm(next);
                clearResults();
              }}
              placeholder={t('localSearchPlaceholder')}
              aria-label={t('localSearchPlaceholder')}
              aria-invalid={searchError}
              aria-describedby={searchError ? 'local-search-error' : undefined}
              autoFocus
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          <div className="home-actions">
            <button type="submit" className="gbtn" disabled={searching}>
              {t('searchLabel')}
            </button>
            {(results !== null || searchError || searching) && (
              <button type="button" className="gbtn" onClick={clearResults}>{t('clearSearchResults')}</button>
            )}
          </div>
          {searching && <p className="home-note" role="status">{t('searching')}</p>}
          {searchError && <p id="local-search-error" className="address-error" role="alert">{t('localSearchBlocked')}</p>}
        </form>
        {results !== null && (
          <section className="home-results" aria-label={t('searchResults')}>
            {results.length > 0 && <p className="home-note">{t('resultLinksBlocked')}</p>}
            {results.length === 0 ? <p>{t('noResults')}</p> : results.map((result) => (
              <article className="result" key={result.url}>
                <span className="result-title">{result.title}</span>
                <div className="result-site">{result.url}</div>
                {result.content && <p>{result.content}</p>}
              </article>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
