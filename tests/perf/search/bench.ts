// Bench page (TC-188, TC-054): open /learning/tests/perf/search/bench.html on the dev server
// (`npm run dev -- --host`), also on an iPhone. Not part of any build. Playwright drives it
// through `window.recallBench`; a person presses Run.
import type { IDBPDatabase } from 'idb';
import type { CollectionConfig } from '../../../src/domain/model/types';
import { dayNumber } from '../../../src/domain/scheduler/day';
import { NOW_MS } from '../../../tools/gen-collections/collection';
import { runSearch, setSearchEnv, type SearchMode } from '../../../src/worker/services/search';
import { openBench } from './load';
import { FULL_SCAN_QUERY, INDEX_QUERIES, TEXT_QUERIES } from './queries';
import { spikeDeck, spikeIsDue, spikeIsDueKeys, spikeText, spikeTextParallel } from './spike';

import type { Timing } from './queries';

declare global {
  interface Window {
    recallBench: {
      load(): Promise<void>;
      spike(runs?: number): Promise<Timing[]>;
      search(runs?: number): Promise<Timing[]>;
    };
  }
}

const out = document.getElementById('out');
const log = (line: string): void => {
  if (out) out.textContent += `${line}\n`;
};

function percentile(sorted: readonly number[], p: number): number {
  const at = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, at)] ?? 0;
}

export async function measure(name: string, runs: number, task: () => Promise<number>): Promise<Timing> {
  const times: number[] = [];
  let result = 0;
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    result = await task();
    times.push(Math.round(performance.now() - start));
  }
  const sorted = [...times].sort((a, b) => a - b);
  const timing = { name, runs: times, p50: percentile(sorted, 50), p95: percentile(sorted, 95), result };
  log(`${name}: p50 ${String(timing.p50)} ms, p95 ${String(timing.p95)} ms (${String(result)})`);
  return timing;
}

/** The DS-06 day number at the generator's clock (review cards are due around it). */
export async function benchToday(handle: IDBPDatabase): Promise<number> {
  const config = (await handle.get('meta', 'config')) as { value: CollectionConfig };
  return dayNumber(config.value, NOW_MS, -60);
}

let db: IDBPDatabase | undefined;
async function database(): Promise<IDBPDatabase> {
  db ??= await openBench(undefined, undefined, log);
  return db;
}

async function spike(runs = 10): Promise<Timing[]> {
  const handle = await database();
  const today = await benchToday(handle);
  return [
    await measure('index: deck:Languages (with subdecks)', runs, () => spikeDeck(handle, 'Languages')),
    await measure('index: is:due (review)', runs, () => spikeIsDue(handle, today)),
    await measure('text: common term, first page', runs, () => spikeText(handle, 'ba', true)),
    await measure('index: is:due (review), keys first', runs, () => spikeIsDueKeys(handle, today)),
    await measure('text: rare term, full scan', runs, () => spikeText(handle, 'zzqx', false)),
    await measure('text: rare term, 4 parallel ranges', runs, () => spikeTextParallel(handle, 'zzqx', 4)),
  ];
}

const noChecks = { throwIfCancelled: () => undefined };

async function firstPage(handle: IDBPDatabase, query: string, mode: SearchMode = 'cards'): Promise<number> {
  const result = await runSearch(
    handle,
    { query, mode, sort: { column: 'created', desc: false }, offset: 0, limit: 200 },
    noChecks,
  );
  return result.rows.length;
}

async function total(handle: IDBPDatabase, query: string): Promise<number> {
  await firstPage(handle, query);
  const result = await runSearch(
    handle,
    { query, mode: 'cards', sort: { column: 'created', desc: false }, offset: 0, limit: 0 },
    noChecks,
  );
  return result.total ?? -1;
}

async function search(runs = 10): Promise<Timing[]> {
  const handle = await database();
  setSearchEnv({ now: () => NOW_MS, timezoneOffset: () => -60 });
  const timings: Timing[] = [];
  for (const query of INDEX_QUERIES)
    timings.push(await measure(`index: ${query}`, runs, () => firstPage(handle, query)));
  for (const query of TEXT_QUERIES) timings.push(await measure(`text: ${query}`, runs, () => firstPage(handle, query)));
  timings.push(
    await measure(`full scan: ${FULL_SCAN_QUERY}`, Math.min(runs, 5), () => firstPage(handle, FULL_SCAN_QUERY)),
  );
  timings.push(await measure('notes mode: tag:verb', runs, () => firstPage(handle, 'tag:verb', 'notes')));
  timings.push(
    await measure('sorted by due: deck:Science', Math.min(runs, 5), () =>
      runSearch(
        handle,
        { query: 'deck:Science', mode: 'cards', sort: { column: 'due', desc: false }, offset: 0, limit: 200 },
        noChecks,
      ).then((r) => r.total ?? -1),
    ),
  );
  timings.push(await measure('first page + total: ba', Math.min(runs, 5), () => total(handle, 'ba')));
  return timings;
}

window.recallBench = {
  load: async () => {
    await database();
  },
  spike,
  search,
};

document.getElementById('run')?.addEventListener('click', () => {
  void search().then(() => spike());
});
