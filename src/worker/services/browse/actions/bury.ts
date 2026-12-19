// browse.bulk bury (FR-099, FR-074): active cards go to the manually buried queue (−3); suspended
// cards stay suspended (as study.bury).
import { changeCards, noArgs, type BulkRun } from '../commands';

export const name = 'bury';
export const validate = noArgs;

export function run(bulk: BulkRun): Promise<number> {
  return changeCards(bulk, (card) => (card.queue >= 0 ? { ...card, queue: -3 } : null));
}
