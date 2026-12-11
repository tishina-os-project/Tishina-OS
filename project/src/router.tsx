import { useCallback, useEffect, useState } from 'react';

export type Category = 'general' | 'images' | 'news' | 'videos';

export type Route =
  | { name: 'home' }
  | { name: 'search'; q: string; cat: Category; page: number; lucky: boolean }
  | { name: 'chat' };

const CATEGORIES = new Set<Category>(['general', 'images', 'news', 'videos']);

export function parseRoute(href = window.location.href): Route {
  const url = new URL(href);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/chat') return { name: 'chat' };
  if (path === '/search') {
    const raw = url.searchParams.get('cat') ?? 'general';
    const cat: Category = CATEGORIES.has(raw as Category) ? (raw as Category) : 'general';
    const page = Math.max(1, Number(url.searchParams.get('p') ?? '1') || 1);
    return {
      name: 'search',
      q: url.searchParams.get('q') ?? '',
      cat,
      page,
      lucky: url.searchParams.get('lucky') === '1',
    };
  }
  return { name: 'home' };
}

export function searchHref(
  q: string,
  cat: Category = 'general',
  page = 1,
  lucky = false,
): string {
  const params = new URLSearchParams();
  params.set('q', q);
  if (cat !== 'general') params.set('cat', cat);
  if (page > 1) params.set('p', String(page));
  if (lucky) params.set('lucky', '1');
  return `/search?${params.toString()}`;
}

export function useRouter() {
  const [route, setRoute] = useState<Route>(() => parseRoute());

  useEffect(() => {
    const onPop = () => setRoute(parseRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string, mode: 'push' | 'replace' = 'push') => {
    const next = new URL(to, window.location.origin);
    const target = next.pathname + next.search;
    const current = window.location.pathname + window.location.search;
    if (current !== target) {
      if (mode === 'replace') window.history.replaceState({}, '', target);
      else window.history.pushState({}, '', target);
    }
    setRoute(parseRoute());
  }, []);

  return { route, navigate };
}
