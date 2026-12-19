// State of the Optimise control (FR-087): idle, running with progress, the result waiting for the
// user's choice, or the refusal for too few reviews. The result is saved only on confirmation,
// through the options store (presets.save, undoable).
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { toRecallError } from '../../../../shared/errors';
import type { Progress } from '../../../../shared/rpc';
import type { RpcClient } from '../../../state/rpcClient';
import type { OptimizeResult } from '../../../../worker/services/fsrsOptimize';
import type { OptionsStore } from '../optionsStore';

export type OptimizePhase =
  | { name: 'idle' }
  | { name: 'running'; progress: Progress | null }
  | { name: 'result'; result: OptimizeResult }
  | { name: 'tooFew'; min: number; reviews: number };

export interface OptimizeStore {
  readonly phase: ReadonlySignal<OptimizePhase>;
  run(presetId: number): Promise<void>;
  cancel(): void;
  /** Writes the parameters into the form and saves the preset; true when saved. */
  use(): Promise<boolean>;
  dismiss(): void;
}

/** Four decimals, as Anki shows optimised parameters. */
export const formatParams = (params: readonly number[]): string =>
  params.map((value) => String(Math.round(value * 10_000) / 10_000)).join(', ');

export function createOptimizeStore(rpc: RpcClient, options: OptionsStore): OptimizeStore {
  const phase = signal<OptimizePhase>({ name: 'idle' });
  let running: AbortController | null = null;

  return {
    phase: computed(() => phase.value),

    async run(presetId) {
      running?.abort();
      const own = new AbortController();
      running = own;
      phase.value = { name: 'running', progress: null };
      try {
        const result = await rpc.call<OptimizeResult>(
          'fsrs.optimize',
          { presetId },
          {
            signal: own.signal,
            onProgress: (progress) => {
              if (running === own) phase.value = { name: 'running', progress };
            },
          },
        );
        if (running === own) phase.value = { name: 'result', result };
      } catch (error) {
        if (running !== own) return;
        const recall = toRecallError(error);
        const details = recall.details as { min?: unknown; reviews?: unknown } | undefined;
        if (recall.code === 'VALIDATION' && typeof details?.min === 'number' && typeof details.reviews === 'number') {
          phase.value = { name: 'tooFew', min: details.min, reviews: details.reviews };
          return;
        }
        phase.value = { name: 'idle' };
        if (recall.code !== 'CANCELLED') throw recall;
      } finally {
        if (running === own) running = null;
      }
    },

    cancel() {
      running?.abort();
    },

    async use() {
      const current = phase.value;
      if (current.name !== 'result') return false;
      options.set('fsrsParams', formatParams(current.result.params));
      const saved = await options.save();
      if (saved) phase.value = { name: 'idle' };
      return saved;
    },

    dismiss() {
      phase.value = { name: 'idle' };
    },
  };
}
