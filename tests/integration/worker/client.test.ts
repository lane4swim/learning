// Low-level worker client (src/ui/worker-client/): correlation, progress, cancel, errors, events.
import { describe, expect, it } from 'vitest';
import { RecallError } from '../../../src/shared/errors';
import type { MainToWorker, WorkerToMain } from '../../../src/shared/rpc';
import { createWorkerClient, type WorkerLike } from '../../../src/ui/worker-client/client';

function fakeWorker() {
  const sent: MainToWorker[] = [];
  let terminated = false;
  const worker: WorkerLike = {
    onmessage: null,
    postMessage(message: MainToWorker) {
      sent.push(message);
    },
    terminate() {
      terminated = true;
    },
  };
  return {
    worker,
    sent,
    isTerminated: () => terminated,
    reply(message: WorkerToMain) {
      worker.onmessage?.({ data: message } as MessageEvent<WorkerToMain>);
    },
  };
}

function lastRequestId(sent: MainToWorker[]): string {
  const last = sent.at(-1);
  if (!last || !('id' in last)) throw new Error('no request sent');
  return last.id;
}

describe('worker client', () => {
  it('correlates responses by id', async () => {
    const fake = fakeWorker();
    const client = createWorkerClient(fake.worker);
    const a = client.call('x.a', { n: 1 });
    const idA = lastRequestId(fake.sent);
    const b = client.call('x.b');
    const idB = lastRequestId(fake.sent);
    expect(idA).not.toBe(idB);
    fake.reply({ id: idB, ok: true, result: 'B' });
    fake.reply({ id: idA, ok: true, result: 'A' });
    expect(await a).toBe('A');
    expect(await b).toBe('B');
    expect(fake.sent[0]).toEqual({ id: idA, method: 'x.a', params: { n: 1 } });
  });

  it('rejects with a RecallError carrying the code', async () => {
    const fake = fakeWorker();
    const client = createWorkerClient(fake.worker);
    const call = client.call('x.fail');
    fake.reply({ id: lastRequestId(fake.sent), ok: false, error: { code: 'NOT_FOUND', message: 'gone' } });
    const error: unknown = await call.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RecallError);
    expect(error).toMatchObject({ code: 'NOT_FOUND', message: 'gone' });
  });

  it('delivers progress and sends cancel(id) when the signal aborts', async () => {
    const fake = fakeWorker();
    const client = createWorkerClient(fake.worker);
    const seen: number[] = [];
    const controller = new AbortController();
    const call = client.call('x.long', undefined, {
      onProgress: (p) => seen.push(p.done),
      signal: controller.signal,
    });
    const id = lastRequestId(fake.sent);
    fake.reply({ id, progress: { phase: 'p', done: 1, total: 2 } });
    controller.abort();
    expect(fake.sent.at(-1)).toEqual({ cancel: id });
    fake.reply({ id, ok: false, error: { code: 'CANCELLED', message: 'Cancelled' } });
    await expect(call).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(seen).toEqual([1]);
  });

  it('forwards worker events and rejects pending calls on terminate', async () => {
    const fake = fakeWorker();
    const client = createWorkerClient(fake.worker);
    const events: unknown[] = [];
    client.onEvent((e) => events.push(e));
    fake.reply({ event: 'lock', state: 'read-only' });
    expect(events).toEqual([{ event: 'lock', state: 'read-only' }]);
    const pending = client.call('x.never');
    client.terminate();
    expect(fake.isTerminated()).toBe(true);
    await expect(pending).rejects.toMatchObject({ code: 'INTERNAL' });
  });
});
