// One dot of the interval motif filled from the bottom by a share (FR-138): a faint full dot and
// the same dot clipped to the share. Decorative; the text lives in the goal line. No animation.
import { useId } from 'preact/hooks';

export interface DotFillProps {
  cx: number;
  cy: number;
  r: number;
  /** 0…1 */
  share: number;
  class?: string;
}

const round = (n: number): number => Math.round(n * 1000) / 1000;

export function DotFill({ cx, cy, r, share, class: className }: DotFillProps) {
  const id = `dot-${useId().replace(/[^\w-]/g, '')}`;
  const level = Math.min(1, Math.max(0, share));
  const height = 2 * r * level;
  return (
    <g class={className} data-share={String(round(level))}>
      <clipPath id={id}>
        <rect x={cx - r} y={cy + r - height} width={2 * r} height={height} />
      </clipPath>
      <circle class="dot-fill__base" cx={cx} cy={cy} r={r} />
      <circle class="dot-fill__level" cx={cx} cy={cy} r={r} clip-path={`url(#${id})`} />
    </g>
  );
}
