// Browser sidebar (FR-104): decks, note types, tags, flags and card states; each item runs its
// search. Names are quoted and their wildcards escaped (FR-097).
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { t } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import type { DeckNode } from '../../../worker/services/decks';
import type { NotetypeSummary } from '../../../worker/services/notetypes';

export const quoted = (key: string, name: string): string => `${key}:"${name.replace(/[\\"*_]/g, '\\$&')}"`;

const STATES = ['new', 'learn', 'review', 'due', 'suspended', 'buried'] as const;
const FLAGS = [1, 2, 3, 4, 5, 6, 7] as const;
const TAG_LIMIT = 200;

interface Lists {
  decks: Array<{ name: string; label: string; depth: number }>;
  notetypes: string[];
  tags: string[];
}

function flatten(nodes: readonly DeckNode[], depth = 0): Lists['decks'] {
  return nodes.flatMap((node) => [{ name: node.name, label: node.label, depth }, ...flatten(node.children, depth + 1)]);
}

export function Sidebar({ rpc, onSearch, id }: { rpc: RpcClient; onSearch: (query: string) => void; id: string }) {
  const lists = useSignal<Lists | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([
      rpc.call<DeckNode[]>('decks.tree'),
      rpc.call<NotetypeSummary[]>('notetypes.list', {}),
      rpc.call<string[]>('notes.tags', { limit: TAG_LIMIT }),
    ]).then(
      ([decks, notetypes, tags]) => {
        if (live) lists.value = { decks: flatten(decks), notetypes: notetypes.map((nt) => nt.name), tags };
      },
      () => {
        if (live) lists.value = { decks: [], notetypes: [], tags: [] };
      },
    );
    return () => {
      live = false;
    };
  }, [rpc]);

  const item = (label: string, query: string, depth = 0) => (
    <li key={query}>
      <button
        type="button"
        class="browse-sidebar__item"
        style={depth > 0 ? { paddingInlineStart: `calc(var(--space-2) + ${String(depth)}rem)` } : undefined}
        onClick={() => {
          onSearch(query);
        }}
      >
        {label}
      </button>
    </li>
  );

  const data = lists.value;
  return (
    <nav id={id} class="browse-sidebar" aria-label={t('browse.filters')}>
      <ul class="browse-sidebar__list">{item(t('browse.wholeCollection'), '')}</ul>
      <h3 class="browse-sidebar__title">{t('browse.decks')}</h3>
      <ul class="browse-sidebar__list">{data?.decks.map((d) => item(d.label, quoted('deck', d.name), d.depth))}</ul>
      <h3 class="browse-sidebar__title">{t('browse.notetypes')}</h3>
      <ul class="browse-sidebar__list">{data?.notetypes.map((name) => item(name, quoted('note', name)))}</ul>
      <h3 class="browse-sidebar__title">{t('browse.cardStates')}</h3>
      <ul class="browse-sidebar__list">{STATES.map((state) => item(t(`browse.state.${state}`), `is:${state}`))}</ul>
      <h3 class="browse-sidebar__title">{t('browse.flags')}</h3>
      <ul class="browse-sidebar__list">
        {FLAGS.map((flag) => item(t(`browse.flag.${String(flag)}`), `flag:${String(flag)}`))}
      </ul>
      <h3 class="browse-sidebar__title">{t('browse.tags')}</h3>
      <ul class="browse-sidebar__list">
        {data && data.tags.length === 0 && <li class="browse-sidebar__empty">{t('browse.noTags')}</li>}
        {data?.tags.map((tag) => item(tag, quoted('tag', tag)))}
      </ul>
    </nav>
  );
}
