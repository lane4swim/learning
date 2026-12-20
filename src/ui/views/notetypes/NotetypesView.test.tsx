// TC-224 (component part; FR-035…FR-040, FR-067, US-010): the note types list clones, renames and
// deletes (typed confirmation); the editor adds, renames, reorders and deletes fields and card
// types, edits templates and CSS with a live preview of the unsaved draft, shows template errors
// inline and refuses to save them, and shows the worker's TEMPLATE_ERROR and VALIDATION inline.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Notetype } from '../../../domain/model/types';
import { RecallError } from '../../../shared/errors';
import { RpcProvider } from '../../app/RpcContext';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { toastStore } from '../../state/toastStore';
import NotetypesView from './index';

const field = (name: string, ord: number) => ({ name, ord, sticky: false, rtl: false, font: 'Arial', size: 20 });

function basic(): Notetype {
  return {
    id: 10,
    name: 'Basic',
    type: 0,
    mod: 1,
    sortf: 0,
    css: '.card { color: black; }',
    flds: [field('Front', 0), field('Back', 1)],
    tmpls: [
      {
        name: 'Card 1',
        ord: 0,
        qfmt: '{{Front}}',
        afmt: '{{FrontSide}}<hr id=answer>{{Back}}',
        bqfmt: '',
        bafmt: '',
        did: null,
      },
    ],
  };
}

interface Call {
  method: string;
  params: unknown;
}

