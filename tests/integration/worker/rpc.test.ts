// TC-107 RPC envelope, TC-108 progress and cancel, plus the io dispatcher (plan IU-002).
import { describe, expect, it } from 'vitest';
import { RecallError } from '../../../src/shared/errors';
import { createDispatcher } from '../../../src/worker/rpc/dispatcher';
import { createIoMethods, discoverIoHandlers } from '../../../src/worker/rpc/methods/io';
import { discoverMethods, mergeMethods } from '../../../src/worker/rpc/registry';
import type { MethodTable, WorkerServices } from '../../../src/worker/rpc/types';
import { createInbox } from './helpers';

const services = {} as WorkerServices;

function setup(methods: MethodTable) {
  const inbox = createInbox();
  const dispatcher = createDispatcher({
    methods,
    services,
    post: (m) => {
      inbox.post(m);
    },
  });
  return { inbox, dispatcher };
}

describe('TC-107 RPC envelope', () => {
  const methods: MethodTable = {
    'echo.ok': (params) => ({ echoed: params }),
    'echo.coded': () => {
      throw new RecallError('VALIDATION', 'bad input', { field: 'name' });
    },
    'echo.crash': () => {
      throw new TypeError('boom');
    },
  };

  it('round-trips a registered method', async () => {
    const { inbox, dispatcher } = setup(methods);
    dispatcher.handle({ id: 'r1', method: 'echo.ok', params: { a: 1 } });
    expect(await inbox.response('r1')).toEqual({ id: 'r1', ok: true, result: { echoed: { a: 1 } } });
  });

  it('returns a coded error from a RecallError', async () => {
    const { inbox, dispatcher } = setup(methods);
    dispatcher.handle({ id: 'r2', method: 'echo.coded' });
    expect(await inbox.response('r2')).toEqual({
      id: 'r2',
      ok: false,
      error: { code: 'VALIDATION', message: 'bad input', details: { field: 'name' } },
    });
  });

  it('maps unexpected exceptions and unknown methods to INTERNAL', async () => {
    const { inbox, dispatcher } = setup(methods);
    dispatcher.handle({ id: 'r3', method: 'echo.crash' });
    dispatcher.handle({ id: 'r4', method: 'nope.missing' });
    expect(await inbox.response('r3')).toMatchObject({ ok: false, error: { code: 'INTERNAL' } });
    expect(await inbox.response('r4')).toMatchObject({ ok: false, error: { code: 'INTERNAL' } });
  });

  it('runs commands one at a time in arrival order', async () => {
    const order: string[] = [];
    const { inbox, dispatcher } = setup({
      'q.slow': async () => {
        order.push('slow:start');
        await new Promise((r) => setTimeout(r, 20));
        order.push('slow:end');
      },
      'q.fast': () => {
        order.push('fast');
      },
    });
    dispatcher.handle({ id: 'a', method: 'q.slow' });
    dispatcher.handle({ id: 'b', method: 'q.fast' });
    await inbox.response('b');
    expect(order).toEqual(['slow:start', 'slow:end', 'fast']);
  });
});

describe('TC-108 progress and cancel', () => {
  const methods: MethodTable = {
    'long.run': async (_params, ctx) => {
      for (let done = 1; done <= 100; done++) {
        ctx.throwIfCancelled();
        ctx.progress({ phase: 'work', done, total: 100 });
        await new Promise((r) => setTimeout(r, 1));
      }
      return 'finished';
    },
  };

  it('streams progress events in order before the result', async () => {
    const { inbox, dispatcher } = setup(methods);
    dispatcher.handle({ id: 'p1', method: 'long.run' });
    await inbox.response('p1');
    const progress = inbox.messages.filter((m) => 'progress' in m && m.id === 'p1');
    expect(progress).toHaveLength(100);
    expect(progress.map((m) => ('progress' in m ? m.progress.done : -1))).toEqual(
      Array.from({ length: 100 }, (_, i) => i + 1),
    );
  });

  it('ends a cancelled call with CANCELLED', async () => {
    const { inbox, dispatcher } = setup(methods);
    dispatcher.handle({ id: 'p2', method: 'long.run' });
    await new Promise((r) => setTimeout(r, 10));
    dispatcher.handle({ cancel: 'p2' });
    expect(await inbox.response('p2')).toMatchObject({ ok: false, error: { code: 'CANCELLED' } });
  });

  it('cancels a queued call before it starts', async () => {
    const { inbox, dispatcher } = setup(methods);
    dispatcher.handle({ id: 'p3', method: 'long.run' });
    dispatcher.handle({ id: 'p4', method: 'long.run' });
    dispatcher.handle({ cancel: 'p4' });
    expect(await inbox.response('p4')).toMatchObject({ ok: false, error: { code: 'CANCELLED' } });
    expect(inbox.messages.some((m) => 'progress' in m && m.id === 'p4')).toBe(false);
    expect(await inbox.response('p3')).toMatchObject({ ok: true });
  });
});

describe('io dispatcher (import.inspect / import.run / export.run)', () => {
  const methods = createIoMethods({
    backup: {
      priority: 10,
      detect: (file) => Promise.resolve((file.name ?? '').endsWith('.recall')),
      inspect: (params) => ({ kind: 'backup', seen: params }),
      run: () => 'restored',
    },
    text: {
      detect: () => Promise.resolve(true),
      inspect: () => ({ kind: 'text' }),
      export: (params) => ({ exported: params }),
    },
  });

  it('routes inspect to the first handler that detects the file, by priority', async () => {
    const { inbox, dispatcher } = setup(methods);
    const file = new File(['x'], 'b.recall');
    dispatcher.handle({ id: 'i1', method: 'import.inspect', params: { file } });
    dispatcher.handle({ id: 'i2', method: 'import.inspect', params: { file: new File(['a;b'], 'a.csv') } });
    expect(await inbox.response('i1')).toMatchObject({ ok: true, result: { kind: 'backup' } });
    expect(await inbox.response('i2')).toMatchObject({ ok: true, result: { kind: 'text' } });
  });

  it('routes run and export by kind and rejects unknown kinds with VALIDATION', async () => {
    const { inbox, dispatcher } = setup(methods);
    dispatcher.handle({ id: 'i3', method: 'import.run', params: { kind: 'backup', file: new File([], 'b.recall') } });
    dispatcher.handle({ id: 'i4', method: 'export.run', params: { kind: 'text', scope: 'all' } });
    dispatcher.handle({ id: 'i5', method: 'export.run', params: { kind: 'apkg' } });
    expect(await inbox.response('i3')).toMatchObject({ ok: true, result: 'restored' });
    expect(await inbox.response('i4')).toMatchObject({
      ok: true,
      result: { exported: { kind: 'text', scope: 'all' } },
    });
    expect(await inbox.response('i5')).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
  });
});

describe('discovery (no central registry)', () => {
  it('takes the io kind from the handler folder name', () => {
    const handler = { run: () => 'ok' };
    expect(discoverIoHandlers({ '../../services/io/text/handler.ts': { handler } })).toEqual({ text: handler });
  });

  it('rejects a method name defined in two area files', () => {
    const m = { methods: { 'a.b': () => 1 } };
    expect(() => mergeMethods({ './methods/x.ts': m, './methods/y.ts': m })).toThrow(/defined twice/);
  });

  it('discovers the area files of src/worker/rpc/methods/', () => {
    expect(Object.keys(discoverMethods())).toEqual(
      expect.arrayContaining([
        'import.inspect',
        'import.run',
        'export.run',
        'storage.status',
        'lock.status',
        'lock.takeOver',
      ]),
    );
  });
});
