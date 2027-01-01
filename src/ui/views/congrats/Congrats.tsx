// SCR-015 congratulations (FR-079): the session is done; shows when the deck has cards again. The
// next due day comes from the deck's counts at later days: decks.overview takes the time it
// counts for, so the screen asks for day +1, then doubles the step and narrows it down by halves.
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import { motivationStore } from '../../state/motivationStore';
import type { RpcClient } from '../../state/rpcClient';
import { Summary } from './Summary';
import './congrats.css';

const DAY_MS = 86_400_000;
/** About ten years; past this the deck counts as having nothing scheduled. */
const MAX_DAYS = 4096;

interface OverviewCounts {
  counts: { new: number; learn: number; review: number };
}

type NextDue = { state: 'loading' } | { state: 'days'; days: number } | { state: 'none' } | { state: 'unknown' };

/** The first day offset (1…max) at which `hasCards` holds, or null. `hasCards` must be monotone. */
export async function firstDueDay(
  hasCards: (days: number) => Promise<boolean>,
  max = MAX_DAYS,
): Promise<number | null> {
  let low = 0; // known empty
  let high = 1;
  while (!(await hasCards(high))) {
    low = high;
    if (high >= max) return null;
    high = Math.min(high * 2, max);
  }
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (await hasCards(middle)) high = middle;
    else low = middle;
  }
  return high;
}

export interface CongratsProps {
  rpc: RpcClient;
  deckId: number;
  now?: () => number;
  /** Start of the session (FR-140); without it no summary is shown. */
  since?: number;
}

/** After the summary has evaluated the session, the goal and streak are current again. */
const refreshers = new WeakMap<RpcClient, () => void>();
function refreshGoal(rpc: RpcClient): () => void {
  let fn = refreshers.get(rpc);
  if (!fn) {
    fn = () => {
      void motivationStore().refresh(rpc);
    };
    refreshers.set(rpc, fn);
  }
  return fn;
}

export function Congrats({ rpc, deckId, now = Date.now, since }: CongratsProps) {
  const next = useSignal<NextDue>({ state: 'loading' });

  useEffect(() => {
    let current = true;
    const start = now();
    const hasCards = async (days: number): Promise<boolean> => {
      const { counts } = await rpc.call<OverviewCounts>('decks.overview', { id: deckId, now: start + days * DAY_MS });
      return counts.new + counts.learn + counts.review > 0;
    };
    firstDueDay(hasCards).then(
      (days) => {
        if (current) next.value = days === null ? { state: 'none' } : { state: 'days', days };
      },
      () => {
        if (current) next.value = { state: 'unknown' };
      },
    );
    return () => {
      current = false;
    };
  }, [rpc, deckId, now, next]);

  const value = next.value;
  return (
    <div class="congrats" data-testid="congrats">
      <h3 class="congrats__title">{t('study.congratsTitle')}</h3>
      <p>{t('study.congratsText')}</p>
      {since !== undefined && <Summary rpc={rpc} deckId={deckId} since={since} onLoaded={refreshGoal(rpc)} />}
      <p role="status" class="congrats__next">
        {value.state === 'days'
          ? t('study.nextDue', { days: value.days })
          : value.state === 'none'
            ? t('study.nothingScheduled')
            : value.state === 'loading'
              ? t('common.loading')
              : ''}
      </p>
      <div class="congrats__actions">
        <Link class="button button--primary" to={{ name: 'deck', params: { id: String(deckId) } }}>
          {t('study.toOverview')}
        </Link>
        <Link class="button" to={{ name: 'decks' }}>
          {t('study.toDecks')}
        </Link>
      </div>
    </div>
  );
}
