import { useEffect, useRef, useState } from 'react';
import { Image, Newspaper, Play, Search } from 'lucide-react';
import HeaderTools from '@/components/HeaderTools';
import Wordmark from '@/components/Wordmark';
import { searchHref, type Category } from '@/router';
import {
  breadcrumb,
  faviconUrl,
  hostnameOf,
  imageProxyUrl,
  searchWeb,
  type SearchHit,
  type SearchPayload,
} from '@/lib/searxng';
import { toDirectUrl } from '@/lib/directUrl';

const TABS: { id: Category; label: string; icon?: typeof Image }[] = [
  { id: 'general', label: 'All' },
  { id: 'images', label: 'Images', icon: Image },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'videos', label: 'Videos', icon: Play },
];

function ProxiedImage({ source, alt }: { source: string | null; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setSrc(null);
    if (source) {
      void imageProxyUrl(source).then((url) => {
        if (active) setSrc(url);
      }).catch(() => {
        if (active) setSrc(null);
      });
    }
    return () => {
      active = false;
    };
  }, [source]);

  if (!src) return <div className="image-placeholder" aria-hidden="true" />;
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" />;
}

function ResultFavicon({ hostname }: { hostname: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void faviconUrl(hostname).then((url) => {
      if (active) setSrc(url);
    }).catch(() => {
      if (active) setSrc(null);
    });
    return () => {
      active = false;
    };
  }, [hostname]);

  if (!src) {
    return <span className="favicon-fallback" aria-hidden="true">{hostname.charAt(0).toUpperCase()}</span>;
  }
  return (
    <img
      className="favicon"
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setSrc(null)}
    />
  );
}

function WebResult({ hit }: { hit: SearchHit }) {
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
      <p className="snippet">{hit.content || 'No description available.'}</p>
    </article>
  );
}

function ImageResult({ hit }: { hit: SearchHit }) {
  return (
    <a className="image-card" href={hit.url} target="_blank" rel="noreferrer nofollow" referrerPolicy="no-referrer">
      <ProxiedImage source={hit.imgSrc || hit.thumbnail} alt={hit.title} />
      <p>{hit.title}</p>
      <small>{hostnameOf(hit.url)}</small>
    </a>
  );
}

function VideoResult({ hit }: { hit: SearchHit }) {
  return (
    <article className="video-card">
      <a className="video-thumb" href={hit.url} target="_blank" rel="noreferrer nofollow" referrerPolicy="no-referrer">
        <ProxiedImage source={hit.thumbnail || hit.imgSrc} alt="" />
        {hit.length && <span className="video-length">{hit.length}</span>}
      </a>
      <div>
        <a className="result-title" href={hit.url} target="_blank" rel="noreferrer nofollow" referrerPolicy="no-referrer">
          {hit.title}
        </a>
        <p className="snippet">{hit.content || 'No description available.'}</p>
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
  onNavigate: (to: string, mode?: 'push' | 'replace') => void;
  onOpenChat: () => void;
}) {
  const [term, setTerm] = useState(query);
  const [payload, setPayload] = useState<SearchPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setTerm(query), [query]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setPayload(null);
    void searchWeb(query, category, page, controller.signal)
      .then(setPayload)
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'Search failed unexpectedly.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, category, page, retry]);

  useEffect(() => {
    if (!lucky || loading || !payload?.results[0]) return;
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
    onNavigate(searchHref(next, category));
  };

  const navigateCategory = (next: Category) => onNavigate(searchHref(query, next));
  const navigatePage = (nextPage: number) => onNavigate(searchHref(query, category, nextPage));

  return (
    <div className="results-page">
      <header className="results-top">
        <div className="results-logo">
          <Wordmark size="small" onClick={() => onNavigate('/')} />
        </div>
        <form className="search-form" onSubmit={submitSearch} role="search">
          <div className="search-pill">
            <input
              ref={inputRef}
              aria-label="Search"
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit" className="search-icon-btn" aria-label="Submit search">
              <Search size={18} />
            </button>
          </div>
        </form>
        <HeaderTools actionLabel="Bezglas Chat" onAction={onOpenChat} />
        <nav className="tabs" role="tablist" aria-label="Search categories">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={category === id}
              onClick={() => navigateCategory(id)}
            >
              {Icon && <Icon aria-hidden="true" />}
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className={`results-column ${category === 'images' || category === 'videos' ? 'results-column-wide' : ''}`}>
        <p className="results-meta">
          {loading
            ? 'Searching your local SearXNG instance…'
            : payload
              ? `About ${payload.results.length} results (${(payload.elapsedMs / 1000).toFixed(2)} seconds)`
              : 'Search results'}
        </p>

        {error && (
          <section className="notice" role="alert">
            <h2>Local search is unavailable</h2>
            <p>{error}</p>
            <p>Start SearXNG from the project folder, then retry:</p>
            <pre><code>docker compose up -d</code></pre>
            <button className="gbtn" type="button" onClick={() => setRetry((current) => current + 1)}>
              Retry search
            </button>
          </section>
        )}

        {loading && (
          <div aria-label="Loading search results" aria-busy="true">
            {[0, 1, 2, 3].map((item) => (
              <div className="skel-block" key={item}>
                <div className="skel mid" />
                <div className="skel wide" />
                <div className="skel short" />
              </div>
            ))}
          </div>
        )}

        {payload && !loading && (
          <>
            {payload.suggestions.length > 0 && (
              <div className="suggestions" aria-label="Search suggestions">
                <span>Related:</span>
                {payload.suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => onNavigate(searchHref(suggestion, category))}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}

            {payload.results.length === 0 ? (
              <section className="notice">
                <h2>No results found</h2>
                <p>Try different keywords or another search category.</p>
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
              <p className="engine-note">
                Some search engines did not respond: {payload.unresponsive.map((item) => item.engine).join(', ')}.
              </p>
            )}

            <nav className="pager" aria-label="Search result pages">
              <button type="button" disabled={page <= 1} onClick={() => navigatePage(page - 1)}>
                Previous
              </button>
              <span>Page {page}</span>
              <button type="button" onClick={() => navigatePage(page + 1)}>
                Next
              </button>
            </nav>
          </>
        )}
      </main>
    </div>
  );
}
