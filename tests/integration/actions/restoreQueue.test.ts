// TC-168 (plan IU-025): restoring the queue after unsuspend/unbury follows spec §11.1 — type 0 → 0;
// type 1/3 → 1 when `due` is epoch seconds (> 1 000 000 000), else 3 (a day number); type 2 → 2.
// A unit test of the pure rule, plus unsuspend/unbury applying it to stored cards.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card } from '../../../src/domain/model/types';
import { buryCards, restoreQueue, suspendCards } from '../../../src/worker/services/cardActions';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { NOON, cardOf, clock, dayAt, freshCollection, getCard, seed, servicesFor } from '../study/helpers';

describe('TC-168 restoreQueue (§11.1)', () => {
  // input → expected, why
  const rows: Array<[Pick<Card, 'type' | 'due'>, Card['queue'], string]> = [
    [{ type: 0, due: 5 }, 0, 'new card: new queue'],
    [{ type: 0, due: 2_000_000_000 }, 0, 'new card: the position does not matter'],
    [{ type: 1, due: 1_800_000_000 }, 1, 'learning, due in epoch seconds: intraday learning'],
    [{ type: 1, due: 20_100 }, 3, 'learning, due as a day number: interday learning'],
    [{ type: 3, due: 1_800_000_000 }, 1, 'relearning, epoch seconds: intraday learning'],
    [{ type: 3, due: 20_100 }, 3, 'relearning, day number: interday learning'],
    [{ type: 1, due: 1_000_000_000 }, 3, 'exactly 1 000 000 000 is not greater: interday'],
    [{ type: 1, due: 1_000_000_001 }, 1, 'just above the boundary: intraday'],
    [{ type: 2, due: 20_100 }, 2, 'review card: review queue'],
  ];
  for (const [card, expected, why] of rows) {
    it(`type ${String(card.type)}, due ${String(card.due)} → ${String(expected)} (${why})`, () => {
      expect(restoreQueue(card)).toBe(expected);
    });
  }
});

describe('TC-168 unsuspend and unbury restore every card type', () => {
  const services = servicesFor('recall-restore-queue');
  const time = clock(NOON);

  beforeEach(async () => {
    await freshCollection(services);
    const today = await dayAt(services, NOON);
    await seed(services, {
      cards: [
        cardOf(801, 801, 1, 'new', 3, { queue: -1 }),
        cardOf(802, 802, 1, 'learn', Math.floor(NOON / 1000), { queue: -1 }),
        cardOf(803, 803, 1, 'interday', today, { queue: -3 }),
        cardOf(804, 804, 1, 'review', today, { queue: -2 }),
        cardOf(805, 805, 1, 'learn', Math.floor(NOON / 1000), { type: 3, queue: -3 }),
        cardOf(806, 806, 1, 'interday', today, { type: 3, queue: -1 }),
      ],
    });
  });
  afterEach(() => {
    closeCollectionDb();
  });

  it('unsuspend restores suspended cards; unbury restores −2 and −3; others stay', async () => {
    for (const id of [801, 802, 806]) await suspendCards(services, { cardId: id }, false, time.env);
    for (const id of [803, 804, 805]) await buryCards(services, { cardId: id }, false, time.env);
    const queues = await Promise.all(
      [801, 802, 803, 804, 805, 806].map(async (id) => (await getCard(services, id))?.queue),
    );
    expect(queues).toEqual([0, 1, 3, 2, 1, 3]);
  });

  it('unsuspend leaves buried cards buried and unbury leaves suspended cards suspended', async () => {
    await expect(suspendCards(services, { cardId: 803 }, false, time.env)).resolves.toEqual({ changed: 0 });
    await expect(buryCards(services, { cardId: 801 }, false, time.env)).resolves.toEqual({ changed: 0 });
    expect((await getCard(services, 803))?.queue).toBe(-3);
    expect((await getCard(services, 801))?.queue).toBe(-1);
  });
});
