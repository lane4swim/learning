// TC-247 (AC-IU-052-2; FR-120…FR-123): the collection options and the theme take effect on the
// review screen. Show intervals off hides the interval labels, show remaining off hides the counts,
// the timebox reports "N cards in M minutes" once it has elapsed, and the dark theme renders the
// card with the night mode classes. Same setup as the review screen's own tests (StudyView.test).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderedCard } from '../../../domain/template/types';
import type { SettingsState } from '../../../worker/services/settings';
import { RpcProvider } from '../../app/RpcContext';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { settingsStore } from '../../state/settingsStore';
import { StudyScreen } from '../study/StudyScreen';

const front = (cardId: number): RenderedCard => ({
  cardId,
  side: 'front',
  html: `Front ${String(cardId)}`,
  css: '',
  bodyClasses: ['card'],
  audio: [],
  nextIntervals: ['<1m', '6m', '1d', '4d'],
});

const DEFAULTS: SettingsState = {
  settings: { theme: 'light', language: 'en' },
  options: {
    rollover: 4,
    learnAheadMinutes: 20,
    timeboxMinutes: 0,
    showIntervals: true,
    showRemaining: true,
    fsrs: false,
  },
};

function fakeRpc(state: SettingsState) {
  let card = 1;
  const handlers: Record<string, (params: unknown) => unknown> = {
    'settings.get': () => state,
    'study.start': () => ({ sessionId: 's', counts: { new: 3, learn: 1, review: 2 }, card: front(card) }),
    'decks.overview': () => ({
      id: 12,
      name: 'German',
      desc: '',
      dyn: 0,
      presetId: 1,
      hasCards: true,
      counts: { new: 3, learn: 1, review: 2 },
    }),
    'render.card': (p) => ({ ...front((p as { cardId: number }).cardId), side: 'back', html: 'Back side' }),
    'study.answer': () => {
      card += 1;
      return { counts: { new: 2, learn: 1, review: 2 }, next: front(card) };
    },
    'undo.peek': () => ({ label: 'study.answer' }),
  };
  const rpc: RpcClient = {
    call<T>(method: string, params?: unknown): Promise<T> {
      const handler = handlers[method];
      return handler ? Promise.resolve(handler(params) as T) : Promise.reject(new Error(`unexpected ${method}`));
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return rpc;
}

async function setup(change: {
  settings?: Partial<SettingsState['settings']>;
  options?: Partial<SettingsState['options']>;
}) {
  const rpc = fakeRpc({
    settings: { ...DEFAULTS.settings, ...change.settings },
    options: { ...DEFAULTS.options, ...change.options },
  });
  await settingsStore().load(rpc);
  const view = render(
    <RpcProvider rpc={rpc}>
      <StudyScreen deckId={12} />
    </RpcProvider>,
  );
  await screen.findByRole('button', { name: 'Show answer' });
  return view;
}

async function reveal() {
  fireEvent.click(screen.getByRole('button', { name: 'Show answer' }));
  return screen.findByRole('group', { name: 'Rate your answer' });
}

beforeEach(() => {
  routeStore().navigate({ name: 'study', params: { id: '12' } });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('TC-247 collection options on the review screen', () => {
  it('shows the intervals and the remaining counts by default', async () => {
    await setup({});
    expect(screen.getByRole('status', { name: 'Cards left' })).toBeTruthy();
    const group = await reveal();
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      'Again<1m',
      'Hard6m',
      'Good1d',
      'Easy4d',
    ]);
  });

  it('hides the interval labels when show intervals is off', async () => {
    await setup({ options: { showIntervals: false } });
    const group = await reveal();
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Again', 'Hard', 'Good', 'Easy']);
  });

  it('hides the remaining counts when show remaining is off', async () => {
    await setup({ options: { showRemaining: false } });
    expect(screen.queryByRole('status', { name: 'Cards left' })).toBeNull();
  });

  it('reports the cards studied each time the timebox elapses', async () => {
    const start = Date.now();
    const now = vi.spyOn(Date, 'now').mockReturnValue(start);
    await setup({ options: { timeboxMinutes: 1 } });
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Good/ }));
    await screen.findByRole('button', { name: 'Show answer' });
    expect(screen.queryByText(/cards? in/)).toBeNull();

    now.mockReturnValue(start + 61_000);
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Good/ }));
    expect(await screen.findByText('2 cards in 1 minute.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('2 cards in 1 minute.')).toBeNull();
  });

  it('renders the card in night mode with the dark theme, not with the light one', async () => {
    const view = await setup({ settings: { theme: 'dark' } });
    const classes = () =>
      view.container.querySelector('.cardview-card')?.shadowRoot?.querySelector('.recall-root')?.className ?? '';
    await waitFor(() => {
      expect(classes()).toContain('nightMode');
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    await settingsStore().load(fakeRpc(DEFAULTS));
    await waitFor(() => {
      expect(classes()).not.toContain('nightMode');
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
