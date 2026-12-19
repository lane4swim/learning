// TC-245 (component part; FR-094, FR-100, FR-101, D-53): the extras of IU-047 in the Browser. Card
// info opens for browse?q=cid:N&info=1 and shows the details, memory state and history; the set
// due, reset, reposition and find and replace dialogs check their input and send browse.bulk with
// the selection.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RpcProvider } from '../../../app/RpcContext';
import type { RpcClient } from '../../../state/rpcClient';
import { routeStore } from '../../../state/routeStore';
import { toastStore } from '../../../state/toastStore';
import BrowseView from '../index';
import { EXTRAS } from '../extras';
import { formatRevlogInterval } from './format';
import { validDays } from './setDue';

interface Call {
  method: string;
  params: unknown;
}

const NOW = Date.UTC(2027, 1, 1, 12);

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
    queue: 2,
    type: 2,
    due: 105,
    ivl: 12,
    factor: 2500,
    difficulty: 5,
    reps: 3,
    lapses: 1,
    flags: 0,
    created: 1_700_000_000_000,
    modified: 1_700_000_000,
    noteModified: 1_700_000_000,
    tags: [],
  };
}

const INFO = {
  card: {
    id: 1,
    nid: 10,
    did: 1,
    ord: 0,
    mod: 1,
    type: 2,
    queue: 2,
    due: 105,
    ivl: 12,
    factor: 2500,
    reps: 3,
    lapses: 1,
    left: 0,
    odue: 0,
    odid: 0,
    flags: 0,
    fsrs: { s: 14.2, d: 5.5 },
  },
  note: {
    id: NOW - 86_400_000 * 30,
    notetypeId: 1,
    notetypeName: 'Basic',
    sortField: 'Hund',
    tags: [],
    fields: ['Hund', 'dog'],
    fieldNames: ['Front', 'Back'],
  },
  deck: { id: 1, name: 'Default' },
  revlog: [
    { id: NOW - 86_400_000 * 2, cid: 1, ease: 3, ivl: 12, lastIvl: 4, factor: 2500, time: 6200, type: 1 },
    { id: NOW - 86_400_000 * 10, cid: 1, ease: 1, ivl: -600, lastIvl: 0, factor: 2500, time: 9000, type: 0 },
  ],
  memoryState: { stability: 14.2, difficulty: 5.5 },
  retrievability: 0.934,
  today: 100,
};

function fakeRpc() {
  const calls: Call[] = [];
  const handlers: Record<string, (params: unknown) => unknown> = {
    'search.run': (params) =>
      (params as { limit: number }).limit === 0
        ? { total: 2, rows: [] }
        : { total: 2, rows: [cardRow(1, 'Hund'), cardRow(2, 'Katze')] },
    'browse.bulk': () => ({ affected: 1 }),
    'browse.today': () => ({ today: 100, now: NOW }),
    'card.info': () => INFO,
    'decks.tree': () => [],
    'notetypes.list': () => [
      { id: 1, name: 'Basic', type: 0, fields: ['Front', 'Back'], notes: 2 },
      { id: 2, name: 'Unused', type: 0, fields: ['Other'], notes: 0 },
    ],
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
      return Promise.resolve(handler(params) as T);
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, all: (method: string) => calls.filter((c) => c.method === method) };
}

function mount(fake: ReturnType<typeof fakeRpc>, query: Record<string, string>) {
  routeStore().navigate({ name: 'browse', query });
  return render(
    <RpcProvider rpc={fake.rpc}>
      <BrowseView route={routeStore().route.value} />
    </RpcProvider>,
  );
}

async function openAction(name: string): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
  fireEvent.click(screen.getByRole('menuitem', { name }));
  return screen.findByRole('dialog');
}

async function selectFirstRow(): Promise<void> {
  const cell = (await screen.findAllByRole('gridcell')).find((c) => c.textContent === 'Hund');
  if (!cell) throw new Error('no row');
  fireEvent.click(cell);
  await screen.findByText('1 selected');
}

beforeEach(() => {
  routeStore().navigate({ name: 'decks' });
});
afterEach(() => {
  cleanup();
  for (const toast of toastStore().toasts.value) toastStore().dismiss(toast.id);
});

