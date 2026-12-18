// Card generation (BR-050, BR-051): which cards (ord, deck) a note has. Callers write them.
import type { Notetype } from '../model/types';
import { stripHtml } from '../model/derive';
import { clozeNumbers } from './cloze';
import { fieldsWithFilter, parseTemplate } from './parse';
import { renderCard } from './render';
import type { CardContext } from './types';

export interface GeneratedCard {
  ord: number;
  did: number;
}

export interface GenerationResult {
  cards: GeneratedCard[];
  /** A cloze note without clozes (BR-051): an add is refused, an edit warns. */
  error?: 'no cloze found';
}

const deckOf = (templateDid: number | null | undefined, target: number) =>
  templateDid !== null && templateDid !== undefined && templateDid !== 0 ? templateDid : target;

const content = (html: string) => stripHtml(html).replace(/\s/g, '');

export function generateCards(notetype: Notetype, fields: readonly string[], targetDeck: number): GenerationResult {
  const base: Omit<CardContext, 'ord' | 'fields'> = { notetype, tags: [], deckName: '', flags: 0 };
  if (notetype.type === 1) {
    const tmpl = notetype.tmpls[0];
    if (!tmpl) return { cards: [], error: 'no cloze found' };
    const used = new Set<string>();
    for (const source of [tmpl.qfmt, tmpl.afmt]) {
      const parsed = parseTemplate(source);
      if (parsed.ok) for (const name of fieldsWithFilter(parsed.nodes, 'cloze')) used.add(name);
    }
    const nums = new Set<number>();
    notetype.flds.forEach((field, i) => {
      if (used.has(field.name)) for (const n of clozeNumbers(fields[i] ?? '')) nums.add(n);
    });
    if (nums.size === 0) return { cards: [], error: 'no cloze found' };
    const did = deckOf(tmpl.did, targetDeck);
    return { cards: [...nums].sort((a, b) => a - b).map((n) => ({ ord: n - 1, did })) };
  }

  const empty = notetype.flds.map(() => '');
  const cards: GeneratedCard[] = [];
  notetype.tmpls.forEach((tmpl, ord) => {
    const filled = renderCard({ ...base, ord, fields }, 'front');
    const blank = renderCard({ ...base, ord, fields: empty }, 'front');
    if (!filled.ok || !blank.ok) return;
    const text = content(filled.card.html);
    if (text !== '' && text !== content(blank.card.html)) cards.push({ ord, did: deckOf(tmpl.did, targetDeck) });
  });
  return { cards };
}
