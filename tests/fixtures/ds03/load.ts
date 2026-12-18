// DS-03 starter corpus loader (plan IU-031, TC-199): note type records (§8.4.2) from the compact
// JSON files, and every card side rendered with the template engine (IU-030).
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Notetype } from '../../../src/domain/model/types';
import { renderCard } from '../../../src/domain/template/render';
import type { RenderedCard, Side } from '../../../src/domain/template/types';

// Relative to the repository root (the working directory of Vitest and Playwright); jsdom tests
// do not get a file: import.meta.url.
export const DS03_DIR = join(process.cwd(), 'tests/fixtures/ds03/');

export interface Ds03File {
  name: string;
  type: 0 | 1;
  css: string;
  sortf: number;
  flds: string[];
  tmpls: Array<{ name: string; qfmt: string; afmt: string }>;
  notes: Array<{ fields: string[]; tags: string[] }>;
}

export interface Ds03Inventory {
  description: string;
  notetypes: Array<{ file: string; name: string; covers: string[]; notes: number; source: string; licence: string }>;
  media: Array<{ file: string; source: string; licence: string }>;
}

export function readInventory(): Ds03Inventory {
  return JSON.parse(readFileSync(`${DS03_DIR}inventory.json`, 'utf8')) as Ds03Inventory;
}

export function readNotetypeFile(file: string): Ds03File {
  return JSON.parse(readFileSync(DS03_DIR + file, 'utf8')) as Ds03File;
}

export function toNotetype(file: Ds03File, id: number): Notetype {
  return {
    id,
    name: file.name,
    type: file.type,
    mod: 0,
    sortf: file.sortf,
    did: null,
    css: file.css,
    tags: [],
    flds: file.flds.map((name, ord) => ({ name, ord, sticky: false, rtl: false, font: 'Arial', size: 20 })),
    tmpls: file.tmpls.map((t, ord) => ({ ...t, ord, bqfmt: '', bafmt: '', did: null })),
  };
}

export interface Ds03Card {
  /** "<file slug>/n<note>/c<ord>/<side>", used as the screenshot name. */
  id: string;
  notetype: string;
  card: Omit<RenderedCard, 'cardId'>;
}

/** Card numbers of a note: every template, or every cloze number for cloze note types. */
function ordsOf(notetype: Notetype, fields: readonly string[]): number[] {
  if (notetype.type === 0) return notetype.tmpls.map((_, ord) => ord);
  const numbers = new Set<number>();
  for (const field of fields) for (const m of field.matchAll(/\{\{c(\d+)::/g)) numbers.add(Number(m[1]) - 1);
  return [...numbers].sort((a, b) => a - b);
}

/** Every side of every card of the corpus. Throws on a template error. */
export function renderCorpus(): Ds03Card[] {
  const out: Ds03Card[] = [];
  readInventory().notetypes.forEach((entry, i) => {
    const notetype = toNotetype(readNotetypeFile(entry.file), 1000 + i);
    const slug = entry.file.replace(/^notetypes\/|\.json$/g, '');
    readNotetypeFile(entry.file).notes.forEach((note, n) => {
      for (const ord of ordsOf(notetype, note.fields)) {
        for (const side of ['front', 'back'] as Side[]) {
          const result = renderCard(
            { notetype, fields: note.fields, tags: note.tags, ord, deckName: 'DS03', flags: 0 },
            side,
            side === 'back' ? 'Pariss' : undefined,
          );
          if (!result.ok)
            throw new Error(`${entry.file} note ${String(n)} card ${String(ord)} ${side}: ${result.error.message}`);
          out.push({ id: `${slug}/n${String(n)}/c${String(ord)}/${side}`, notetype: entry.name, card: result.card });
        }
      }
    });
  });
  return out;
}

/** Media files of the corpus as data: URLs (so E2E tests need no media store). */
export function mediaDataUrls(): Record<string, string> {
  const urls: Record<string, string> = {};
  for (const { file } of readInventory().media) {
    const name = file.replace(/^media\//, '');
    const type = name.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream';
    urls[name] = `data:${type};base64,${readFileSync(DS03_DIR + file).toString('base64')}`;
  }
  return urls;
}
