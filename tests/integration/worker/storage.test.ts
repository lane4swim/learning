// TC-113 persist() once on first start, storage.status (plan IU-002, FR-007).
import { describe, expect, it, vi } from 'vitest';
import { createPersistence } from '../../../src/ui/worker-client/persist';
import { createStorageService } from '../../../src/worker/services/storage';

function fakeStorage(initiallyPersisted: boolean) {
  let persisted = initiallyPersisted;
  return {
    persist: vi.fn(() => {
      persisted = true;
      return Promise.resolve(true);
    }),
    persisted: vi.fn(() => Promise.resolve(persisted)),
    estimate: vi.fn(() => Promise.resolve({ usage: 1234, quota: 99999 })),
  };
}

describe('TC-113 persistent storage', () => {
  it('requests persist() once on first start', async () => {
    const storage = fakeStorage(false);
    const persistence = createPersistence(storage);
    expect(await persistence.ensure()).toBe(true);
    expect(await persistence.ensure()).toBe(true);
    expect(storage.persist).toHaveBeenCalledTimes(1);
  });

  it('does not request persist() when storage is already persistent', async () => {
    const storage = fakeStorage(true);
    expect(await createPersistence(storage).ensure()).toBe(true);
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it('reports false without throwing when the API is missing', async () => {
    expect(await createPersistence(undefined).ensure()).toBe(false);
  });

  it('storage.status returns {persisted, usage, quota}', async () => {
    const service = createStorageService(fakeStorage(true));
    expect(await service.status()).toEqual({ persisted: true, usage: 1234, quota: 99999 });
  });
});
