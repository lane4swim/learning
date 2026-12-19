// SCR-009 statistics (FR-105…FR-108, FR-110): scope picker (collection or a deck subtree), range
// switch, and the panels Today, Forecast, Reviews, Calendar, Card counts, Intervals and Ease and
// difficulty. Every chart sits in a figure with a data table as its text alternative; the charts
// themselves come from a lazily loaded chunk (NFR-PERF-005).
import { signal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useRpc } from '../../app/RpcContext';
import { i18n, t } from '../../i18n';
import type { Bar } from './charts/charts';
import { createStatsStore, type Stats, type StatsRange, type StatsStore } from './statsStore';
import './stats.css';

type ChartsModule = typeof import('./charts/charts');
const charts = signal<ChartsModule | null>(null);
let chartsLoading: Promise<void> | null = null;

/** Loads the chart chunk once; panels show their tables until it is there. */
export function loadCharts(): Promise<void> {
  chartsLoading ??= import('./charts/charts').then((module) => {
    charts.value = module;
  });
  return chartsLoading;
}

const RANGES: readonly StatsRange[] = ['1m', '3m', '1y'];
const TYPES = ['learn', 'review', 'relearn', 'filtered', 'manual'] as const;
const STATES = ['new', 'learning', 'relearning', 'young', 'mature', 'suspended', 'buried'] as const;
const DAY_MS = 86_400_000;

const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));
const minutes = (ms: number) => Math.round(ms / 60_000);

/** The calendar date of a day `offset` days from today, in the UI language. */
function dateLabel(offset: number, nowMs: number): string {
  return new Intl.DateTimeFormat(i18n().locale.value, { day: 'numeric', month: 'short' }).format(
    new Date(nowMs + offset * DAY_MS),
  );
}

function bucketLabel(from: number, to: number | null, unit: string): string {
  if (to === null) return t('stats.bucket.open', { from, unit });
  if (from === to) return t('stats.bucket.single', { from, unit });
  return t('stats.bucket.range', { from, to, unit });
}

function Panel({ id, title, children }: { id: string; title: string; children: ComponentChildren }) {
  return (
    <section class="stats__panel" aria-labelledby={`stats-${id}`}>
      <h3 id={`stats-${id}`}>{title}</h3>
      {children}
    </section>
  );
}

interface FigureProps {
  caption: string;
  columns: readonly string[];
  rows: ReadonlyArray<readonly (string | number)[]>;
  chart: (module: ChartsModule) => ComponentChildren;
  /** Show the table instead of hiding it (short tables). */
  showTable?: boolean;
}

