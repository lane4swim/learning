// FR-007: request persistent storage once per start while it is not yet granted.
// StorageManager.persist() is only exposed to windows, so this runs on the page, not in the worker.
// Structural, so the worker tsconfig (no persist() in its lib) can type-check the tests too.
interface PersistLike {
  persist(): Promise<boolean>;
  persisted(): Promise<boolean>;
}

export interface Persistence {
  /** Resolves to whether storage is persistent; calls persist() at most once. */
  ensure(): Promise<boolean>;
}

export function createPersistence(storage: PersistLike | undefined): Persistence {
  let result: Promise<boolean> | undefined;
  async function request(): Promise<boolean> {
    if (!storage) return false;
    try {
      return (await storage.persisted()) || (await storage.persist());
    } catch {
      return false;
    }
  }
  return {
    ensure() {
      result ??= request();
      return result;
    },
  };
}
