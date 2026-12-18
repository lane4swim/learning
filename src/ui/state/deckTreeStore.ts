// Deck tree store (ADR-010, SCR-001): the deck tree with counts from decks.tree, and the deck
// commands. Values are replaced, never mutated; loads are latest-wins (createAsync).
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { Deck } from '../../domain/model/types';
import type { DeckNode, DeletionCount } from '../../worker/services/decks';
import { createAsync, type AsyncStatus } from './asyncStatus';
import type { RecallError } from '../../shared/errors';
import type { RpcClient } from './rpcClient';

export type { DeckNode, DeletionCount };

export interface DeckTreeStore {
  readonly status: ReadonlySignal<AsyncStatus>;
  readonly error: ReadonlySignal<RecallError | null>;
  /** The tree, or undefined before the first load. */
  readonly nodes: ReadonlySignal<readonly DeckNode[] | undefined>;
  /** True once loaded and the collection holds no cards (§10.6 welcome card). */
  readonly empty: ReadonlySignal<boolean>;
  load(): Promise<void>;
  /** Flips a deck's collapse state at once and stores it (FR-028); reverts if storing fails. */
  toggleCollapsed(id: number): Promise<void>;
  create(name: string): Promise<Deck>;
  rename(id: number, name: string): Promise<Deck>;
  deletionInfo(id: number): Promise<DeletionCount>;
  remove(id: number): Promise<DeletionCount>;
}

function mapNodes(nodes: readonly DeckNode[], id: number, change: (node: DeckNode) => DeckNode): DeckNode[] {
  return nodes.map((node) =>
    node.id === id ? change(node) : { ...node, children: mapNodes(node.children, id, change) },
  );
}

function findNode(nodes: readonly DeckNode[], id: number): DeckNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNode(node.children, id);
    if (found) return found;
  }
  return undefined;
}

export function createDeckTreeStore(rpc: RpcClient): DeckTreeStore {
  const tree = createAsync<readonly DeckNode[]>();
  // Optimistic collapse changes, applied over the loaded tree until the next load.
  const overrides = signal<ReadonlyMap<number, boolean>>(new Map());

  const nodes = computed(() => {
    const loaded = tree.value.value;
    if (!loaded) return undefined;
    let result: readonly DeckNode[] = loaded;
    for (const [id, collapsed] of overrides.value) {
      result = mapNodes(result, id, (node) => ({ ...node, collapsed }));
    }
    return result;
  });

  const setOverride = (id: number, collapsed: boolean): void => {
    overrides.value = new Map([...overrides.value, [id, collapsed]]);
  };

  const load = async (): Promise<void> => {
    await tree.run((signal) => rpc.call<DeckNode[]>('decks.tree', undefined, { signal }));
    if (tree.status.value === 'idle') overrides.value = new Map();
  };

  const afterChange = async <T>(result: Promise<T>): Promise<T> => {
    const value = await result;
    await load();
    return value;
  };

  return {
    status: tree.status,
    error: tree.error,
    nodes,
    empty: computed(() => {
      const loaded = tree.value.value;
      return loaded !== undefined && loaded.every((node) => node.cards === 0);
    }),
    load,
    async toggleCollapsed(id) {
      const current = nodes.value && findNode(nodes.value, id);
      if (!current) return;
      const collapsed = !current.collapsed;
      setOverride(id, collapsed);
      try {
        await rpc.call('decks.setCollapsed', { id, collapsed });
      } catch (error) {
        setOverride(id, !collapsed);
        throw error;
      }
    },
    create: (name) => afterChange(rpc.call<Deck>('decks.create', { name })),
    rename: (id, name) => afterChange(rpc.call<Deck>('decks.rename', { id, name })),
    deletionInfo: (id) => rpc.call<DeletionCount>('decks.deleteInfo', { id }),
    remove: (id) => afterChange(rpc.call<DeletionCount>('decks.delete', { id })),
  };
}