function fakeRpc(overrides: Record<string, (params: unknown) => unknown> = {}) {
  const calls: Call[] = [];
  const handlers: Record<string, (params: unknown) => unknown> = {
    'notetypes.list': () => [
      { id: 10, name: 'Basic', type: 0, fields: ['Front', 'Back'], notes: 2 },
      { id: 11, name: 'Cloze', type: 1, fields: ['Text', 'Back Extra'], notes: 0 },
    ],
    'notetypes.get': () => basic(),
    'notetypes.save': () => ({ schemaChanged: false, cardsAdded: 0 }),
    'notetypes.clone': () => ({ ...basic(), id: 12, name: 'Vocabulary' }),
    'notetypes.delete': () => ({ notes: 2, cards: 2 }),
    'search.run': () => ({
      total: 2,
      rows: [
        { id: 100, mid: 10, notetype: 'Basic', sortField: 'Hund', tags: [], created: 1, modified: 1, cards: 1 },
        { id: 101, mid: 10, notetype: 'Basic', sortField: 'Katze', tags: [], created: 2, modified: 2, cards: 1 },
      ],
    }),
    'notes.get': (params) => {
      const id = (params as { noteId: number }).noteId;
      return {
        note: {
          id,
          guid: 'g',
          mid: 10,
          mod: 1,
          tags: ['animals'],
          fields: id === 100 ? ['Hund', 'dog'] : ['Katze', 'cat'],
          sfld: '',
          csum: 1,
          searchText: '',
        },
        cardIds: [200],
      };
    },
    ...overrides,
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

function mount(fake: ReturnType<typeof fakeRpc>, id?: string) {
  routeStore().navigate(id === undefined ? { name: 'notetypes' } : { name: 'notetypes', params: { id } });
  return render(
    <RpcProvider rpc={fake.rpc}>
      <NotetypesView route={routeStore().route.value} />
    </RpcProvider>,
  );
}

/** The text of the preview card (the card view keeps it in an open shadow root). */
function previewText(): string {
  const region = screen.getByRole('region', { name: 'Preview' });
  return [...region.querySelectorAll('*')].map((element) => element.shadowRoot?.textContent ?? '').join('');
}

function fieldNames(): string[] {
  return within(screen.getByRole('list', { name: 'Fields' }))
    .getAllByLabelText(/^Name of field/)
    .map((input) => (input as HTMLInputElement).value);
}

function savedNotetype(fake: ReturnType<typeof fakeRpc>): Notetype {
  const call = fake.all('notetypes.save').at(-1);
  if (!call) throw new Error('not saved');
  return (call.params as { notetype: Notetype }).notetype;
}

beforeEach(() => {
  routeStore().navigate({ name: 'decks' });
});
afterEach(() => {
  cleanup();
  for (const toast of toastStore().toasts.value) toastStore().dismiss(toast.id);
});

describe('note types list (SCR-006)', () => {
  it('lists the note types with their note counts', async () => {
    mount(fakeRpc());
    const list = await screen.findByRole('list', { name: 'Note types' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toMatch(/Basic.*2 notes/);
    expect(items[1]?.textContent).toMatch(/Cloze.*0 notes/);
  });

  it('clones a stock or an existing note type and opens the new one', async () => {
    const fake = fakeRpc();
    mount(fake);
    fireEvent.click(await screen.findByRole('button', { name: 'Add note type' }));
    const dialog = screen.getByRole('dialog', { name: 'Add note type' });
    const source = within(dialog).getByLabelText('Based on');
    fireEvent.change(source, { target: { value: 'stock:Basic' } });
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Vocabulary' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => {
      expect(fake.all('notetypes.clone')).toHaveLength(1);
    });
    expect(fake.all('notetypes.clone')[0]?.params).toEqual({ stock: 'Basic', name: 'Vocabulary' });
    await waitFor(() => {
      expect(routeStore().route.value).toMatchObject({ name: 'notetypes', params: { id: '12' } });
    });

    cleanup();
    const second = fakeRpc();
    mount(second);
    fireEvent.click(await screen.findByRole('button', { name: 'Add note type' }));
    const again = screen.getByRole('dialog', { name: 'Add note type' });
    fireEvent.change(within(again).getByLabelText('Based on'), { target: { value: 'existing:11' } });
    fireEvent.click(within(again).getByRole('button', { name: 'Add' }));
    await waitFor(() => {
      expect(second.all('notetypes.clone')[0]?.params).toEqual({ notetypeId: 11 });
    });
  });

  it('renames a note type through notetypes.save', async () => {
    const fake = fakeRpc();
    mount(fake);
    fireEvent.click(await screen.findByRole('button', { name: 'Rename Basic' }));
    const dialog = screen.getByRole('dialog', { name: 'Rename note type' });
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Simple' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rename' }));
    await waitFor(() => {
      expect(fake.all('notetypes.save')).toHaveLength(1);
    });
    expect(savedNotetype(fake).name).toBe('Simple');
    expect(savedNotetype(fake).flds.map((f) => f.ord)).toEqual([0, 1]);
  });

  it('deletes only after the name is typed, and says how many notes go', async () => {
    const fake = fakeRpc();
    mount(fake);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Basic' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete note type' });
    expect(dialog.textContent).toMatch(/2 notes/);
    const confirm = within(dialog).getByRole('button', { name: 'Delete' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.input(within(dialog).getByRole('textbox'), { target: { value: 'Basic' } });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(fake.all('notetypes.delete')[0]?.params).toEqual({ notetypeId: 10 });
    });
  });
});

