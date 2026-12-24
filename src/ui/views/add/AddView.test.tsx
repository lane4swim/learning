// TC-218 (AC-IU-042-1; FR-045, FR-048, §10.5): the Add screen saves sanitised fields with
// Ctrl/Cmd+Enter or the Add button, keeps sticky fields, refuses an empty first field with an
// inline error, warns about duplicates and previews the draft with render.card.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderedCard } from '../../../domain/template/types';
import { RecallError } from '../../../shared/errors';
import { RpcProvider } from '../../app/RpcContext';
import { resetEditorMemory } from '../../state/editorStore';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { toastStore } from '../../state/toastStore';
import AddView from './index';

let roots: ShadowRoot[] = [];

beforeEach(() => {
  roots = [];
  resetEditorMemory();
  const original = Element.prototype.attachShadow; // eslint-disable-line @typescript-eslint/unbound-method
  vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (this: Element, init: ShadowRootInit) {
    const root = original.call(this, init);
    if (init.mode === 'closed') roots.push(root);
    return root;
  });
  routeStore().navigate({ name: 'add' });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const toast of toastStore().toasts.value) toastStore().dismiss(toast.id);
});

const rendered = (html: string, side: 'front' | 'back' = 'front'): RenderedCard => ({
  cardId: null,
  side,
  html,
  css: '',
  bodyClasses: ['card', 'card1'],
  audio: [],
});

