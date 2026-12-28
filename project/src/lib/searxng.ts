/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { SEARXNG_ORIGIN } from '@/lib/config';
import type { Category } from '@/router';

export { SEARXNG_ORIGIN } from '@/lib/config';

const AD_URL =
  /doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google|\/aclk\?|adurl=|taboola\.com|outbrain\.com|adnxs\.com|\/pagead\/|amazon-adsystem\.com|criteo\.com|pubmatic\.com|rubiconproject\.com|openx\.net/i;

const TRACKING_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'gclid',
  'fbclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'yclid',
  'msclkid',
  'si',
  'vero_id',
  '_ga',
];

export class SearchEngineError extends Error {
  code: 'offline' | 'http' | 'invalid-response';
  constructor(message: string, code: SearchEngineError['code']) {
    super(message);
    this.name = 'SearchEngineError';
    this.code = code;
  }
}

export interface SearchHit {
  url: string;
  title: string;
  content: string;
  engine: string;
  engines: string[];
  publishedDate: string | null;
  thumbnail: string | null;
  imgSrc: string | null;
  length: string | null;
  category: string;
}

export interface SearchPayload {
  query: string;
  results: SearchHit[];
  suggestions: string[];
  unresponsive: { engine: string; error: string }[];
  elapsedMs: number;
  source: 'local';
}

interface RawHit {
  url?: string;
  title?: string;
  content?: string;
  engine?: string;
  engines?: string[];
  publishedDate?: string | null;
  thumbnail?: string | null;
  thumbnail_src?: string | null;
  img_src?: string | null;
  length?: string | null;
  category?: string;
}

function unwrapRedirect(raw: string, depth = 0): string {
  if (depth >= 5) return raw;
  try {
    const url = new URL(raw, SEARXNG_ORIGIN);
    if (url.hostname.endsWith('duckduckgo.com') && url.pathname === '/l/') {
      const next = url.searchParams.get('uddg');
      if (next) return unwrapRedirect(next, depth + 1);
    }
    if (url.hostname.includes('google.') && url.pathname === '/url') {
      const next = url.searchParams.get('q') || url.searchParams.get('url');
      if (next && /^https?:\/\//i.test(next)) return unwrapRedirect(next, depth + 1);
    }
    return url.toString();
  } catch {
    return raw;
  }
}

function stripTrackers(raw: string): string {
  try {
    const url = new URL(raw);
    for (const key of TRACKING_PARAMS) url.searchParams.delete(key);
    return url.toString();
  } catch {
    return raw;
  }
}

function plainText(value: string): string {
  return value
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanHit(raw: RawHit): SearchHit | null {
  if (typeof raw.url !== 'string') return null;
  const absolute = raw.url.startsWith('//') ? `https:${raw.url}` : raw.url;
  if (!/^https?:\/\//i.test(absolute)) return null;
  const unwrapped = unwrapRedirect(absolute);
  if (!/^https?:\/\//i.test(unwrapped)) return null;
  try {
    const parsed = new URL(unwrapped);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
  } catch {
    return null;
  }
  if (AD_URL.test(unwrapped)) return null;
  const url = stripTrackers(unwrapped);
  const title = plainText(raw.title || url);
  if (!title) return null;
  return {
    url,
    title,
    content: plainText(raw.content || ''),
    engine: raw.engine || '',
    engines: raw.engines?.length ? raw.engines : raw.engine ? [raw.engine] : [],
    publishedDate: raw.publishedDate ?? null,
    thumbnail: raw.thumbnail_src || raw.thumbnail || null,
    imgSrc: raw.img_src || raw.thumbnail_src || raw.thumbnail || null,
    length: raw.length ?? null,
    category: raw.category || '',
  };
}

export async function searchWeb(
  query: string,
  category: Category,
  page: number,
  signal: AbortSignal,
): Promise<SearchPayload> {
  const params = new URLSearchParams({
    q: query,
    format: 'json',
    categories: category,
    language: 'auto',
    pageno: String(page),
  });
  const started = performance.now();
  let response: Response;
  try {
    response = await fetch(`${SEARXNG_ORIGIN}/search?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new SearchEngineError(
      'The local search engine is not running.',
      'offline',
    );
  }

  if (!response.ok || response.headers.get('X-Tishina-Tor-Ready') !== '1') {
    throw new SearchEngineError(
      `Local search unavailable or Tor status unverified (HTTP ${response.status}).`,
      'http',
    );
  }

  const body = await response.text();
  let parsed: { results?: RawHit[]; suggestions?: string[]; unresponsive_engines?: [string, string][] };
  try {
    parsed = JSON.parse(body) as typeof parsed;
  } catch {
    throw new SearchEngineError(
      'SearXNG did not return JSON. It may still be starting.',
      'invalid-response',
    );
  }

  const seen = new Set<string>();
  const results: SearchHit[] = [];
  for (const raw of parsed.results ?? []) {
    const hit = cleanHit(raw);
    if (!hit || seen.has(hit.url)) continue;
    seen.add(hit.url);
    results.push(hit);
  }

  return {
    query,
    results,
    suggestions: parsed.suggestions ?? [],
    unresponsive: (parsed.unresponsive_engines ?? []).map(([engine, error]) => ({ engine, error })),
    elapsedMs: Math.round(performance.now() - started),
    source: 'local',
  };
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function breadcrumb(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    const parts = parsed.pathname
      .split('/')
      .filter(Boolean)
      .slice(0, 3)
      .map((part) => {
        try {
          return decodeURIComponent(part);
        } catch {
          return part;
        }
      })
      .map((part) => part.replace(/[-_]+/g, ' '));
    return [host, ...parts].join(' › ');
  } catch {
    return url;
  }
}