describe('note type editor (SCR-007)', () => {
  async function openEditor(fake = fakeRpc()) {
    mount(fake, '10');
    await screen.findByRole('heading', { level: 2, name: /Basic/ });
    await waitFor(() => {
      expect(previewText()).toContain('Hund');
    });
    return fake;
  }

  it('adds a field with Enter, renames one and rewrites the template references', async () => {
    const fake = await openEditor();
    const add = screen.getByLabelText('New field');
    fireEvent.input(add, { target: { value: 'Example' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    const fields = screen.getByRole('list', { name: 'Fields' });
    expect(within(fields).getAllByRole('listitem')).toHaveLength(3);

    const back = screen.getByLabelText('Name of field 2');
    fireEvent.input(back, { target: { value: 'Meaning' } });
    fireEvent.keyDown(back, { key: 'Enter' });
    fireEvent.click(screen.getByRole('tab', { name: 'Back template' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Back template of Card 1').value).toBe(
      '{{FrontSide}}<hr id=answer>{{Meaning}}',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(fake.all('notetypes.save')).toHaveLength(1);
    });
    const saved = savedNotetype(fake);
    expect(saved.flds.map((f) => [f.name, f.ord])).toEqual([
      ['Front', 0],
      ['Meaning', 1],
      ['Example', null],
    ]);
  });

  it('refuses a duplicate field name inline without applying it', async () => {
    await openEditor();
    const back = screen.getByLabelText('Name of field 2');
    fireEvent.input(back, { target: { value: 'front' } });
    fireEvent.keyDown(back, { key: 'Enter' });
    expect(back.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(/already has a field named/)).toBeTruthy();
  });

  it('reorders and deletes fields with buttons and keeps the sort field', async () => {
    const fake = await openEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Move Back up' }));
    let names = fieldNames();
    expect(names).toEqual(['Back', 'Front']);

    fireEvent.click(screen.getByRole('button', { name: 'Delete field Back' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete field' });
    expect(dialog.textContent).toMatch(/2 notes/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    names = fieldNames();
    expect(names).toEqual(['Front']);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(fake.all('notetypes.save')).toHaveLength(1);
    });
    const saved = savedNotetype(fake);
    expect(saved.flds.map((f) => f.ord)).toEqual([0]);
    expect(saved.sortf).toBe(0);
    expect(saved.tmpls[0]?.afmt).toBe('{{FrontSide}}<hr id=answer>');
  });

  it.each(['en', 'de'] as const)(
    'gives every button a name that contains its visible text in %s (WCAG 2.5.3, #67)',
    async (locale) => {
      const { i18n } = await import('../../i18n');
      i18n().override(locale);
      try {
        mount(fakeRpc(), '10');
        await screen.findByRole('heading', { level: 2, name: /Basic/ });
        const buttons = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-label'));
        expect(buttons.length).toBeGreaterThan(0);
        const mismatches = buttons
          .map((b) => ({ text: b.textContent.trim(), name: b.getAttribute('aria-label') ?? '' }))
          .filter(({ text, name }) => text !== '' && !name.toLowerCase().includes(text.toLowerCase()));
        expect(mismatches).toEqual([]);
      } finally {
        i18n().override(null);
      }
    },
  );

  it('sets the sort field and sticky option', async () => {
    const fake = await openEditor();
    fireEvent.click(screen.getByLabelText('Sort by Back'));
    fireEvent.click(screen.getByLabelText('Remember last input of Back'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(fake.all('notetypes.save')).toHaveLength(1);
    });
    const saved = savedNotetype(fake);
    expect(saved.sortf).toBe(1);
    expect(saved.flds[1]?.sticky).toBe(true);
  });

  it('adds, renames, reorders and deletes card types', async () => {
    const fake = await openEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Add card type' }));
    const types = screen.getByLabelText('Card type');
    expect([...(types as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Card 1', 'Card 2']);
    expect((types as HTMLSelectElement).value).toBe('1');
    fireEvent.input(screen.getByLabelText('Card type name'), { target: { value: 'Reverse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move card type up' }));
    expect([...(types as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Reverse', 'Card 1']);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(fake.all('notetypes.save')).toHaveLength(1);
    });
    expect(savedNotetype(fake).tmpls.map((t) => [t.name, t.ord])).toEqual([
      ['Reverse', null],
      ['Card 1', 0],
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Delete card type' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete card type' })).getByRole('button', { name: 'Delete' }),
    );
    expect([...(types as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Card 1']);
  });

  it('updates the preview live from the unsaved back template, CSS and the selected note', async () => {
    const fake = await openEditor();
    fireEvent.click(screen.getByRole('radio', { name: 'Back' }));
    await waitFor(() => {
      expect(previewText()).toContain('dog');
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Back template' }));
    fireEvent.input(screen.getByLabelText('Back template of Card 1'), {
      target: { value: '{{Back}} — {{Tags}}' },
    });
    await waitFor(() => {
      expect(previewText()).toContain('dog — animals');
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Styling' }));
    fireEvent.input(screen.getByLabelText('Styling (shared by all card types)'), {
      target: { value: '.card { color: rgb(1, 2, 3); }' },
    });
    await waitFor(() => {
      const region = screen.getByRole('region', { name: 'Preview' });
      const css = [...region.querySelectorAll('*')].map((element) => element.shadowRoot?.innerHTML ?? '').join('');
      expect(css).toContain('rgb(1, 2, 3)');
    });
    fireEvent.change(screen.getByLabelText('Preview note'), { target: { value: '101' } });
    await waitFor(() => {
      expect(previewText()).toContain('cat');
    });
    expect(fake.all('notetypes.save')).toHaveLength(0);
    expect(fake.all('search.run')[0]?.params).toMatchObject({ query: 'note:"Basic"', mode: 'notes' });
  });

  it('uses the field names as placeholders when the note type has no notes', async () => {
    const fake = fakeRpc({ 'search.run': () => ({ total: 0, rows: [] }) });
    mount(fake, '10');
    await screen.findByRole('heading', { level: 2, name: /Basic/ });
    await waitFor(() => {
      expect(previewText()).toContain('(Front)');
    });
  });

  it('shows a template error inline and refuses to save', async () => {
    const fake = await openEditor();
    fireEvent.click(screen.getByRole('tab', { name: 'Front template' }));
    const front = screen.getByLabelText('Front template of Card 1');
    fireEvent.input(front, { target: { value: '{{#Front}}{{Front}}' } });
    await waitFor(() => {
      expect(screen.getAllByRole('alert').some((a) => /Front template of Card 1/.test(a.textContent))).toBe(true);
    });
    expect(front.getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await Promise.resolve();
    expect(fake.all('notetypes.save')).toHaveLength(0);
  });

  it('shows TEMPLATE_ERROR and VALIDATION from the worker next to the template or field', async () => {
    let error: RecallError = new RecallError('TEMPLATE_ERROR', 'Card 1 (back): bad', {
      template: 'Card 1',
      side: 'back',
      message: 'Unclosed section',
      position: 3,
    });
    const fake = fakeRpc({
      'notetypes.save': () => {
        throw error;
      },
    });
    await openEditor(fake);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Back template' }).getAttribute('aria-selected')).toBe('true');
    });
    expect(screen.getByLabelText('Back template of Card 1').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getAllByRole('alert').some((a) => /Unclosed section/.test(a.textContent))).toBe(true);

    error = new RecallError('VALIDATION', 'The name “Front” is used twice', { field: 'flds', reason: 'duplicate' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getAllByRole('alert').some((a) => /used twice/.test(a.textContent))).toBe(true);
    });
  });

  it('shows the single card type of a cloze note type without add or delete', async () => {
    const cloze: Notetype = {
      ...basic(),
      id: 11,
      name: 'Cloze',
      type: 1,
      flds: [field('Text', 0), field('Back Extra', 1)],
      tmpls: [{ ...basic().tmpls[0]!, name: 'Cloze', qfmt: '{{cloze:Text}}', afmt: '{{cloze:Text}}' }], // eslint-disable-line @typescript-eslint/no-non-null-assertion
    };
    const fake = fakeRpc({
      'notetypes.get': () => cloze,
      'search.run': () => ({ total: 0, rows: [] }),
    });
    mount(fake, '11');
    await screen.findByRole('heading', { level: 2, name: /Cloze/ });
    expect(screen.queryByRole('button', { name: 'Add card type' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete card type' })).toBeNull();
    await waitFor(() => {
      expect(previewText()).toContain('[...]');
    });
  });
});
