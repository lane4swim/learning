// browse.bulk setDue {days} (FR-094): Anki's Set Due Date. `days` is "N" (due in N days), "N-M"
// (a random day in the range for each card) or either with "!" (also set the interval to that
// many days). The cards become review cards due today + days, out of a filtered deck. Review and
// relearning cards keep their interval unless "!" is given; other cards get an interval of the
// days (at least 1). A card without an ease gets its preset's starting ease. A new card keeps its
// queue position in extra.originalPosition, so Reset can restore it. A rescheduled revlog entry
// (type 5, ease 0) records the change. One undoable command.
import type { Card, DailyStats, Deck, Preset, RevlogEntry } from '../../../../domain/model/types';
import { dayNumber } from '../../../../domain/scheduler/day';
import { applyAnswer, revlogDay } from '../../../../domain/stats/aggregate';
import { createReader, createRepo } from '../../../store/repo';
import { runCommand } from '../../../store/tx';
import { collectionDb, deviceEnv } from '../../collection';
import { readConfig } from '../../queue';
import { createUndoLog } from '../../undoLog';
import { argsRecord, invalidArg, selectedCards, type BulkRun } from '../commands';

export const name = 'setDue';

export interface SetDueArgs {
  min: number;
  max: number;
  /** "!": also set the interval. */
  force: boolean;
}

const DAYS = /^\s*(\d{1,5})\s*(?:-\s*(\d{1,5})\s*)?(!)?\s*$/;

export function validate(args: unknown): SetDueArgs {
  const { days } = argsRecord(args);
  const match = typeof days === 'string' ? DAYS.exec(days) : null;
  if (!match) throw invalidArg('days', 'days must look like "0", "1-7" or "3!"');
  const min = Number(match[1]);
  const max = match[2] === undefined ? min : Number(match[2]);
  if (max < min) throw invalidArg('days', 'the range must go from the smaller to the larger number');
  return { min, max, force: match[3] === '!' };
}

const DEFAULT_EASE = 2500;

export async function run(bulk: BulkRun, args: SetDueArgs): Promise<number> {
  const { ctx, nowMs } = bulk;
  const db = await collectionDb(ctx.services);
  const config = await readConfig(createReader(db));
  const offset = deviceEnv.timezoneOffset(nowMs);
  const today = dayNumber(config, nowMs, offset);

  const stores = ['cards', 'decks', 'presets', 'revlog', 'dailyStats', 'undo'];
  return runCommand(db, stores, ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const cards = await selectedCards(repo, bulk.selection);
    if (cards.length === 0) return 0;
    const eases = new Map<number, number>();
    const startingEase = async (did: number): Promise<number> => {
      let ease = eases.get(did);
      if (ease === undefined) {
        const deck: Deck | undefined = await repo.get('decks', did);
        const preset: Preset | undefined = deck?.dyn === 0 ? await repo.get('presets', deck.conf) : undefined;
        ease = preset?.new.initialFactor ?? DEFAULT_EASE;
        eases.set(did, ease);
      }
      return ease;
    };

    const revlogIds = await repo.nextIds('revlog', nowMs, cards.length);
    for (const [i, card] of cards.entries()) {
      const days = args.min + Math.floor(Math.random() * (args.max - args.min + 1));
      const review = card.type === 2 || card.type === 3;
      const ivl = args.force || !review ? Math.max(days, 1) : Math.max(card.ivl, 1);
      const home = card.odid !== 0 ? card.odid : card.did;
      const factor = card.factor === 0 ? await startingEase(home) : card.factor;
      const next: Card = { ...card, did: home, odid: 0, odue: 0, type: 2, queue: 2, due: today + days, ivl, factor };
      if (card.type === 0) {
        next.extra = { ...card.extra, originalPosition: card.odid !== 0 ? card.odue : card.due };
      }
      undo.before('cards', card.id, card);
      await repo.save('cards', next, nowMs);

      const entry: RevlogEntry = {
        id: revlogIds[i] ?? nowMs + i,
        cid: card.id,
        ease: 0,
        ivl,
        lastIvl: card.ivl,
        factor,
        time: 0,
        type: 5,
      };
      undo.before('revlog', entry.id, null);
      await repo.put('revlog', entry);
      const fact = { day: revlogDay(entry.id, config, offset), did: home, entry, introduced: false };
      const key: [number, number] = [fact.day, fact.did];
      const stats: DailyStats | undefined = await repo.get('dailyStats', key);
      undo.before('dailyStats', key, stats ?? null);
      await repo.put('dailyStats', applyAnswer(stats, fact));
    }
    await undo.commit(repo, `browse.${bulk.name}`, nowMs, {
      action: bulk.name,
      mode: bulk.selection.mode,
      changed: cards.length,
    });
    return cards.length;
  });
}
