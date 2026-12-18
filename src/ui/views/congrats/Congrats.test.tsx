// SCR-015 (FR-079): the congratulations screen names the next due day, found from the deck's
// counts at later days with as few probes as the doubling and halving search needs.
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { RpcClient } from '../../state/rpcClient';
import { Congrats, firstDueDay } from './Congrats';

const DAY = 86_400_000;
const NOW = 1_700_000_000_000;

function rpcDueAt(day: number | null): { rpc: RpcClient; probes: number[] } {
  const probes: number[] = [];
  const rpc: RpcClient = {
    call<T>(_method: string, params?: unknown): Promise<T> {
      const days = Math.round(((params as { now: number }).now - NOW) / DAY);
      probes.push(days);
      const due = day !== null && days >= day ? 1 : 0;
      return Promise.resolve({ counts: { new: 0, learn: 0, review: due } } as T);
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, probes };
}

afterEach(() => {
  cleanup();
});

describe('firstDueDay', () => {
  it.each([1, 2, 3, 7, 30, 100, 4096])('finds day %i', async (day) => {
    const probes: number[] = [];
    const found = await firstDueDay((days) => {
      probes.push(days);
      return Promise.resolve(days >= day);
    });
    expect(found).toBe(day);
    expect(probes.length).toBeLessThanOrEqual(26);
  });

  it('gives null when nothing is due within the limit', async () => {
    expect(await firstDueDay(() => Promise.resolve(false), 64)).toBeNull();
  });
});

describe('Congrats', () => {
  it('says tomorrow when cards are due on the next day', async () => {
    const { rpc, probes } = rpcDueAt(1);
    render(<Congrats rpc={rpc} deckId={3} now={() => NOW} />);
    expect(await screen.findByText('More cards are due tomorrow.')).toBeTruthy();
    expect(probes).toEqual([1]);
    expect(screen.getByRole('heading', { name: 'Congratulations!' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Deck overview' }).getAttribute('href')).toContain('deck/3');
  });

  it('counts the days to a later due day', async () => {
    const { rpc } = rpcDueAt(12);
    render(<Congrats rpc={rpc} deckId={3} now={() => NOW} />);
    expect(await screen.findByText('More cards are due in 12 days.')).toBeTruthy();
  });

  it('says when nothing is scheduled', async () => {
    const { rpc } = rpcDueAt(null);
    render(<Congrats rpc={rpc} deckId={3} now={() => NOW} />);
    expect(await screen.findByText('No more cards are scheduled in this deck.')).toBeTruthy();
  });
});
