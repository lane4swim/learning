// Media names (FR-053): normalised as in Anki (NFC, reserved characters removed, length capped)
// and de-duplicated by content (SHA-1). Media are keyed by name in IndexedDB, never used as file
// paths (SEC-006), but the names must survive an .apkg export to any file system.

/** Longest stored name in UTF-8 bytes (Anki's MAX_FILENAME_LENGTH). */
export const MAX_NAME_BYTES = 120;
/** A longer "extension" is treated as part of the name when the name is capped. */
const MAX_EXTENSION_BYTES = 20;

// Anki's disallowed characters: [ ] < > : " / ? * ^ \ | and control characters.
// eslint-disable-next-line no-control-regex
const RESERVED = /[[\]<>:"/?*^\\|\u0000-\u001f\u007f]/g;
const WINDOWS_DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

const encoder = new TextEncoder();
const byteLength = (s: string): number => encoder.encode(s).length;

/** Cuts `s` to at most `max` UTF-8 bytes without splitting a code point. */
function cutBytes(s: string, max: number): string {
  let out = '';
  let used = 0;
  for (const ch of s) {
    const size = byteLength(ch);
    if (used + size > max) break;
    out += ch;
    used += size;
  }
  return out;
}

/** Splits "stem.ext" at the last dot; a leading dot ("." files) is part of the stem. */
function splitExtension(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return { stem: name, ext: '' };
  return { stem: name.slice(0, dot), ext: name.slice(dot) };
}

/** Caps the name at MAX_NAME_BYTES, keeping a normal-length extension. */
function capName(name: string): string {
  if (byteLength(name) <= MAX_NAME_BYTES) return name;
  const { stem, ext } = splitExtension(name);
  const extBytes = byteLength(ext);
  if (ext === '' || extBytes > MAX_EXTENSION_BYTES) return cutBytes(name, MAX_NAME_BYTES);
  return cutBytes(stem, MAX_NAME_BYTES - extBytes) + ext;
}

/** FR-053. May return '' when nothing usable is left; callers refuse such a name. */
export function normaliseMediaName(input: string): string {
  let name = input.normalize('NFC').replace(RESERVED, '');
  name = name.trim().replace(/[. ]+$/, '');
  if (name === '') return '';
  const { stem, ext } = splitExtension(name);
  if (WINDOWS_DEVICE.test(stem)) name = `${stem}_${ext}`;
  return capName(name).replace(/[. ]+$/, '');
}

/** True if `name` is a stored-form media name (a relative name, no path or scheme). */
export function isMediaName(name: string): boolean {
  return name !== '' && normaliseMediaName(name) === name;
}

/** The name for different content under a taken name: "stem-<sha1>.ext", capped (as in Anki). */
export function uniqueMediaName(name: string, sha1: string): string {
  const { stem, ext } = splitExtension(name);
  const suffix = `-${sha1}${ext}`;
  return cutBytes(stem, MAX_NAME_BYTES - byteLength(suffix)) + suffix;
}

export interface ExistingMedia {
  /** The file already stored under the requested name, if any. */
  byName: { sha1: string } | undefined;
  /** Names of stored files with the same SHA-1. */
  sameContent: string[];
}

/** Where content with `sha1`, requested as `name` (normalised), is stored; write=false if it exists. */
export function storedNameFor(name: string, sha1: string, existing: ExistingMedia): { name: string; write: boolean } {
  if (existing.sameContent.includes(name)) return { name, write: false };
  const other = existing.sameContent[0];
  if (other !== undefined) return { name: other, write: false };
  if (existing.byName && existing.byName.sha1 !== sha1) return { name: uniqueMediaName(name, sha1), write: true };
  return { name, write: true };
}