function fakeRpc() {
  const calls: Array<{ method: string; params: unknown }> = [];
  const handlers: Record<string, (params: unknown) => unknown> = {
    'notetypes.list': () => [
      { id: 10, name: 'Basic', type: 0, fields: ['Front', 'Back'] },
      { id: 11, name: 'Cloze', type: 1, fields: ['Text', 'Back Extra'] },
    ],
    'decks.tree': () => [
      { id: 1, name: 'Default', label: 'Default', dyn: 0, children: [] },
      {
        id: 5,
        name: 'Languages',
        label: 'Languages',
        dyn: 0,
        children: [{ id: 6, name: 'Languages::German', label: 'German', dyn: 0, children: [] }],
      },
      { id: 7, name: 'Filtered', label: 'Filtered', dyn: 1, children: [] },
    ],
    'notes.add': () => ({ noteId: 100, cardIds: [200], duplicate: false }),
    'notes.tags': () => ['verbs'],
    'render.card': (p) => {
      const { ord, side, noteDraft } = p as { ord: number; side: 'front' | 'back'; noteDraft: { fields: string[] } };
      if (ord > 0) throw new RecallError('TEMPLATE_ERROR', 'The note type has no template 2', { template: '' });
      return rendered(`${side}: ${noteDraft.fields.join(' / ')}`, side);
    },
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
  return { rpc, calls, handlers, all: (method: string) => calls.filter((c) => c.method === method) };
}

function editable(index: number): HTMLElement {
  const found = roots[index]?.querySelector<HTMLElement>('[contenteditable="true"]');
  if (!found) throw new Error(`no editor ${String(index)}`);
  return found;
}

function type(index: number, html: string): void {
  const area = editable(index);
  void act(() => {
    area.focus();
  });
  fireEvent.focus(area);
  area.replaceChildren(document.createRange().createContextualFragment(html));
  fireEvent.input(area);
}

async function setup() {
  const fake = fakeRpc();
  render(
    <RpcProvider rpc={fake.rpc}>
      <AddView route={routeStore().route.value} />
    </RpcProvider>,
  );
  await screen.findByRole('heading', { level: 2, name: 'Add note' });
  await waitFor(() => {
    expect(roots).toHaveLength(2);
  });
  return fake;
}

describe('TC-218 Add screen', () => {
  it('offers the note types and the decks that take notes, Basic and Default first', async () => {
    await setup();
    const types = screen.getByLabelText<HTMLSelectElement>('Note type');
    expect([...types.options].map((o) => o.text)).toEqual(['Basic', 'Cloze']);
    expect(types.value).toBe('10');
    const decks = screen.getByLabelText<HTMLSelectElement>('Deck');
    expect([...decks.options].map((o) => o.text)).toEqual(['Default', 'Languages', 'Languages::German']);
    expect(decks.value).toBe('1');
  });

  it('adds with Ctrl/Cmd+Enter, saves sanitised HTML and keeps sticky fields', async () => {
    const fake = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Keep “Back” after adding' }));
    expect(screen.getByRole('button', { name: 'Keep “Back” after adding' }).getAttribute('aria-pressed')).toBe('true');
    type(0, '<b onclick="alert(1)">Hund</b><script>1</script>');
    type(1, 'dog');
    fireEvent.keyDown(editable(1), { key: 'Enter', code: 'Enter', ctrlKey: true });
    await waitFor(() => {
      expect(fake.all('notes.add')).toHaveLength(1);
    });
    expect(fake.all('notes.add')[0]?.params).toEqual({
      notetypeId: 10,
      deckId: 1,
      fields: ['<b>Hund</b>', 'dog'],
      tags: [],
    });
    await screen.findByText('Note added.');
    await waitFor(() => {
      expect(editable(0).innerHTML).toBe('');
    });
    expect(editable(1).innerHTML).toBe('dog');

    // Cmd+Enter works as well.
    type(0, 'Katze');
    fireEvent.keyDown(editable(0), { key: 'Enter', code: 'Enter', metaKey: true });
    await waitFor(() => {
      expect(fake.all('notes.add')).toHaveLength(2);
    });
    expect((fake.all('notes.add')[1]?.params as { fields: string[] }).fields).toEqual(['Katze', 'dog']);
  });

  it('an empty first field shows an inline error and saves nothing', async () => {
    const fake = await setup();
    type(1, 'only the back');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const error = await screen.findByText('The first field must not be empty.');
    expect(error.id).not.toBe('');
    expect(editable(0).getAttribute('aria-invalid')).toBe('true');
    expect(fake.all('notes.add')).toHaveLength(0);
    // Whitespace and empty markup count as empty.
    type(0, '<br>&nbsp; ');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await Promise.resolve();
    expect(fake.all('notes.add')).toHaveLength(0);
    type(0, 'Hund');
    await waitFor(() => {
      expect(screen.queryByText('The first field must not be empty.')).toBeNull();
    });
  });

  it('warns about a duplicate after adding it anyway (FR-048)', async () => {
    const fake = await setup();
    fake.handlers['notes.add'] = () => ({ noteId: 101, cardIds: [201], duplicate: true });
    type(0, 'Hund');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText(/A note with the same first field already exists/)).toBeTruthy();
    type(0, 'Katze');
    await waitFor(() => {
      expect(screen.queryByText(/A note with the same first field already exists/)).toBeNull();
    });
  });

  it('shows the cloze error of the service inline', async () => {
    const fake = await setup();
    fake.handlers['notes.add'] = () => {
      throw new RecallError('VALIDATION', 'The note has no cloze deletion', {
        field: 'fields',
        reason: 'no cloze found',
      });
    };
    fireEvent.change(screen.getByLabelText('Note type'), { target: { value: '11' } });
    await waitFor(() => {
      expect(screen.getByText('Text')).toBeTruthy();
    });
    type(0, 'Paris');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Add a cloze deletion, for example {{c1::Paris}}.')).toBeTruthy();
  });

  it('adds tags and sends them with the note', async () => {
    const fake = await setup();
    type(0, 'Hund');
    const tags = screen.getByRole('combobox', { name: 'Tags' });
    fireEvent.input(tags, { target: { value: 'animals' } });
    fireEvent.keyDown(tags, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => {
      expect(fake.all('notes.add')).toHaveLength(1);
    });
    expect((fake.all('notes.add')[0]?.params as { tags: string[] }).tags).toEqual(['animals']);
  });

  it('toggles the preview with Ctrl/Cmd+Shift+P, also from inside a field (D-76)', async () => {
    await setup();
    const button = screen.getByRole('button', { name: 'Preview' });
    expect(button.getAttribute('title')).toBe('Ctrl+Shift+P');
    fireEvent.keyDown(editable(0), { key: 'P', code: 'KeyP', ctrlKey: true, shiftKey: true });
    expect(await screen.findByRole('region', { name: 'Preview' })).toBeTruthy();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(editable(1), { key: 'P', code: 'KeyP', metaKey: true, shiftKey: true });
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
    });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    // Ctrl+P alone stays the browser's (print).
    fireEvent.keyDown(editable(0), { key: 'p', code: 'KeyP', ctrlKey: true });
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
  });

  it('previews the draft front and back through render.card', async () => {
    const fake = await setup();
    type(0, 'Hund');
    type(1, 'dog');
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const preview = await screen.findByRole('region', { name: 'Preview' });
    await waitFor(() => {
      expect(fake.all('render.card').some((c) => (c.params as { side: string }).side === 'front')).toBe(true);
    });
    const request = fake.all('render.card').at(-1)?.params as { noteDraft: unknown; ord: number; side: string };
    expect(request).toMatchObject({ noteDraft: { mid: 10, fields: ['Hund', 'dog'], tags: [], did: 1 }, ord: 0 });
    fireEvent.click(within(preview).getByRole('radio', { name: 'Back' }));
    await waitFor(() => {
      expect((fake.all('render.card').at(-1)?.params as { side: string }).side).toBe('back');
    });
  });
});
