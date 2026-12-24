import type { LanguageCode } from '@/i18n';
import { SEARXNG_ORIGIN } from '@/lib/config';

const REGIONS: Record<LanguageCode, string> = {
  bg: 'bg-bg',
  ru: 'ru-ru',
  uk: 'ua-uk',
  sr: 'wt-wt',
  hr: 'hr-hr',
  pl: 'pl-pl',
  cs: 'cz-cs',
  sk: 'sk-sk',
  sl: 'sl-sl',
  en: 'us-en',
};

export function duckDuckGoUrl(query: string, language: LanguageCode, lucky: boolean): string {
  const search = lucky ? `!ducky ${query}` : query;
  return `https://duckduckgo.com/?q=${encodeURIComponent(search)}&kl=${REGIONS[language]}`;
}

export async function localSearchAvailable(signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return false;

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fetch(`${SEARXNG_ORIGIN}/`, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      }).then((response) => response.ok, () => false),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => {
          controller.abort();
          resolve(false);
        }, 500);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
