/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useCallback, useEffect, useRef, useState } from 'react';

export type Category = 'general' | 'images' | 'news' | 'videos';

export type Route =
  | { name: 'home' }
  | { name: 'search'; q: string; cat: Category; page: number; lucky: boolean }
  | { name: 'chat' };

const CATEGORIES = new Set<Category>(['general', 'images', 'news', 'videos']);
const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '');

function routePath(path: string): string {
  return `${BASE_PATH}${path}`;
}

export function parseRoute(href = window.location.href): Route {
  const url = new URL(href);
  const pathname = url.pathname.replace(/\/+$/, '');
  const path = (BASE_PATH && (pathname === BASE_PATH || pathname.startsWith(`${BASE_PATH}/`))
    ? pathname.slice(BASE_PATH.length)
    : pathname) || '/';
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

export function searchRoute(
  q: string,
  cat: Category = 'general',
  page = 1,
  lucky = false,
): Route {
  return { name: 'search', q, cat, page, lucky };
}

export function useRouter() {
  const searchRoutes = useRef(new Map<string, Route>());
  const sessionId = useRef(`${Date.now()}-${Math.random()}`);
  const nextId = useRef(0);
  const ignoreLegacySearches = useRef(false);
  const [route, setRoute] = useState<Route>(() => parseRoute());

  useEffect(() => {
    const rememberLegacySearch = (current: Route) => {
      if (current.name !== 'search') return current;
      const id = `${sessionId.current}-${++nextId.current}`;
      searchRoutes.current.set(id, current);
      window.history.replaceState({ tishinaSearchId: id }, '', routePath('/search'));
      return current;
    };
    const onPop = () => {
      const id: unknown = window.history.state?.tishinaSearchId;
      const stored = typeof id === 'string' ? searchRoutes.current.get(id) : undefined;
      const current = parseRoute();
      if (!stored && ignoreLegacySearches.current && current.name === 'search' && current.q) {
        window.history.replaceState({}, '', routePath('/'));
        setRoute({ name: 'home' });
        return;
      }
      setRoute(stored ?? rememberLegacySearch(current));
    };
    if (new URL(window.location.href).pathname.replace(/\/+$/, '') === routePath('/search')) {
      const current = parseRoute();
      const id: unknown = window.history.state?.tishinaSearchId;
      if (current.name === 'search' && current.q) {
        rememberLegacySearch(current);
      } else if (typeof id !== 'string' || !searchRoutes.current.has(id)) {
        window.history.replaceState({}, '', routePath('/search'));
      }
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((next: Route, mode: 'push' | 'replace' = 'push') => {
    const target = routePath(next.name === 'search' ? '/search' : next.name === 'chat' ? '/chat' : '/');
    const current = window.location.pathname + window.location.search;
    if (next.name === 'search') {
      const id = `${sessionId.current}-${++nextId.current}`;
      searchRoutes.current.set(id, next);
      if (mode === 'replace') window.history.replaceState({ tishinaSearchId: id }, '', target);
      else window.history.pushState({ tishinaSearchId: id }, '', target);
    } else if (current !== target) {
      if (mode === 'replace') window.history.replaceState({}, '', target);
      else window.history.pushState({}, '', target);
    }
    setRoute(next);
  }, []);

  const reset = useCallback(() => {
    searchRoutes.current.clear();
    ignoreLegacySearches.current = true;
    try {
      window.history.replaceState({}, '', routePath('/'));
    } finally {
      setRoute({ name: 'home' });
    }
  }, []);

  return { route, navigate, reset };
}
