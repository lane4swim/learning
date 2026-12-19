// Statistics store (ADR-010, SCR-009): scope (a deck or the collection), range and the latest
// stats.get result; the deck list for the scope picker. Loads are latest-wins (createAsync).
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { StatsRange } from '../../../domain/stats/panels';
import type { RecallError } from '../../../shared/errors';
import type { DeckNode } from '../../../worker/services/decks';
import type { Stats } from '../../../worker/services/stats';
import { createAsync, type AsyncStatus } from '../../state/asyncStatus';
import type { RpcClient } from '../../state/rpcClient';

export type { Stats, StatsRange };

export interface DeckOption {
  id: number;
  /** Full name, levels separated by "::". */
  name: string;
  depth: number;
}

export interface StatsStore {
  readonly deckId: ReadonlySignal<number | null>;
  readonly range: ReadonlySignal<StatsRange>;
  readonly decks: ReadonlySignal<readonly DeckOption[]>;
  readonly stats: ReadonlySignal<Stats | undefined>;
  readonly status: ReadonlySignal<AsyncStatus>;
  readonly error: ReadonlySignal<RecallError | null>;
  load(): Promise<void>;
  setScope(deckId: number | null): Promise<void>;
  setRange(range: StatsRange): Promise<void>;
}

function flatten(nodes: readonly DeckNode[], depth = 0, prefix = ''): DeckOption[] {
  return nodes.flatMap((node) => {
    const name = prefix === '' ? node.label : `${prefix}::${node.label}`;
    return [{ id: node.id, name, depth }, ...flatten(node.children, depth + 1, name)];
  });
}

export function createStatsStore(rpc: RpcClient): StatsStore {
  const deckId = signal<number | null>(null);
  const range = signal<StatsRange>('1m');
  const decks = signal<readonly DeckOption[]>([]);
  const stats = createAsync<Stats>();

  const refresh = () =>
    stats.run((abort) =>
      rpc.call<Stats>(
        'stats.get',
        deckId.value === null ? { range: range.value } : { deckId: deckId.value, range: range.value },
        { signal: abort },
      ),
    );

  return {
    deckId: computed(() => deckId.value),
    range: computed(() => range.value),
    decks: computed(() => decks.value),
    stats: stats.value,
    status: stats.status,
    error: stats.error,
    async load() {
      const [tree] = await Promise.all([rpc.call<DeckNode[]>('decks.tree').catch(() => []), refresh()]);
      decks.value = flatten(tree);
    },
    setScope(next) {
      deckId.value = next;
      return refresh();
    },
    setRange(next) {
      range.value = next;
      return refresh();
    },
  };
}
