import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { defaultRelayUrls } from 'trystero';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const { toDirectUrl } = await server.ssrLoadModule('/src/lib/directUrl.ts');
const { LANGUAGES, translate } = await server.ssrLoadModule('/src/i18n.ts');
const { searchWeb } = await server.ssrLoadModule('/src/lib/searxng.ts');
const originalFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = originalFetch;
  await server.close();
});

test('only complete HTTP(S) addresses are opened', () => {
  assert.equal(toDirectUrl('site.bg'), 'https://site.bg/');
  assert.equal(toDirectUrl('http://site.com:8080/path?q=1'), 'http://site.com:8080/path?q=1');
  for (const input of [
    '', 'site', 'https://site', 'two words.com', 'javascript:alert(1)',
    'javascript://example.com/alert(1)', 'ftp://example.com',
    'https://user@example.com', 'https://example.com\\@evil.com', 'https://example.com:99999',
  ]) {
    assert.equal(toDirectUrl(input), null, input);
  }
});

test('all supported languages provide the privacy gate and address messages', () => {
  const keys = [
    'termsTitle', 'termsLink', 'termsSoftware', 'termsBrowsing', 'termsChat', 'termsResponsibility',
    'acceptTerms', 'chatLabel', 'addressPlaceholder', 'openAddress', 'addressError', 'addressNote',
    'localSearchPlaceholder', 'clearSearchResults', 'localTorUnverified', 'localSearchBlocked',
  ];
  assert.equal(LANGUAGES.length, 10);
  for (const { code } of LANGUAGES) {
    for (const key of keys) assert.ok(translate(code, key).trim(), `${code}: ${key}`);
  }
  assert.equal(translate('bg', 'chatLabel'), 'Чат');
  assert.equal(translate('pl', 'chatLabel'), 'Czat');
  assert.equal(translate('sl', 'chatLabel'), 'Klepet');
});

test('terms link has the requested label in each language', () => {
  const labels = {
    bg: 'Условия', ru: 'Условия', uk: 'Умови', sr: 'Услови', hr: 'Uvjeti',
    pl: 'Warunki', cs: 'Podmínky', sk: 'Podmienky', sl: 'Pogoji', en: 'Terms',
  };
  for (const [language, label] of Object.entries(labels)) {
    assert.equal(translate(language, 'termsLink'), label);
  }
});

test('content security policy permits exactly the chat discovery relays', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(policy, 'CSP meta tag is required');
  const directives = Object.fromEntries(policy.split(';').map((part) => {
    const [name, ...sources] = part.trim().split(/\s+/);
    return [name, sources];
  }));
  assert.deepEqual(directives['script-src'], ["'self'"]);
  assert.deepEqual(directives['style-src'], ["'self'"]);
  assert.deepEqual(directives['object-src'], ["'none'"]);
  assert.deepEqual(directives['base-uri'], ["'none'"]);
  assert.deepEqual(directives['connect-src'], ["'self'", 'http://127.0.0.1:8080', ...defaultRelayUrls]);
});

test('local results reject unwrapped non-HTTP links', async () => {
  globalThis.fetch = async (url, options) => {
    const target = new URL(url);
    assert.equal(target.origin, 'http://127.0.0.1:8080');
    assert.equal(target.pathname, '/search');
    assert.equal(target.searchParams.get('format'), 'json');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return new Response(JSON.stringify({
      results: [
        { url: 'https://duckduckgo.com/l/?uddg=javascript%3Aalert(1)', title: 'unsafe' },
        { url: 'https://example.com/?utm_source=test', title: 'safe' },
      ],
    }));
  };
  const result = await searchWeb('test', 'general', 1, new AbortController().signal);
  assert.deepEqual(result.results.map((hit) => hit.url), ['https://example.com/']);
});

test('local connection failure does not fall back to another service', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new TypeError('Connection failed');
  };
  await assert.rejects(searchWeb('test', 'general', 1, new AbortController().signal), { code: 'offline' });
  assert.equal(calls, 1);
});
