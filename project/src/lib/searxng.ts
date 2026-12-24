import { SEARXNG_ORIGIN } from '@/lib/config';
import type { LanguageCode } from '@/i18n';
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
  source: 'local' | 'open';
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

  const body = await response.text();
  if (!response.ok) {
    throw new SearchEngineError(
      `Local search engine returned HTTP ${response.status}.`,
      'http',
    );
  }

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

interface WikipediaResponse {
  query?: { search?: { title?: string; snippet?: string }[] };
}

interface DuckTopic {
  FirstURL?: string;
  Text?: string;
  Topics?: DuckTopic[];
}

interface DuckResponse {
  AbstractURL?: string;
  AbstractText?: string;
  Heading?: string;
  RelatedTopics?: DuckTopic[];
}

async function fetchOpenJson<T>(url: URL, signal: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) controller.abort();
  const timer = setTimeout(abort, 10000);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export async function searchOpenSources(
  query: string,
  language: LanguageCode,
  page: number,
  signal: AbortSignal,
): Promise<SearchPayload> {
  const started = performance.now();
  const wikipedia = new URL(`https://${language}.wikipedia.org/w/api.php`);
  wikipedia.search = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: query,
    srlimit: '10',
    sroffset: String((page - 1) * 10),
    format: 'json',
    origin: '*',
  }).toString();
  const duck = new URL('https://api.duckduckgo.com/');
  duck.search = new URLSearchParams({ q: query, format: 'json', no_html: '1', skip_disambig: '1' }).toString();

  const sources = await Promise.allSettled([
    fetchOpenJson<WikipediaResponse>(wikipedia, signal),
    ...(page === 1 ? [fetchOpenJson<DuckResponse>(duck, signal)] : []),
  ]);
  if (signal.aborted) throw new DOMException('Search aborted', 'AbortError');
  const results: SearchHit[] = [];
  const seen = new Set<string>();
  const add = (raw: RawHit) => {
    const hit = cleanHit(raw);
    if (hit && !seen.has(hit.url)) {
      seen.add(hit.url);
      results.push(hit);
    }
  };
  const unresponsive: SearchPayload['unresponsive'] = [];
  const wikiResult = sources[0];
  if (wikiResult.status === 'fulfilled') {
    const data = wikiResult.value as WikipediaResponse;
    if (!data || !Array.isArray(data.query?.search)) {
      unresponsive.push({ engine: 'Wikipedia', error: 'invalid-response' });
    } else {
      for (const item of data.query.search) {
        if (!item || typeof item.title !== 'string' || (item.snippet !== undefined && typeof item.snippet !== 'string')) continue;
        add({
          url: `https://${language}.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
          title: item.title,
          content: item.snippet,
          engine: 'Wikipedia',
        });
      }
    }
  } else {
    unresponsive.push({ engine: 'Wikipedia', error: 'unavailable' });
  }
  const duckResult = sources[1];
  if (duckResult?.status === 'fulfilled') {
    const data = duckResult.value as DuckResponse;
    if (!data || typeof data !== 'object' || !Array.isArray(data.RelatedTopics)) {
      unresponsive.push({ engine: 'DuckDuckGo', error: 'invalid-response' });
    } else {
      if (typeof data.AbstractURL === 'string' && typeof data.AbstractText === 'string') {
        add({ url: data.AbstractURL, title: typeof data.Heading === 'string' ? data.Heading : data.AbstractText, content: data.AbstractText, engine: 'DuckDuckGo' });
      }
      const addTopic = (topic: DuckTopic) => {
        if (!topic || typeof topic !== 'object') return;
        if (typeof topic.FirstURL === 'string' && typeof topic.Text === 'string') {
          add({ url: topic.FirstURL, title: topic.Text, content: topic.Text, engine: 'DuckDuckGo' });
        }
      };
      data.RelatedTopics.forEach((topic) => {
        addTopic(topic);
        if (topic && Array.isArray(topic.Topics)) topic.Topics.forEach(addTopic);
      });
    }
  } else if (duckResult) {
    unresponsive.push({ engine: 'DuckDuckGo', error: 'unavailable' });
  }
  return {
    query,
    results,
    suggestions: [],
    unresponsive,
    elapsedMs: Math.round(performance.now() - started),
    source: 'open',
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
