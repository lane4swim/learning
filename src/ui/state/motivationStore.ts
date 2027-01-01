// Today's goal and streak (FR-138, FR-139; API-027, API-030) as read-only signals for the brand
// motif, the goal line and Settings. Nothing polls: the deck list, the congratulations screen and
// Settings refresh it when they open, and a pause reloads it. Empty (null) while the switch is
// off (FR-144) or before the first answer; a failed refresh keeps the last value.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { dailyGoal, type DailyGoal } from '../../domain/motivation/goal';
import type { Streak } from '../../domain/motivation/streak';
import type { Disabled, MotivationToday } from '../../worker/services/motivation';
import type { RpcClient } from './rpcClient';
import { settingsStore } from './settingsStore';

export interface MotivationStore {
  /** Today's figures, or null while unknown or switched off. */
  readonly today: ReadonlySignal<MotivationToday | null>;
  /** The dots' shares and state (BR-072), or null like `today`. */
  readonly goal: ReadonlySignal<DailyGoal | null>;
  refresh(rpc: RpcClient): Promise<void>;
  setPaused(rpc: RpcClient, paused: boolean): Promise<void>;
}

export interface MotivationStoreDeps {
  /** The switch of FR-144 (default: the settings store's). */
  enabled?: ReadonlySignal<boolean>;
  now?: () => number;
}

export function createMotivationStore(deps: MotivationStoreDeps = {}): MotivationStore {
  const enabled = deps.enabled ?? settingsStore().motivation;
  const now = deps.now ?? Date.now;
  const raw = signal<MotivationToday | null>(null);
  let latest = 0;

  const today = computed(() => (enabled.value ? raw.value : null));
  const goal = computed(() => {
    const value = today.value;
    return value ? dailyGoal(value.done, value.remaining) : null;
  });

  async function refresh(rpc: RpcClient): Promise<void> {
    if (!enabled.value) return;
    latest += 1;
    const mine = latest;
    try {
      const result = await rpc.call<MotivationToday | Disabled>('motivation.today', { now: now() });
      if (mine === latest) raw.value = result.enabled ? result : null;
    } catch {
      // A failed refresh keeps the last value; the goal line is not worth an error message.
    }
  }

  return {
    today,
    goal,
    refresh,
    async setPaused(rpc, paused) {
      await rpc.call<Streak | Disabled>('motivation.pause', { paused, now: now() });
      await refresh(rpc);
    },
  };
}

let shared: MotivationStore | undefined;
/** The app's motivation store (created on first use). */
export function motivationStore(): MotivationStore {
  shared ??= createMotivationStore();
  return shared;
}
