// TC-137 async status helper (plan IU-033, §7.13 rule 6).
import { describe, expect, it } from 'vitest';
import { RecallError } from '../../shared/errors';
import { createAsync } from './asyncStatus';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('TC-137 async status', () => {
  it('goes idle → loading → idle and holds the value', async () => {
    const state = createAsync<number>();
    expect(state.status.value).toBe('idle');
    const d = deferred<number>();
    const run = state.run(() => d.promise);
    expect(state.status.value).toBe('loading');
    d.resolve(42);
    await run;
    expect(state.status.value).toBe('idle');
    expect(state.value.value).toBe(42);
    expect(state.error.value).toBeNull();
  });

  it('goes to error and holds the RPC error; the previous value stays', async () => {
    const state = createAsync<number>(1);
    const error = new RecallError('NOT_FOUND', 'gone');
    await state.run(() => Promise.reject(error));
    expect(state.status.value).toBe('error');
    expect(state.error.value).toBe(error);
    expect(state.value.value).toBe(1);
  });

  it('wraps unexpected errors as INTERNAL', async () => {
    const state = createAsync<number>();
    await state.run(() => Promise.reject(new TypeError('x')));
    expect(state.error.value).toMatchObject({ code: 'INTERNAL' });
  });

  it('AC-IU-033-1: keeps the newer result and reflects only the latest request', async () => {
    const state = createAsync<string>();
    const older = deferred<string>();
    const newer = deferred<string>();
    const first = state.run(() => older.promise);
    const second = state.run(() => newer.promise);
    newer.resolve('new');
    await second;
    expect(state.status.value).toBe('idle');
    older.resolve('old');
    await first;
    expect(state.value.value).toBe('new');
    expect(state.status.value).toBe('idle');
  });

  it('ignores a failure of a superseded request (e.g. its CANCELLED)', async () => {
    const state = createAsync<string>();
    const older = deferred<string>();
    const newer = deferred<string>();
    const first = state.run(() => older.promise);
    const second = state.run(() => newer.promise);
    older.reject(new RecallError('CANCELLED', 'Cancelled'));
    await first;
    expect(state.status.value).toBe('loading');
    newer.resolve('ok');
    await second;
    expect(state.status.value).toBe('idle');
    expect(state.error.value).toBeNull();
  });

  it('exposes read-only signals', () => {
    const state = createAsync<number>();
    expect(() => {
      (state.status as unknown as { value: string }).value = 'error';
    }).toThrow();
  });
});
