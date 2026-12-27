/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function encodeCrockford(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(value >>> bits) & 31];
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

async function checksum(body: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`bezglas:${body}`),
  );
  return encodeCrockford(new Uint8Array(digest).slice(0, 2));
}

function group(compact: string): string {
  return compact.match(/.{1,4}/g)?.join('-') ?? compact;
}

/** 80 bits of randomness plus a 16-bit checksum, grouped for reading aloud. */
export async function createHandle(): Promise<string> {
  const secret = crypto.getRandomValues(new Uint8Array(10));
  const body = encodeCrockford(secret);
  const check = await checksum(body);
  return group(body + check);
}

export function compactHandle(handle: string): string {
  return handle.replace(/-/g, '');
}

/**
 * Accept a pasted handle. Returns the canonical grouped form, or null when
 * the checksum does not match (a typo would otherwise open a different room).
 */
export async function parseHandle(input: string): Promise<string | null> {
  const compact = input
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]{20}$/.test(compact)) return null;
  const body = compact.slice(0, 16);
  const check = compact.slice(16);
  if ((await checksum(body)) !== check) return null;
  return group(compact);
}

export async function roomIdForHandle(handle: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`tishina-room:${compactHandle(handle)}`),
  );
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
