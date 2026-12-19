// Table columns of the Browser (FR-096, D-50): the card and note columns, their sort keys and how
// each value is shown. Values are text (SEC-002). Due: new cards show their position, learning
// cards their time, review cards their date counted from today's scheduler day; suspended and
// buried cards show it in parentheses, as Anki does.
import type { SortColumn } from '../../../domain/search/sort';
import { SORT_COLUMNS } from '../../../domain/search/sort';
import { t } from '../../i18n';
import type { BrowserMode, BrowserRow } from '../../state/browserStore';
import type { VirtualColumn } from '../../components/virtualTable/VirtualTable';
import type { CardRow, NoteRow } from '../../../worker/services/search';

export interface Today {
  today: number;
  now: number;
}

const DAY_MS = 86_400_000;
/** Epoch seconds are above this; day numbers and positions are below (spec §11.1). */
const EPOCH_SECONDS = 1_000_000_000;

const isCard = (row: BrowserRow): row is CardRow => 'nid' in row;

const date = (ms: number): string => new Date(ms).toLocaleDateString();

export function formatDue(row: CardRow, today: Today | null): string {
  let text: string;
  if (row.type === 0) text = t('browse.dueNew', { position: row.due });
  else if (row.due > EPOCH_SECONDS) text = new Date(row.due * 1000).toLocaleString();
  else if (today) text = date(today.now + (row.due - today.today) * DAY_MS);
  else text = '';
  return row.queue < 0 && text !== '' ? `(${text})` : text;
}

export function formatInterval(row: CardRow): string {
  if (row.type !== 2 && row.type !== 3) return '';
  const days = row.ivl;
  if (days < 30) return t('browse.ivlDays', { n: days });
  if (days < 365) return t('browse.ivlMonths', { n: Math.round((days / 30) * 10) / 10 });
  return t('browse.ivlYears', { n: Math.round((days / 365) * 10) / 10 });
}

/** FSRS difficulty as Anki shows it (0–100 %), else the SM-2 ease; nothing for new cards. */
export function formatEase(row: CardRow): string {
  if (row.difficulty !== null) return `${String(Math.round(((row.difficulty - 1) / 9) * 100))}%`;
  if (row.type === 0) return '';
  return `${String(Math.round(row.factor / 10))}%`;
}

const cardColumn = (
  key: string,
  label: string,
  width: string,
  text: (row: CardRow) => string,
): VirtualColumn<BrowserRow> => ({
  key,
  label,
  width,
  sortable: (SORT_COLUMNS as readonly string[]).includes(key),
  text: (row) => (isCard(row) ? text(row) : ''),
});

const noteColumn = (
  key: string,
  label: string,
  width: string,
  text: (row: NoteRow) => string,
): VirtualColumn<BrowserRow> => ({
  key,
  label,
  width,
  sortable: (SORT_COLUMNS as readonly string[]).includes(key),
  text: (row) => (isCard(row) ? '' : text(row)),
});

export function columnsFor(mode: BrowserMode, today: Today | null): ReadonlyArray<VirtualColumn<BrowserRow>> {
  const sortField: VirtualColumn<BrowserRow> = {
    key: 'sortField',
    label: t('browse.colSortField'),
    width: 'minmax(12rem, 18rem)',
    sortable: true,
    text: (row) => String(row.sortField),
  };
  if (mode === 'notes') {
    return [
      sortField,
      noteColumn('notetype', t('browse.colNotetype'), '10rem', (row) => row.notetype),
      noteColumn('cardsCount', t('browse.colCards'), '5rem', (row) => String(row.cards)),
      noteColumn('tags', t('browse.colTags'), '12rem', (row) => row.tags.join(' ')),
      noteColumn('created', t('browse.colCreated'), '7.5rem', (row) => date(row.created)),
      noteColumn('modified', t('browse.colModified'), '7.5rem', (row) => date(row.modified * 1000)),
    ];
  }
  return [
    sortField,
    cardColumn('card', t('browse.colCard'), '8rem', (row) => row.template),
    cardColumn('deck', t('browse.colDeck'), '10rem', (row) => row.deck),
    cardColumn('due', t('browse.colDue'), '9rem', (row) => formatDue(row, today)),
    cardColumn('interval', t('browse.colInterval'), '6rem', formatInterval),
    cardColumn('ease', t('browse.colEase'), '5.5rem', formatEase),
    cardColumn('reviews', t('browse.colReviews'), '6rem', (row) => String(row.reps)),
    cardColumn('lapses', t('browse.colLapses'), '6rem', (row) => String(row.lapses)),
    cardColumn('created', t('browse.colCreated'), '7.5rem', (row) => date(row.created)),
    cardColumn('modified', t('browse.colModified'), '7.5rem', (row) => date(row.modified * 1000)),
  ];
}

export const isSortColumn = (key: string): key is SortColumn => (SORT_COLUMNS as readonly string[]).includes(key);
