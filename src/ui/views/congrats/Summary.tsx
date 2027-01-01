// Session summary on the congratulations screen (SCR-015; FR-140, FR-143, BR-074, API-028):
// answers and time, review retention from 5 review answers, "memory strengthened" and the
// achievements this session unlocked, announced politely. Nothing with the switch off.
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { t } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import type { Disabled, MotivationSession } from '../../../worker/services/motivation';

/** Retention is shown from this many review answers on (BR-074). */
const MIN_REVIEWS = 5;

export interface SummaryProps {
  rpc: RpcClient;
  deckId: number;
  /** Start of the session, epoch ms. */
  since: number;
  onLoaded?: () => void;
}

export function Summary({ rpc, deckId, since, onLoaded }: SummaryProps) {
  const session = useSignal<MotivationSession | null>(null);
  useEffect(() => {
    let current = true;
    rpc.call<MotivationSession | Disabled>('motivation.session', { deckId, since }).then(
      (result) => {
        if (!current) return;
        session.value = result.enabled ? result : null;
        onLoaded?.();
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [rpc, deckId, since, session, onLoaded]);

  const value = session.value;
  if (!value || value.answers === 0) return null;
  const minutes = Math.round(value.timeMs / 60_000);
  return (
    <section class="congrats__summary" aria-label={t('motivation.summary.title')} aria-live="polite">
      <ul>
        <li>
          {minutes < 1
            ? t('motivation.summary.answersShort', { count: value.answers })
            : t('motivation.summary.answers', { count: value.answers, minutes })}
        </li>
        {value.reviewAnswers >= MIN_REVIEWS && (
          <li>
            {t('motivation.summary.retention', {
              percent: Math.round((100 * value.reviewCorrect) / value.reviewAnswers),
            })}
          </li>
        )}
        {value.intervalGainDays > 0 && (
          <li>{t('motivation.summary.strengthened', { days: value.intervalGainDays })}</li>
        )}
        {value.unlocked.map((u) => (
          <li key={u.id}>{t('motivation.summary.unlocked', { name: t(`motivation.achievement.${u.id}`) })}</li>
        ))}
      </ul>
    </section>
  );
}
