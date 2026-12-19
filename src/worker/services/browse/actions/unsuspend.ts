// browse.bulk unsuspend (FR-099, FR-075): suspended cards go back to their queue by §11.1.
import { restoreQueue } from '../../cardActions';
import { changeCards, noArgs, type BulkRun } from '../commands';

export const name = 'unsuspend';
export const validate = noArgs;

export function run(bulk: BulkRun): Promise<number> {
  return changeCards(bulk, (card) => (card.queue === -1 ? { ...card, queue: restoreQueue(card) } : null));
}
