// storage.status (FR-007). persist() itself is Window-only and is requested by the page
// (src/ui/worker-client/persist.ts); the worker reports the result.
export interface StorageStatus {
  persisted: boolean;
  usage: number | null;
  quota: number | null;
}

export interface StorageService {
  status(): Promise<StorageStatus>;
}

type StorageLike = Pick<StorageManager, 'persisted' | 'estimate'>;

export function createStorageService(storage: StorageLike | undefined): StorageService {
  return {
    async status() {
      if (!storage) return { persisted: false, usage: null, quota: null };
      const [persisted, estimate] = await Promise.all([storage.persisted(), storage.estimate()]);
      return { persisted, usage: estimate.usage ?? null, quota: estimate.quota ?? null };
    },
  };
}