function Figure({ caption, columns, rows, chart, showTable = false }: FigureProps) {
  const module = charts.value;
  return (
    <figure class="stats__figure">
      {module && <div aria-hidden={showTable ? 'true' : undefined}>{chart(module)}</div>}
      <table class={showTable ? 'stats__table' : 'visually-hidden'}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) =>
                j === 0 ? (
                  <th key={j} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={j}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function TodayPanel({ stats }: { stats: Stats }) {
  const today = stats.today;
  return (
    <Panel id="today" title={t('stats.today')}>
      {today.studied === 0 ? (
        <p>{t('stats.today.none')}</p>
      ) : (
        <ul class="stats__facts">
          <li>{t('stats.today.studied', { count: today.studied, minutes: minutes(today.timeMs) })}</li>
          <li>{t('stats.today.again', { count: today.again, percent: percent(today.again, today.studied) })}</li>
          <li>{t('stats.today.introduced', { count: today.introduced })}</li>
          <li>
            {t('stats.today.mature', {
              correct: today.matureCorrect,
              total: today.matureTotal,
              percent: percent(today.matureCorrect, today.matureTotal),
            })}
          </li>
          <li>
            {t('stats.today.young', {
              correct: today.youngCorrect,
              total: today.youngTotal,
              percent: percent(today.youngCorrect, today.youngTotal),
            })}
          </li>
        </ul>
      )}
    </Panel>
  );
}

function ForecastPanel({ stats, nowMs }: { stats: Stats; nowMs: number }) {
  const total = stats.forecast.reduce((a, b) => a + b, 0);
  const label = t('stats.forecast.summary', {
    tomorrow: stats.forecast[1] ?? 0,
    total,
    overdue: stats.overdue,
  });
  const bars: Bar[] = stats.forecast.map((n, i) => ({ label: dateLabel(i, nowMs), values: [n] }));
  return (
    <Panel id="forecast" title={t('stats.forecast')}>
      <p>{label}</p>
      <Figure
        caption={t('stats.forecast.caption')}
        columns={[t('stats.column.day'), t('stats.column.cards')]}
        rows={stats.forecast.map((n, i) => [dateLabel(i, nowMs), n])}
        chart={(m) => <m.BarChart bars={bars} label={label} />}
      />
    </Panel>
  );
}

function ReviewsPanel({ stats, nowMs }: { stats: Stats; nowMs: number }) {
  const studied = stats.reviews.filter((r) => r.count > 0);
  const total = studied.reduce((n, r) => n + r.count, 0);
  const label = t('stats.reviews.summary', {
    days: studied.length,
    of: stats.reviews.length,
    total,
    average: stats.reviews.length === 0 ? 0 : Math.round(total / stats.reviews.length),
  });
  const bars: Bar[] = stats.reviews.map((r) => ({ label: dateLabel(r.offset, nowMs), values: r.byType }));
  return (
    <Panel id="reviews" title={t('stats.reviews')}>
      <p>{label}</p>
      <ul class="stats__legend">
        {TYPES.map((type, i) => (
          <li key={type}>
            <span class={`stats__swatch stats__swatch--${String(i)}`} aria-hidden="true" />
            {t(`stats.type.${type}`)}
          </li>
        ))}
      </ul>
      <Figure
        caption={t('stats.reviews.caption')}
        columns={[t('stats.column.day'), ...TYPES.map((type) => t(`stats.type.${type}`)), t('stats.column.minutes')]}
        rows={studied.map((r) => [dateLabel(r.offset, nowMs), ...r.byType, minutes(r.timeMs)])}
        chart={(m) => <m.BarChart bars={bars} label={label} segmentClass={(i) => `chart__seg--${String(i)}`} />}
      />
    </Panel>
  );
}

function CalendarPanel({ stats, nowMs }: { stats: Stats; nowMs: number }) {
  const days = stats.heatmap.length;
  const active = stats.heatmap.map((count, i) => ({ count, offset: i - days + 1 })).filter((d) => d.count > 0);
  const label = t('stats.calendar.summary', {
    days: active.length,
    of: days,
    max: Math.max(0, ...stats.heatmap),
  });
  return (
    <Panel id="calendar" title={t('stats.calendar')}>
      <p>{label}</p>
      <Figure
        caption={t('stats.calendar.caption')}
        columns={[t('stats.column.day'), t('stats.column.answers')]}
        rows={active.map((d) => [dateLabel(d.offset, nowMs), d.count])}
        chart={(m) => <m.Heatmap counts={stats.heatmap} label={label} />}
      />
    </Panel>
  );
}

function CountsPanel({ stats }: { stats: Stats }) {
  const total = STATES.reduce((n, s) => n + stats.counts[s], 0);
  const label = t('stats.counts.summary', { total });
  return (
    <Panel id="counts" title={t('stats.counts')}>
      <p>{label}</p>
      <Figure
        caption={t('stats.counts.caption')}
        columns={[t('stats.column.state'), t('stats.column.cards'), t('stats.column.percent')]}
        rows={STATES.map((s) => [
          t(`stats.state.${s}`),
          stats.counts[s],
          `${String(percent(stats.counts[s], total))} %`,
        ])}
        chart={(m) => (
          <m.BarChart
            bars={STATES.map((s) => ({ label: t(`stats.state.${s}`), values: [stats.counts[s]] }))}
            label={label}
            tickEvery={1}
          />
        )}
        showTable
      />
    </Panel>
  );
}

function BucketFigure({
  buckets,
  unit,
  caption,
  label,
}: {
  buckets: Stats['intervals'];
  unit: string;
  caption: string;
  label: string;
}) {
  const labels = buckets.map((b) => bucketLabel(b.from, b.to, unit));
  return (
    <Figure
      caption={caption}
      columns={[t('stats.column.range'), t('stats.column.cards')]}
      rows={buckets.map((b, i) => [labels[i] ?? '', b.count])}
      chart={(m) => (
        <m.BarChart
          bars={buckets.map((b, i) => ({ label: labels[i] ?? '', values: [b.count] }))}
          label={label}
          tickEvery={2}
        />
      )}
    />
  );
}

function IntervalsPanel({ stats }: { stats: Stats }) {
  const total = stats.intervals.reduce((n, b) => n + b.count, 0);
  const label = t('stats.intervals.summary', { total });
  return (
    <Panel id="intervals" title={t('stats.intervals')}>
      <p>{label}</p>
      <BucketFigure
        buckets={stats.intervals}
        unit={t('stats.unit.days')}
        caption={t('stats.intervals.caption')}
        label={label}
      />
    </Panel>
  );
}

function EasePanel({ stats }: { stats: Stats }) {
  const ease = stats.ease.reduce((n, b) => n + b.count, 0);
  const difficulty = stats.difficulty.reduce((n, b) => n + b.count, 0);
  return (
    <Panel id="ease" title={t('stats.ease')}>
      {ease === 0 && difficulty === 0 && <p>{t('stats.ease.none')}</p>}
      {ease > 0 && (
        <>
          <p>{t('stats.ease.summary', { total: ease })}</p>
          <BucketFigure
            buckets={stats.ease}
            unit="%"
            caption={t('stats.ease.caption')}
            label={t('stats.ease.summary', { total: ease })}
          />
        </>
      )}
      {difficulty > 0 && (
        <>
          <p>{t('stats.difficulty.summary', { total: difficulty })}</p>
          <BucketFigure
            buckets={stats.difficulty}
            unit="%"
            caption={t('stats.difficulty.caption')}
            label={t('stats.difficulty.summary', { total: difficulty })}
          />
        </>
      )}
    </Panel>
  );
}

function Controls({ store }: { store: StatsStore }) {
  const deckId = store.deckId.value;
  return (
    <div class="stats__controls">
      <label class="stats__scope">
        <span>{t('stats.scope')}</span>
        <select
          value={deckId === null ? '' : String(deckId)}
          onChange={(event) => {
            const value = event.currentTarget.value;
            void store.setScope(value === '' ? null : Number(value));
          }}
        >
          <option value="">{t('stats.scope.collection')}</option>
          {store.decks.value.map((deck) => (
            <option key={deck.id} value={String(deck.id)}>
              {`${'\u00a0\u00a0'.repeat(deck.depth)}${deck.name.split('::').at(-1) ?? deck.name}`}
            </option>
          ))}
        </select>
      </label>
      <fieldset class="stats__range">
        <legend>{t('stats.range')}</legend>
        {RANGES.map((range) => (
          <label key={range}>
            <input
              type="radio"
              name="stats-range"
              value={range}
              checked={store.range.value === range}
              onChange={() => {
                void store.setRange(range);
              }}
            />
            <span>{t(`stats.range.${range}`)}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

export function StatsScreen({ now = () => Date.now() }: { now?: () => number }) {
  const rpc = useRpc();
  const store = useMemo(() => createStatsStore(rpc), [rpc]);
  useEffect(() => {
    void store.load();
    void loadCharts();
  }, [store]);
  const stats = store.stats.value;
  const nowMs = now();
  return (
    <section class="view stats" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.stats')}</h2>
      <Controls store={store} />
      <p class="stats__status" role="status">
        {store.status.value === 'loading' ? t('stats.loading') : ''}
      </p>
      {store.status.value === 'error' && (
        <p class="stats__error" role="alert">
          {t('stats.error')}
        </p>
      )}
      {stats && (
        <div class="stats__panels">
          <TodayPanel stats={stats} />
          <ForecastPanel stats={stats} nowMs={nowMs} />
          <ReviewsPanel stats={stats} nowMs={nowMs} />
          <CalendarPanel stats={stats} nowMs={nowMs} />
          <CountsPanel stats={stats} />
          <IntervalsPanel stats={stats} />
          <EasePanel stats={stats} />
        </div>
      )}
    </section>
  );
}
