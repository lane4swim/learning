// card.info (API-025, FR-101, SCR-016): a card with its note summary, deck, revlog (newest first),
// FSRS memory state and the retrievability now. Retrievability follows the FSRS forgetting curve of
// ts-fsrs with the parameters of the preset of the card's home deck; it is counted in scheduler
// days since the last review (the card's lrt, else due − ivl for a review card). Reads only.
import { forgetting_curve } from 'ts-fsrs';
import type { Card, CollectionConfig, Deck, Note, Notetype, Preset, RevlogEntry } from '../../domain/model/types';
import { dayNumber } from '../../domain/scheduler/day';
import { DEFAULT_PARAMS, resolveParams } from '../../domain/scheduler/fsrs/params';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader } from '../store/repo';
import { collectionDb, deviceEnv, type CollectionEnv } from './collection';
import { readConfig } from './queue';

export type CardInfoEnv = Pick<CollectionEnv, 'now' | 'timezoneOffset'>;

let env: CardInfoEnv = deviceEnv;

/** Test hook: replaces the clock; returns a function that restores the previous one. */
export function setCardInfoEnv(next: CardInfoEnv): () => void {
  const previous = env;
  env = next;
  return () => {
    env = previous;
  };
}

export interface CardInfoNote {
  id: number;
  notetypeId: number;
  notetypeName: string;
  sortField: string | number;
  tags: string[];
  fields: string[];
  fieldNames: string[];
}

export interface CardInfo {
  card: Card;
  note: CardInfoNote;
  /** The deck the card is in now (a filtered deck for a card that is in one). */
  deck: { id: number; name: string };
  /** The home deck when the card is in a filtered deck. */
  homeDeck?: { id: number; name: string };
  revlog: RevlogEntry[];
  memoryState: { stability: number; difficulty: number } | null;
  retrievability: number | null;
  /** Today's scheduler day, for showing day-number due dates. */
  today: number;
}

export function cardInfoParams(params: unknown): { cardId: number } {
  const cardId = (params as { cardId?: unknown } | null | undefined)?.cardId;
  if (typeof cardId !== 'number' || !Number.isSafeInteger(cardId)) {
    throw new RecallError('VALIDATION', 'card.info: cardId must be an integer', { field: 'cardId' });
  }
  return { cardId };
}

/** Scheduler days since the last review (0 when it cannot be known). */
function elapsedDays(card: Card, config: CollectionConfig, today: number, offsetAt: (ms: number) => number): number {
  const lrt = card.fsrs?.lrt;
  if (lrt !== undefined) {
    const ms = lrt * 1000;
    return Math.max(0, today - dayNumber(config, ms, offsetAt(ms)));
  }
  if (card.type !== 2) return 0;
  const due = card.odid !== 0 && card.odue !== 0 ? card.odue : card.due;
  return Math.max(0, today - (due - card.ivl));
}

const deckRef = (deck: Deck | undefined, id: number) => ({ id, name: deck?.name ?? String(id) });

export async function cardInfo(services: WorkerServices, cardId: number): Promise<CardInfo> {
  const reader = createReader(await collectionDb(services));
  const card: Card | undefined = await reader.get('cards', cardId);
  if (!card) throw new RecallError('NOT_FOUND', `Card ${String(cardId)} does not exist`);
  const note: Note | undefined = await reader.get('notes', card.nid);
  if (!note) throw new RecallError('NOT_FOUND', `Note ${String(card.nid)} does not exist`);
  const notetype: Notetype | undefined = await reader.get('notetypes', note.mid);
  const deck: Deck | undefined = await reader.get('decks', card.did);
  const homeId = card.odid !== 0 ? card.odid : card.did;
  const home: Deck | undefined = homeId === card.did ? deck : await reader.get('decks', homeId);
  const preset: Preset | undefined = home?.dyn === 0 ? await reader.get('presets', home.conf) : undefined;
  const revlog: RevlogEntry[] = await reader.getAllFromIndex('revlog', 'cid', cardId);
  revlog.sort((a, b) => b.id - a.id);

  const config = await readConfig(reader);
  const now = env.now();
  const today = dayNumber(config, now, env.timezoneOffset(now));
  const state = card.fsrs && card.fsrs.s > 0 ? { stability: card.fsrs.s, difficulty: card.fsrs.d } : null;
  let retrievability: number | null = null;
  if (state) {
    const w = preset ? resolveParams(preset).w : [...DEFAULT_PARAMS];
    const elapsed = elapsedDays(card, config, today, (ms) => env.timezoneOffset(ms));
    retrievability = forgetting_curve(w, elapsed, state.stability);
  }

  return {
    card,
    note: {
      id: note.id,
      notetypeId: note.mid,
      notetypeName: notetype?.name ?? '',
      sortField: note.sfld,
      tags: note.tags,
      fields: note.fields,
      fieldNames: notetype ? [...notetype.flds].sort((a, b) => a.ord - b.ord).map((f) => f.name) : [],
    },
    deck: deckRef(deck, card.did),
    ...(homeId !== card.did ? { homeDeck: deckRef(home, homeId) } : {}),
    revlog,
    memoryState: state,
    retrievability,
    today,
  };
}
