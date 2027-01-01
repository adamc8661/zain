import { randomHex } from './crypto.ts';

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  // IPv4 literal check
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b, c, d] = ipv4.slice(1).map(Number);
    if ([a, b, c, d].some((n) => n < 0 || n > 255)) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true;
    return false;
  }

  // IPv6 private / link-local / IPv4-mapped checks
  if (host.includes(':')) {
    if (
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('ff') ||
      host.startsWith('::ffff:')
    ) {
      return true;
    }
  }

  return false;
}

export function assertSafePublicUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Zadejte platnou webovou adresu začínající https:// nebo http://.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Povolené jsou pouze odkazy https:// nebo http://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Odkaz nesmí obsahovat přihlašovací údaje.');
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    throw new Error('Lokální nebo interní adresy nejsou povoleny.');
  }
  return parsed;
}

const ALLOWED_IMAGE_MIMES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/avif', 'avif'],
]);

function detectImageExtFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'png';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  // AVIF: ....ftypavif / ....ftypavis
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return 'avif';
  }
  return null;
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function validateAndPrepareR2Image(file: File): Promise<{
  key: string;
  contentType: string;
  bytes: Uint8Array;
}> {
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    throw new Error('Fotografie musí mít velikost maximálně 5 MB.');
  }
  const declaredExt = ALLOWED_IMAGE_MIMES.get(file.type.toLowerCase());
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detectedExt = detectImageExtFromBytes(bytes);
  if (!declaredExt || !detectedExt) {
    throw new Error('Povolené formáty fotografií jsou pouze JPG, PNG, WebP nebo AVIF.');
  }
  const key = `img-${Date.now()}-${randomHex(10)}.${detectedExt}`;
  return {
    key,
    contentType: file.type.toLowerCase(),
    bytes,
  };
}

export function csvEscape(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function safeExternalUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    // ignore invalid
  }
  return '';
}
