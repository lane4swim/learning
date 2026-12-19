// Statistics charts (SCR-009, NFR-PERF-005): own SVG components, loaded with import() by the
// statistics screen so they form their own chunk. Each chart is an image with a label; the data
// table next to it (rendered by the screen) is the full text alternative.
import './charts.css';

export interface Bar {
  label: string;
  /** Stacked segments, bottom first; one value for a plain bar. */
  values: readonly number[];
}

export interface BarChartProps {
  bars: readonly Bar[];
  label: string;
  /** CSS class per segment index (colour from charts.css). */
  segmentClass?: (index: number) => string;
  /** Show a tick label every n bars (default: about 6 ticks). */
  tickEvery?: number;
}

const WIDTH = 600;
const HEIGHT = 180;
const AXIS = 22;
const LEFT = 36;

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 5, 10]) if (value <= step * power) return step * power;
  return 10 * power;
}

export function BarChart({ bars, label, segmentClass = () => 'chart__bar', tickEvery }: BarChartProps) {
  const totals = bars.map((bar) => bar.values.reduce((a, b) => a + b, 0));
  const max = niceMax(Math.max(0, ...totals));
  const plotWidth = WIDTH - LEFT;
  const plotHeight = HEIGHT - AXIS;
  const slot = bars.length > 0 ? plotWidth / bars.length : plotWidth;
  const gap = slot > 6 ? Math.min(2, slot * 0.2) : 0;
  const every = tickEvery ?? Math.max(1, Math.ceil(bars.length / 6));
  return (
    <svg class="chart" viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`} role="img" aria-label={label}>
      <line class="chart__axis" x1={LEFT} x2={WIDTH} y1={plotHeight} y2={plotHeight} />
      <text class="chart__tick" x={LEFT - 4} y={10} text-anchor="end">
        {max}
      </text>
      <text class="chart__tick" x={LEFT - 4} y={plotHeight} text-anchor="end">
        0
      </text>
      {bars.map((bar, i) => {
        let y = plotHeight;
        const x = LEFT + i * slot + gap / 2;
        return (
          <g key={i}>
            {bar.values.map((value, segment) => {
              const h = (value / max) * plotHeight;
              y -= h;
              return value > 0 ? (
                <rect
                  key={segment}
                  class={segmentClass(segment)}
                  x={x}
                  y={y}
                  width={Math.max(0.5, slot - gap)}
                  height={h}
                />
              ) : null;
            })}
            {i % every === 0 && (
              <text class="chart__tick" x={x + (slot - gap) / 2} y={HEIGHT - 6} text-anchor="middle">
                {bar.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export interface HeatmapProps {
  /** Counts per day, oldest first; the last value is today. */
  counts: readonly number[];
  label: string;
}

const CELL = 11;

/** A calendar heatmap: columns are weeks, rows are days; five shades from zero to the maximum. */
export function Heatmap({ counts, label }: HeatmapProps) {
  const max = Math.max(0, ...counts);
  const weeks = Math.ceil(counts.length / 7);
  const level = (n: number) => (n === 0 || max === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  return (
    <svg
      class="chart chart--heatmap"
      viewBox={`0 0 ${String(weeks * CELL)} ${String(7 * CELL)}`}
      role="img"
      aria-label={label}
    >
      {counts.map((n, i) => (
        <rect
          key={i}
          class={`chart__heat chart__heat--${String(level(n))}`}
          x={Math.floor(i / 7) * CELL}
          y={(i % 7) * CELL}
          width={CELL - 2}
          height={CELL - 2}
          rx={2}
        />
      ))}
    </svg>
  );
}
