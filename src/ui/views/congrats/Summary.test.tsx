// IU-054 (FR-140, FR-143, BR-074, API-028): the session summary on the congratulations screen.
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { RpcClient } from '../../state/rpcClient';
import { Summary } from './Summary';

function rpcWith(result: unknown) {
  const calls: Array<[string, unknown]> = [];
  const rpc = {
    call: (method: string, params: unknown) => {
      calls.push([method, params]);
      return Promise.resolve(result);
    },
  } as unknown as RpcClient;
  return { rpc, calls };
}

const session = {
  enabled: true,
  answers: 12,
  timeMs: 5 * 60_000,
  reviewAnswers: 8,
  reviewCorrect: 7,
  intervalGainDays: 43,
  unlocked: [{ id: 'firstMature', at: 1 }],
};

afterEach(() => {
  cleanup();
});

describe('Summary', () => {
  it('asks for the session of the deck since it started and shows every figure', async () => {
    const { rpc, calls } = rpcWith(session);
    render(<Summary rpc={rpc} deckId={3} since={1234} />);
    expect(await screen.findByText('12 cards in 5 minutes')).toBeTruthy();
    expect(calls[0]).toEqual(['motivation.session', { deckId: 3, since: 1234 }]);
    expect(screen.getByText('Correct on review: 88 %')).toBeTruthy();
    expect(screen.getByText('Memory strengthened: +43 days')).toBeTruthy();
    expect(screen.getByText('New: First card in long-term memory')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'This session' }).getAttribute('aria-live')).toBe('polite');
  });

  it('leaves out retention below 5 review answers, a zero gain, and counts short sessions', async () => {
    const { rpc } = rpcWith({ ...session, timeMs: 20_000, reviewAnswers: 4, intervalGainDays: 0, unlocked: [] });
    render(<Summary rpc={rpc} deckId={3} since={0} />);
    expect(await screen.findByText('12 cards in under a minute')).toBeTruthy();
    expect(screen.queryByText(/Correct on review/)).toBeNull();
    expect(screen.queryByText(/Memory strengthened/)).toBeNull();
    expect(screen.queryByText(/^New:/)).toBeNull();
  });

  it('shows nothing with the switch off, with no answers, or on an error', async () => {
    for (const result of [{ enabled: false }, { ...session, answers: 0 }]) {
      const { rpc } = rpcWith(result);
      const { container } = render(<Summary rpc={rpc} deckId={3} since={0} />);
      await Promise.resolve();
      await Promise.resolve();
      expect(container.textContent).toBe('');
      cleanup();
    }
    const failing = { call: () => Promise.reject(new Error('x')) } as unknown as RpcClient;
    const { container } = render(<Summary rpc={failing} deckId={3} since={0} />);
    await Promise.resolve();
    expect(container.textContent).toBe('');
  });
});
