// Session summary (FR-140, BR-074): answers, time, review retention and the interval gain of the
// session's cards ("memory strengthened"), from the session's revlog entries. Pure.
import type { RevlogEntry } from '../model/types';

export interface SessionSummary {
  answers: number;
  timeMs: number;
  reviewAnswers: number;
  reviewCorrect: number;
  /** Sum over cards of the interval gained from their first to their last answer, in days. */
  intervalGainDays: number;
}

type Entry = Pick<RevlogEntry, 'id' | 'cid' | 'ease' | 'type' | 'ivl' | 'lastIvl' | 'time'>;

const isAnswer = (e: Entry): boolean => e.ease >= 1 && e.ease <= 4 && e.type <= 3;

export function sessionSummary(entries: Iterable<Entry>): SessionSummary {
  const answers = [...entries].filter(isAnswer).sort((a, b) => a.id - b.id);
  const span = new Map<number, { first: Entry; last: Entry }>();
  const summary: SessionSummary = { answers: 0, timeMs: 0, reviewAnswers: 0, reviewCorrect: 0, intervalGainDays: 0 };
  for (const e of answers) {
    summary.answers += 1;
    summary.timeMs += e.time;
    if (e.type === 1) {
      summary.reviewAnswers += 1;
      if (e.ease > 1) summary.reviewCorrect += 1;
    }
    const known = span.get(e.cid);
    if (known) known.last = e;
    else span.set(e.cid, { first: e, last: e });
  }
  for (const { first, last } of span.values()) {
    // Negative intervals are learning steps in seconds.
    if (last.ivl > 0) summary.intervalGainDays += Math.max(0, last.ivl - Math.max(0, first.lastIvl));
  }
  return summary;
}
