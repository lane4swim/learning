// IU-054 (FR-138, FR-139; D-78): the goal line above the deck tree and the filled dots of the
// brand motif follow the motivation store; nothing shows while it is empty.
import { signal } from '@preact/signals';
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { MotivationToday } from '../../../worker/services/motivation';
import { BrandHeader } from '../brand/BrandHeader';
import { createMotivationStore, type MotivationStore } from '../../state/motivationStore';
import type { RpcClient } from '../../state/rpcClient';
import { GoalLine } from './GoalLine';

const base: MotivationToday = {
  enabled: true,
  day: 200,
  done: { learn: 1, review: 3, new: 0 },
  remaining: { learn: 1, review: 1, new: 2 },
  state: 'goal',
  streak: { current: 4, best: 9, restDays: 1, paused: false },
};

async function storeWith(today: MotivationToday | { enabled: false }): Promise<MotivationStore> {
  const rpc = { call: () => Promise.resolve(today) } as unknown as RpcClient;
  const store = createMotivationStore({ enabled: signal(true), now: () => 0 });
  await store.refresh(rpc);
  return store;
}

afterEach(() => {
  cleanup();
});

describe('GoalLine', () => {
  it('shows the progress, the streak and the rest days', async () => {
    render(<GoalLine store={await storeWith(base)} />);
    const line = screen.getByRole('region', { name: "Today's goal" });
    expect(line.textContent).toContain('4 of 8 done today');
    expect(line.textContent).toContain('4 days in a row');
    expect(line.textContent).toContain('1 rest day saved');
  });

  it('says done for today, and nothing due', async () => {
    render(
      <GoalLine store={await storeWith({ ...base, state: 'done', remaining: { learn: 0, review: 0, new: 0 } })} />,
    );
    expect(screen.getByText('Done for today.')).toBeTruthy();
    cleanup();
    render(
      <GoalLine
        store={await storeWith({
          ...base,
          state: 'nothingDue',
          done: { learn: 0, review: 0, new: 0 },
          remaining: { learn: 0, review: 0, new: 0 },
        })}
      />,
    );
    expect(screen.getByText('Nothing due today.')).toBeTruthy();
  });

  it('shows a broken streak as a fresh start and a paused streak as paused', async () => {
    render(
      <GoalLine store={await storeWith({ ...base, streak: { current: 0, best: 9, restDays: 0, paused: false } })} />,
    );
    expect(screen.getByRole('region').textContent).toContain('A fresh start. Your best: 9 days.');
    expect(screen.getByRole('region').textContent).not.toMatch(/lost|broken|missed/i);
    cleanup();
    render(<GoalLine store={await storeWith({ ...base, streak: { ...base.streak, paused: true } })} />);
    expect(screen.getByRole('region').textContent).toContain('4 days in a row · Streak paused');
  });

  it('renders nothing while the store is empty', async () => {
    const { container } = render(<GoalLine store={await storeWith({ enabled: false })} />);
    expect(container.textContent).toBe('');
  });

  it('keeps its dots decorative', async () => {
    const { container } = render(<GoalLine store={await storeWith(base)} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('[data-share]').length).toBe(3);
  });
});

describe('BrandHeader dots (D-78, FR-138)', () => {
  it('fills the three motif dots with the new, learning and review shares', async () => {
    const { container } = render(<BrandHeader motivation={await storeWith(base)} />);
    const shares = [...container.querySelectorAll('.brand__motif [data-share]')].map((n) =>
      n.getAttribute('data-share'),
    );
    expect(shares).toEqual(['0', '0.5', '0.75']);
    expect(container.querySelector('.brand__motif')?.classList.contains('brand__motif--goal')).toBe(true);
  });

  it('keeps the plain motif without a goal', async () => {
    const { container } = render(<BrandHeader motivation={await storeWith({ enabled: false })} />);
    expect(container.querySelectorAll('.brand__motif [data-share]').length).toBe(0);
    expect(container.querySelectorAll('.brand__motif circle').length).toBe(3);
    expect(screen.getByRole('heading', { level: 1, name: 'Rekal' })).toBeTruthy();
  });
});
