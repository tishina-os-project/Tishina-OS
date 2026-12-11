/** Local SearXNG JSON API. The gateway on this origin adds CORS and writes no access log. */
export const SEARXNG_ORIGIN = 'http://localhost:8080';

/**
 * Must match server.secret_key in searxng/settings.yml.
 * Used only so this browser can ask the local favicon and image proxy to fetch a URL.
 */
export const SEARXNG_SECRET = 'tishina-local-7c4e9a2b8d1f6e0a5c3b9d7e4f1a6c82';
