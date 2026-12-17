// TC-136 RPC client and latest-wins; TC-140 worker crash and restart (plan IU-033).
import { describe, expect, it } from 'vitest';
import { RecallError } from '../../shared/errors';
import { createRpcClient, latestWins } from './rpcClient';
import { FakeWorker, flush } from './testing';

function setup() {
  const workers: FakeWorker[] = [];
  const rpc = createRpcClient({
    spawn: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker.handle();
    },
  });
  const current = (): FakeWorker => {
    const worker = workers[workers.length - 1];
    if (!worker) throw new Error('no worker');
    return worker;
  };
  return { rpc, workers, current };
}

describe('TC-136 RPC client', () => {
  it('matches responses to calls by id, whatever their order', async () => {
    const { rpc, current } = setup();
    const a = rpc.call('decks.tree', { n: 1 });
    const b = rpc.call('decks.tree', { n: 2 });
    const [ra, rb] = current().requests();
    if (!ra || !rb) throw new Error('requests missing');
    current().resolve(rb.id, 'second');
    current().resolve(ra.id, 'first');
    expect(await a).toBe('first');
    expect(await b).toBe('second');
  });

  it('rejects with the coded RecallError of the response', async () => {
    const { rpc, current } = setup();
    const call = rpc.call('decks.create', { name: '' });
    current().reject(current().lastRequest().id, new RecallError('VALIDATION', 'bad', { field: 'name' }));
    await expect(call).rejects.toMatchObject({ code: 'VALIDATION', details: { field: 'name' } });
  });

  it('forwards worker events to listeners', () => {
    const { rpc, current } = setup();
    const seen: unknown[] = [];
    rpc.onEvent((e) => seen.push(e));
    current().emit({ event: 'lock', state: 'read-only' });
    expect(seen).toEqual([{ event: 'lock', state: 'read-only' }]);
  });

  it('latest-wins: an older response that arrives after a newer one is ignored and its call is aborted', async () => {
    const latest = latestWins<string>();
    const resolvers: Array<(v: string) => void> = [];
    const signals: AbortSignal[] = [];
    const load = (signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<string>((resolve) => resolvers.push(resolve));
    };
    const older = latest(load);
    const newer = latest(load);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    resolvers[1]?.('new');
    resolvers[0]?.('old');
    expect(await newer).toEqual({ current: true, value: 'new' });
    expect(await older).toEqual({ current: false });
  });

  it('latest-wins with the RPC client cancels the stale request in the worker', async () => {
    const { rpc, current } = setup();
    const latest = latestWins<unknown>();
    void latest((signal) => rpc.call('search.run', { q: 'a' }, { signal }));
    const first = current().lastRequest('search.run').id;
    void latest((signal) => rpc.call('search.run', { q: 'ab' }, { signal }));
    await flush();
    expect(current().sent).toContainEqual({ cancel: first });
  });
});

describe('TC-140 worker crash', () => {
  it('rejects the pending call with INTERNAL, restarts the worker and tells listeners', async () => {
    const { rpc, workers, current } = setup();
    const restarts: unknown[] = [];
    rpc.onRestart((error) => restarts.push(error));
    const pending = rpc.call('study.answer', { ease: 3 });
    const first = current();
    first.crash(new Error('out of memory'));
    await expect(pending).rejects.toMatchObject({ code: 'INTERNAL' });
    expect(first.terminated).toBe(true);
    expect(workers).toHaveLength(2);
    expect(restarts).toHaveLength(1);
  });

  it('sends later calls to the new worker and forwards its events', async () => {
    const { rpc, workers, current } = setup();
    const seen: unknown[] = [];
    rpc.onEvent((e) => seen.push(e));
    workers[0]?.crash();
    const call = rpc.call('collection.open', {});
    expect(workers[0]?.requests()).toHaveLength(0);
    current().resolve(current().lastRequest().id, { created: false });
    expect(await call).toEqual({ created: false });
    current().emit({ event: 'ready', lock: 'writer', database: 'recall-1' });
    workers[0]?.emit({ event: 'lock', state: 'read-only' }); // a dead worker is ignored
    expect(seen).toEqual([{ event: 'ready', lock: 'writer', database: 'recall-1' }]);
  });

  it('does not restart after an explicit terminate', () => {
    const { rpc, workers } = setup();
    rpc.terminate();
    workers[0]?.crash();
    expect(workers).toHaveLength(1);
  });
});
