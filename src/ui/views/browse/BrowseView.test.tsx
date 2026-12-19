// TC-230 (component part; FR-096, FR-097, FR-099, FR-103): the Browser searches from ?q=, shows a
// syntax error with its position, sorts by a column, switches to note mode, and sends browse.bulk
// with ids for a click/Shift/Ctrl selection and with the query for "Select all".
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RecallError } from '../../../shared/errors';
import { RpcProvider } from '../../app/RpcContext';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { toastStore } from '../../state/toastStore';
import BrowseView from './index';

interface Call {
  method: string;
  params: unknown;
}

function cardRow(id: number, sortField: string) {
  return {
    id,
    nid: id * 10,
    mid: 1,
    did: 1,
    odid: 0,
    ord: 0,
    deck: 'Default',
    notetype: 'Basic',
    template: 'Card 1',
    sortField,
    queue: 0,
    type: 0,
    due: id,
    ivl: 0,
    factor: 0,
    difficulty: null,
    reps: 0,
    lapses: 0,
    flags: 0,
    created: 1_700_000_000_000,
    modified: 1_700_000_000,
    noteModified: 1_700_000_000,
    tags: [],
  };
}

function fakeRpc() {
  const calls: Call[] = [];
  const rows = [cardRow(1, 'Hund'), cardRow(2, 'Katze'), cardRow(3, 'Maus')];
  const handlers: Record<string, (params: unknown) => unknown> = {
    'search.run': (params) => {
      const p = params as { query: string; mode: string; limit: number };
      if (p.query.includes('(')) {
        throw new RecallError('VALIDATION', 'search.run: unbalanced parenthesis', {
          field: 'query',
          syntax: 'UNBALANCED',
          position: 4,
        });
      }
      if (p.limit === 0) return { total: 3, rows: [] };
      if (p.mode === 'notes') {
        return {
          total: 1,
          rows: [
            { id: 10, mid: 1, notetype: 'Basic', sortField: 'Hund', tags: ['x'], created: 1, modified: 1, cards: 1 },
          ],
        };
      }
      return { total: null, rows };
    },
    'browse.bulk': () => ({ affected: 2 }),
    'browse.today': () => ({ today: 100, now: 1_700_000_000_000 }),
    'decks.tree': () => [],
    'notetypes.list': () => [{ id: 1, name: 'Basic', type: 0, fields: ['Front', 'Back'], notes: 3 }],
    'notes.tags': () => [],
    'notes.get': () => ({
      note: { id: 10, guid: 'g', mid: 1, mod: 1, tags: [], fields: ['Hund', 'dog'], sfld: 'Hund', csum: 1 },
      cardIds: [1],
    }),
  };
  const rpc: RpcClient = {
    call<T>(method: string, params?: unknown): Promise<T> {
      calls.push({ method, params });
      const handler = handlers[method];
      if (!handler) return Promise.reject(new Error(`unexpected ${method}`));
      try {
        return Promise.resolve(handler(params) as T);
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, all: (method: string) => calls.filter((c) => c.method === method) };
}

function mount(fake: ReturnType<typeof fakeRpc>, q = 'deck:Default') {
  routeStore().navigate({ name: 'browse', query: { q } });
  return render(
    <RpcProvider rpc={fake.rpc}>
      <BrowseView route={routeStore().route.value} />
    </RpcProvider>,
  );
}

const cell = (text: string): HTMLElement => {
  const found = screen.getAllByRole('gridcell').find((c) => c.textContent === text);
  if (!found) throw new Error(`no cell ${text}`);
  return found;
};

beforeEach(() => {
  routeStore().navigate({ name: 'decks' });
});
afterEach(() => {
  cleanup();
  for (const toast of toastStore().toasts.value) toastStore().dismiss(toast.id);
});

describe('Browser (SCR-005)', () => {
  it('searches from ?q= and asks for the total with limit 0 when the first page has none', async () => {
    const fake = fakeRpc();
    mount(fake);
    expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search' }).value).toBe('deck:Default');
    await screen.findByText('3 cards');
    expect(cell('Katze')).toBeTruthy();
    expect(fake.all('search.run').map((c) => (c.params as { limit: number }).limit)).toEqual([200, 0]);
    expect(fake.all('search.run')[0]?.params).toMatchObject({ query: 'deck:Default', mode: 'cards', offset: 0 });
  });

  it('shows a syntax error with its position and keeps the address', async () => {
    const fake = fakeRpc();
    mount(fake);
    await screen.findByText('3 cards');
    const input = screen.getByRole('searchbox', { name: 'Search' });
    fireEvent.input(input, { target: { value: 'deck:(x' } });
    fireEvent.submit(input.closest('form') ?? input);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('character 5');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(routeStore().route.value.query.q).toBe('deck:Default');

    fireEvent.input(input, { target: { value: 'tag:x' } });
    fireEvent.submit(input.closest('form') ?? input);
    await waitFor(() => {
      expect(routeStore().route.value.query.q).toBe('tag:x');
    });
  });

  it('sorts by a column header and flips the direction', async () => {
    const fake = fakeRpc();
    mount(fake);
    await screen.findByText('3 cards');
    fireEvent.click(screen.getByRole('button', { name: /Sort field/ }));
    await waitFor(() => {
      expect(fake.all('search.run').at(-1)?.params).toMatchObject({ sort: { column: 'sortField', desc: false } });
    });
    fireEvent.click(screen.getByRole('button', { name: /Sort field/ }));
    await waitFor(() => {
      expect(fake.all('search.run').at(-1)?.params).toMatchObject({ sort: { column: 'sortField', desc: true } });
    });
  });

  it('sends ids for a click/Shift/Ctrl selection and the query for Select all', async () => {
    const fake = fakeRpc();
    mount(fake);
    await screen.findByText('3 cards');
    fireEvent.click(cell('Hund'));
    fireEvent.click(cell('Maus'), { shiftKey: true });
    fireEvent.click(cell('Katze'), { ctrlKey: true });
    await screen.findByText('2 selected');
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Suspend' }));
    await waitFor(() => {
      expect(fake.all('browse.bulk')).toHaveLength(1);
    });
    expect(fake.all('browse.bulk')[0]?.params).toEqual({ ids: [1, 3], mode: 'cards', action: 'suspend' });
    await screen.findByText('Changed 2 cards.');

    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    await screen.findByText('3 selected');
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add tags…' }));
    const dialog = screen.getByRole('dialog', { name: 'Add tags' });
    fireEvent.input(within(dialog).getByLabelText('Tags'), { target: { value: 'zoo animal' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add tags' }));
    await waitFor(() => {
      expect(fake.all('browse.bulk')).toHaveLength(2);
    });
    expect(fake.all('browse.bulk')[1]?.params).toEqual({
      query: 'deck:Default',
      mode: 'cards',
      action: 'addTags',
      args: { tags: 'zoo animal' },
    });
  });

  it('switches to note mode with note columns', async () => {
    const fake = fakeRpc();
    mount(fake);
    await screen.findByText('3 cards');
    fireEvent.click(screen.getByRole('radio', { name: 'Notes' }));
    await screen.findByText('1 note');
    expect(screen.getByRole('columnheader', { name: 'Note type' })).toBeTruthy();
    expect(fake.all('search.run').at(-1)?.params).toMatchObject({ mode: 'notes' });
  });
});
