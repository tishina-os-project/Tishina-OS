import { SEARXNG_SECRET } from '@/lib/config';

let hmacKey: Promise<CryptoKey> | null = null;

function key(): Promise<CryptoKey> {
  if (!hmacKey) {
    hmacKey = crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(SEARXNG_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
  }
  return hmacKey;
}

/** SHA-256 HMAC hex, matching SearXNG's new_hmac(secret, message.encode()). */
export async function hmacHex(message: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await key(), new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
