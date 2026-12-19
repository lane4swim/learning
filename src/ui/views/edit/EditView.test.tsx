// TC-218 / TC-220 (component part; FR-049, FR-050, FR-078): the Edit screen loads a note with
// notes.get, saves sanitised fields with notes.update and goes back, saves nothing when nothing
// changed, and deletes the note with an undo toast.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecallError } from '../../../shared/errors';
import { RpcProvider } from '../../app/RpcContext';
import { resetEditorMemory } from '../../state/editorStore';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { toastStore } from '../../state/toastStore';
import EditView from './index';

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
  routeStore().navigate({ name: 'study', params: { id: '1' } });
  routeStore().navigate({ name: 'edit', params: { noteId: '100' } });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const toast of toastStore().toasts.value) toastStore().dismiss(toast.id);
});

function fakeRpc() {
  const calls: Array<{ method: string; params: unknown }> = [];
  const handlers: Record<string, (params: unknown) => unknown> = {
    'notetypes.list': () => [{ id: 10, name: 'Basic', type: 0, fields: ['Front', 'Back'] }],
    'notes.get': () => ({
      note: {
        id: 100,
        guid: 'g',
        mid: 10,
        mod: 1,
        tags: ['animals'],
        fields: ['Hund<script>1</script>', 'dog'],
        sfld: 'Hund',
        csum: 1,
        flags: 0,
        data: '',
      },
      cardIds: [200],
    }),
    'notes.update': () => ({ cardIds: [200], cardsAdded: 0, warnings: [] }),
    'notes.delete': () => ({ deleted: 1, cards: 1 }),
    'notes.tags': () => [],
    undo: () => ({ label: 'notes.delete' }),
  };
  const rpc: RpcClient = {
    call<T>(method: string, params?: unknown): Promise<T> {
      calls.push({ method, params });
      const handler = handlers[method];
      return handler ? Promise.resolve(handler(params) as T) : Promise.reject(new Error(`unexpected ${method}`));
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, all: (method: string) => calls.filter((c) => c.method === method) };
}

function editable(index: number): HTMLElement {
  const found = roots[index]?.querySelector<HTMLElement>('[contenteditable="true"]');
  if (!found) throw new Error(`no editor ${String(index)}`);
  return found;
}

async function setup() {
  const fake = fakeRpc();
  render(
    <RpcProvider rpc={fake.rpc}>
      <EditView route={routeStore().route.value} />
    </RpcProvider>,
  );
  await screen.findByRole('heading', { level: 2, name: 'Edit note' });
  await waitFor(() => {
    expect(editable(0).innerHTML).toBe('Hund');
  });
  return fake;
}

describe('Edit screen', () => {
  it('saves the changed note with notes.update and returns to the previous screen', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    const fake = await setup();
    expect(screen.getByText('Basic')).toBeTruthy();
    const area = editable(1);
    area.replaceChildren('dog ', Object.assign(document.createElement('i'), { textContent: 'noun' }));
    fireEvent.input(area);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(fake.all('notes.update')).toHaveLength(1);
    });
    expect(fake.all('notes.update')[0]?.params).toEqual({
      noteId: 100,
      fields: ['Hund', 'dog <i>noun</i>'],
      tags: ['animals'],
    });
    await waitFor(() => {
      expect(back).toHaveBeenCalled();
    });
  });

  it('saves nothing when nothing changed', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    const fake = await setup();
    fireEvent.keyDown(editable(0), { key: 'Enter', code: 'Enter', ctrlKey: true });
    await waitFor(() => {
      expect(back).toHaveBeenCalled();
    });
    expect(fake.all('notes.update')).toHaveLength(0);
  });

  it('deletes the note and offers undo in a toast', async () => {
    vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    const fake = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    await waitFor(() => {
      expect(fake.all('notes.delete')).toHaveLength(1);
    });
    expect(fake.all('notes.delete')[0]?.params).toEqual({ noteIds: [100] });
    const toast = toastStore().toasts.value.at(-1);
    expect(toast?.messageKey).toBe('editor.deleted');
    await toast?.action?.run();
    expect(fake.all('undo')).toHaveLength(1);
  });

  it('shows "not found" for a note that does not exist', async () => {
    const fake = fakeRpc();
    fake.rpc.call = <T,>(method: string): Promise<T> =>
      method === 'notes.get'
        ? Promise.reject(new RecallError('NOT_FOUND', 'Note 100 does not exist'))
        : Promise.resolve([] as T);
    render(
      <RpcProvider rpc={fake.rpc}>
        <EditView route={routeStore().route.value} />
      </RpcProvider>,
    );
    expect(await screen.findByText('This note no longer exists.')).toBeTruthy();
  });
});
