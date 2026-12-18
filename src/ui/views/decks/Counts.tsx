// Count badges (§10.4): new blue, learning red, review green; zero counts are muted, as in Anki.
import { t } from '../../i18n';
import type { Counts as CountValues } from '../../../domain/scheduler/queue';

const KINDS = ['new', 'learn', 'review'] as const;

export function Counts({ counts }: { counts: CountValues }) {
  return (
    <span class="counts" role="group" aria-label={t('decks.countsLabel', { ...counts })}>
      {KINDS.map((kind) => (
        <span key={kind} class={`count count--${kind}${counts[kind] === 0 ? ' count--zero' : ''}`} aria-hidden="true">
          {counts[kind]}
        </span>
      ))}
    </span>
  );
}
