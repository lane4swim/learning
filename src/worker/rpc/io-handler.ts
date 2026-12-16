import type { MethodContext } from './types';

/**
 * One handler per io kind in src/worker/services/io/<kind>/handler.ts, exporting `handler`.
 * The folder name is the kind (e.g. 'backup', 'text'); src/worker/rpc/methods/io.ts finds it by glob.
 */
export interface IoHandler {
  /** Higher runs first when import.inspect probes a file. Default 0. */
  priority?: number;
  /** True if this handler can read the file (import.inspect). */
  detect?(file: Blob & { name?: string }): Promise<boolean>;
  inspect?(params: Record<string, unknown>, ctx: MethodContext): unknown;
  run?(params: Record<string, unknown>, ctx: MethodContext): unknown;
  export?(params: Record<string, unknown>, ctx: MethodContext): unknown;
}

export interface IoHandlerModule {
  handler: IoHandler;
}
