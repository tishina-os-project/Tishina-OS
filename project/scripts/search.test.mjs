import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const { duckDuckGoUrl, localSearchAvailable } = await server.ssrLoadModule('/src/lib/searchFallback.ts');
const { searchWeb } = await server.ssrLoadModule('/src/lib/searxng.ts');
const originalFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = originalFetch;
  await server.close();
});

test('DuckDuckGo URLs encode the query and preserve all supported region choices', () => {
  const regions = {
    bg: 'bg-bg', ru: 'ru-ru', uk: 'ua-uk', sr: 'wt-wt', hr: 'hr-hr',
    pl: 'pl-pl', cs: 'cz-cs', sk: 'sk-sk', sl: 'sl-sl', en: 'us-en',
  };
  for (const [language, region] of Object.entries(regions)) {
    const url = new URL(duckDuckGoUrl('тест & q=друг#fragment', language, false));
    assert.equal(url.origin, 'https://duckduckgo.com');
    assert.equal(url.searchParams.get('q'), 'тест & q=друг#fragment');
    assert.equal(url.searchParams.get('kl'), region);
    assert.equal(url.searchParams.size, 2);
    assert.equal(url.hash, '');
    assert.equal(new URL(duckDuckGoUrl('тест & !', language, true)).searchParams.get('q'), '!ducky тест & !');
  }
});

test('availability probe accepts only a successful response and does not send cookies', async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'http://localhost:8080/');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    return { ok: true };
  };
  assert.equal(await localSearchAvailable(new AbortController().signal), true);
  globalThis.fetch = async () => ({ ok: false });
  assert.equal(await localSearchAvailable(new AbortController().signal), false);
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  assert.equal(await localSearchAvailable(new AbortController().signal), false);
});

test('availability probe times out and aborts the local request', async () => {
  let requestSignal;
  globalThis.fetch = (_url, options) => {
    requestSignal = options.signal;
    return new Promise(() => {});
  };
  const start = performance.now();
  assert.equal(await localSearchAvailable(new AbortController().signal), false);
  const elapsed = performance.now() - start;
  assert.ok(elapsed >= 450 && elapsed < 1500, `unexpected timeout: ${elapsed}ms`);
  assert.equal(requestSignal.aborted, true);
});

test('local results reject unwrapped non-HTTP links', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    results: [
      { url: 'https://duckduckgo.com/l/?uddg=javascript%3Aalert(1)', title: 'unsafe' },
      { url: 'https://example.com/?utm_source=test', title: 'safe' },
    ],
  }));
  const result = await searchWeb('test', 'general', 1, new AbortController().signal);
  assert.deepEqual(result.results.map((hit) => hit.url), ['https://example.com/']);
});
