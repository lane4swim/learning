// browse.bulk suspend (FR-099, FR-075): queue −1, buried cards too (as study.suspend).
import { changeCards, noArgs, type BulkRun } from '../commands';

export const name = 'suspend';
export const validate = noArgs;

export function run(bulk: BulkRun): Promise<number> {
  return changeCards(bulk, (card) => (card.queue === -1 ? null : { ...card, queue: -1 }));
}
