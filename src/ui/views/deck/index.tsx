// SCR-003 deck overview (FR-032, FR-033): counts, the sanitised description, Study now and the
// link to the deck's options.
import { useContext, useEffect, useMemo } from 'preact/hooks';
import { RecallError } from '../../../shared/errors';
import { RpcContext } from '../../app/RpcContext';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { ViewProps } from '../../routes';
import type { RpcClient } from '../../state/rpcClient';
import { createAsync } from '../../state/asyncStatus';
import type { DeckOverview } from '../../../worker/services/decks';
import { sanitizeDescription } from './sanitize';
import '../decks/decks.css';

function Description({ html }: { html: string }) {
  const clean = useMemo(() => sanitizeDescription(html), [html]);
  if (clean.trim() === '') return null;
  // Sanitised with the text-formatting profile above; the only innerHTML outside the card view (FR-032).
  return <div class="deck-overview__desc" data-testid="deck-description" dangerouslySetInnerHTML={{ __html: clean }} />;
}

function Overview({ deck }: { deck: DeckOverview }) {
  const levels = deck.name.split('::');
  const label = levels.pop() ?? deck.name;
  const due = deck.counts.new + deck.counts.learn + deck.counts.review;
  return (
    <>
      <div class="view__header">
        <div>
          {levels.length > 0 && <p class="deck-overview__path">{levels.join(' › ')}</p>}
          <h2 id="view-title">{label}</h2>
        </div>
        {deck.presetId !== null && (
          <Link class="button" to={{ name: 'options', params: { presetId: String(deck.presetId) } }}>
            {t('decks.deckOptions')}
          </Link>
        )}
      </div>
      {deck.cards === 0 ? (
        <div class="deck-overview__empty">
          <p>{t('decks.empty')}</p>
          <Link class="button button--primary" to={{ name: 'add' }}>
            {t('decks.addNotes')}
          </Link>
        </div>
      ) : (
        <>
          <dl class="deck-overview__counts">
            <div>
              <dt>{t('decks.countNew')}</dt>
              <dd class="count count--new">{deck.counts.new}</dd>
            </div>
            <div>
              <dt>{t('decks.countLearn')}</dt>
              <dd class="count count--learn">{deck.counts.learn}</dd>
            </div>
            <div>
              <dt>{t('decks.countReview')}</dt>
              <dd class="count count--review">{deck.counts.review}</dd>
            </div>
          </dl>
          {due > 0 ? (
            <Link class="button button--primary button--large" to={{ name: 'study', params: { id: String(deck.id) } }}>
              {t('decks.studyNow')}
            </Link>
          ) : (
            <p>{t('decks.nothingDue')}</p>
          )}
          <Description html={deck.desc} />
        </>
      )}
    </>
  );
}

/** Without an RPC client (frame component tests) only the heading renders. */
export default function DeckView({ route }: ViewProps) {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view deck-overview" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.deck')}</h2>
      </section>
    );
  }
  return <DeckOverviewView rpc={rpc} id={Number(route.params.id)} />;
}

function DeckOverviewView({ rpc, id }: { rpc: RpcClient; id: number }) {
  const state = useMemo(() => createAsync<DeckOverview>(), []);

  useEffect(() => {
    void state.run((signal) => rpc.call<DeckOverview>('decks.overview', { id }, { signal }));
  }, [rpc, state, id]);

  const deck = state.value.value;
  const error = state.error.value;
  const status = state.status.value;
  const notFound = error instanceof RecallError && (error.code === 'NOT_FOUND' || error.code === 'VALIDATION');

  return (
    <section class="view deck-overview" aria-labelledby="view-title">
      {status === 'error' ? (
        <div role="alert">
          <h2 id="view-title">{t('views.deck')}</h2>
          <p>{t(notFound ? 'decks.notFound' : 'decks.overviewLoadError')}</p>
          <Link to={{ name: 'decks' }}>{t('decks.backToDecks')}</Link>
        </div>
      ) : deck && deck.id === id ? (
        <Overview deck={deck} />
      ) : (
        <>
          <h2 id="view-title" class="visually-hidden">
            {t('views.deck')}
          </h2>
          <p role="status">{t('common.loading')}</p>
        </>
      )}
    </section>
  );
}
