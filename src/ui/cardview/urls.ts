// URL rules of BR-054 / BR-055 / BR-056: relative media names, data: (images and fonts only),
// blob:, fragments; everything else is remote or unsafe and never loaded (NFR-PRIV-002).

/** Kinds of removed content reported to the card view (FR-063 indicator, contentRemoved). */
export type RemovedKind =
  | 'script'
  | 'eventHandler'
  | 'javascriptUrl'
  | 'frame'
  | 'form'
  | 'meta'
  | 'template'
  | 'svgActive'
  | 'remoteUrl'
  | 'unsafeUrl'
  | 'cssImport';

/** What a URL may hold in its place. */
export type UrlUse = 'image' | 'font' | 'media' | 'link' | 'css' | 'svgRef';

export type UrlVerdict =
  { keep: true; value: string } | { keep: false; kind: 'remoteUrl' | 'javascriptUrl' | 'unsafeUrl' | 'svgActive' };

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const DATA_IMAGE = /^data:image\//i;
const DATA_FONT = /^data:(?:font\/|application\/(?:x-)?font|application\/vnd\.ms-fontobject)/i;

/** Browsers ignore tabs, newlines and leading control characters/spaces in URLs. */
function normalise(raw: string): string {
  return (
    raw
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0020]+/g, (match, offset: number) => (offset === 0 ? '' : match))
      .replace(/[\t\n\r]/g, '')
  );
}

function decodeName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export function classifyUrl(raw: string, use: UrlUse, mediaUrl: (name: string) => string): UrlVerdict {
  const url = normalise(raw).trim();
  if (url.startsWith('#')) {
    return use === 'link' || use === 'svgRef' || use === 'css'
      ? { keep: true, value: url }
      : { keep: false, kind: 'unsafeUrl' };
  }
  if (use === 'svgRef') return { keep: false, kind: 'svgActive' };
  if (url.startsWith('//')) return { keep: false, kind: 'remoteUrl' };
  const scheme = SCHEME.exec(url)?.[1]?.toLowerCase();
  if (scheme === undefined) {
    if (url === '' || url.startsWith('/') || url.startsWith('?')) return { keep: false, kind: 'unsafeUrl' };
    return { keep: true, value: mediaUrl(decodeName(url)) };
  }
  if (scheme === 'javascript' || scheme === 'vbscript') return { keep: false, kind: 'javascriptUrl' };
  if (scheme === 'http' || scheme === 'https' || scheme === 'ftp' || scheme === 'ws' || scheme === 'wss') {
    return { keep: false, kind: 'remoteUrl' };
  }
  if (scheme === 'blob' && use !== 'link') return { keep: true, value: url };
  if (scheme === 'data') {
    const allowed =
      (use === 'image' && DATA_IMAGE.test(url)) ||
      (use === 'font' && DATA_FONT.test(url)) ||
      (use === 'css' && (DATA_IMAGE.test(url) || DATA_FONT.test(url)));
    return allowed ? { keep: true, value: url } : { keep: false, kind: 'unsafeUrl' };
  }
  return { keep: false, kind: 'unsafeUrl' };
}

/** Collects removed kinds once each, in a stable (sorted) order. */
export class RemovedSet {
  private readonly kinds = new Set<RemovedKind>();
  add(kind: RemovedKind): void {
    this.kinds.add(kind);
  }
  addAll(kinds: Iterable<RemovedKind>): void {
    for (const kind of kinds) this.kinds.add(kind);
  }
  list(): RemovedKind[] {
    return [...this.kinds].sort();
  }
}
