/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath, URL } from 'node:url';

function previewBase(): string {
  const index = fileURLToPath(new URL('./dist/index.html', import.meta.url));
  if (!existsSync(index)) return '/';
  const html = readFileSync(index, 'utf8');
  const match = html.match(/<script\b[^>]*\bsrc="(\/(?:[^"]*\/)?)assets\/[^"]+\.js"/);
  if (!match) throw new Error('Cannot determine the base path of the preview build.');
  return match[1];
}

export default defineConfig(({ command, isPreview }) => {
  const nonce = command === 'serve' && !isPreview ? randomBytes(16).toString('base64') : undefined;
  return {
    base: isPreview ? previewBase() : '/',
    html: nonce ? { cspNonce: nonce } : undefined,
    plugins: [
      react(),
      {
        name: 'dev-style-csp',
        transformIndexHtml(html, context) {
          if (!context.server || !nonce) return html;
          return html.replace("style-src 'self';", `style-src 'self' 'nonce-${nonce}';`);
        },
      },
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    optimizeDeps: {
      exclude: ['lucide-react'],
    },
  };
});
