import type { Progress } from '../../shared/rpc';
import type { StorageService } from '../services/storage';
import type { WriterLock } from '../store/lock';

/** Services available to every method. Later packages extend this interface by adding optional members here. */
export interface WorkerServices {
  lock: WriterLock;
  storage: StorageService;
  /** Name of the active collection database (BR-066), or null if startup could not resolve one. */
  activeDatabase: string | null;
}

export interface MethodContext {
  readonly services: WorkerServices;
  readonly signal: AbortSignal;
  /** Sends a progress event for this call (§9.1). */
  progress(progress: Progress): void;
  /** Throws CANCELLED once cancel(id) was received. Call it between chunks, never inside a transaction. */
  throwIfCancelled(): void;
}

/** A method validates its own params; the result must be structured-cloneable. */
export type Method = (params: unknown, ctx: MethodContext) => unknown;

export type MethodTable = Record<string, Method>;

/** Every file src/worker/rpc/methods/<area>.ts exports `methods`. */
export interface MethodModule {
  methods: MethodTable;
}
