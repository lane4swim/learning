// browse.bulk setDeck {deckId} (FR-099): moves the selected cards to a normal deck. A card in a
// filtered deck keeps its place there and gets the new home deck (odid), as in Anki.
import { argsRecord, changeCards, invalidArg, type BulkRun } from '../commands';

export const name = 'setDeck';

export function validate(args: unknown): { deckId: number } {
  const { deckId } = argsRecord(args);
  if (typeof deckId !== 'number' || !Number.isSafeInteger(deckId))
    throw invalidArg('deckId', 'deckId must be an integer');
  return { deckId };
}

export function run(bulk: BulkRun, { deckId }: { deckId: number }): Promise<number> {
  return changeCards(
    bulk,
    (card) => {
      if (card.odid !== 0) return card.odid === deckId ? null : { ...card, odid: deckId };
      return card.did === deckId ? null : { ...card, did: deckId };
    },
    async (repo) => {
      const deck = await repo.get('decks', deckId);
      if (!deck) throw invalidArg('deckId', `deck ${String(deckId)} does not exist`);
      if (deck.dyn === 1) throw invalidArg('deckId', 'cards cannot be moved into a filtered deck');
    },
  );
}
