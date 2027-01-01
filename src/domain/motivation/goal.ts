// Daily goal (FR-138, BR-072): today's work per queue from the day's aggregates and the counts
// still due, as the three dots of the brand motif show it. Pure; nothing is stored.
import type { DailyStats } from '../model/types';

export interface QueueCounts {
  learn: number;
  review: number;
  new: number;
}

export type GoalState = 'goal' | 'done' | 'nothingDue';

export interface DailyGoal {
  done: QueueCounts;
  remaining: QueueCounts;
  /** Share done per queue, 0…1; 1 when the queue had nothing today. */
  shares: QueueCounts;
  state: GoalState;
}

const QUEUES = ['learn', 'review', 'new'] as const;

/** Learn + relearn, review + filtered and introduced cards, summed over today's records. */
export function doneToday(records: Iterable<DailyStats>): QueueCounts {
  const done: QueueCounts = { learn: 0, review: 0, new: 0 };
  for (const r of records) {
    done.learn += r.byType[0] + r.byType[2];
    done.review += r.byType[1] + r.byType[3];
    done.new += r.introduced;
  }
  return done;
}

export function dailyGoal(done: QueueCounts, remaining: QueueCounts): DailyGoal {
  const share = (q: (typeof QUEUES)[number]): number => {
    const total = done[q] + remaining[q];
    return total === 0 ? 1 : done[q] / total;
  };
  const left = QUEUES.some((q) => remaining[q] > 0);
  const any = QUEUES.some((q) => done[q] > 0);
  return {
    done: { ...done },
    remaining: { ...remaining },
    shares: { learn: share('learn'), review: share('review'), new: share('new') },
    state: left ? 'goal' : any ? 'done' : 'nothingDue',
  };
}
