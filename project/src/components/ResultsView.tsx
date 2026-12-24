import { useEffect, useRef, useState } from 'react';
import { Image, Newspaper, Play, Search } from 'lucide-react';
import HeaderTools from '@/components/HeaderTools';
import Wordmark from '@/components/Wordmark';
import { useLanguage } from '@/i18n';
import { searchRoute, type Category, type Route } from '@/router';
import {
  breadcrumb,
  hostnameOf,
  searchOpenSources,
  searchWeb,
  SearchEngineError,
  type SearchHit,
  type SearchPayload,
} from '@/lib/searxng';
import { toDirectUrl } from '@/lib/directUrl';
import { duckDuckGoUrl, localSearchAvailable } from '@/lib/searchFallback';

const TABS: { id: Category; label: 'all' | 'images' | 'news' | 'videos'; icon?: typeof Image }[] = [
  { id: 'general', label: 'all' },
  { id: 'images', label: 'images', icon: Image },
  { id: 'news', label: 'news', icon: Newspaper },
  { id: 'videos', label: 'videos', icon: Play },
];

function PrivateImagePlaceholder() {
  const { t } = useLanguage();
  return <div className="image-placeholder">{t('imagePrivacyPlaceholder')}</div>;
}

function ResultFavicon({ hostname }: { hostname: string }) {
  return <span className="favicon-fallback" aria-hidden="true">{hostname.charAt(0).toUpperCase()}</span>;
}

function WebResult({ hit }: { hit: SearchHit }) {
  const { t } = useLanguage();
  const hostname = hostnameOf(hit.url);
  return (
    <article className="result">
      <div className="result-site">
        <ResultFavicon hostname={hostname} />
        <div className="min-w-0">
          <div className="site-name">{hostname}</div>
          <div className="crumb">{breadcrumb(hit.url)}</div>
        </div>
      </div>
      <a className="result-title" href={hit.url} target="_blank" rel="noreferrer nofollow" referrerPolicy="no-referrer">
        {hit.title}
      </a>
      {hit.publishedDate && <div className="news-date">{hit.publishedDate}</div>}
      <p className="snippet">{hit.content || t('noDescription')}</p>
    </article>
  );
}

function ImageResult({ hit }: { hit: SearchHit }) {
  return (
    <a className="image-card" href={hit.url} target="_blank" rel="noreferrer nofollow" referrerPolicy="no-referrer">
      <PrivateImagePlaceholder />
      <p>{hit.title}</p>
      <small>{hostnameOf(hit.url)}</small>
    </a>
  );
}

function VideoResult({ hit }: { hit: SearchHit }) {
  const { t } = useLanguage();
  return (
    <article className="video-card">
      <a className="video-thumb" href={hit.url} target="_blank" rel="noreferrer nofollow" referrerPolicy="no-referrer">
        <PrivateImagePlaceholder />
        {hit.length && <span className="video-length">{hit.length}</span>}
      </a>
      <div>
        <a className="result-title" href={hit.url} target="_blank" rel="noreferrer nofollow" referrerPolicy="no-referrer">
          {hit.title}
        </a>
        <p className="snippet">{hit.content || t('noDescription')}</p>
        <p className="news-date">{hostnameOf(hit.url)}</p>
      </div>
    </article>
  );
}

