// MIME allowlist and headers of FR-135, and HTTP Range parsing for the media route (IOS-07);
// supports TC-094 and TC-145 of plan IU-037.
import { describe, expect, it } from 'vitest';
import { MEDIA_CSP, mediaHeaders, mimeForName, parseRange } from './http';

describe('mimeForName (FR-135 allowlist)', () => {
  it.each([
    ['a.jpg', 'image/jpeg'],
    ['a.JPEG', 'image/jpeg'],
    ['a.png', 'image/png'],
    ['a.gif', 'image/gif'],
    ['a.webp', 'image/webp'],
    ['a.avif', 'image/avif'],
    ['a.svg', 'image/svg+xml'],
    ['a.bmp', 'image/bmp'],
    ['a.ico', 'image/x-icon'],
    ['a.mp3', 'audio/mpeg'],
    ['a.m4a', 'audio/mp4'],
    ['a.aac', 'audio/aac'],
    ['a.ogg', 'audio/ogg'],
    ['a.oga', 'audio/ogg'],
    ['a.opus', 'audio/ogg'],
    ['a.wav', 'audio/wav'],
    ['a.flac', 'audio/flac'],
    ['a.mp4', 'video/mp4'],
    ['a.m4v', 'video/mp4'],
    ['a.webm', 'video/webm'],
    ['a.ogv', 'video/ogg'],
    ['a.mov', 'video/quicktime'],
    ['a.woff', 'font/woff'],
    ['a.woff2', 'font/woff2'],
    ['a.ttf', 'font/ttf'],
    ['a.otf', 'font/otf'],
    ['a.css', 'text/css'],
    ['a.html', 'application/octet-stream'],
    ['a.htm', 'application/octet-stream'],
    ['a.xhtml', 'application/octet-stream'],
    ['a.js', 'application/octet-stream'],
    ['a.xml', 'application/octet-stream'],
    ['a.pdf', 'application/octet-stream'],
    ['noextension', 'application/octet-stream'],
    ['a.svg.html', 'application/octet-stream'],
  ])('%s → %s', (name, type) => {
    expect(mimeForName(name)).toBe(type);
  });
});

describe('mediaHeaders (FR-135)', () => {
  it('every response carries the sandbox CSP and nosniff', () => {
    expect(MEDIA_CSP).toBe(
      "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; media-src 'self'",
    );
    expect(mediaHeaders('x.svg')).toEqual({
      'Content-Type': 'image/svg+xml',
      'Content-Security-Policy': MEDIA_CSP,
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
    });
    expect(mediaHeaders(null)['Content-Type']).toBe('text/plain; charset=utf-8');
  });
});

describe('parseRange (IOS-07)', () => {
  it.each([
    ['bytes=0-1', 10, { start: 0, end: 1 }],
    ['bytes=5-', 10, { start: 5, end: 9 }],
    ['bytes=-3', 10, { start: 7, end: 9 }],
    ['bytes=-30', 10, { start: 0, end: 9 }],
    ['bytes=8-20', 10, { start: 8, end: 9 }],
    ['bytes=9-9', 10, { start: 9, end: 9 }],
    [' bytes = 2 - 4 ', 10, { start: 2, end: 4 }],
    ['bytes=10-', 10, 'unsatisfiable'],
    ['bytes=-0', 10, 'unsatisfiable'],
    ['bytes=0-', 0, 'unsatisfiable'],
    ['bytes=3-1', 10, null],
    ['bytes=0-1,4-5', 10, null],
    ['items=0-1', 10, null],
    ['bytes=a-b', 10, null],
    ['bytes=-', 10, null],
  ] as const)('%s of %i bytes', (header, size, expected) => {
    expect(parseRange(header, size)).toEqual(expected);
  });
});
