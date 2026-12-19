// browse.bulk unbury (FR-099, FR-074): buried cards (−2, −3) go back to their queue by §11.1.
import { restoreQueue } from '../../cardActions';
import { changeCards, noArgs, type BulkRun } from '../commands';

export const name = 'unbury';
export const validate = noArgs;

export function run(bulk: BulkRun): Promise<number> {
  return changeCards(bulk, (card) =>
    card.queue === -2 || card.queue === -3 ? { ...card, queue: restoreQueue(card) } : null,
  );
}
