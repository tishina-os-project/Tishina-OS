/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
const text = new TextEncoder();

function bytesToB64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64ToBytes(value: string): Uint8Array {
  const pad = value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4));
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export async function generateExchangeKey(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
}

export async function exportPublicKey(key: CryptoKey): Promise<string> {
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  if (raw.length !== 65 || raw[0] !== 0x04) throw new Error('Unexpected public key');
  return bytesToB64(raw);
}

export async function importPublicKey(encoded: string): Promise<CryptoKey> {
  const raw = b64ToBytes(encoded);
  if (raw.length !== 65 || raw[0] !== 0x04) throw new Error('Invalid peer key');
  return crypto.subtle.importKey('raw', raw, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
}

export async function deriveMessageKey(
  privateKey: CryptoKey,
  publicKey: CryptoKey,
): Promise<CryptoKey> {
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: text.encode('tishina-bezglas-v1'),
      info: text.encode('aes-gcm-message'),
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function deriveControlKey(
  privateKey: CryptoKey,
  publicKey: CryptoKey,
): Promise<CryptoKey> {
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  return crypto.subtle.importKey(
    'raw',
    bits,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signControl(key: CryptoKey, message: string): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', key, text.encode(message));
  return bytesToB64(new Uint8Array(signature));
}

export async function verifyControl(
  key: CryptoKey,
  message: string,
  signature: string,
): Promise<boolean> {
  return crypto.subtle.verify('HMAC', key, b64ToBytes(signature), text.encode(message));
}

export interface SealedBox {
  iv: string;
  ct: string;
}

export async function seal(key: CryptoKey, plaintext: string): Promise<SealedBox> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, text.encode(plaintext));
  return { iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(cipher)) };
}

export async function open(key: CryptoKey, box: SealedBox): Promise<string> {
  const iv = b64ToBytes(box.iv);
  const ct = b64ToBytes(box.ct);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return new TextDecoder().decode(clear);
}

/** Five groups the two people can compare out of band. */
export async function safetyNumber(localPublic: string, remotePublic: string): Promise<string> {
  const material = [localPublic, remotePublic].sort().join('|');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(material)));
  const groups: string[] = [];
  for (let i = 0; i < 5; i++) {
    const n = ((digest[i * 2] ?? 0) << 8) | (digest[i * 2 + 1] ?? 0);
    groups.push(String(n % 100000).padStart(5, '0'));
  }
  return groups.join(' ');
}
