// Single writer via the Web Lock recall-db-writer; takeover by steal + BroadcastChannel (§11.4, FR-116).
import { RecallError } from '../../shared/errors';
import type { LockState } from '../../shared/rpc';
import type { WriterGuard } from './tx';

export const LOCK_NAME = 'recall-db-writer';

export interface TakeoverMessage {
  type: 'taken-over';
  by: string;
}

export interface WriterLock extends WriterGuard {
  readonly state: LockState;
  /** Requests the lock without waiting; with steal it takes the lock from the current holder. */
  acquire(options?: { steal?: boolean }): Promise<LockState>;
  onChange(listener: (state: LockState) => void): () => void;
  /** Releases the lock and closes the channel. */
  dispose(): void;
}

interface WriterLockOptions {
  /** Lock and channel name. Tests use their own names. */
  name?: string;
  instanceId?: string;
  locks?: LockManager;
  channel?: (name: string) => BroadcastChannel;
}

function isTakeover(value: unknown): value is TakeoverMessage {
  return typeof value === 'object' && value !== null && 'type' in value && value.type === 'taken-over';
}

export function createWriterLock({
  name = LOCK_NAME,
  instanceId = crypto.randomUUID(),
  locks = navigator.locks,
  channel: openChannel = (n) => new BroadcastChannel(n),
}: WriterLockOptions = {}): WriterLock {
  let state: LockState = 'read-only';
  let release: (() => void) | undefined;
  const listeners = new Set<(s: LockState) => void>();
  const channel = openChannel(name);

  function setState(next: LockState): void {
    if (next === state) return;
    state = next;
    for (const listener of [...listeners]) listener(next);
  }

  function lost(): void {
    release = undefined;
    setState('read-only');
  }

  channel.onmessage = (event: MessageEvent) => {
    if (isTakeover(event.data) && state === 'writer') lost();
  };

  return {
    get state() {
      return state;
    },
    acquire({ steal = false } = {}) {
      if (state === 'writer') return Promise.resolve(state);
      return new Promise<LockState>((resolve) => {
        const options: LockOptions = steal ? { steal: true } : { ifAvailable: true };
        let held = false;
        const ended = (): void => {
          if (held) lost();
        };
        locks
          .request(name, options, (lock) => {
            if (!lock) {
              resolve('read-only');
              return undefined;
            }
            held = true;
            setState('writer');
            if (steal) channel.postMessage({ type: 'taken-over', by: instanceId } satisfies TakeoverMessage);
            resolve('writer');
            return new Promise<void>((r) => {
              release = r;
            });
          })
          .then(ended, ended);
      });
    },
    assertWriter() {
      if (state !== 'writer') {
        throw new RecallError('DB_LOCKED_ELSEWHERE', 'Another tab holds the writer lock');
      }
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      release?.();
      lost();
      listeners.clear();
      channel.close();
    },
  };
}
