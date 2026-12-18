// Media route (FR-061, FR-135, IOS-07): <scope>media/<encoded name> is served from the IndexedDB
// `media` store of the active collection with the security headers of FR-135 on every response
// and `Range` support. Ranges are cut with Blob.slice, which reads only the requested bytes.
import { mediaHeaders, parseRange } from '../../domain/media/http';
import type { MediaFile } from '../../domain/model/types';
import { readMedia } from '../../worker/store/media-read';
import type { Route } from '../sw';

declare const self: ServiceWorkerGlobalScope;

/** Before the precache route, whose navigation fallback would answer extension-less names. */
export const priority = 10;

type Read = (name: string) => Promise<MediaFile | null>;

/** The decoded media name of `url`, or null if it is not a media URL under `scope`. */
export function mediaNameFromUrl(url: URL, scope: string): string | null {
  const prefix = `${scope}media/`;
  const href = url.origin + url.pathname;
  if (!href.startsWith(prefix)) return null;
  const segment = href.slice(prefix.length);
  if (segment === '' || segment.includes('/')) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function text(status: number, body: string, extra: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { ...mediaHeaders(null), ...extra } });
}

export async function respondMedia(request: Request, scope: string, read: Read): Promise<Response> {
  const name = mediaNameFromUrl(new URL(request.url), scope);
  if (name === null) return text(404, 'Not found');
  let file: MediaFile | null;
  try {
    file = await read(name);
  } catch {
    return text(503, 'Media store unavailable');
  }
  if (!file) return text(404, 'Not found');

  const { blob } = file;
  const headers = mediaHeaders(file.name);
  const header = request.headers.get('Range');
  const range = header === null ? null : parseRange(header, blob.size);
  if (range === 'unsatisfiable')
    return text(416, 'Range not satisfiable', { 'Content-Range': `bytes */${String(blob.size)}` });
  if (range === null) {
    return new Response(blob, { status: 200, headers: { ...headers, 'Content-Length': String(blob.size) } });
  }
  const length = range.end - range.start + 1;
  return new Response(blob.slice(range.start, range.end + 1, blob.type), {
    status: 206,
    headers: {
      ...headers,
      'Content-Length': String(length),
      'Content-Range': `bytes ${String(range.start)}-${String(range.end)}/${String(blob.size)}`,
    },
  });
}

export const route: Route = {
  match(_request, url) {
    return mediaNameFromUrl(url, self.registration.scope) !== null;
  },
  handle(event) {
    return respondMedia(event.request, self.registration.scope, readMedia);
  },
};
