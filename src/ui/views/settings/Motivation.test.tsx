// IU-054 (FR-139, FR-144): Settings › Motivation: the switch and the streak pause.
import { signal } from '@preact/signals';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { MotivationToday } from '../../../worker/services/motivation';
import { createMotivationStore } from '../../state/motivationStore';
import type { RpcClient } from '../../state/rpcClient';
import { flush } from '../../state/testing';
import { Motivation } from './Motivation';

const TODAY: MotivationToday = {
  enabled: true,
  day: 1,
  done: { learn: 0, review: 0, new: 0 },
  remaining: { learn: 0, review: 0, new: 0 },
  state: 'nothingDue',
  streak: { current: 3, best: 3, restDays: 0, paused: false },
};

function setup(enabledAtStart = true) {
  const enabled = signal(enabledAtStart);
  const calls: Array<[string, unknown]> = [];
  let paused = false;
  const rpc = {
    call: (method: string, params: { paused?: boolean }) => {
      calls.push([method, params]);
      if (method === 'motivation.pause') paused = params.paused ?? false;
      return Promise.resolve({ ...TODAY, streak: { ...TODAY.streak, paused } });
    },
  } as unknown as RpcClient;
  const settings = {
    motivation: enabled,
    setMotivation: (value: boolean) => {
      calls.push(['setMotivation', value]);
      enabled.value = value;
      return Promise.resolve();
    },
  };
  const store = createMotivationStore({ enabled, now: () => 5 });
  return { rpc, calls, settings, store, enabled };
}

afterEach(() => {
  cleanup();
});

describe('Settings › Motivation', () => {
  it('switches the features off and on', async () => {
    const { rpc, calls, settings, store } = setup();
    render(<Motivation rpc={rpc} settings={settings} store={store} />);
    const box = screen.getByRole('checkbox', { name: 'Show the daily goal, streak and achievements' });
    expect((box as HTMLInputElement).checked).toBe(true);
    fireEvent.change(box, { target: { checked: false } });
    await flush();
    expect(calls).toContainEqual(['setMotivation', false]);
    expect(screen.queryByRole('button', { name: 'Pause streak' })).toBeNull();
  });

  it('pauses and resumes the streak', async () => {
    const { rpc, calls, settings, store } = setup();
    render(<Motivation rpc={rpc} settings={settings} store={store} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pause streak' }));
    expect(await screen.findByRole('button', { name: 'Resume streak' })).toBeTruthy();
    expect(calls).toContainEqual(['motivation.pause', { paused: true, now: 5 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Resume streak' }));
    expect(await screen.findByRole('button', { name: 'Pause streak' })).toBeTruthy();
  });
});
