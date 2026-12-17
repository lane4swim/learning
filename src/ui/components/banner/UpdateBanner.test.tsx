// TC-139 update banner and deferred reload (FR-113, WF-06; plan IU-033).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { PwaController, PwaEvent } from '../../pwa/register';
import { createUpdateStore } from '../../state/updateStore';
import { UpdateBanner } from './UpdateBanner';

function fakePwa() {
  const listeners = new Set<(event: PwaEvent) => void>();
  let applied = 0;
  const pwa: PwaController = {
    updateAvailable: false,
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    checkForUpdate: () => Promise.resolve(),
    applyUpdate: () => {
      applied += 1;
      return Promise.resolve();
    },
  };
  return {
    pwa,
    emit: (event: PwaEvent) => {
      for (const listener of [...listeners]) listener(event);
    },
    applied: () => applied,
  };
}

afterEach(cleanup);

describe('TC-139 update banner', () => {
  it('is hidden until an update is available, then offers "Update available — reload"', async () => {
    const { pwa, emit } = fakePwa();
    const store = createUpdateStore();
    store.connect(pwa);
    render(<UpdateBanner store={store} />);
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
    await act(() => {
      emit({ type: 'update-available' });
    });
    expect(screen.getByText('Update available')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('applies the update at once when nothing blocks it', () => {
    const { pwa, emit, applied } = fakePwa();
    const store = createUpdateStore();
    store.connect(pwa);
    emit({ type: 'update-available' });
    render(<UpdateBanner store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(applied()).toBe(1);
  });

  it('AC-IU-033-4: defers applyUpdate while a blocker (a review) is registered and runs it on release', async () => {
    const { pwa, emit, applied } = fakePwa();
    const store = createUpdateStore();
    store.connect(pwa);
    const releaseReview = store.registerBlocker();
    emit({ type: 'update-available' });
    render(<UpdateBanner store={store} />);
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    });
    expect(applied()).toBe(0);
    expect(store.deferred.value).toBe(true);
    expect(screen.getByText('The app reloads when your review ends.')).toBeTruthy();
    releaseReview();
    expect(applied()).toBe(1);
    releaseReview(); // releasing twice is harmless
    expect(applied()).toBe(1);
  });

  it('waits for every blocker', () => {
    const { pwa, emit, applied } = fakePwa();
    const store = createUpdateStore();
    store.connect(pwa);
    const a = store.registerBlocker();
    const b = store.registerBlocker();
    emit({ type: 'update-available' });
    store.reload();
    a();
    expect(applied()).toBe(0);
    b();
    expect(applied()).toBe(1);
  });

  it('picks up an update that was already waiting when connected', () => {
    const { pwa } = fakePwa();
    const store = createUpdateStore();
    store.connect({ ...pwa, updateAvailable: true });
    expect(store.available.value).toBe(true);
  });

  it('shows nothing without a PWA controller (dev builds)', () => {
    const store = createUpdateStore();
    store.connect(undefined);
    const { container } = render(<UpdateBanner store={store} />);
    expect(container.textContent).toBe('');
  });
});
