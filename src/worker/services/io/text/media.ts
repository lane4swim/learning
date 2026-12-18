// Media references in imported fields (FR-017: the report lists files the collection lacks).
import { decodeEntities } from '../../../../domain/model/derive';

const IMG = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const SOUND = /\[sound:([^\]]+)\]/g;
const HAS_SCHEME = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

function local(raw: string): string | null {
  const src = decodeEntities(raw).trim();
  if (src === '' || HAS_SCHEME.test(src)) return null;
  try {
    return decodeURIComponent(src);
  } catch {
    return src;
  }
}

/** File names of `<img src>` and `[sound:]` references; URLs with a scheme are not media files. */
export function mediaReferences(html: string): string[] {
  const names: string[] = [];
  for (const match of html.matchAll(IMG)) {
    const name = local(match[1] ?? match[2] ?? match[3] ?? '');
    if (name !== null) names.push(name);
  }
  for (const match of html.matchAll(SOUND)) {
    const name = local(match[1] ?? '');
    if (name !== null) names.push(name);
  }
  return names;
}
