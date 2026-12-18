// Media storage warning (FR-052, IOS-01): when the browser cannot keep Blobs in IndexedDB
// (Safari Private Browsing), a dismissible banner says that media files cannot be saved.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { createMediaStorageStore } from '../../state/mediaStorageStore';
import type { RpcClient } from '../../state/rpcClient';
import { flush } from '../../state/testing';
import { MediaStorageBanner } from './MediaStorageBanner';

function rpcAnswering(result: unknown): RpcClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    call: <T,>(method: string) => {
      calls.push(method);
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result as T);
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
}

afterEach(cleanup);

describe('MediaStorageBanner', () => {
  it('warns when Blobs cannot be stored, and can be dismissed', async () => {
    const store = createMediaStorageStore();
    const rpc = rpcAnswering({ blobs: false });
    render(<MediaStorageBanner rpc={rpc} store={store} active />);
    await act(flush);
    expect(rpc.calls).toEqual(['media.storageCheck']);
    expect(screen.getByText('Images and audio cannot be saved')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Images and audio cannot be saved')).toBeNull();
  });

  it('shows nothing when Blobs can be stored', async () => {
    const store = createMediaStorageStore();
    const rpc = rpcAnswering({ blobs: true });
    const { container } = render(<MediaStorageBanner rpc={rpc} store={store} active />);
    await act(flush);
    expect(container.textContent).toBe('');
  });

  it('does not check before the collection is open, and ignores a failed check', async () => {
    const store = createMediaStorageStore();
    const rpc = rpcAnswering(new Error('worker gone'));
    const { container, rerender } = render(<MediaStorageBanner rpc={rpc} store={store} active={false} />);
    await act(flush);
    expect(rpc.calls).toEqual([]);
    rerender(<MediaStorageBanner rpc={rpc} store={store} active />);
    await act(flush);
    expect(rpc.calls).toEqual(['media.storageCheck']);
    expect(container.textContent).toBe('');
  });
});
