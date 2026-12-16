// API-018 import.inspect, API-019 import.run, API-020 export.run: dispatch by `kind` to io handlers.
import { RecallError } from '../../../shared/errors';
import type { IoHandler, IoHandlerModule } from '../io-handler';
import type { MethodTable } from '../types';

function asParams(params: unknown): Record<string, unknown> {
  if (typeof params !== 'object' || params === null) throw new RecallError('VALIDATION', 'params must be an object');
  return params as Record<string, unknown>;
}

function isFile(value: unknown): value is Blob & { name?: string } {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

export function createIoMethods(handlers: Record<string, IoHandler>): MethodTable {
  const byPriority = Object.entries(handlers).sort(([, a], [, b]) => (b.priority ?? 0) - (a.priority ?? 0));

  function byKind(params: Record<string, unknown>, has: 'run' | 'export'): [string, IoHandler] {
    const kind = params.kind;
    const handler = typeof kind === 'string' && Object.hasOwn(handlers, kind) ? handlers[kind] : undefined;
    if (typeof kind !== 'string' || !handler?.[has]) {
      throw new RecallError('VALIDATION', `Unsupported kind for ${has}`, { field: 'kind' });
    }
    return [kind, handler];
  }

  return {
    'import.inspect': async (raw, ctx) => {
      const params = asParams(raw);
      const file = params.file;
      if (!isFile(file)) throw new RecallError('VALIDATION', 'file is required', { field: 'file' });
      for (const [, handler] of byPriority) {
        if (handler.inspect && handler.detect && (await handler.detect(file))) return handler.inspect(params, ctx);
      }
      throw new RecallError('IMPORT_CORRUPT', 'Unrecognised file');
    },
    'import.run': (raw, ctx) => {
      const params = asParams(raw);
      const [, handler] = byKind(params, 'run');
      return handler.run?.(params, ctx);
    },
    'export.run': (raw, ctx) => {
      const params = asParams(raw);
      const [, handler] = byKind(params, 'export');
      return handler.export?.(params, ctx);
    },
  };
}

/** Handlers keyed by kind = folder name under src/worker/services/io/. */
export function discoverIoHandlers(modules: Record<string, IoHandlerModule>): Record<string, IoHandler> {
  const handlers: Record<string, IoHandler> = {};
  for (const [path, module] of Object.entries(modules)) {
    const kind = /\/io\/([^/]+)\/handler\.ts$/.exec(path)?.[1];
    if (kind) handlers[kind] = module.handler;
  }
  return handlers;
}

export const methods = createIoMethods(
  discoverIoHandlers(import.meta.glob<IoHandlerModule>('../../services/io/*/handler.ts', { eager: true })),
);
