// Brand header of the app frame (D-78): the app mark of option B "Interval" (D-75), the wordmark
// and, from 640 px, the interval motif: three points spaced further apart each time, as reviews
// are. The heading's accessible name stays the app name; both graphics are decorative. With the
// motivation features on (FR-138), the motif's dots fill with today's new, learning and review
// work; the goal line on the deck list carries the same figures as text.
import { useId } from 'preact/hooks';
import { t } from '../../i18n';
import { motivationStore, type MotivationStore } from '../../state/motivationStore';
import { DotFill } from '../motivation/DotFill';
import '../motivation/motivation.css';
import './brand.css';

/** The app icon in miniature; its tile keeps the brand teal in both themes, like the icon. */
function BrandMark() {
  const id = `brand-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <svg class="brand__mark" viewBox="0 0 512 512" width="32" height="32" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop class="brand__tile-top" offset="0" stop-color="#0f6b63" />
          <stop offset="1" stop-color="#0a4f49" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#${id})`} />
      <path
        d="M132 366 C 220 300, 300 240, 382 160"
        fill="none"
        stroke="#ffffff"
        stroke-opacity="0.4"
        stroke-width="14"
        stroke-linecap="round"
      />
      <circle cx="132" cy="366" r="30" fill="#ffffff" />
      <circle cx="214" cy="306" r="34" fill="#ffffff" />
      <circle cx="382" cy="160" r="46" fill="#9be3d4" />
    </svg>
  );
}

/** The interval motif: a faint rising line and three dots, the gaps growing 1 : 2. */
function IntervalMotif({ motivation }: { motivation: MotivationStore }) {
  const goal = motivation.goal.value;
  const cls = goal ? `brand__motif brand__motif--goal brand__motif--${goal.state}` : 'brand__motif';
  return (
    <svg class={cls} viewBox="0 0 96 24" width="96" height="24" aria-hidden="true" focusable="false">
      <path
        class="brand__motif-line"
        d="M6 19 C 34 16, 62 11, 88 5"
        fill="none"
        stroke-width="1.5"
        stroke-linecap="round"
      />
      {goal ? (
        <>
          <DotFill cx={6} cy={19} r={2.5} share={goal.shares.new} />
          <DotFill cx={32} cy={16} r={3} share={goal.shares.learn} />
          <DotFill cx={86} cy={6} r={4} share={goal.shares.review} />
        </>
      ) : (
        <>
          <circle class="brand__motif-dot brand__motif-dot--1" cx="6" cy="19" r="2.5" />
          <circle class="brand__motif-dot brand__motif-dot--2" cx="32" cy="16" r="3" />
          <circle class="brand__motif-dot" cx="86" cy="6" r="4" />
        </>
      )}
    </svg>
  );
}

export function BrandHeader({ motivation = motivationStore() }: { motivation?: MotivationStore }) {
  return (
    <header class="frame__header brand">
      <h1 class="brand__title">
        <BrandMark />
        <span class="brand__name">{t('common.appName')}</span>
      </h1>
      <IntervalMotif motivation={motivation} />
    </header>
  );
}