describe('Browser extras (IU-047)', () => {
  it('registers card info, find and replace, reset, reposition and set due date in this order', () => {
    expect(EXTRAS.map((extra) => extra.id)).toEqual(['cardInfo', 'findReplace', 'reset', 'reposition', 'setDue']);
  });

  it('opens card info for browse?q=cid:N&info=1 with details, memory state and history', async () => {
    const fake = fakeRpc();
    mount(fake, { q: 'cid:1', info: '1' });
    const dialog = await screen.findByRole('dialog', { name: 'Card info' });
    await within(dialog).findByText('Retrievability');
    expect(fake.all('card.info')[0]?.params).toEqual({ cardId: 1 });
    const terms = within(dialog)
      .getAllByRole('term')
      .map((term) => term.textContent);
    expect(terms).toEqual(
      expect.arrayContaining(['State', 'Due', 'Interval', 'Stability', 'Difficulty', 'Retrievability']),
    );
    const values = within(dialog)
      .getAllByRole('definition')
      .map((value) => value.textContent);
    expect(values).toEqual(expect.arrayContaining(['Review', '12 days', '14.2 days', '50%', '93%', 'Default']));
    const rows = within(within(dialog).getByRole('table', { name: 'Review history' })).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]?.textContent).toContain('Good');
    expect(rows[2]?.textContent).toContain('Again');
    expect(rows[2]?.textContent).toContain('10 min');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('sends set due date only for valid days', async () => {
    const fake = fakeRpc();
    mount(fake, { q: 'deck:Default' });
    await selectFirstRow();
    const dialog = await openAction('Set due date…');
    const input = within(dialog).getByLabelText('Days');
    const submit = within(dialog).getByRole('button', { name: 'Set due date' });
    fireEvent.input(input, { target: { value: '7-1' } });
    expect(submit).toHaveProperty('disabled', true);
    fireEvent.input(input, { target: { value: ' 3! ' } });
    expect(submit).toHaveProperty('disabled', false);
    fireEvent.click(submit);
    await waitFor(() => {
      expect(fake.all('browse.bulk')).toHaveLength(1);
    });
    expect(fake.all('browse.bulk')[0]?.params).toMatchObject({
      ids: [1],
      mode: 'cards',
      action: 'setDue',
      args: { days: '3!' },
    });
  });

  it('sends reset and reposition with their options', async () => {
    const fake = fakeRpc();
    mount(fake, { q: 'deck:Default' });
    await selectFirstRow();
    let dialog = await openAction('Reset…');
    fireEvent.click(within(dialog).getByLabelText('Reset repetition and lapse counts'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));
    await waitFor(() => {
      expect(fake.all('browse.bulk')).toHaveLength(1);
    });
    expect(fake.all('browse.bulk')[0]?.params).toMatchObject({
      action: 'reset',
      args: { restorePosition: true, resetCounts: true },
    });

    dialog = await openAction('Reposition…');
    const step = within(dialog).getByLabelText('Step');
    fireEvent.input(step, { target: { value: '0' } });
    expect(within(dialog).getByRole('button', { name: 'Reposition' })).toHaveProperty('disabled', true);
    fireEvent.input(within(dialog).getByLabelText('Start position'), { target: { value: '5' } });
    fireEvent.input(step, { target: { value: '2' } });
    fireEvent.click(within(dialog).getByLabelText('Shift position of existing cards'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reposition' }));
    await waitFor(() => {
      expect(fake.all('browse.bulk')).toHaveLength(2);
    });
    expect(fake.all('browse.bulk')[1]?.params).toMatchObject({
      action: 'reposition',
      args: { start: 5, step: 2, randomize: false, shift: true },
    });
  });

  it('find and replace lists the fields in use, flags an invalid regex and sends the chosen field', async () => {
    const fake = fakeRpc();
    mount(fake, { q: 'deck:Default' });
    await selectFirstRow();
    const dialog = await openAction('Find and replace…');
    const select = within(dialog).getByLabelText<HTMLSelectElement>('In');
    await waitFor(() => {
      expect([...select.options].map((o) => o.textContent)).toEqual(['All fields', 'Back', 'Front']);
    });
    fireEvent.click(within(dialog).getByLabelText('Treat input as a regular expression'));
    fireEvent.input(within(dialog).getByLabelText('Find'), { target: { value: '(' } });
    expect(within(dialog).getByRole('alert').textContent).toBe('This is not a valid regular expression.');
    expect(within(dialog).getByRole('button', { name: 'Replace' })).toHaveProperty('disabled', true);
    fireEvent.input(within(dialog).getByLabelText('Find'), { target: { value: '^(\\w+)$' } });
    fireEvent.input(within(dialog).getByLabelText('Replace with'), { target: { value: '[$1]' } });
    fireEvent.change(select, { target: { value: 'Back' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace' }));
    await waitFor(() => {
      expect(fake.all('browse.bulk')).toHaveLength(1);
    });
    expect(fake.all('browse.bulk')[0]?.params).toMatchObject({
      action: 'findReplace',
      args: { find: '^(\\w+)$', replace: '[$1]', regex: true, matchCase: false, fields: ['Back'] },
    });
  });

  it('checks days and formats revlog intervals as Anki stores them', () => {
    expect(['0', '1-7', '3!', ' 2 - 4 !'].every(validDays)).toBe(true);
    expect(['', 'x', '7-1', '-1', '1-'].some(validDays)).toBe(false);
    expect([
      formatRevlogInterval(1),
      formatRevlogInterval(12),
      formatRevlogInterval(-30),
      formatRevlogInterval(-600),
    ]).toEqual(['1 day', '12 days', '30 s', '10 min']);
  });
});
