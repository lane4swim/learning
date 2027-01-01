// Motivation (EP-12, D-79; FR-138…FR-144, BR-072…BR-076, API-027…API-030): today's goal and the
// streak, the session summary, deck progress, the memory forecast and achievements. Everything is
// derived from dailyStats, the revlog and the cards; the only writes are the achievement unlocks
// and the streak pauses in meta.settings, in the writer tab only. With the switch off
// (`settings.motivation === false`) nothing is computed or written.
import type { IDBPDatabase } from 'idb';
import { ACHIEVEMENTS, achievedIds, newUnlocks, parseUnlocks, progressOf } from '../../domain/motivation/achievements';
import type { AchievementFacts, AchievementId, Unlocks } from '../../domain/motivation/achievements';
import { expectedRemembered, type RememberedForecast } from '../../domain/motivation/forecast';
import { dailyGoal, doneToday, type GoalState, type QueueCounts } from '../../domain/motivation/goal';
import { computeStreak, type Pause, type Streak } from '../../domain/motivation/streak';
import { sessionSummary, type SessionSummary } from '../../domain/motivation/summary';
import type { Card, CollectionConfig, Deck, Preset, RevlogEntry, Settings } from '../../domain/model/types';
import { dayNumber, nextDayStart } from '../../domain/scheduler/day';
import { DEFAULT_PARAMS, resolveParams } from '../../domain/scheduler/fsrs/params';
import { MATURE_DAYS } from '../../domain/stats/aggregate';
import { RecallError } from '../../shared/errors';
import { registerAfterCallHook } from '../rpc/dispatcher';
import type { MethodContext, WorkerServices } from '../rpc/types';
import { createReader, createRepo, type Reader } from '../store/repo';
import { runCommand } from '../store/tx';
import { backupStatus } from './autoBackup';
import { collectionDb, deviceEnv } from './collection';
import { loadDeckTree } from './decks';
import { readConfig, type DayEnv } from './queue';

const DAY_MS = 86_400_000;
const CARD_CHUNK = 20_000;

export interface Disabled {
  enabled: false;
}

export interface MotivationToday {
  enabled: true;
  day: number;
  done: QueueCounts;
  remaining: QueueCounts;
  state: GoalState;
  streak: Streak;
}

export interface MotivationSession extends SessionSummary {
  enabled: true;
  unlocked: Array<{ id: AchievementId; at: number }>;
}

export interface DeckProgress {
  enabled: true;
  new: number;
  learning: number;
  young: number;
  mature: number;
  suspended: number;
  maturedLast7Days: number;
}

export interface AchievementView {
  id: AchievementId;
  unlockedAt: number | null;
  progress?: { value: number; target: number };
}

let motivationEnv: DayEnv | undefined;

/** Test hook: the clock and offset of the motivation service (undefined restores the device's). */
export function setMotivationEnv(next: DayEnv | undefined): void {
  motivationEnv = next;
}

const currentEnv = (): DayEnv => motivationEnv ?? deviceEnv;

// ---------------------------------------------------------------------------------------------
// Stored state (meta.settings)

