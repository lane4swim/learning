// Study session (API-011 study.start, API-012 study.answer; FR-068, FR-070…FR-073, FR-081; WF-01).
// A session is the queue of one deck subtree (IU-020) kept in the worker. It is rebuilt from the
// database when the worker does not know the session (restart) and when the scheduler day changes
// (BR-011). Each answer is one command over cards, revlog, dailyStats, decks, notes and undo
// (§8.4.3 rule 1); rendering and interval labels happen outside the transaction (rule 2).
import type { Card, CollectionConfig, DailyStats, DayCount, Deck, Note, Preset } from '../../domain/model/types';
import { answer, nextIntervals, type AnswerContext, type Interval, type Rating } from '../../domain/scheduler/answer';
import { dayNumber } from '../../domain/scheduler/day';
import { deckTree, presetOfDeck } from '../../domain/scheduler/limits';
import {
  afterAnswer,
  buryOptions,
  nextCard,
  queueCounts,
  type BuryOptions,
  type Counts,
  type StudyQueue,
} from '../../domain/scheduler/queue';
import { applyAnswer, revlogDay } from '../../domain/stats/aggregate';
import { renderCard } from '../../domain/template/render';
import type { RenderedCard } from '../../domain/template/types';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader, createRepo, type Reader } from '../store/repo';
import { runCommand } from '../store/tx';
import { collectionDb, deviceEnv } from './collection';
import { loadQueue, readConfig, type DayEnv } from './queue';
import { createUndoLog } from './undoLog';

export const LEECH_TAG = 'leech';
export const ANSWER_UNDO_LABEL = 'study.answer';

const ANSWER_STORES = ['cards', 'revlog', 'dailyStats', 'decks', 'notes', 'undo'];

export interface StudyStart {
  sessionId: string;
  /** Full name of the studied deck, for the screen's heading (API-011, D-69). */
  deckName: string;
  counts: Counts;
  card: RenderedCard | null;
  /** Epoch ms at which a learning card can be shown, when only later learning cards are left. */
  waitUntil?: number;
}

export interface StudyStep {
  counts: Counts;
  next: RenderedCard | null;
  waitUntil?: number;
}

export interface AnswerRequest {
  sessionId: string;
  cardId: number;
  rating: Rating;
  /** Time from showing the front to rating, ms (FR-071; capped at the preset's maxTaken). */
  timeMs: number;
}

interface Session {
  id: string;
  deckId: number;
  queue: StudyQueue;
  lastCardId?: number;
}

// Sessions per worker; the id carries the deck so a lost session can be rebuilt (worker restart).
const sessionsByServices = new WeakMap<WorkerServices, Map<string, Session>>();
let sessionCounter = 0;

/** Sessions kept per worker; older ones are dropped and rebuilt from the database if used again. */
const SESSION_LIMIT = 8;

function remember(services: WorkerServices, value: Session): void {
  const map = sessions(services);
  map.delete(value.id);
  map.set(value.id, value);
  for (const id of map.keys()) {
    if (map.size <= SESSION_LIMIT) break;
    map.delete(id);
  }
}

function sessions(services: WorkerServices): Map<string, Session> {
  let map = sessionsByServices.get(services);
  if (!map) {
    map = new Map();
    sessionsByServices.set(services, map);
  }
  return map;
}

function deckOfSessionId(sessionId: string): number {
  const match = /^(\d+)\.\d+$/.exec(sessionId);
  const deckId = match ? Number(match[1]) : Number.NaN;
  if (!Number.isSafeInteger(deckId))
    throw new RecallError('VALIDATION', 'Unknown study session', { field: 'sessionId' });
  return deckId;
}

/** Runs WF-04 when the scheduler day changed (BR-011); returns today. */
async function rollover(services: WorkerServices, env: DayEnv): Promise<number> {
  // Loaded on first use: rollover.ts builds an IDBKeyRange at module load, which the method
  // registry must not need (it is loaded where IndexedDB is absent, e.g. the RPC unit tests).
  const { runRollover } = await import('./rollover');
  return (await runRollover(services, env)).today;
}

async function session(services: WorkerServices, sessionId: string, env: DayEnv): Promise<Session> {
  const today = await rollover(services, env);
  const known = sessions(services).get(sessionId);
  if (known && known.queue.today === today) return known;
  const deckId = known?.deckId ?? deckOfSessionId(sessionId);
  const rebuilt: Session = { id: sessionId, deckId, queue: await loadQueue(services, deckId, env) };
  if (known?.lastCardId !== undefined) rebuilt.lastCardId = known.lastCardId;
  remember(services, rebuilt);
  return rebuilt;
}

// ---------------------------------------------------------------------------------------------
// Interval labels (FR-069, BR-031): compact and language-neutral, as on Anki's answer buttons.

