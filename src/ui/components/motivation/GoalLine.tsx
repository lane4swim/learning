// The daily goal line above the deck tree (SCR-001; FR-138, FR-139): three small dots for new,
// learning and review work, today's progress and the streak. Calm wording: a broken streak is a
// fresh start, never a loss (D-79). Renders nothing while the store is empty (switch off).
import { t } from '../../i18n';
import type { MotivationStore } from '../../state/motivationStore';
import { DotFill } from './DotFill';
import './motivation.css';

export function GoalLine({ store }: { store: MotivationStore }) {
  const today = store.today.value;
  const goal = store.goal.value;
  if (!today || !goal) return null;
  const done = today.done.new + today.done.learn + today.done.review;
  const total = done + today.remaining.new + today.remaining.learn + today.remaining.review;
  const { streak } = today;
  return (
    <section class="goal-line" aria-label={t('motivation.goal.label')}>
      <svg class="goal-line__dots" viewBox="0 0 44 14" width="44" height="14" aria-hidden="true" focusable="false">
        <DotFill cx={5} cy={7} r={4} share={goal.shares.new} />
        <DotFill cx={20} cy={7} r={4} share={goal.shares.learn} />
        <DotFill cx={38} cy={7} r={5} share={goal.shares.review} />
      </svg>
      <span class="goal-line__text">
        {goal.state === 'done'
          ? t('motivation.goal.done')
          : goal.state === 'nothingDue'
            ? t('motivation.goal.nothingDue')
            : t('motivation.goal.progress', { done, total })}
      </span>
      {streak.current > 0 ? (
        <span class="goal-line__streak">
          {t('motivation.streak.current', { days: streak.current })}
          {streak.paused && <> · {t('motivation.streak.paused')}</>}
          {!streak.paused && streak.restDays > 0 && (
            <> · {t('motivation.streak.restDays', { count: streak.restDays })}</>
          )}
        </span>
      ) : streak.paused ? (
        <span class="goal-line__streak">{t('motivation.streak.paused')}</span>
      ) : streak.best > 0 ? (
        <span class="goal-line__streak">{t('motivation.streak.fresh', { days: streak.best })}</span>
      ) : null}
    </section>
  );
}