export default function ResultsView({
  query,
  category,
  page,
  lucky,
  onNavigate,
  onOpenChat,
}: {
  query: string;
  category: Category;
  page: number;
  lucky: boolean;
  onNavigate: (to: Route, mode?: 'push' | 'replace') => void;
  onOpenChat: () => void;
}) {
  const [term, setTerm] = useState(query);
  const [payload, setPayload] = useState<SearchPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { language, t } = useLanguage();

  useEffect(() => setTerm(query), [query]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setPayload(null);
    setFailed(false);
    const fallback = async () => {
      if (!language) return;
      const result = category === 'general'
        ? await searchOpenSources(query, language, page, controller.signal)
        : { query, results: [], suggestions: [], unresponsive: [], elapsedMs: 0, source: 'open' as const };
      if (!controller.signal.aborted) {
        setPayload(result);
        setLoading(false);
      }
    };
    void (async () => {
      try {
        if (!await localSearchAvailable(controller.signal)) {
          await fallback();
          return;
        }
        let result: SearchPayload;
        try {
          result = await searchWeb(query, category, page, controller.signal);
        } catch (cause: unknown) {
          if (controller.signal.aborted) return;
          if (!(cause instanceof SearchEngineError)) console.error('Local search failed:', cause);
          await fallback();
          return;
        }
        if (!controller.signal.aborted) {
          setPayload(result);
          setLoading(false);
        }
      } catch (cause: unknown) {
        if (controller.signal.aborted) return;
        console.error('Search failed:', cause);
        setFailed(true);
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [query, category, page, lucky, language]);

  useEffect(() => {
    if (!lucky || loading || payload?.source !== 'local' || !payload.results[0]) return;
    window.location.href = payload.results[0].url;
  }, [lucky, loading, payload]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const next = term.trim();
    if (!next) {
      inputRef.current?.focus();
      return;
    }
    const direct = toDirectUrl(next);
    if (direct) {
      window.location.href = direct;
      return;
    }
    onNavigate(searchRoute(next, category));
  };

  const navigateCategory = (next: Category) => onNavigate(searchRoute(query, next));
  const navigatePage = (nextPage: number) => onNavigate(searchRoute(query, category, nextPage));

  return (
    <div className="results-page">
      <header className="results-top">
        <div className="results-logo">
          <Wordmark size="small" onClick={() => onNavigate({ name: 'home' })} />
        </div>
        <form className="search-form" onSubmit={submitSearch} role="search">
          <div className="search-pill">
            <input
              ref={inputRef}
              aria-label={t('searchLabel')}
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit" className="search-icon-btn" aria-label={t('submitSearch')}>
              <Search size={18} />
            </button>
          </div>
        </form>
        <HeaderTools actionLabel="Bezglas Chat" onAction={onOpenChat} />
        <nav className="tabs" role="tablist" aria-label={t('searchCategories')}>
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={category === id}
              onClick={() => navigateCategory(id)}
            >
              {Icon && <Icon aria-hidden="true" />}
              {t(label)}
            </button>
          ))}
        </nav>
      </header>

      <main className={`results-column ${category === 'images' || category === 'videos' ? 'results-column-wide' : ''}`}>
        {payload?.source === 'open' && category === 'general' && <p className="engine-note">{t('fallbackNotice')}</p>}
        <p className="results-meta">
          {loading
            ? t('searching')
            : payload
              ? t('resultsCount', {
                count: payload.results.length,
                seconds: (payload.elapsedMs / 1000).toFixed(2),
              })
              : t('searchResults')}
        </p>

        {loading && (
          <div aria-label={t('loading')} aria-busy="true">
            {[0, 1, 2, 3].map((item) => (
              <div className="skel-block" key={item}>
                <div className="skel mid" />
                <div className="skel wide" />
                <div className="skel short" />
              </div>
            ))}
          </div>
        )}

        {failed && <section className="notice" role="alert">{t('fallbackFailure')}</section>}

        {payload && !loading && (
          <>
            {payload.suggestions.length > 0 && (
              <div className="suggestions" aria-label={t('related')}>
                <span>{t('related')}</span>
                {payload.suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => onNavigate(searchRoute(suggestion, category))}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}

            {payload.source === 'open' && category !== 'general' ? (
              <section className="notice"><p>{t('fallbackCategory')}</p></section>
            ) : payload.results.length === 0 ? (
              <section className="notice">
                <h2>{payload.source === 'open' && payload.unresponsive.length > 0 ? t('fallbackFailure') : t('noResults')}</h2>
                <p>{t('tryAnotherSearch')}</p>
              </section>
            ) : category === 'images' ? (
              <div className="image-grid">
                {payload.results.map((hit) => <ImageResult key={hit.url} hit={hit} />)}
              </div>
            ) : category === 'videos' ? (
              <div className="video-list">
                {payload.results.map((hit) => <VideoResult key={hit.url} hit={hit} />)}
              </div>
            ) : (
              payload.results.map((hit) => <WebResult key={hit.url} hit={hit} />)
            )}

            {payload.unresponsive.length > 0 && (
              <p className="engine-note">{t('enginesUnresponsive', {
                engines: payload.unresponsive.map((item) => item.engine).join(', '),
              })}</p>
            )}

            {(payload.source === 'local' || category === 'general') && <nav className="pager" aria-label={t('searchResults')}>
              <button type="button" disabled={page <= 1} onClick={() => navigatePage(page - 1)}>
                {t('previous')}
              </button>
              <span>{t('pageNumber', { page })}</span>
              <button type="button" onClick={() => navigatePage(page + 1)}>
                {t('next')}
              </button>
            </nav>}
          </>
        )}
        {language && (
          <p className="engine-note">
            <a href={duckDuckGoUrl(query, language, false)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              {t('externalSearch')}
            </a>
          </p>
        )}
      </main>
    </div>
  );
}
