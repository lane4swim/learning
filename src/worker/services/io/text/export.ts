// TSV export (FR-023, BR-064, API-020): every note of the collection, one line each, with
// Anki's # headers. A note's deck is the deck of its first card (lowest ord), as in Anki.
import { exportFileName, tsvHeader, tsvLine, tsvNoteValues, type TsvColumns } from '../../../../domain/csv/tsv';
import type { Card, CollectionConfig } from '../../../../domain/model/types';
import type { MethodContext } from '../../../rpc/types';
import { createReader } from '../../../store/repo';
import { BULK_CHUNK } from '../../../store/tx';
import { collectionDb, deviceEnv, type CollectionEnv } from '../../collection';

export const EXPORT_PHASE = 'export.write';

export interface TextExportResult {
  blob: Blob;
  fileName: string;
}

export async function exportText(
  columns: TsvColumns,
  ctx: MethodContext,
  env: Pick<CollectionEnv, 'now' | 'timezoneOffset'> = deviceEnv,
): Promise<TextExportResult> {
  const reader = createReader(await collectionDb(ctx.services));
  const config = (await reader.get('meta', 'config'))?.value as CollectionConfig | undefined;
  const [notetypes, decks, notes, cards] = await Promise.all([
    reader.getAll('notetypes'),
    reader.getAll('decks'),
    reader.getAll('notes'),
    reader.getAll('cards'),
  ]);
  const notetypeName = new Map(notetypes.map((nt) => [nt.id, nt.name]));
  const deckName = new Map(decks.map((deck) => [deck.id, deck.name]));
  const firstCard = new Map<number, Card>();
  for (const card of cards) {
    const seen = firstCard.get(card.nid);
    if (!seen || card.ord < seen.ord) firstCard.set(card.nid, card);
  }
  const fallbackDeck = deckName.get(config?.curDeck ?? 1) ?? 'Default';
  const fieldColumns = notes.reduce((max, note) => Math.max(max, note.fields.length), 0);

  const parts: string[] = [tsvHeader(columns, fieldColumns)];
  for (let start = 0; start < notes.length; start += BULK_CHUNK) {
    let text = '';
    for (const note of notes.slice(start, start + BULK_CHUNK)) {
      const card = firstCard.get(note.id);
      const deck = card ? (deckName.get(card.odid !== 0 ? card.odid : card.did) ?? fallbackDeck) : fallbackDeck;
      text += tsvLine(
        tsvNoteValues(
          { guid: note.guid, notetype: notetypeName.get(note.mid) ?? '', deck, fields: note.fields, tags: note.tags },
          columns,
          fieldColumns,
        ),
      );
    }
    parts.push(text);
    ctx.progress({ phase: EXPORT_PHASE, done: Math.min(start + BULK_CHUNK, notes.length), total: notes.length });
    ctx.throwIfCancelled();
  }
  const nowMs = env.now();
  return {
    blob: new Blob(parts, { type: 'text/plain;charset=utf-8' }),
    fileName: exportFileName(nowMs, env.timezoneOffset(nowMs)),
  };
}
