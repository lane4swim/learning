// Template engine types (FR-056…FR-059, API-015 / §9.2 RenderedCard); plan IU-030.
import type { Notetype } from '../model/types';

export type Side = 'front' | 'back';

/** §9.2 RenderedCard. `cardId` is null for a note draft. */
export interface RenderedCard {
  cardId: number | null;
  side: Side;
  html: string;
  css: string;
  bodyClasses: string[];
  /** File names of the [sound:…] references, in order (FR-060). */
  audio: string[];
  /** Present when the side has a type-answer slot (FR-059). */
  typeAnswer?: { expected?: string; comparison?: string };
  nextIntervals?: [again: string, hard: string, good: string, easy: string];
}

/** What a card renders from (a stored card or a note draft). */
export interface CardContext {
  notetype: Notetype;
  /** Note fields in note type order. */
  fields: readonly string[];
  tags: readonly string[];
  ord: number;
  /** Full name of the card's (home) deck, for {{Deck}} and {{Subdeck}}. */
  deckName: string;
  flags: number;
}

/** TEMPLATE_ERROR details (TC-142): a readable message and the offset in the template. */
export interface TemplateError {
  message: string;
  position: number;
}

export interface CardTemplateError extends TemplateError {
  side: Side;
  /** Template name. */
  template: string;
}

export type RenderResult = { ok: true; card: Omit<RenderedCard, 'cardId'> } | { ok: false; error: CardTemplateError };