function round1(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** "<1m", "10m", "1.5h", "4d", "1.2mo", "2.1y". */
export function formatInterval(interval: Interval): string {
  if (interval.unit === 'seconds') {
    const s = interval.value;
    if (s < 60) return '<1m';
    if (s < 3600) return `${String(Math.round(s / 60))}m`;
    if (s < 86_400) return `${round1(s / 3600)}h`;
    return `${round1(s / 86_400)}d`;
  }
  const d = interval.value;
  if (d < 30) return `${String(Math.round(d))}d`;
  if (d < 365) return `${round1(d / 30)}mo`;
  return `${round1(d / 365)}y`;
}

// ---------------------------------------------------------------------------------------------
// Reading the context of a card.

interface CardEnv {
  config: CollectionConfig;
  decks: Deck[];
  presets: Map<number, Preset>;
}

async function cardEnv(reader: Reader): Promise<CardEnv> {
  const presets: Preset[] = await reader.getAll('presets');
  return {
    config: await readConfig(reader),
    decks: await reader.getAll('decks'),
    presets: new Map(presets.map((p) => [p.id, p] as const)),
  };
}

/** The preset of the card's home deck (a card in a filtered deck keeps its home deck's options). */
function presetOf(card: Card, env: CardEnv): Preset {
  const home = card.odid !== 0 ? card.odid : card.did;
  const preset = presetOfDeck(
    env.decks.find((d) => d.id === home),
    env.presets,
  );
  if (preset) return preset;
  const fallback = env.presets.get(1) ?? env.presets.values().next().value;
  if (!fallback) throw new RecallError('INTERNAL', 'The collection has no deck options preset');
  return fallback;
}

function answerContext(card: Card, env: CardEnv, nowMs: number, today: number, timeMs: number): AnswerContext {
  return { now: nowMs, today, preset: presetOf(card, env), config: env.config, timeMs };
}

async function renderFront(services: WorkerServices, card: Card, dayEnv: DayEnv): Promise<RenderedCard> {
  const reader = createReader(await collectionDb(services));
  const note: Note | undefined = await reader.get('notes', card.nid);
  if (!note) throw new RecallError('NOT_FOUND', `Note ${String(card.nid)} does not exist`);
  const notetype = await reader.get('notetypes', note.mid);
  if (!notetype) throw new RecallError('NOT_FOUND', `Note type ${String(note.mid)} does not exist`);
  const env = await cardEnv(reader);
  const deck = env.decks.find((d) => d.id === (card.odid !== 0 ? card.odid : card.did));
  const result = renderCard(
    { notetype, fields: note.fields, tags: note.tags, ord: card.ord, deckName: deck?.name ?? '', flags: card.flags },
    'front',
  );
  if (!result.ok) throw new RecallError('TEMPLATE_ERROR', result.error.message, result.error);
  const nowMs = dayEnv.now();
  const today = dayNumber(env.config, nowMs, dayEnv.timezoneOffset(nowMs));
  const labels = nextIntervals(card, answerContext(card, env, nowMs, today, 0)).map(formatInterval);
  return { cardId: card.id, ...result.card, nextIntervals: labels as [string, string, string, string] };
}

async function step(services: WorkerServices, current: Session, env: DayEnv): Promise<StudyStep> {
  const nowMs = env.now();
  const counts = queueCounts(current.queue, nowMs);
  const next = nextCard(current.queue, nowMs, current.lastCardId);
  if (next.kind === 'card') return { counts, next: await renderFront(services, next.card, env) };
  if (next.kind === 'wait') return { counts, next: null, waitUntil: next.waitUntil };
  return { counts, next: null };
}

// ---------------------------------------------------------------------------------------------
// Commands and queries.

/** study.start (API-011): runs the rollover if due, builds the queue and shows the first card. */
export async function startSession(
  services: WorkerServices,
  deckId: number,
  env: DayEnv = deviceEnv,
): Promise<StudyStart> {
  await rollover(services, env);
  sessionCounter += 1;
  const created: Session = {
    id: `${String(deckId)}.${String(sessionCounter)}`,
    deckId,
    queue: await loadQueue(services, deckId, env),
  };
  remember(services, created);
  const deck = await createReader(await collectionDb(services)).get('decks', deckId);
  const first = await step(services, created, env);
  const result: StudyStart = {
    sessionId: created.id,
    deckName: deck?.name ?? '',
    counts: first.counts,
    card: first.next,
  };
  if (first.waitUntil !== undefined) result.waitUntil = first.waitUntil;
  return result;
}

/** study.next: the card to show now, e.g. after waiting for a learning card (FR-073). */
export async function showNext(
  services: WorkerServices,
  sessionId: string,
  env: DayEnv = deviceEnv,
): Promise<StudyStep> {
  return step(services, await session(services, sessionId, env), env);
}

function counted(pair: DayCount | undefined, today: number, add: number): DayCount {
  return [today, (pair && pair[0] === today ? pair[1] : 0) + add];
}

/** The today counters an answer adds to (Anki v3: interday learning counts as review). */
function counterOf(queue: Card['queue']): 'newToday' | 'revToday' | 'lrnToday' {
  if (queue === 0) return 'newToday';
  if (queue === 1) return 'lrnToday';
  return 'revToday';
}

function isSiblingToBury(sibling: Card, answered: Card, bury: BuryOptions, today: number): boolean {
  if (sibling.id === answered.id || sibling.nid !== answered.nid) return false;
  if (sibling.queue === 0) return bury.new;
  if (sibling.queue === 2) return bury.review && sibling.due <= today;
  if (sibling.queue === 3) return bury.interday && sibling.due <= today;
  return false;
}

/**
 * study.answer (API-012, WF-01): schedules the card and writes, in one transaction, the card, its
 * revlog entry, the day's aggregate, the deck counters (the card's deck and its parents), the
 * leech tag, buried siblings (BR-026) and the undo entry. Then it shows the next card.
 */
export async function answerCard(
  services: WorkerServices,
  request: AnswerRequest,
  env: DayEnv = deviceEnv,
): Promise<StudyStep> {
  const current = await session(services, request.sessionId, env);
  const db = await collectionDb(services);
  const nowMs = env.now();
  const offset = env.timezoneOffset(nowMs);
  const ctxEnv = await cardEnv(createReader(db));
  const today = dayNumber(ctxEnv.config, nowMs, offset);
  const tree = deckTree(ctxEnv.decks);

  const answered = await runCommand(db, ANSWER_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const card = await repo.get('cards', request.cardId);
    if (!card) throw new RecallError('NOT_FOUND', `Card ${String(request.cardId)} does not exist`);
    if (card.queue < 0) {
      throw new RecallError('VALIDATION', `Card ${String(card.id)} is suspended or buried`, { field: 'cardId' });
    }
    const ctx = answerContext(card, ctxEnv, nowMs, today, request.timeMs);
    const result = answer(card, request.rating, ctx);
    const [revlogId = nowMs] = await repo.nextIds('revlog', nowMs);
    const revlog = { ...result.revlog, id: revlogId };

    undo.before('cards', card.id, card);
    const saved = await repo.save('cards', result.card, nowMs);
    undo.before('revlog', revlog.id, null);
    await repo.put('revlog', revlog);

    // Daily aggregate of the card's home deck (BR-071).
    const fact = {
      day: revlogDay(revlog.id, ctxEnv.config, offset),
      did: card.odid !== 0 ? card.odid : card.did,
      entry: revlog,
      introduced: card.type === 0,
    };
    const statsKey: [number, number] = [fact.day, fact.did];
    const stats: DailyStats | undefined = await repo.get('dailyStats', statsKey);
    undo.before('dailyStats', statsKey, stats ?? null);
    await repo.put('dailyStats', applyAnswer(stats, fact));

    // Today counters of the card's deck and its parents (BR-021 reads them on the whole path).
    const counter = counterOf(card.queue);
    for (const { id } of tree.path(card.did)) {
      const deck = await repo.get('decks', id);
      if (!deck) continue;
      undo.before('decks', id, deck);
      await repo.put('decks', {
        ...deck,
        [counter]: counted(deck[counter], today, 1),
        timeToday: counted(deck.timeToday, today, revlog.time),
      });
    }

    // Leech (BR-035): the note is tagged; answer() has already suspended the card if configured.
    if (result.leech) {
      const note = await repo.get('notes', card.nid);
      if (note && !note.tags.some((t) => t.toLowerCase() === LEECH_TAG)) {
        undo.before('notes', note.id, note);
        await repo.save('notes', { ...note, tags: [...note.tags, LEECH_TAG] }, nowMs);
      }
    }

    // Sibling burying (BR-026), by the answered card's preset.
    const bury = buryOptions(ctx.preset);
    if (bury.new || bury.review || bury.interday) {
      for (const sibling of await repo.getAllFromIndex('cards', 'nid', card.nid)) {
        if (!isSiblingToBury(sibling, card, bury, today)) continue;
        undo.before('cards', sibling.id, sibling);
        await repo.save('cards', { ...sibling, queue: -2 }, nowMs);
      }
    }

    await undo.commit(repo, ANSWER_UNDO_LABEL, nowMs, { cardId: card.id, rating: request.rating });
    return { card: saved, bury };
  });

  current.queue = afterAnswer(current.queue, answered.card, answered.bury);
  current.lastCardId = answered.card.id;
  return step(services, current, env);
}