interface StoredState {
  raw: Settings;
  enabled: boolean;
  pauses: Pause[];
  unlocks: Unlocks;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parsePauses(value: unknown): Pause[] {
  if (!Array.isArray(value)) return [];
  const out: Pause[] = [];
  for (const item of value) {
    if (!isPlainObject(item) || !Number.isSafeInteger(item.from)) continue;
    const from = item.from as number;
    if (item.to === undefined) out.push({ from });
    else if (Number.isSafeInteger(item.to) && (item.to as number) >= from) out.push({ from, to: item.to as number });
  }
  return out;
}

function stateOf(record: { value: unknown } | undefined): StoredState {
  const raw: Settings = isPlainObject(record?.value) ? record.value : {};
  return {
    raw,
    enabled: raw.motivation !== false,
    pauses: parsePauses(raw.motivationPauses),
    unlocks: parseUnlocks(raw.achievements),
  };
}

async function readState(reader: Reader): Promise<StoredState> {
  return stateOf(await reader.get('meta', 'settings'));
}

const isWriter = (services: WorkerServices): boolean => services.lock.state === 'writer';

/** Adds unlocks in one command; the stored object keeps ids this version does not know. */
async function storeUnlocks(services: WorkerServices, unlocks: Unlocks): Promise<Unlocks> {
  const db = await collectionDb(services);
  return runCommand(db, ['meta'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const state = stateOf(await repo.get('meta', 'settings'));
    if (!state.enabled) return {};
    const stored = isPlainObject(state.raw.achievements) ? state.raw.achievements : {};
    const added: Unlocks = {};
    for (const [id, at] of Object.entries(unlocks) as Array<[AchievementId, number]>) {
      if (state.unlocks[id] === undefined) added[id] = at;
    }
    if (Object.keys(added).length > 0) {
      await repo.put('meta', { key: 'settings', value: { ...state.raw, achievements: { ...stored, ...added } } });
    }
    return added;
  });
}

// ---------------------------------------------------------------------------------------------
// Reads

function today(config: CollectionConfig, nowMs: number, env: DayEnv): number {
  return dayNumber(config, nowMs, env.timezoneOffset(nowMs));
}

/** The scheduler days with at least one answer (BR-073: count holds answers only). */
async function countedDays(reader: Reader): Promise<number[]> {
  const records = await reader.getAll('dailyStats');
  const days = new Set<number>();
  for (const r of records) if (r.count > 0) days.add(r.day);
  return [...days];
}

async function streakOf(reader: Reader, state: StoredState, day: number): Promise<Streak> {
  return computeStreak(await countedDays(reader), state.pauses, day);
}

/** The deck and its descendants (by name, case-insensitive); NOT_FOUND for an unknown deck. */
function subtree(decks: readonly Deck[], deckId: number): Set<number> {
  const root = decks.find((d) => d.id === deckId);
  if (!root) throw new RecallError('NOT_FOUND', `Deck ${String(deckId)} not found`, { field: 'deckId' });
  const prefix = `${root.nameKey}::`;
  return new Set(decks.filter((d) => d.id === root.id || d.nameKey.startsWith(prefix)).map((d) => d.id));
}

const homeDeck = (card: Pick<Card, 'did' | 'odid'>): number => (card.odid !== 0 ? card.odid : card.did);

/** The cards of a scope by home deck (null = the whole collection), read in large chunks. */
async function scopeCards(reader: Reader, ids: ReadonlySet<number> | null): Promise<Card[]> {
  const cards: Card[] = [];
  let last: number | null = null;
  for (;;) {
    const range: IDBKeyRange | null = last === null ? null : IDBKeyRange.lowerBound(last, true);
    const chunk: Card[] = await reader.getAll('cards', range, CARD_CHUNK);
    for (const card of chunk) if (ids === null || ids.has(homeDeck(card))) cards.push(card);
    const tail = chunk.at(-1);
    if (!tail || chunk.length < CARD_CHUNK) return cards;
    last = tail.id;
  }
}

const isMature = (card: Card): boolean => card.type === 2 && card.ivl >= MATURE_DAYS && card.queue !== -1;

/** Mature cards of the collection by the `ivl` of review cards; one chunked pass. */
async function matureCount(reader: Reader): Promise<number> {
  let count = 0;
  for (const card of await scopeCards(reader, null)) if (isMature(card)) count += 1;
  return count;
}

/** Evaluates BR-076 and stores new unlocks (writer only). Returns the new ones and the view. */
async function evaluate(
  ctx: MethodContext,
  reader: Reader,
  state: StoredState,
  config: CollectionConfig,
  nowMs: number,
): Promise<{ added: Unlocks; unlocks: Unlocks; facts: AchievementFacts }> {
  const env = currentEnv();
  const needMature = state.unlocks.mature1000 === undefined;
  const [mature, streak, saved] = await Promise.all([
    needMature ? matureCount(reader) : Promise.resolve(1000),
    streakOf(reader, state, today(config, nowMs, env)),
    state.unlocks.firstBackupFile === undefined
      ? backupStatus(ctx).then(
          (s) => s.lastSaved !== null,
          () => false,
        )
      : Promise.resolve(true),
  ]);
  const facts: AchievementFacts = { mature, bestStreak: streak.best, backupSaved: saved };
  const fresh = newUnlocks(achievedIds(facts), state.unlocks, nowMs);
  // Only what this call stored counts as newly unlocked; a read-only tab only shows the view.
  let added: Unlocks = {};
  if (Object.keys(fresh).length > 0 && isWriter(ctx.services)) added = await storeUnlocks(ctx.services, fresh);
  return { added, unlocks: { ...fresh, ...state.unlocks }, facts };
}

// ---------------------------------------------------------------------------------------------
// API-027…API-030

export async function motivationToday(ctx: MethodContext, nowMs: number): Promise<MotivationToday | Disabled> {
  const env = currentEnv();
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const state = await readState(reader);
  if (!state.enabled) return { enabled: false };
  const config = await readConfig(reader);
  const day = today(config, nowMs, env);
  const [records, tree, streak] = await Promise.all([
    reader.getAllFromIndex('dailyStats', 'day', IDBKeyRange.only(day)),
    loadDeckTree(ctx.services, nowMs, env),
    streakOf(reader, state, day),
  ]);
  const remaining: QueueCounts = { learn: 0, review: 0, new: 0 };
  for (const root of tree) {
    remaining.learn += root.counts.learn;
    remaining.review += root.counts.review;
    remaining.new += root.counts.new;
  }
  const goal = dailyGoal(doneToday(records), remaining);
  return { enabled: true, day, done: goal.done, remaining: goal.remaining, state: goal.state, streak };
}

export async function motivationSession(
  ctx: MethodContext,
  deckId: number,
  since: number,
): Promise<MotivationSession | Disabled> {
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const state = await readState(reader);
  if (!state.enabled) return { enabled: false };
  const [config, decks] = await Promise.all([readConfig(reader), reader.getAll('decks')]);
  const ids = subtree(decks, deckId);
  const entries: RevlogEntry[] = await reader.getAll('revlog', IDBKeyRange.lowerBound(since));
  const cids = [...new Set(entries.map((e) => e.cid))];
  const cards = await Promise.all(cids.map((cid) => reader.get('cards', cid)));
  const inScope = new Set(cards.filter((c): c is Card => c !== undefined && ids.has(homeDeck(c))).map((c) => c.id));
  const summary = sessionSummary(entries.filter((e) => inScope.has(e.cid)));
  const nowMs = currentEnv().now();
  const { added } = await evaluate(ctx, reader, state, config, nowMs);
  const unlocked = ACHIEVEMENTS.flatMap((id) => {
    const at = added[id];
    return at === undefined ? [] : [{ id, at }];
  });
  return { enabled: true, ...summary, unlocked };
}

export async function motivationDeck(
  ctx: MethodContext,
  deckId: number,
  nowMs: number,
): Promise<DeckProgress | Disabled> {
  const env = currentEnv();
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const state = await readState(reader);
  if (!state.enabled) return { enabled: false };
  const [config, decks] = await Promise.all([readConfig(reader), reader.getAll('decks')]);
  const ids = subtree(decks, deckId);
  const progress: DeckProgress = {
    enabled: true,
    new: 0,
    learning: 0,
    young: 0,
    mature: 0,
    suspended: 0,
    maturedLast7Days: 0,
  };
  const cards = await scopeCards(reader, ids);
  const scope = new Set<number>();
  for (const card of cards) {
    scope.add(card.id);
    if (card.queue === -1) progress.suspended += 1;
    else if (card.type === 0) progress.new += 1;
    else if (card.type === 1 || card.type === 3) progress.learning += 1;
    else if (card.ivl >= MATURE_DAYS) progress.mature += 1;
    else progress.young += 1;
  }
  // The last 7 scheduler days, today included.
  const dayStartMs = (nextDayStart(nowMs, env.timezoneOffset(nowMs), config.rollover) - 86_400) * 1000;
  const recent: RevlogEntry[] = await reader.getAll('revlog', IDBKeyRange.lowerBound(dayStartMs - 6 * DAY_MS));
  const matured = new Set<number>();
  for (const e of recent) {
    if (scope.has(e.cid) && e.lastIvl < MATURE_DAYS && e.ivl >= MATURE_DAYS) matured.add(e.cid);
  }
  progress.maturedLast7Days = matured.size;
  return progress;
}

async function presetDecay(reader: Reader): Promise<(card: Card) => number> {
  const [decks, presets] = await Promise.all([reader.getAll('decks'), reader.getAll('presets')]);
  const byId = new Map<number, Preset>(presets.map((p) => [p.id, p]));
  const decayByDeck = new Map<number, number>();
  for (const deck of decks) {
    const preset = deck.dyn === 0 ? byId.get(deck.conf) : undefined;
    const w = preset ? resolveParams(preset).w : DEFAULT_PARAMS;
    decayByDeck.set(deck.id, w[20] ?? 0.5);
  }
  const fallback = DEFAULT_PARAMS[20] ?? 0.5;
  return (card) => decayByDeck.get(homeDeck(card)) ?? fallback;
}

export async function motivationForecast(
  ctx: MethodContext,
  deckId: number | null,
  nowMs: number,
  days: number,
): Promise<(RememberedForecast & { enabled: true }) | Disabled> {
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const state = await readState(reader);
  if (!state.enabled) return { enabled: false };
  const [config, decks] = await Promise.all([readConfig(reader), reader.getAll('decks')]);
  const ids = deckId === null ? null : subtree(decks, deckId);
  const [cards, decayOf] = await Promise.all([scopeCards(reader, ids), presetDecay(reader)]);
  const day = today(config, nowMs, currentEnv());
  return { enabled: true, ...expectedRemembered(cards, decayOf, day, days) };
}

export async function motivationAchievements(ctx: MethodContext, nowMs: number): Promise<AchievementView[]> {
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const state = await readState(reader);
  if (!state.enabled) return [];
  const config = await readConfig(reader);
  const { unlocks, facts } = await evaluate(ctx, reader, state, config, nowMs);
  return ACHIEVEMENTS.map((id) => {
    const progress = progressOf(id, facts);
    return { id, unlockedAt: unlocks[id] ?? null, ...(progress ? { progress } : {}) };
  });
}

export async function motivationPause(ctx: MethodContext, paused: boolean, nowMs: number): Promise<Streak | Disabled> {
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const config = await readConfig(reader);
  const day = today(config, nowMs, currentEnv());
  // A day that already counts stays in the streak: the pause then starts tomorrow.
  const studiedToday = (await reader.getAllFromIndex('dailyStats', 'day', IDBKeyRange.only(day))).some(
    (r) => r.count > 0,
  );
  const start = studiedToday ? day + 1 : day;
  const state = await runCommand(db, ['meta'], ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    const current = stateOf(await repo.get('meta', 'settings'));
    if (!current.enabled) return current;
    const open = current.pauses.findIndex((p) => p.to === undefined);
    let pauses = current.pauses;
    if (paused && open < 0) pauses = [...pauses, { from: start }];
    if (!paused && open >= 0) {
      const from = pauses[open]?.from ?? day;
      // A pause resumed before or on its first day leaves nothing behind.
      pauses = pauses.flatMap((p, i) => (i !== open ? [p] : day > from ? [{ from, to: day }] : []));
    }
    if (pauses !== current.pauses) {
      await repo.put('meta', { key: 'settings', value: { ...current.raw, motivationPauses: pauses } });
    }
    return { ...current, pauses };
  });
  if (!state.enabled) return { enabled: false };
  return streakOf(reader, state, day);
}

// ---------------------------------------------------------------------------------------------
// Events (BR-076): the first import and the first delivered backup file unlock at once.

const EVENTS: Readonly<Record<string, AchievementId>> = {
  'import.run': 'firstImport',
  'backup.markSaved': 'firstBackupFile',
};

async function noteEvent(method: string, ctx: MethodContext): Promise<void> {
  const id = EVENTS[method];
  if (id === undefined || !isWriter(ctx.services)) return;
  const db: IDBPDatabase = await collectionDb(ctx.services);
  const state = await readState(createReader(db));
  if (!state.enabled || state.unlocks[id] !== undefined) return;
  await storeUnlocks(ctx.services, { [id]: currentEnv().now() });
}

registerAfterCallHook(noteEvent);
