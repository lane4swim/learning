// Card info (SCR-016, FR-101, D-53): a dialog of the Browser for the active row, also opened by
// browse?q=cid:N&info=1 (the review screen's Card info link and I key). It shows the card's
// details, its FSRS memory state and retrievability, and its review history, newest first.
// Collection data is shown as text only.
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { RevlogEntry } from '../../../../domain/model/types';
import type { CardInfo } from '../../../../worker/services/cardInfo';
import type { NoteWithCards } from '../../../../worker/services/notes';
import { t } from '../../../i18n';
import { Dialog } from '../../decks/Dialog';
import type { BrowserExtra, ExtraProps } from '../extras';
import './extras.css';
import { formatDate, formatDays, formatDue, formatPercent, formatRevlogInterval, formatSeconds } from './format';

const CID = /^\s*cid:(\d+)\s*$/;

/** The card to show: the active row's card (the first card of an active note), else the address. */
async function targetCard({ rpc, store, route }: ExtraProps): Promise<number | null> {
  const index = store.active.value;
  const row = index === null ? undefined : store.rowAt(index);
  if (row && 'nid' in row) return row.id;
  if (row) {
    const { cardIds } = await rpc.call<NoteWithCards>('notes.get', { noteId: row.id });
    return cardIds[0] ?? null;
  }
  const match = CID.exec(route.query.q ?? '');
  return match ? Number(match[1]) : null;
}

const isAnswer = (entry: RevlogEntry): boolean => entry.ease >= 1 && entry.ease <= 4;

function Facts({ info }: { info: CardInfo }) {
  const { card, note } = info;
  const answers = info.revlog.filter(isAnswer);
  const first = answers[answers.length - 1];
  const latest = answers[0];
  const total = answers.reduce((sum, entry) => sum + entry.time, 0);
  const facts: Array<[string, string]> = [
    [t('browseExtras.added'), formatDate(note.id)],
    ...(first ? [[t('browseExtras.firstReview'), formatDate(first.id)] as [string, string]] : []),
    ...(latest ? [[t('browseExtras.latestReview'), formatDate(latest.id)] as [string, string]] : []),
    [t('browseExtras.state'), t(`browseExtras.type.${String(card.type)}`)],
    ...(card.queue < 0
      ? [[t('browseExtras.queue'), t(`browseExtras.queue.${String(card.queue)}`)] as [string, string]]
      : []),
    [t('browseExtras.due'), formatDue(card, info.today, Date.now())],
    ...(card.type === 2 || card.type === 3
      ? [[t('browseExtras.interval'), formatDays(card.ivl)] as [string, string]]
      : []),
    ...(card.factor > 0 && !info.memoryState
      ? [[t('browseExtras.ease'), formatPercent(card.factor / 1000)] as [string, string]]
      : []),
    [t('browseExtras.reviews'), String(card.reps)],
    [t('browseExtras.lapses'), String(card.lapses)],
    ...(answers.length > 0
      ? ([
          [t('browseExtras.averageTime'), formatSeconds(total / answers.length)],
          [t('browseExtras.totalTime'), formatSeconds(total)],
        ] as Array<[string, string]>)
      : []),
    ...(info.memoryState
      ? ([
          [t('browseExtras.stability'), formatDays(info.memoryState.stability)],
          [t('browseExtras.difficulty'), formatPercent((info.memoryState.difficulty - 1) / 9)],
        ] as Array<[string, string]>)
      : []),
    ...(info.retrievability !== null
      ? [[t('browseExtras.retrievability'), formatPercent(info.retrievability)] as [string, string]]
      : []),
    [t('browseExtras.notetype'), note.notetypeName],
    [t('browseExtras.deck'), info.deck.name],
    ...(info.homeDeck ? [[t('browseExtras.homeDeck'), info.homeDeck.name] as [string, string]] : []),
    [t('browseExtras.cardId'), String(card.id)],
    [t('browseExtras.noteId'), String(note.id)],
  ];
  return (
    <dl class="extras-facts" aria-label={t('browseExtras.facts')}>
      {facts.map(([term, value]) => [<dt key={`${term}-t`}>{term}</dt>, <dd key={`${term}-d`}>{value}</dd>])}
    </dl>
  );
}

function History({ revlog }: { revlog: readonly RevlogEntry[] }) {
  if (revlog.length === 0) return <p class="dialog__text">{t('browseExtras.noHistory')}</p>;
  return (
    <div class="extras-history__wrap">
      <table class="extras-history" aria-label={t('browseExtras.history')}>
        <caption>{t('browseExtras.history')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('browseExtras.colDate')}</th>
            <th scope="col">{t('browseExtras.colType')}</th>
            <th scope="col">{t('browseExtras.colRating')}</th>
            <th scope="col">{t('browseExtras.colInterval')}</th>
            <th scope="col">{t('browseExtras.colEase')}</th>
            <th scope="col">{t('browseExtras.colTime')}</th>
          </tr>
        </thead>
        <tbody>
          {revlog.map((entry) => (
            <tr key={entry.id}>
              <td>{new Date(entry.id).toLocaleString()}</td>
              <td>{t(`browseExtras.revlog.${String(entry.type)}`)}</td>
              <td>{t(`browseExtras.rating.${String(entry.ease)}`)}</td>
              <td>{formatRevlogInterval(entry.ivl)}</td>
              <td>{entry.factor > 0 ? formatPercent(entry.factor / 1000) : ''}</td>
              <td>{isAnswer(entry) ? formatSeconds(entry.time) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CardInfoDialog(props: ExtraProps) {
  const info = useSignal<CardInfo | null>(null);
  const error = useSignal<string | null>(null);
  useEffect(() => {
    let current = true;
    targetCard(props)
      .then((cardId) => (cardId === null ? null : props.rpc.call<CardInfo>('card.info', { cardId })))
      .then(
        (value) => {
          if (!current) return;
          if (value) info.value = value;
          else error.value = '—';
        },
        (cause: unknown) => {
          if (current) error.value = cause instanceof Error ? cause.message : String(cause);
        },
      );
    return () => {
      current = false;
    };
  }, []);

  return (
    <Dialog title={t('browseExtras.cardInfoTitle')} onClose={props.close}>
      <div class="extras-card-info">
        {info.value ? (
          <>
            <p class="dialog__text">{String(info.value.note.sortField)}</p>
            <Facts info={info.value} />
            <History revlog={info.value.revlog} />
          </>
        ) : error.value !== null ? (
          <p class="dialog__text" role="alert">
            {t('browseExtras.loadError', { message: error.value })}
          </p>
        ) : (
          <p class="dialog__text">{t('browseExtras.loading')}</p>
        )}
      </div>
      <div class="dialog__actions">
        <button type="button" class="button button--primary" onClick={props.close}>
          {t('browseExtras.close')}
        </button>
      </div>
    </Dialog>
  );
}

export const extra: BrowserExtra = {
  id: 'cardInfo',
  labelKey: 'browseExtras.actionCardInfo',
  needs: 'active',
  order: 10,
  Dialog: CardInfoDialog,
  opensFor: (route) => route.query.info === '1',
};
