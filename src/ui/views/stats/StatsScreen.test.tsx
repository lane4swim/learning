// SCR-009 (AC-IU-048-2): the statistics screen renders every panel from stats.get with tables as
// text alternatives, and reloads for a new scope and range. Plan IU-048.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { RpcProvider } from '../../app/RpcContext';
import type { RpcClient } from '../../state/rpcClient';
import type { DeckNode } from '../../../worker/services/decks';
import { loadCharts, StatsScreen } from './StatsScreen';
import type { Stats } from './statsStore';

const buckets = (n: number) => Array.from({ length: n }, (_, i) => ({ from: i * 10, to: i * 10 + 9, count: i }));

function stats(range: Stats['range'], deckId: number | null): Stats {
  const days = range === '1m' ? 30 : range === '3m' ? 90 : 365;
  return {
    scope: { deckId, deckIds: deckId === null ? [] : [deckId] },
    range,
    day: 200,
    today: {
      studied: 12,
      timeMs: 300_000,
      again: 3,
      introduced: 4,
      youngCorrect: 5,
      youngTotal: 6,
      matureCorrect: 2,
      matureTotal: 3,
    },
    forecast: Array.from({ length: days }, (_, i) => i % 3),
    overdue: 2,
    reviews: Array.from({ length: days }, (_, i) => ({
      offset: i - days + 1,
      count: i % 2,
      timeMs: 1000,
      byType: [0, i % 2, 0, 0, 0] as [number, number, number, number, number],
    })),
    heatmap: Array.from({ length: 365 }, (_, i) => i % 5),
    counts: {
      new: 10,
      learning: 2,
      relearning: 1,
      young: deckId === null ? 30 : 3,
      mature: 40,
      suspended: 1,
      buried: 0,
    },
    intervals: buckets(13),
    ease: buckets(7),
    difficulty: buckets(10),
  };
}

const TREE: DeckNode[] = [
  {
    id: 5,
    name: 'Spanish',
    label: 'Spanish',
    dyn: 0,
    collapsed: false,
    hasCards: true,
    counts: { new: 0, learn: 0, review: 0 },
    children: [],
  } as unknown as DeckNode,
];

function fakeRpc() {
  const calls: Array<{ method: string; params: unknown }> = [];
  const rpc = {
    call(method: string, params?: unknown) {
      calls.push({ method, params });
      if (method === 'decks.tree') return Promise.resolve(TREE);
      const p = params as { deckId?: number; range: Stats['range'] };
      return Promise.resolve(stats(p.range, p.deckId ?? null));
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  } as unknown as RpcClient;
  return { rpc, calls };
}

afterEach(cleanup);

describe('StatsScreen', () => {
  it('renders every panel with text alternatives', async () => {
    await loadCharts();
    const { rpc } = fakeRpc();
    render(
      <RpcProvider rpc={rpc}>
        <StatsScreen now={() => Date.UTC(2027, 5, 1)} />
      </RpcProvider>,
    );
    for (const name of [
      'Today',
      'Forecast',
      'Reviews',
      'Calendar',
      'Card counts',
      'Intervals',
      'Ease and difficulty',
    ]) {
      expect(await screen.findByRole('region', { name })).toBeTruthy();
    }
    expect(screen.getByText('Studied 12 cards in 5 minutes.')).toBeTruthy();
    expect(screen.getByText('Due tomorrow: 1. Due in this range: 30. Overdue: 2.')).toBeTruthy();
    expect(screen.getByText('84 cards in total.')).toBeTruthy();
    const forecast = screen.getByRole('table', { name: 'Cards due per day' });
    expect(forecast.querySelectorAll('tbody tr')).toHaveLength(30);
    for (const img of screen.getAllByRole('img')) expect(img.getAttribute('aria-label')).toMatch(/\S/);
    expect(screen.getAllByRole('img').length).toBeGreaterThanOrEqual(5);
  });

  it('asks for the statistics before the deck list of the scope picker (#62)', async () => {
    // The worker answers calls in order, and decks.tree builds every deck's queue: the panels
    // must not wait for the picker.
    const { rpc, calls } = fakeRpc();
    render(
      <RpcProvider rpc={rpc}>
        <StatsScreen />
      </RpcProvider>,
    );
    await screen.findByRole('option', { name: 'Spanish' });
    expect(calls.map((c) => c.method).slice(0, 2)).toEqual(['stats.get', 'decks.tree']);
  });

  it('reloads for another range and scope', async () => {
    const { rpc, calls } = fakeRpc();
    render(
      <RpcProvider rpc={rpc}>
        <StatsScreen />
      </RpcProvider>,
    );
    await screen.findByRole('region', { name: 'Forecast' });
    expect(calls.find((c) => c.method === 'stats.get')?.params).toEqual({ range: '1m' });

    fireEvent.click(screen.getByRole('radio', { name: '1 year' }));
    await waitFor(() => {
      expect(screen.getByRole('table', { name: 'Cards due per day' }).querySelectorAll('tbody tr')).toHaveLength(365);
    });
    expect(calls.at(-1)?.params).toEqual({ range: '1y' });

    await screen.findByRole('option', { name: 'Spanish' });
    fireEvent.change(screen.getByLabelText('Scope'), { target: { value: '5' } });
    await waitFor(() => {
      expect(screen.getByText('57 cards in total.')).toBeTruthy();
    });
    expect(calls.at(-1)?.params).toEqual({ deckId: 5, range: '1y' });
  });
});
