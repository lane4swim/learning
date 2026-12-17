// TC-138 toast store (plan IU-033, §9.5).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecallError } from '../../shared/errors';
import { createToastStore } from './toastStore';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('TC-138 toast store', () => {
  it('pushes and dismisses toasts', () => {
    const store = createToastStore();
    const id = store.push({ kind: 'info', messageKey: 'app.workerRestarted' });
    expect(store.toasts.value).toMatchObject([{ id, kind: 'info', messageKey: 'app.workerRestarted' }]);
    store.dismiss(id);
    expect(store.toasts.value).toEqual([]);
  });

  it('removes toasts after their timeout', () => {
    const store = createToastStore();
    store.push({ kind: 'info', messageKey: 'a' }, { timeoutMs: 1000 });
    store.push({ kind: 'info', messageKey: 'b' }, { timeoutMs: 3000 });
    vi.advanceTimersByTime(1000);
    expect(store.toasts.value.map((t) => t.messageKey)).toEqual(['b']);
    vi.advanceTimersByTime(2000);
    expect(store.toasts.value).toEqual([]);
  });

  it('keeps toasts with an action until they are dismissed', () => {
    const store = createToastStore();
    store.push({ kind: 'error', messageKey: 'x', action: { labelKey: 'y', run: () => undefined } });
    vi.advanceTimersByTime(60_000);
    expect(store.toasts.value).toHaveLength(1);
  });

  it('INTERNAL errors produce a toast whose "copy diagnostics" action copies no user data', async () => {
    const copied: string[] = [];
    const store = createToastStore({
      copy: (text) => {
        copied.push(text);
        return Promise.resolve();
      },
      environment: () => ({ app: 'Recall', commit: 'abc1234', userAgent: 'test' }),
    });
    store.reportError(new RecallError('INTERNAL', 'Unknown method decks.secretName', { field: 'Spanish::verbs' }));
    const [toast] = store.toasts.value;
    expect(toast).toMatchObject({ kind: 'error', messageKey: 'app.error.INTERNAL' });
    expect(toast?.action?.labelKey).toBe('app.copyDiagnostics');
    await toast?.action?.run();
    expect(copied).toHaveLength(1);
    const text = copied[0] ?? '';
    expect(text).toContain('INTERNAL');
    expect(text).toContain('abc1234');
    expect(text).not.toContain('Spanish');
  });

  it('maps other §9.5 codes to messages and ignores CANCELLED', () => {
    const store = createToastStore();
    store.reportError(new RecallError('CANCELLED', 'Cancelled'));
    expect(store.toasts.value).toEqual([]);
    store.reportError(new RecallError('NOT_FOUND', 'gone'));
    store.reportError(new RecallError('STORAGE_QUOTA', 'full'));
    expect(store.toasts.value.map((t) => t.messageKey)).toEqual(['app.error.NOT_FOUND', 'app.error.STORAGE_QUOTA']);
  });

  it('treats unknown exceptions as INTERNAL', () => {
    const store = createToastStore();
    store.reportError(new TypeError('boom'));
    expect(store.toasts.value[0]?.messageKey).toBe('app.error.INTERNAL');
  });
});
