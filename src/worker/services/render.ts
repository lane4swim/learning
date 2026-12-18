// render.card (API-015): loads a card, its note, note type and deck (or takes a note draft) and
// calls the pure template engine. Never writes. Template errors become TEMPLATE_ERROR (TC-142).
import type { Card, Deck, Note, Notetype } from '../../domain/model/types';
import { renderCard } from '../../domain/template/render';
import type { CardContext, RenderedCard, Side } from '../../domain/template/types';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader, type Reader } from '../store/repo';
import { collectionDb } from './collection';

export interface NoteDraft {
  mid: number;
  fields: string[];
  tags?: string[];
  /** Deck for {{Deck}}; default deck 1. */
  did?: number;
}

export type RenderRequest =
  { cardId: number; side: Side; typed?: string } | { noteDraft: NoteDraft; ord: number; side: Side; typed?: string };

async function notetype(reader: Reader, mid: number): Promise<Notetype> {
  const found = await reader.get('notetypes', mid);
  if (!found) throw new RecallError('NOT_FOUND', `Note type ${String(mid)} does not exist`);
  return found;
}

async function deckName(reader: Reader, did: number): Promise<string> {
  const deck: Deck | undefined = await reader.get('decks', did);
  return deck?.name ?? '';
}

async function contextFor(
  reader: Reader,
  request: RenderRequest,
): Promise<{ cardId: number | null; ctx: CardContext }> {
  if ('cardId' in request) {
    const card: Card | undefined = await reader.get('cards', request.cardId);
    if (!card) throw new RecallError('NOT_FOUND', `Card ${String(request.cardId)} does not exist`);
    const note: Note | undefined = await reader.get('notes', card.nid);
    if (!note) throw new RecallError('NOT_FOUND', `Note ${String(card.nid)} does not exist`);
    return {
      cardId: card.id,
      ctx: {
        notetype: await notetype(reader, note.mid),
        fields: note.fields,
        tags: note.tags,
        ord: card.ord,
        deckName: await deckName(reader, card.odid !== 0 ? card.odid : card.did),
        flags: card.flags,
      },
    };
  }
  const draft = request.noteDraft;
  return {
    cardId: null,
    ctx: {
      notetype: await notetype(reader, draft.mid),
      fields: draft.fields,
      tags: draft.tags ?? [],
      ord: request.ord,
      deckName: await deckName(reader, draft.did ?? 1),
      flags: 0,
    },
  };
}

export async function renderRequest(services: WorkerServices, request: RenderRequest): Promise<RenderedCard> {
  const db = await collectionDb(services);
  const { cardId, ctx } = await contextFor(createReader(db), request);
  const result = renderCard(ctx, request.side, request.typed);
  if (!result.ok) throw new RecallError('TEMPLATE_ERROR', result.error.message, result.error);
  return { cardId, ...result.card };
}
