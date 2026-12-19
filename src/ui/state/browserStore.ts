// Browser state (SCR-005; FR-096, FR-099, FR-102, FR-103; ADR-010): the search (kept in ?q= by
// replace), card or note mode, the sort, the result pages from search.run (200 rows each, loaded
// when they come into view; a total that arrives later is asked for with limit 0, D-44), the
// selection (click, Shift range, Ctrl/Cmd toggle, all matches) and bulk actions (browse.bulk).
// Rows are addressed by index; a new search, mode or sort clears the pages and the selection.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { SortColumn } from '../../domain/search/sort';
import { toRecallError } from '../../shared/errors';
import type { CardRow, NoteRow, SearchResult } from '../../worker/services/search';
import type { RpcClient } from './rpcClient';
import { routeStore } from './routeStore';

export type BrowserMode = 'cards' | 'notes';
export type BrowserRow = CardRow | NoteRow;
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface SearchProblem {
  message: string;
  /** 0-based offset of a syntax error in the query, when known. */
  position: number | null;
}

export interface Selection {
  /** True: every match except `marked`; false: only `marked`. */
  all: boolean;
  marked: ReadonlySet<number>;
}

export type BulkSelection = { ids: number[] } | { query: string };

export interface BulkOutcome {
  action: string;
  affected: number;
  mode: BrowserMode;
}

export interface BrowserStore {
  readonly query: ReadonlySignal<string>;
  readonly mode: ReadonlySignal<BrowserMode>;
  readonly sort: ReadonlySignal<{ column: SortColumn; desc: boolean }>;
  readonly status: ReadonlySignal<LoadStatus>;
  readonly problem: ReadonlySignal<SearchProblem | null>;
  /** Number of matches; null while it is still being counted. */
  readonly total: ReadonlySignal<number | null>;
  /** Rows the list can show now: the total, or the rows known before it arrives. */
  readonly rowCount: ReadonlySignal<number>;
  readonly pages: ReadonlySignal<ReadonlyMap<number, readonly BrowserRow[]>>;
  readonly selection: ReadonlySignal<Selection>;
  readonly selectedCount: ReadonlySignal<number>;
  readonly active: ReadonlySignal<number | null>;
  /** Note of the active row (the editor pane), or null. */
  readonly activeNoteId: ReadonlySignal<number | null>;
  /** Today's scheduler day and when it was read, for the Due column. */
  readonly today: ReadonlySignal<{ today: number; now: number } | null>;
  readonly busy: ReadonlySignal<boolean>;
  readonly lastOutcome: ReadonlySignal<BulkOutcome | null>;
  rowAt(index: number): BrowserRow | undefined;
  isSelected(index: number): boolean;
  /** Runs a search (the current one when omitted) and writes it to ?q=. */
  search(query?: string): Promise<void>;
  setMode(mode: BrowserMode): Promise<void>;
  /** Sorts by a column; the same column again flips the direction. */
  sortBy(column: SortColumn): Promise<void>;
  /** The rows [start, end) came into view. */
  ensureRange(start: number, end: number): void;
  activate(index: number, gesture: { shift: boolean; toggle: boolean }): void;
  toggle(index: number): void;
  selectAll(): void;
  clearSelection(): void;
  /** The selection as browse.bulk takes it: all matches as the query, else ids. */
  resolveSelection(): Promise<BulkSelection>;
  bulk(action: string, args?: unknown): Promise<number>;
  /** Reloads the loaded rows (after an edit), keeping the selection. */
  refresh(): Promise<void>;
  dispose(): void;
}

export const PAGE_SIZE = 200;
const RANGE_DELAY_MS = 60;

const EMPTY: Selection = { all: false, marked: new Set() };

