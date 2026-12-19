// browse.bulk flag {flag} (FR-099, FR-076): flag 1–7 on the selected cards, 0 removes it. The flag
// is the low three bits of `flags`, as in Anki.
import { argsRecord, changeCards, invalidArg, type BulkRun } from '../commands';

export const name = 'flag';

const FLAG_MASK = 0b111;

export function validate(args: unknown): number {
  const { flag } = argsRecord(args);
  if (typeof flag !== 'number' || !Number.isInteger(flag) || flag < 0 || flag > 7) {
    throw invalidArg('flag', 'flag must be an integer from 0 to 7');
  }
  return flag;
}

export function run(bulk: BulkRun, flag: number): Promise<number> {
  return changeCards(bulk, (card) => {
    const flags = (card.flags & ~FLAG_MASK) | flag;
    return flags === card.flags ? null : { ...card, flags };
  });
}
