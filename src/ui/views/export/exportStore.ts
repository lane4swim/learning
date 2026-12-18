// Export state (SCR-012, ADR-010): the chosen kind and options, the running export with progress
// and cancel, and the delivery outcome. Values are replaced, never mutated.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { toRecallError } from '../../../shared/errors';
import type { Progress } from '../../../shared/rpc';
import { isActivationError, type DeliveryOutcome } from '../../files/deliver';
import type { RpcClient } from '../../state/rpcClient';

export type ExportKind = 'backup' | 'text';

export interface ExportOptions {
  kind: ExportKind;
  includeMedia: boolean;
  /** TSV columns and HTML (FR-023); all on by default, as in export.run. */
  text: { html: boolean; notetype: boolean; deck: boolean; guid: boolean };
}

export interface ExportFile {
  blob: Blob;
  fileName: string;
}

export type ExportPhase =
  | { name: 'idle' }
  | { name: 'running'; progress: Progress | null }
  | { name: 'cancelled' }
  /** The file exists; `outcome` is how it reached the user, or why it did not yet. */
  | { name: 'done'; file: ExportFile; kind: ExportKind; outcome: DeliveryOutcome | 'needsTap' };

export type Deliver = (blob: Blob, fileName: string) => Promise<DeliveryOutcome>;

export interface ExportStore {
  readonly options: ReadonlySignal<ExportOptions>;
  readonly phase: ReadonlySignal<ExportPhase>;
  readonly running: ReadonlySignal<boolean>;
  setKind(kind: ExportKind): void;
  setIncludeMedia(value: boolean): void;
  setTextOption(key: keyof ExportOptions['text'], value: boolean): void;
  start(): Promise<void>;
  cancel(): void;
  /** Delivers the finished file again (after a refused share sheet or a closed picker). */
  save(): Promise<void>;
}

export const DEFAULT_OPTIONS: ExportOptions = {
  kind: 'backup',
  includeMedia: true,
  text: { html: true, notetype: true, deck: true, guid: true },
};

export function exportParams(options: ExportOptions): Record<string, unknown> {
  return options.kind === 'backup'
    ? { kind: 'backup', scope: 'collection', options: { includeMedia: options.includeMedia } }
    : { kind: 'text', scope: 'collection', options: { ...options.text } };
}

export function createExportStore(
  rpc: RpcClient,
  deliver: Deliver,
  reportError: (error: unknown) => void,
): ExportStore {
  const options = signal<ExportOptions>(DEFAULT_OPTIONS);
  const phase = signal<ExportPhase>({ name: 'idle' });
  let controller: AbortController | null = null;

  /** A backup the user received counts as saved for the backup reminder (FR-118, backup.markSaved). */
  function noteSaved(kind: ExportKind, outcome: DeliveryOutcome): void {
    if (kind !== 'backup' || outcome === 'cancelled') return;
    rpc.call('backup.markSaved').catch(reportError);
  }

  async function handOver(file: ExportFile, kind: ExportKind): Promise<void> {
    try {
      const outcome = await deliver(file.blob, file.fileName);
      phase.value = { name: 'done', file, kind, outcome };
      noteSaved(kind, outcome);
    } catch (error) {
      phase.value = { name: 'done', file, kind, outcome: 'needsTap' };
      if (!isActivationError(error)) reportError(error);
    }
  }

  return {
    options: computed(() => options.value),
    phase: computed(() => phase.value),
    running: computed(() => phase.value.name === 'running'),
    setKind(kind) {
      options.value = { ...options.value, kind };
    },
    setIncludeMedia(value) {
      options.value = { ...options.value, includeMedia: value };
    },
    setTextOption(key, value) {
      options.value = { ...options.value, text: { ...options.value.text, [key]: value } };
    },
    async start() {
      if (controller) return;
      const own = new AbortController();
      controller = own;
      phase.value = { name: 'running', progress: null };
      const { kind } = options.value;
      try {
        const file = await rpc.call<ExportFile>('export.run', exportParams(options.value), {
          signal: own.signal,
          onProgress: (progress) => {
            if (controller === own) phase.value = { name: 'running', progress };
          },
        });
        controller = null;
        await handOver(file, kind);
      } catch (error) {
        controller = null;
        if (toRecallError(error).code === 'CANCELLED') {
          phase.value = { name: 'cancelled' };
          return;
        }
        phase.value = { name: 'idle' };
        reportError(error);
      }
    },
    cancel() {
      controller?.abort();
    },
    async save() {
      const current = phase.value;
      if (current.name === 'done') await handOver(current.file, current.kind);
    },
  };
}
