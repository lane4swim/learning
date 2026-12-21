// TC-211 (AC-IU-022-1, AC-IU-022-3; §10.3, FR-069, FR-074…FR-077, NFR-A11Y-002): the keyboard map
// of SCR-004 calls the right actions: Space/Enter reveal then Good, 1–4 ratings, - bury card,
// = bury note, @ suspend card, ! suspend note, Ctrl+1…7 and Alt+1…7 flags (owner decision
// 2026-12-18: Alt as the fallback where the browser keeps Ctrl+digit), Ctrl/Cmd+Z undo, Esc back
// to the overview. Keys typed into the type-answer input do not reach the screen.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RenderedCard } from '../../../domain/template/types';
import { RpcProvider } from '../../app/RpcContext';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { toastStore } from '../../state/toastStore';
import { StudyScreen } from './StudyScreen';

const front = (cardId: number, html = `Front ${String(cardId)}`): RenderedCard => ({
  cardId,
  side: 'front',
  html,
  css: '',
  bodyClasses: ['card'],
  audio: [],
  nextIntervals: ['<1m', '6m', '1d', '4d'],
});

function fakeRpc() {
  const calls: Array<{ method: string; params: unknown }> = [];
  let card = 1;
  const handlers: Record<string, (params: unknown) => unknown> = {
    'study.start': () => ({
      sessionId: 's',
      deckName: 'Languages::German',
      counts: { new: 3, learn: 1, review: 2 },
      card: front(card),
    }),
    'render.card': (p) => ({ ...front((p as { cardId: number }).cardId), side: 'back', html: 'Back side' }),
    'study.answer': () => {
      card += 1;
      return { counts: { new: 2, learn: 1, review: 2 }, next: front(card) };
    },
    'search.run': () => ({ total: 1, rows: [{ id: card, nid: 500 }] }),
    'study.bury': () => ({ changed: 1 }),
    'study.suspend': () => ({ changed: 1 }),
    'study.flag': () => ({ changed: 1 }),
    'study.mark': () => ({ changed: 1 }),
    undo: () => ({ label: 'study.answer', restoredCard: 1 }),
    'undo.peek': () => ({ label: 'study.answer' }),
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
  return { rpc, calls, handlers, last: (method: string) => calls.filter((c) => c.method === method).at(-1)?.params };
}

async function setup() {
  const fake = fakeRpc();
  render(
    <RpcProvider rpc={fake.rpc}>
      <StudyScreen deckId={12} />
    </RpcProvider>,
  );
  await screen.findByRole('button', { name: 'Show answer' });
  return fake;
}

const key = (init: KeyboardEventInit) => fireEvent.keyDown(document.body, init);

beforeEach(() => {
  routeStore().navigate({ name: 'study', params: { id: '12' } });
});
afterEach(() => {
  cleanup();
  for (const toast of toastStore().toasts.value) toastStore().dismiss(toast.id);
});

describe('TC-211 review screen keyboard map', () => {
  it('Space reveals, Space answers Good; Enter does the same', async () => {
    const fake = await setup();
    key({ key: ' ', code: 'Space' });
    expect(await screen.findByRole('group', { name: 'Rate your answer' })).toBeTruthy();
    key({ key: ' ', code: 'Space' });
    await waitFor(() => {
      expect(fake.last('study.answer')).toMatchObject({ cardId: 1, rating: 3 });
    });
    await screen.findByRole('button', { name: 'Show answer' });
    key({ key: 'Enter', code: 'Enter' });
    await screen.findByRole('group', { name: 'Rate your answer' });
    key({ key: 'Enter', code: 'Enter' });
    await waitFor(() => {
      expect(fake.last('study.answer')).toMatchObject({ cardId: 2, rating: 3 });
    });
  });

  it.each([
    ['1', 1],
    ['2', 2],
    ['3', 3],
    ['4', 4],
  ] as const)('key %s rates %i after the reveal, not before', async (digit, rating) => {
    const fake = await setup();
    key({ key: digit, code: `Digit${digit}` });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fake.last('study.answer')).toBeUndefined();
    key({ key: ' ', code: 'Space' });
    await screen.findByRole('group', { name: 'Rate your answer' });
    key({ key: digit, code: `Digit${digit}` });
    await waitFor(() => {
      expect(fake.last('study.answer')).toMatchObject({ rating });
    });
  });

  it('shows the four buttons with their intervals in their names, focusing Good', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }));
    const group = await screen.findByRole('group', { name: 'Rate your answer' });
    const names = [...group.querySelectorAll('button')].map((b) => b.textContent);
    expect(names).toEqual(['Again<1m', 'Hard6m', 'Good1d', 'Easy4d']);
    expect(screen.getByRole('button', { name: /Good/ })).toBe(document.activeElement);
    expect(screen.getByRole('region', { name: 'Card' })).toBeTruthy();
  });

  it.each([
    [{ key: '-' }, 'study.bury', { cardId: 1 }],
    [{ key: '=' }, 'study.bury', { noteId: 500 }],
    [{ key: '@', shiftKey: true }, 'study.suspend', { cardId: 1 }],
    [{ key: '!', shiftKey: true }, 'study.suspend', { noteId: 500 }],
    [{ key: '1', code: 'Digit1', ctrlKey: true }, 'study.flag', { cardId: 1, flag: 1 }],
    [{ key: '7', code: 'Digit7', ctrlKey: true }, 'study.flag', { cardId: 1, flag: 7 }],
    [{ key: '¡', code: 'Digit1', altKey: true }, 'study.flag', { cardId: 1, flag: 1 }],
    [{ key: '4', code: 'Digit4', altKey: true }, 'study.flag', { cardId: 1, flag: 4 }],
    [{ key: 'z', ctrlKey: true }, 'undo', undefined],
    [{ key: 'z', metaKey: true }, 'undo', undefined],
  ] as const)('%j calls %s', async (init, method, params) => {
    const fake = await setup();
    key(init);
    await waitFor(() => {
      expect(fake.calls.some((c) => c.method === method)).toBe(true);
    });
    expect(fake.last(method)).toEqual(params);
  });

  it('Ctrl+8 and digits with Ctrl before the reveal do not rate', async () => {
    const fake = await setup();
    key({ key: '8', code: 'Digit8', ctrlKey: true });
    key({ key: ' ', code: 'Space' });
    await screen.findByRole('group', { name: 'Rate your answer' });
    key({ key: '2', code: 'Digit2', ctrlKey: true });
    await waitFor(() => {
      expect(fake.last('study.flag')).toEqual({ cardId: 1, flag: 2 });
    });
    expect(fake.last('study.answer')).toBeUndefined();
  });

  it('Escape goes back to the deck overview', async () => {
    await setup();
    key({ key: 'Escape' });
    await waitFor(() => {
      expect(routeStore().route.value.path).toBe('deck/12');
    });
  });

  it('the review menu offers the same actions', async () => {
    const fake = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Mark note' }));
    await waitFor(() => {
      expect(fake.last('study.mark')).toEqual({ cardId: 1 });
    });
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Flag: Green' }));
    await waitFor(() => {
      expect(fake.last('study.flag')).toEqual({ cardId: 1, flag: 3 });
    });
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect((await screen.findByRole('menuitem', { name: 'Card info' })).getAttribute('href')).toContain('browse');
    fireEvent.click(screen.getByRole('button', { name: 'Undo answer' }));
    await waitFor(() => {
      expect(fake.calls.some((c) => c.method === 'undo')).toBe(true);
    });
  });

  it('shows the deck name and the counts, announced politely', async () => {
    const { calls } = await setup();
    expect(await screen.findByText('Languages::German')).toBeTruthy();
    // The name comes with study.start: decks.overview would build the queue a second time (#63).
    expect(calls.map((c) => c.method)).not.toContain('decks.overview');
    const counts = screen.getByRole('status', { name: 'Cards left' });
    expect(counts.getAttribute('aria-live')).toBe('polite');
    expect(counts.textContent).toBe('312');
  });
});
