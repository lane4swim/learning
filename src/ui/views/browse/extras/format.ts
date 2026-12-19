// Shared parts of the Browser extras (IU-047): value formatting for card info and the bulk
// actions' common props. Not an extra itself (the extras glob takes only *.tsx).
import { t } from '../../../i18n';

const DAY_MS = 86_400_000;
/** Due values above this are epoch seconds (intraday learning), below a day number. */
const EPOCH_SECONDS = 1_000_000_000;

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString();
}

export function formatDays(days: number): string {
  return t('browseExtras.days', { n: Math.round(days * 10) / 10 });
}

/** A revlog interval: days when positive, seconds when negative (Anki). */
export function formatRevlogInterval(ivl: number): string {
  if (ivl >= 0) return formatDays(ivl);
  const seconds = -ivl;
  return seconds < 60
    ? t('browseExtras.seconds', { n: seconds })
    : t('browseExtras.minutes', { n: Math.round(seconds / 60) });
}

export function formatSeconds(ms: number): string {
  return t('browseExtras.seconds', { n: Math.round(ms / 100) / 10 });
}

export function formatPercent(value: number): string {
  return `${String(Math.round(value * 100))}%`;
}

export interface DueInput {
  type: number;
  due: number;
  odid: number;
  odue: number;
}

/** The due date as the Browser shows it: queue position, time, or the date of a day number. */
export function formatDue(card: DueInput, today: number, nowMs: number): string {
  const due = card.odid !== 0 && card.odue !== 0 ? card.odue : card.due;
  if (card.type === 0) return t('browseExtras.dueNew', { position: due });
  if (due > EPOCH_SECONDS) return new Date(due * 1000).toLocaleString();
  return formatDate(nowMs + (due - today) * DAY_MS);
}

/** A whole number ≥ 0 typed into a field, or null. */
export function intOrNull(text: string): number | null {
  if (!/^\s*\d+\s*$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}
