// TC-206 (AC-IU-017-2; SCR-012, FR-023, FR-132): the export screen offers the kind, the media
// option and the TSV options, passes them to export.run, shows progress with a cancel button,
// and hands the file to the delivery module (FR-130).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecallError } from '../../../shared/errors';
import type { Progress } from '../../../shared/rpc';
import { RpcProvider } from '../../app/RpcContext';
import type { RpcClient } from '../../state/rpcClient';
import { toastStore } from '../../state/toastStore';
import type { CallOptions } from '../../worker-client/client';
import type { DeliveryOutcome } from '../../files/deliver';
import { ExportScreen } from './ExportScreen';
import type { Deliver } from './exportStore';

interface Call {
  method: string;
  params: unknown;
  options: CallOptions | undefined;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

function heldRpc() {
  const calls: Call[] = [];
  const rpc: RpcClient = {
    call<T>(method: string, params?: unknown, options?: CallOptions): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        calls.push({ method, params, options, resolve: resolve as (value: unknown) => void, reject });
        options?.signal?.addEventListener('abort', () => {
          reject(new RecallError('CANCELLED', 'Cancelled'));
        });
      });
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, calls };
}

const result = {
  blob: new Blob(['PK'], { type: 'application/zip' }),
  fileName: 'recall-backup-2026-12-18-1200.recall',
};

function setup(deliver: Deliver = vi.fn(() => Promise.resolve<DeliveryOutcome>('download'))) {
  const held = heldRpc();
  render(
    <RpcProvider rpc={held.rpc}>
      <ExportScreen deliver={deliver} />
    </RpcProvider>,
  );
  return { ...held, deliver };
}

afterEach(() => {
  cleanup();
  for (const toast of toastStore().toasts.value) toastStore().dismiss(toast.id);
});

describe('TC-206 export screen (SCR-012)', () => {
  it('exports a backup with media by default and delivers the file', async () => {
    const { calls, deliver } = setup();
    expect(screen.getByRole('heading', { level: 2, name: 'Export' })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /Backup file/ }).checked).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Include media files' }).checked).toBe(true);
    expect(screen.queryByRole('checkbox', { name: 'Keep HTML formatting' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.method).toBe('export.run');
    expect(calls[0]?.params).toEqual({ kind: 'backup', scope: 'collection', options: { includeMedia: true } });
    calls[0]?.resolve(result);
    await waitFor(() => {
      expect(deliver).toHaveBeenCalledWith(result.blob, result.fileName);
    });
    expect((await screen.findByRole('status')).textContent).toContain('recall-backup-2026-12-18-1200.recall');
  });

  it('passes "without media" to export.run', async () => {
    const { calls } = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include media files' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(calls[0]?.params).toEqual({ kind: 'backup', scope: 'collection', options: { includeMedia: false } });
    });
  });

  it('offers the TSV options and passes them to export.run', async () => {
    const { calls } = setup();
    fireEvent.click(screen.getByRole('radio', { name: /Notes as text/ }));
    expect(screen.queryByRole('checkbox', { name: 'Include media files' })).toBeNull();
    for (const name of ['Keep HTML formatting', 'Note type column', 'Deck column', 'GUID column']) {
      expect(screen.getByRole<HTMLInputElement>('checkbox', { name }).checked).toBe(true);
    }
    fireEvent.click(screen.getByRole('checkbox', { name: 'Keep HTML formatting' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'GUID column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(calls[0]?.params).toEqual({
        kind: 'text',
        scope: 'collection',
        options: { html: false, notetype: true, deck: true, guid: false },
      });
    });
  });

  it('shows progress and cancels through the AbortSignal', async () => {
    const { calls, deliver } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(screen.getByRole('button', { name: 'Export' }).hasAttribute('disabled')).toBe(true);
    const progress: Progress = { phase: 'backup.write', done: 30, total: 120 };
    calls[0]?.options?.onProgress?.(progress);
    const bar = await screen.findByRole('progressbar', { name: 'Export progress' });
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(calls[0]?.options?.signal?.aborted).toBe(true);
    expect((await screen.findByRole('status')).textContent).toContain('Export cancelled');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(deliver).not.toHaveBeenCalled();
    expect(toastStore().toasts.value).toHaveLength(0);
  });

  it('reports a failed export with the §9.5 message', async () => {
    const { calls } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    calls[0]?.reject(new RecallError('STORAGE_QUOTA', 'quota'));
    await waitFor(() => {
      expect(toastStore().toasts.value.map((toast) => toast.messageKey)).toEqual(['app.error.STORAGE_QUOTA']);
    });
    expect(screen.getByRole('button', { name: 'Export' }).hasAttribute('disabled')).toBe(false);
  });

  it('offers a "Save file" button when delivery needs a fresh tap (share sheet after a long export)', async () => {
    const deliver = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('needs a gesture', 'NotAllowedError'))
      .mockResolvedValueOnce('share');
    const { calls } = setup(deliver);
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    calls[0]?.resolve(result);
    const save = await screen.findByRole('button', { name: 'Save file' });
    fireEvent.click(save);
    await waitFor(() => {
      expect(deliver).toHaveBeenCalledTimes(2);
    });
    expect((await screen.findByRole('status')).textContent).toContain('recall-backup-2026-12-18-1200.recall');
    expect(screen.queryByRole('button', { name: 'Save file' })).toBeNull();
  });

  it('says nothing was saved when the user closes the picker or share sheet', async () => {
    const { calls } = setup(vi.fn(() => Promise.resolve('cancelled' as const)));
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    calls[0]?.resolve(result);
    expect((await screen.findByRole('status')).textContent).toContain('not saved');
    expect(screen.getByRole('button', { name: 'Save file' })).toBeTruthy();
  });

  it('reports a delivered backup as saved (FR-118 reminder) but not a TSV export or a cancelled save', async () => {
    const backup = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(backup.calls).toHaveLength(1);
    });
    backup.calls[0]?.resolve(result);
    await waitFor(() => {
      expect(backup.calls.map((c) => c.method)).toEqual(['export.run', 'backup.markSaved']);
    });
    cleanup();

    const cancelled = setup(vi.fn(() => Promise.resolve('cancelled' as const)));
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(cancelled.calls).toHaveLength(1);
    });
    cancelled.calls[0]?.resolve(result);
    await screen.findByRole('button', { name: 'Save file' });
    expect(cancelled.calls.map((c) => c.method)).toEqual(['export.run']);
    cleanup();

    const text = setup();
    fireEvent.click(screen.getByRole('radio', { name: /Notes as text/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => {
      expect(text.calls).toHaveLength(1);
    });
    text.calls[0]?.resolve({ blob: new Blob(['a']), fileName: 'notes.txt' });
    await waitFor(() => {
      expect(text.deliver).toHaveBeenCalled();
    });
    expect(text.calls.map((c) => c.method)).toEqual(['export.run']);
  });
});
