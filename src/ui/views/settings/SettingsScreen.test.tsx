// TC-247 (AC-IU-052-2, AC-IU-052-3; SCR-013, FR-120…FR-124): the settings screen applies the theme
// to the document and the language to every string at once and saves them; it validates and saves
// the collection options; it shows persistence and usage from storage.status with the iOS hint;
// it opens the shortcut reference; the wipe needs the typed word, runs collection.wipe and restarts,
// and is not offered in a read-only tab.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SettingsState } from '../../../worker/services/settings';
import { ShortcutReference } from '../../components/shortcuts/ShortcutReference';
import { i18n as appI18n, type I18n } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import { createSettingsStore } from '../../state/settingsStore';
import { SettingsScreen } from './SettingsScreen';

const INITIAL: SettingsState = {
  settings: { theme: 'system', language: 'en' },
  options: {
    rollover: 4,
    learnAheadMinutes: 20,
    timeboxMinutes: 0,
    showIntervals: true,
    showRemaining: true,
    fsrs: false,
  },
};

function fakeRpc(storage = { persisted: false, usage: 5 * 1024 * 1024, quota: 100 * 1024 * 1024 }) {
  let state = structuredClone(INITIAL);
  const calls: Array<[string, unknown]> = [];
  const rpc: RpcClient = {
    call<T>(method: string, params?: unknown): Promise<T> {
      calls.push([method, params]);
      switch (method) {
        case 'settings.get':
          return Promise.resolve(structuredClone(state) as T);
        case 'settings.set': {
          const change = params as Partial<SettingsState>;
          state = {
            settings: { ...state.settings, ...change.settings },
            options: { ...state.options, ...change.options },
          };
          return Promise.resolve(structuredClone(state) as T);
        }
        case 'storage.status':
          return Promise.resolve(storage as T);
        case 'collection.wipe':
          return Promise.resolve({} as T);
        default:
          return Promise.reject(new Error(`unexpected ${method}`));
      }
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, calls, state: () => state };
}

let i18n: I18n;

function setup({
  writer = true,
  iosBrowser = false,
  storage,
}: { writer?: boolean; iosBrowser?: boolean; storage?: Parameters<typeof fakeRpc>[0] } = {}) {
  const fake = fakeRpc(storage);
  const root = document.createElement('html');
  // The screen's strings come from the app's i18n, which the store switches.
  i18n = appI18n();
  const store = createSettingsStore({ root, i18n, media: null, storage: null });
  const restart = vi.fn();
  render(
    <>
      <SettingsScreen rpc={fake.rpc} store={store} writer={writer} restart={restart} iosBrowser={iosBrowser} />
      <ShortcutReference />
    </>,
  );
  return { ...fake, root, store, restart };
}

afterEach(() => {
  cleanup();
  appI18n().override(null);
});

describe('TC-247 settings screen', () => {
  it('applies the theme to the document at once and saves it', async () => {
    const { root, calls } = setup();
    fireEvent.click(await screen.findByRole('radio', { name: 'Dark' }));
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
    await waitFor(() => {
      expect(calls).toContainEqual(['settings.set', { settings: { theme: 'dark' } }]);
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Same as the device' }));
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('switches every string to the chosen language immediately and saves it', async () => {
    const { calls } = setup();
    fireEvent.change(await screen.findByRole('combobox', { name: 'Language' }), { target: { value: 'de' } });
    expect(i18n.locale.value).toBe('de');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Darstellung' })).toBeTruthy();
    });
    expect(screen.getByRole('combobox', { name: 'Sprache' })).toBeTruthy();
    expect(calls).toContainEqual(['settings.set', { settings: { language: 'de' } }]);
  });

  it('validates and saves the collection options', async () => {
    const { calls, state } = setup();
    const learnAhead = await screen.findByRole('spinbutton', { name: 'Learn ahead limit (minutes)' });
    fireEvent.input(learnAhead, { target: { value: '2000' } });
    fireEvent.change(learnAhead);
    expect(screen.getByText('Enter a whole number from 0 to 1440.')).toBeTruthy();
    expect(calls.some(([method]) => method === 'settings.set')).toBe(false);

    fireEvent.input(learnAhead, { target: { value: '45' } });
    fireEvent.change(learnAhead);
    await waitFor(() => {
      expect(state().options.learnAheadMinutes).toBe(45);
    });
    expect(screen.queryByText('Enter a whole number from 0 to 1440.')).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show the next interval on the answer buttons' }));
    await waitFor(() => {
      expect(state().options.showIntervals).toBe(false);
    });
  });

  it('shows the persistence, the usage and the iOS install hint', async () => {
    setup({ iosBrowser: true });
    expect(await screen.findByText(/Storage may be evicted/)).toBeTruthy();
    expect(screen.getByText('5 MB of 100 MB used')).toBeTruthy();
    expect(screen.getByText(/add Recall to the Home Screen/)).toBeTruthy();
    cleanup();
    setup({ storage: { persisted: true, usage: 1024 * 1024, quota: 50 * 1024 * 1024 } });
    expect(await screen.findByText(/Storage is persistent/)).toBeTruthy();
    expect(screen.queryByText(/add Recall to the Home Screen/)).toBeNull();
  });

  it('opens the shortcut reference from the screen', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Show keyboard shortcuts' }));
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('wipes only after the typed confirmation word, then restarts', async () => {
    const { calls, restart } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete all data…' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete all data' });
    const confirm = within(dialog).getByRole('button', { name: 'Delete everything' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    const input = within(dialog).getByRole('textbox', { name: 'Type DELETE to confirm' });
    fireEvent.input(input, { target: { value: 'DELET' } });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.input(input, { target: { value: 'DELETE' } });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(restart).toHaveBeenCalledOnce();
    });
    expect(calls).toContainEqual(['collection.wipe', {}]);
  });

  it('does not offer the wipe in a read-only tab', async () => {
    setup({ writer: false });
    expect(await screen.findByText(/only possible in the tab that has the collection open for writing/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete all data…' })).toBeNull();
  });
});