export function createBrowserStore(rpc: RpcClient, options: { syncUrl?: boolean } = {}): BrowserStore {
  const syncUrl = options.syncUrl ?? true;
  const query = signal('');
  const mode = signal<BrowserMode>('cards');
  const sort = signal<{ column: SortColumn; desc: boolean }>({ column: 'created', desc: false });
  const status = signal<LoadStatus>('idle');
  const problem = signal<SearchProblem | null>(null);
  const total = signal<number | null>(null);
  const pages = signal<ReadonlyMap<number, readonly BrowserRow[]>>(new Map());
  const selection = signal<Selection>(EMPTY);
  const active = signal<number | null>(null);
  const today = signal<{ today: number; now: number } | null>(null);
  const busy = signal(false);
  const lastOutcome = signal<BulkOutcome | null>(null);
  let anchor: number | null = null;
  let token = 0;
  let range: [number, number] = [0, 0];
  let rangeTimer: ReturnType<typeof setTimeout> | undefined;
  const loading = new Map<number, Promise<void>>();
  let disposed = false;
  /** A later search, mode, sort or dispose replaced the one that started `current`. */
  const stale = (current: number): boolean => current !== token || disposed;

  const rowCount = computed(() => {
    if (total.value !== null) return total.value;
    const first = pages.value.get(0);
    return first?.length ?? 0;
  });

  const selectedCount = computed(() => {
    const s = selection.value;
    return s.all ? Math.max(0, rowCount.value - s.marked.size) : s.marked.size;
  });

  const rowAt = (index: number): BrowserRow | undefined =>
    pages.value.get(Math.floor(index / PAGE_SIZE))?.[index % PAGE_SIZE];

  const activeNoteId = computed(() => {
    const index = active.value;
    if (index === null) return null;
    const row = pages.value.get(Math.floor(index / PAGE_SIZE))?.[index % PAGE_SIZE];
    if (!row) return null;
    return 'nid' in row ? row.nid : row.id;
  });

  void rpc.call<{ today: number; now: number }>('browse.today').then(
    (value) => {
      today.value = value;
    },
    () => undefined,
  );

  function params(offset: number, limit: number) {
    return { query: query.value, mode: mode.value, sort: sort.value, offset, limit };
  }

  function loadPage(page: number, current: number): Promise<void> {
    const pending = loading.get(page);
    if (pending) return pending;
    const job = (async () => {
      try {
        const result = await rpc.call<SearchResult>('search.run', params(page * PAGE_SIZE, PAGE_SIZE));
        if (stale(current)) return;
        pages.value = new Map(pages.value).set(page, result.rows);
        if (result.total !== null && total.value === null) total.value = result.total;
      } catch (error) {
        if (current === token) status.value = 'error';
        throw error;
      }
    })();
    const forget = (): void => {
      if (loading.get(page) === job) loading.delete(page);
    };
    job.then(forget, forget);
    loading.set(page, job);
    return job;
  }

  function loadRange(): void {
    const current = token;
    const [start, end] = range;
    const count = rowCount.value;
    if (count === 0 || end <= start) return;
    const last = Math.min(end, count) - 1;
    for (let page = Math.floor(start / PAGE_SIZE); page <= Math.floor(last / PAGE_SIZE); page += 1) {
      if (!pages.value.has(page)) void loadPage(page, current).catch(() => undefined);
    }
  }

  async function run(): Promise<void> {
    token += 1;
    const current = token;
    loading.clear();
    status.value = 'loading';
    problem.value = null;
    total.value = null;
    pages.value = new Map();
    selection.value = EMPTY;
    active.value = null;
    anchor = null;
    try {
      const first = await rpc.call<SearchResult>('search.run', params(0, PAGE_SIZE));
      if (stale(current)) return;
      pages.value = new Map([[0, first.rows]]);
      status.value = 'ready';
      if (first.total !== null) {
        total.value = first.total;
      } else {
        const counted = await rpc.call<SearchResult>('search.run', params(0, 0));
        if (stale(current)) return;
        total.value = counted.total ?? first.rows.length;
      }
      loadRange();
    } catch (error) {
      if (stale(current)) return;
      const recall = toRecallError(error);
      const details = (recall.details ?? {}) as Record<string, unknown>;
      status.value = 'error';
      if (recall.code === 'VALIDATION' && details.field === 'query') {
        problem.value = {
          message: recall.message.replace(/^search\.run: /, ''),
          position: typeof details.position === 'number' ? details.position : null,
        };
        return;
      }
      throw recall;
    }
  }

  function writeUrl(): void {
    if (!syncUrl) return;
    const route = routeStore().route.value;
    if (route.name !== 'browse') return;
    if (route.query.q === query.value) return;
    routeStore().navigate({ name: 'browse', query: { q: query.value } }, { replace: true });
  }

  function indexesOf(s: Selection): number[] {
    if (!s.all) return [...s.marked].sort((a, b) => a - b);
    const out: number[] = [];
    for (let i = 0; i < rowCount.value; i += 1) if (!s.marked.has(i)) out.push(i);
    return out;
  }

  return {
    query,
    mode,
    sort,
    status,
    problem,
    total,
    rowCount,
    pages,
    selection,
    selectedCount,
    active,
    activeNoteId,
    today,
    busy,
    lastOutcome,
    rowAt,
    isSelected(index) {
      const s = selection.value;
      return s.all ? !s.marked.has(index) : s.marked.has(index);
    },
    async search(next) {
      if (next !== undefined) query.value = next;
      const pendingRun = run();
      if (next !== undefined) {
        // Only a valid query goes to the address bar.
        await pendingRun;
        if (problem.value === null) writeUrl();
        return;
      }
      await pendingRun;
    },
    async setMode(next) {
      if (next === mode.value) return;
      mode.value = next;
      await run();
    },
    async sortBy(column) {
      const current = sort.value;
      sort.value = current.column === column ? { column, desc: !current.desc } : { column, desc: false };
      await run();
    },
    ensureRange(start, end) {
      range = [start, end];
      if (rangeTimer !== undefined) clearTimeout(rangeTimer);
      rangeTimer = setTimeout(() => {
        rangeTimer = undefined;
        loadRange();
      }, RANGE_DELAY_MS);
    },
    activate(index, { shift, toggle }) {
      const s = selection.value;
      if (shift && anchor !== null) {
        const marked = new Set<number>();
        const [from, to] = anchor < index ? [anchor, index] : [index, anchor];
        for (let i = from; i <= to; i += 1) marked.add(i);
        selection.value = { all: false, marked };
      } else if (toggle) {
        const marked = new Set(s.marked);
        if (marked.has(index)) marked.delete(index);
        else marked.add(index);
        selection.value = { all: s.all, marked };
        anchor = index;
      } else {
        selection.value = { all: false, marked: new Set([index]) };
        anchor = index;
      }
      active.value = index;
    },
    toggle(index) {
      const s = selection.value;
      const marked = new Set(s.marked);
      if (marked.has(index)) marked.delete(index);
      else marked.add(index);
      selection.value = { all: s.all, marked };
      anchor = index;
      active.value = index;
    },
    selectAll() {
      selection.value = { all: true, marked: new Set() };
    },
    clearSelection() {
      selection.value = EMPTY;
    },
    async resolveSelection() {
      const s = selection.value;
      if (s.all && s.marked.size === 0) return { query: query.value };
      const indexes = indexesOf(s);
      const current = token;
      const needed = [...new Set(indexes.map((i) => Math.floor(i / PAGE_SIZE)))].filter((p) => !pages.value.has(p));
      for (const page of needed) await loadPage(page, current);
      const ids: number[] = [];
      for (const index of indexes) {
        const row = rowAt(index);
        if (row) ids.push(row.id);
      }
      return { ids };
    },
    async bulk(action, args) {
      if (busy.value) return 0;
      busy.value = true;
      try {
        const target = await this.resolveSelection();
        const { affected } = await rpc.call<{ affected: number }>('browse.bulk', {
          ...target,
          mode: mode.value,
          action,
          ...(args === undefined ? {} : { args }),
        });
        lastOutcome.value = {
          action,
          affected,
          mode: action === 'addTags' || action === 'removeTags' || action === 'delete' ? 'notes' : 'cards',
        };
        await (action === 'delete' ? run() : this.refresh());
        return affected;
      } finally {
        busy.value = false;
      }
    },
    async refresh() {
      const current = token;
      const loaded = [...pages.value.keys()];
      const fresh = new Map<number, readonly BrowserRow[]>();
      for (const page of loaded) {
        const result = await rpc.call<SearchResult>('search.run', params(page * PAGE_SIZE, PAGE_SIZE));
        if (stale(current)) return;
        fresh.set(page, result.rows);
      }
      pages.value = fresh;
    },
    dispose() {
      disposed = true;
      token += 1;
      if (rangeTimer !== undefined) clearTimeout(rangeTimer);
    },
  };
}
