// HTTP side of media (FR-135, IOS-07): MIME type allowlist, the security headers every media
// response carries, and Range parsing. Pure; used by the service worker and the worker.

/** FR-135: a media file opened as a page runs no script and cannot reach app data. */
export const MEDIA_CSP =
  "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; media-src 'self'";

const OCTET = 'application/octet-stream';

/** Extension → MIME type. Anything else (html, js, xml, …) is served as octet-stream. */
const TYPES: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  css: 'text/css',
};

export function mimeForName(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return OCTET;
  return TYPES[name.slice(dot + 1).toLowerCase()] ?? OCTET;
}

/** True for names that are cleaned as SVG when stored (FR-136). */
export function isSvgName(name: string): boolean {
  return mimeForName(name) === 'image/svg+xml';
}

/** Headers of every media response; `name` null for error responses (404, 416, 503). */
export function mediaHeaders(name: string | null): Record<string, string> {
  return {
    'Content-Type': name === null ? 'text/plain; charset=utf-8' : mimeForName(name),
    'Content-Security-Policy': MEDIA_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
  };
}

export interface ByteRange {
  /** First byte, inclusive. */
  start: number;
  /** Last byte, inclusive. */
  end: number;
}

/**
 * Parses a single-range `Range` header (RFC 9110 §14.1.2) for a file of `size` bytes.
 * null: no usable range, serve the whole file (200); 'unsatisfiable': answer 416.
 * Multiple ranges are answered with the whole file.
 */
export function parseRange(header: string, size: number): ByteRange | 'unsatisfiable' | null {
  const match = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/.exec(header);
  if (!match) return null;
  const [, first = '', last = ''] = match;
  if (first === '' && last === '') return null;
  if (first === '') {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  const end = last === '' ? Infinity : Number(last);
  if (end < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: Math.min(end, size - 1) };
}
