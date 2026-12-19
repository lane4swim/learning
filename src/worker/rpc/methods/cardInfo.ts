// Card info (API-025, FR-101): card.info {cardId} → {card, note, deck, revlog (newest first),
// memoryState, retrievability, today}.
import { cardInfo, cardInfoParams } from '../../services/cardInfo';
import type { MethodTable } from '../types';

export const methods: MethodTable = {
  'card.info': (params, ctx) => cardInfo(ctx.services, cardInfoParams(params).cardId),
};
