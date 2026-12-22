// TC-205 (AC-IU-017-1, FR-130): the delivery chooser uses the save picker where available, the
// share sheet where navigator.canShare({files}) is true, and an <a download> link otherwise.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliver, isActivationError, type DeliveryEnv } from './deliver';

const blob = new Blob(['PK'], { type: 'application/zip' });
const NAME = 'rekal-backup-2026-12-18-1200.rekal';

function writable() {
  const written: unknown[] = [];
  return {
    written,
    stream: {
      write: vi.fn((data: unknown) => {
        written.push(data);
        return Promise.resolve();
      }),
      close: vi.fn(() => Promise.resolve()),
    },
  };
}

function downloadEnv(): DeliveryEnv & { clicked: HTMLAnchorElement[]; revoked: string[] } {
  const clicked: HTMLAnchorElement[] = [];
  const revoked: string[] = [];
  return {
    clicked,
    revoked,
    document,
    createObjectURL: () => 'blob:test',
    revokeObjectURL: (url) => {
      revoked.push(url);
    },
    click: (anchor) => {
      clicked.push(anchor);
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('TC-205 delivery chooser (FR-130)', () => {
  it('uses showSaveFilePicker where available and writes the blob', async () => {
    const { stream, written } = writable();
    const showSaveFilePicker = vi.fn(() => Promise.resolve({ createWritable: () => Promise.resolve(stream) }));
    const share = vi.fn();
    const env: DeliveryEnv = { ...downloadEnv(), showSaveFilePicker, share, canShare: () => true };
    await expect(deliver(blob, NAME, env)).resolves.toBe('picker');
    expect(showSaveFilePicker).toHaveBeenCalledWith({
      suggestedName: NAME,
      types: [{ description: 'Rekal backup', accept: { 'application/zip': ['.rekal'] } }],
    });
    expect(written).toEqual([blob]);
    expect(stream.close).toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  it('offers an older stored .recall backup with its own extension in the save picker (D-74)', async () => {
    const { stream } = writable();
    const showSaveFilePicker = vi.fn(() => Promise.resolve({ createWritable: () => Promise.resolve(stream) }));
    await deliver(blob, 'recall-backup-2026-12-18-1200.recall', { ...downloadEnv(), showSaveFilePicker });
    expect(showSaveFilePicker).toHaveBeenCalledWith({
      suggestedName: 'recall-backup-2026-12-18-1200.recall',
      types: [{ description: 'Rekal backup', accept: { 'application/zip': ['.recall'] } }],
    });
  });

  it('offers text files with a .txt type in the save picker', async () => {
    const { stream } = writable();
    const showSaveFilePicker = vi.fn(() => Promise.resolve({ createWritable: () => Promise.resolve(stream) }));
    await deliver(new Blob(['a'], { type: 'text/plain' }), 'recall-notes-2026-12-18.txt', {
      ...downloadEnv(),
      showSaveFilePicker,
    });
    expect(showSaveFilePicker).toHaveBeenCalledWith({
      suggestedName: 'recall-notes-2026-12-18.txt',
      types: [{ description: 'Text', accept: { 'text/plain': ['.txt'] } }],
    });
  });

  it('returns cancelled when the user closes the save picker', async () => {
    const env: DeliveryEnv = {
      ...downloadEnv(),
      showSaveFilePicker: () => Promise.reject(new DOMException('closed', 'AbortError')),
    };
    await expect(deliver(blob, NAME, env)).resolves.toBe('cancelled');
  });

  it('uses navigator.share with a File where canShare(files) is true', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(() => Promise.resolve());
    const canShare = vi.fn((data: ShareData) => (data.files?.length ?? 0) > 0);
    const env = { ...downloadEnv(), share, canShare };
    await expect(deliver(blob, NAME, env)).resolves.toBe('share');
    const files = share.mock.calls[0]?.[0].files ?? [];
    expect(files).toHaveLength(1);
    expect(files[0]?.name).toBe(NAME);
    expect(files[0]?.type).toBe('application/zip');
    expect(env.clicked).toHaveLength(0);
  });

  it('returns cancelled when the share sheet is dismissed', async () => {
    const env: DeliveryEnv = {
      ...downloadEnv(),
      share: () => Promise.reject(new DOMException('dismissed', 'AbortError')),
      canShare: () => true,
    };
    await expect(deliver(blob, NAME, env)).resolves.toBe('cancelled');
  });

  it('falls back to <a download> when canShare(files) is false or share is missing', async () => {
    vi.useFakeTimers();
    const share = vi.fn();
    const env = { ...downloadEnv(), share, canShare: () => false };
    await expect(deliver(blob, NAME, env)).resolves.toBe('download');
    expect(share).not.toHaveBeenCalled();
    const anchor = env.clicked[0];
    expect(anchor?.download).toBe(NAME);
    expect(anchor?.href).toBe('blob:test');
    expect(anchor?.isConnected).toBe(false);
    vi.runAllTimers();
    expect(env.revoked).toEqual(['blob:test']);

    const bare = downloadEnv();
    await expect(deliver(blob, NAME, bare)).resolves.toBe('download');
    expect(bare.clicked).toHaveLength(1);
  });

  it('passes other errors on; activation errors are recognised so the user can retry with a tap', async () => {
    const denied = new DOMException('needs a gesture', 'NotAllowedError');
    const env: DeliveryEnv = { ...downloadEnv(), share: () => Promise.reject(denied), canShare: () => true };
    await expect(deliver(blob, NAME, env)).rejects.toBe(denied);
    expect(isActivationError(denied)).toBe(true);
    expect(isActivationError(new DOMException('x', 'SecurityError'))).toBe(true);
    expect(isActivationError(new Error('other'))).toBe(false);
  });
});
