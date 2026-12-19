// State of the deck options screen (SCR-008): the preset being edited, the presets list, the
// form values and their inline errors, and the FSRS switch with its memory-state computation.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { Preset } from '../../../domain/model/types';
import type { OptionIssue } from '../../../domain/scheduler/validateOptions';
import { RecallError, toRecallError } from '../../../shared/errors';
import type { Progress } from '../../../shared/rpc';
import type { RpcClient } from '../../state/rpcClient';
import type { PresetDetails, PresetSummary, SaveResult } from '../../../worker/services/presets';
import { fieldOf, fromForm, toForm, type FormValues } from './form';

export interface ComputeResult {
  cards: number;
  fromHistory: number;
  fromSm2: number;
  none: number;
}

export type FsrsPhase =
  { name: 'idle' } | { name: 'computing'; progress: Progress | null } | { name: 'done'; result: ComputeResult };

export type LoadStatus = 'loading' | 'ready' | 'notFound' | 'error';

export interface OptionsStore {
  readonly status: ReadonlySignal<LoadStatus>;
  readonly details: ReadonlySignal<PresetDetails | null>;
  readonly presets: ReadonlySignal<readonly PresetSummary[]>;
  readonly values: ReadonlySignal<FormValues>;
  /** Inline errors by form field; shown after a save attempt or a server refusal. */
  readonly errors: ReadonlySignal<Readonly<Record<string, string>>>;
  readonly warnings: ReadonlySignal<Readonly<Record<string, string>>>;
  readonly dirty: ReadonlySignal<boolean>;
  readonly busy: ReadonlySignal<boolean>;
  readonly fsrs: ReadonlySignal<FsrsPhase>;
  load(presetId: number): Promise<void>;
  set(key: string, value: string | boolean): void;
  /** Validates and saves; returns false (and shows the errors) when something is invalid. */
  save(): Promise<boolean>;
  /** Clone of the current preset, or of the stock defaults; returns the new id. */
  clone(name: string, fromDefaults: boolean): Promise<number>;
  remove(): Promise<void>;
  /** Assigns a deck to the current preset, or back to the default preset. */
  assign(deckId: number, use: boolean): Promise<void>;
  setFsrs(enabled: boolean): Promise<void>;
  cancelCompute(): void;
}

const byField = (issues: readonly OptionIssue[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const issue of issues) out[fieldOf(issue)] ??= issue.message;
  return out;
};

export const DEFAULT_PRESET_ID = 1;

export function createOptionsStore(rpc: RpcClient): OptionsStore {
  const status = signal<LoadStatus>('loading');
  const details = signal<PresetDetails | null>(null);
  const presets = signal<readonly PresetSummary[]>([]);
  const values = signal<FormValues>({});
  const saved = signal<FormValues>({});
  const errors = signal<Record<string, string>>({});
  const warnings = signal<Record<string, string>>({});
  const busy = signal(false);
  const fsrs = signal<FsrsPhase>({ name: 'idle' });
  let loadSeq = 0;
  let compute: AbortController | null = null;

  function show(preset: Preset): void {
    const form = toForm(preset);
    values.value = form;
    saved.value = form;
    errors.value = {};
    warnings.value = {};
  }

  async function refresh(presetId: number, keepForm: boolean): Promise<void> {
    const seq = ++loadSeq;
    const [got, list] = await Promise.all([
      rpc.call<PresetDetails>('presets.get', { presetId }),
      rpc.call<PresetSummary[]>('presets.list'),
    ]);
    if (seq !== loadSeq) return;
    details.value = got;
    presets.value = list;
    if (!keepForm) show(got.preset);
    status.value = 'ready';
  }

  async function guarded<T>(run: () => Promise<T>): Promise<T> {
    busy.value = true;
    try {
      return await run();
    } finally {
      busy.value = false;
    }
  }

  const current = (): Preset => {
    const preset = details.value?.preset;
    if (!preset) throw new RecallError('NOT_FOUND', 'No preset loaded');
    return preset;
  };

  return {
    status: computed(() => status.value),
    details: computed(() => details.value),
    presets: computed(() => presets.value),
    values: computed(() => values.value),
    errors: computed(() => errors.value),
    warnings: computed(() => warnings.value),
    dirty: computed(() => JSON.stringify(values.value) !== JSON.stringify(saved.value)),
    busy: computed(() => busy.value),
    fsrs: computed(() => fsrs.value),

    async load(presetId) {
      status.value = 'loading';
      fsrs.value = { name: 'idle' };
      try {
        await refresh(presetId, false);
      } catch (error) {
        const recall = toRecallError(error);
        status.value = recall.code === 'NOT_FOUND' ? 'notFound' : 'error';
      }
    },

    set(key, value) {
      values.value = { ...values.value, [key]: value };
      if (key in errors.value) {
        errors.value = Object.fromEntries(Object.entries(errors.value).filter(([field]) => field !== key));
      }
    },

    save() {
      return guarded(async () => {
        const result = fromForm(current(), values.value);
        warnings.value = byField(result.warnings);
        if (result.errors.length > 0) {
          errors.value = byField(result.errors);
          return false;
        }
        try {
          const response = await rpc.call<SaveResult>('presets.save', { preset: result.preset });
          await refresh(response.preset.id, true);
          show(response.preset);
          warnings.value = byField(response.warnings);
          return true;
        } catch (error) {
          const recall = toRecallError(error);
          const issues = (recall.details as { errors?: OptionIssue[] } | undefined)?.errors;
          if (recall.code === 'VALIDATION' && Array.isArray(issues)) {
            errors.value = byField(issues);
            return false;
          }
          throw recall;
        }
      });
    },

    clone(name, fromDefaults) {
      return guarded(async () => {
        const params = fromDefaults ? { name } : { presetId: current().id, name };
        const preset = await rpc.call<Preset>('presets.clone', params);
        return preset.id;
      });
    },

    remove() {
      return guarded(async () => {
        await rpc.call('presets.delete', { presetId: current().id });
      });
    },

    assign(deckId, use) {
      return guarded(async () => {
        const presetId = use ? current().id : DEFAULT_PRESET_ID;
        const shown = details.value;
        // Shown at once; the reload below (also after a failure) brings the stored state back.
        if (shown) {
          details.value = { ...shown, decks: shown.decks.map((d) => (d.id === deckId ? { ...d, presetId } : d)) };
        }
        try {
          await rpc.call('presets.assign', { presetId, deckIds: [deckId] });
        } finally {
          await refresh(current().id, true);
        }
      });
    },

    async setFsrs(enabled) {
      await guarded(async () => {
        const shown = details.value;
        if (shown) details.value = { ...shown, fsrs: enabled };
        try {
          await rpc.call('presets.setFsrs', { enabled });
        } finally {
          await refresh(current().id, true);
        }
      });
      if (!enabled) {
        fsrs.value = { name: 'idle' };
        return;
      }
      const own = new AbortController();
      compute = own;
      fsrs.value = { name: 'computing', progress: null };
      try {
        const result = await rpc.call<ComputeResult>('fsrs.computeStates', undefined, {
          signal: own.signal,
          onProgress: (progress) => {
            if (compute === own) fsrs.value = { name: 'computing', progress };
          },
        });
        if (compute === own) fsrs.value = { name: 'done', result };
      } catch (error) {
        if (compute === own) fsrs.value = { name: 'idle' };
        const recall = toRecallError(error);
        if (recall.code !== 'CANCELLED') throw recall;
      } finally {
        if (compute === own) compute = null;
      }
    },

    cancelCompute() {
      compute?.abort();
    },
  };
}
