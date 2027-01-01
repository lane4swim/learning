// SCR-013 settings (FR-007, FR-008, FR-120…FR-124, §10.9): Appearance (theme, language), Review
// (the collection options and FSRS), Storage (persistence with the iOS install hint, usage and
// quota), Maintenance (backups screen), Keyboard shortcuts and the Danger zone (wipe all local
// data after a typed, localised confirmation word; writer tab only).
import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { toRecallError } from '../../../shared/errors';
import { openShortcuts } from '../../components/shortcuts/ShortcutReference';
import { shouldShowInstall } from '../../components/installBanner/InstallBanner';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import {
  STORAGE_PREFIX,
  type CollectionOptions,
  type Language,
  type SettingsStore,
  type Theme,
} from '../../state/settingsStore';
import { motivationStore, type MotivationStore } from '../../state/motivationStore';
import { toastStore } from '../../state/toastStore';
import { Dialog } from '../decks/Dialog';
import '../decks/decks.css';
import { Motivation } from './Motivation';
import './settings.css';

const THEMES: readonly Theme[] = ['system', 'light', 'dark'];
const LANGUAGES: readonly Language[] = ['auto', 'en', 'de'];

type NumberOption = 'rollover' | 'learnAheadMinutes' | 'timeboxMinutes';
const NUMBERS: ReadonlyArray<{ key: NumberOption; label: string; hint: string; max: number }> = [
  { key: 'rollover', label: 'settings.rollover', hint: 'settings.rolloverHint', max: 23 },
  { key: 'learnAheadMinutes', label: 'settings.learnAhead', hint: 'settings.learnAheadHint', max: 1440 },
  { key: 'timeboxMinutes', label: 'settings.timebox', hint: 'settings.timeboxHint', max: 1440 },
];
type FlagOption = 'showIntervals' | 'showRemaining';
const FLAGS: ReadonlyArray<{ key: FlagOption; label: string }> = [
  { key: 'showIntervals', label: 'settings.showIntervals' },
  { key: 'showRemaining', label: 'settings.showRemaining' },
];

export interface StorageStatus {
  persisted: boolean;
  usage: number | null;
  quota: number | null;
}

export interface SettingsScreenProps {
  rpc: RpcClient;
  store: SettingsStore;
  /** This tab holds the writer lock (the wipe is offered only then). */
  writer: boolean;
  /** Clears the app's local entries and restarts the app after the wipe. */
  restart?: () => void;
  /** iOS Safari outside the home screen (FR-007 install hint). */
  iosBrowser?: boolean;
  /** Today's goal and streak (FR-139, FR-144); the app's store by default. */
  motivation?: MotivationStore;
}

function reportSaveError(error: unknown): void {
  toastStore().reportError(toRecallError(error));
}

function defaultRestart(): void {
  for (const storage of [localStorage, sessionStorage]) {
    try {
      for (const key of Object.keys(storage)) if (key.startsWith(STORAGE_PREFIX)) storage.removeItem(key);
    } catch {
      // Storage may be unavailable; the reload still starts the app empty.
    }
  }
  location.replace('/');
}

function defaultIosBrowser(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return shouldShowInstall({
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
    standalone: nav.standalone,
    displayModeStandalone: typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches,
    storage: { getItem: () => null, setItem: () => undefined },
  });
}

export function SettingsScreen({
  rpc,
  store,
  writer,
  restart = defaultRestart,
  iosBrowser = defaultIosBrowser(),
  motivation = motivationStore(),
}: SettingsScreenProps) {
  const loadFailed = useSignal(false);
  useEffect(() => {
    store.load(rpc).then(
      () => {
        loadFailed.value = false;
      },
      () => {
        loadFailed.value = true;
      },
    );
  }, [store, rpc, loadFailed]);

  return (
    <section class="view settings" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.settings')}</h2>
      <div class="settings__sections">
        <Appearance store={store} />
        <Review store={store} failed={loadFailed.value} />
        <Motivation rpc={rpc} settings={store} store={motivation} />
        <StorageSection rpc={rpc} iosBrowser={iosBrowser} />
        <section class="settings__group" aria-labelledby="settings-maintenance">
          <h3 id="settings-maintenance">{t('settings.maintenance')}</h3>
          <p class="settings__hint">{t('settings.maintenanceHint')}</p>
          <p>
            <Link to={{ name: 'backups' }}>{t('settings.openBackups')}</Link>
          </p>
        </section>
        <section class="settings__group" aria-labelledby="settings-shortcuts">
          <h3 id="settings-shortcuts">{t('settings.shortcuts')}</h3>
          <p class="settings__hint">{t('settings.shortcutsHint')}</p>
          <div>
            <button type="button" class="button" onClick={openShortcuts}>
              {t('settings.openShortcuts')}
            </button>
          </div>
        </section>
        <DangerZone rpc={rpc} writer={writer} restart={restart} />
      </div>
    </section>
  );
}

function Appearance({ store }: { store: SettingsStore }) {
  return (
    <section class="settings__group" aria-labelledby="settings-appearance">
      <h3 id="settings-appearance">{t('settings.appearance')}</h3>
      <fieldset class="settings__fieldset">
        <legend>{t('settings.theme')}</legend>
        {THEMES.map((theme) => (
          <label key={theme} class="settings__check">
            <input
              type="radio"
              name="settings-theme"
              value={theme}
              checked={store.theme.value === theme}
              onChange={() => {
                store.setTheme(theme).catch(reportSaveError);
              }}
            />
            <span>{t(`settings.theme.${theme}`)}</span>
          </label>
        ))}
        <p class="settings__hint">{t('settings.themeHint')}</p>
      </fieldset>
      <div class="settings__field">
        <label for="settings-language">{t('settings.language')}</label>
        <select
          id="settings-language"
          value={store.language.value}
          onChange={(event) => {
            store.setLanguage(event.currentTarget.value as Language).catch(reportSaveError);
          }}
        >
          {LANGUAGES.map((language) => (
            <option key={language} value={language} lang={language === 'auto' ? undefined : language}>
              {t(`settings.language.${language}`)}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}

function Review({ store, failed }: { store: SettingsStore; failed: boolean }) {
  const options = store.options.value;
  return (
    <section class="settings__group" aria-labelledby="settings-review">
      <h3 id="settings-review">{t('settings.review')}</h3>
      {options ? (
        <ReviewOptions store={store} options={options} />
      ) : failed ? (
        <p role="alert">{t('settings.saveError')}</p>
      ) : (
        <p role="status">{t('settings.loading')}</p>
      )}
    </section>
  );
}

function ReviewOptions({ store, options }: { store: SettingsStore; options: CollectionOptions }) {
  const computing = useSignal(false);
  return (
    <>
      {NUMBERS.map((field) => (
        <NumberField key={field.key} store={store} field={field} value={options[field.key]} />
      ))}
      {FLAGS.map((flag) => (
        <label key={flag.key} class="settings__check">
          <input
            type="checkbox"
            checked={options[flag.key]}
            onChange={(event) => {
              store.setOptions({ [flag.key]: event.currentTarget.checked }).catch(reportSaveError);
            }}
          />
          <span>{t(flag.label)}</span>
        </label>
      ))}
      <label class="settings__check">
        <input
          type="checkbox"
          checked={options.fsrs}
          disabled={computing.value}
          aria-describedby="settings-fsrs-hint"
          onChange={(event) => {
            computing.value = true;
            store
              .setFsrs(event.currentTarget.checked)
              .catch(reportSaveError)
              .finally(() => {
                computing.value = false;
              });
          }}
        />
        <span>{t('settings.fsrs')}</span>
      </label>
      <p id="settings-fsrs-hint" class="settings__hint">
        {t('settings.fsrsHint')}
      </p>
      {computing.value && <p role="status">{t('settings.fsrsComputing')}</p>}
    </>
  );
}

function NumberField({
  store,
  field,
  value,
}: {
  store: SettingsStore;
  field: (typeof NUMBERS)[number];
  value: number;
}) {
  const draft = useSignal(String(value));
  const error = useSignal<string | null>(null);
  // A saved value that changes (load, rollback) replaces the draft.
  const synced = useRef(value);
  if (synced.current !== value) {
    synced.current = value;
    draft.value = String(value);
  }
  const id = `settings-${field.key}`;
  const commit = (): void => {
    const text = draft.value.trim();
    const parsed = Number(text);
    if (text === '' || !Number.isInteger(parsed) || parsed < 0 || parsed > field.max) {
      // Plain digits, as in the hints (0–1440).
      error.value = t('settings.invalid', { min: '0', max: String(field.max) });
      return;
    }
    error.value = null;
    if (parsed === value) return;
    store.setOptions({ [field.key]: parsed }).catch((failure: unknown) => {
      draft.value = String(value);
      reportSaveError(failure);
    });
  };
  return (
    <div class="settings__field">
      <label for={id}>{t(field.label)}</label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={field.max}
        step={1}
        value={draft.value}
        aria-invalid={error.value !== null}
        aria-describedby={`${id}-hint${error.value ? ` ${id}-error` : ''}`}
        onInput={(event) => {
          draft.value = event.currentTarget.value;
        }}
        onChange={commit}
      />
      <p id={`${id}-hint`} class="settings__hint">
        {t(field.hint)}
      </p>
      {error.value && (
        <p id={`${id}-error`} class="settings__error">
          {error.value}
        </p>
      )}
    </div>
  );
}

const MB = 1024 * 1024;
const megabytes = (bytes: number): number => Math.round((bytes / MB) * 10) / 10;

function StorageSection({ rpc, iosBrowser }: { rpc: RpcClient; iosBrowser: boolean }) {
  const status = useSignal<StorageStatus | null>(null);
  useEffect(() => {
    rpc.call<StorageStatus>('storage.status').then(
      (value) => {
        status.value = value;
      },
      () => {
        status.value = { persisted: false, usage: null, quota: null };
      },
    );
  }, [rpc, status]);
  const value = status.value;
  return (
    <section class="settings__group" aria-labelledby="settings-storage">
      <h3 id="settings-storage">{t('settings.storage')}</h3>
      {value === null ? (
        <p role="status">{t('common.loading')}</p>
      ) : (
        <>
          <p data-testid="storage-persistence">{t(value.persisted ? 'settings.persisted' : 'settings.notPersisted')}</p>
          {!value.persisted && iosBrowser && <p class="settings__hint">{t('settings.iosHint')}</p>}
          <p data-testid="storage-usage">
            {value.usage !== null && value.quota !== null
              ? t('settings.usage', { used: megabytes(value.usage), quota: megabytes(value.quota) })
              : t('settings.usageUnknown')}
          </p>
        </>
      )}
    </section>
  );
}

function DangerZone({ rpc, writer, restart }: { rpc: RpcClient; writer: boolean; restart: () => void }) {
  const open = useSignal(false);
  return (
    <section class="settings__group settings__group--danger" aria-labelledby="settings-danger">
      <h3 id="settings-danger">{t('settings.danger')}</h3>
      <p class="settings__hint">{t('settings.wipeHint')}</p>
      {writer ? (
        <div>
          <button
            type="button"
            class="button button--danger"
            onClick={() => {
              open.value = true;
            }}
          >
            {t('settings.wipe')}
          </button>
        </div>
      ) : (
        <p>{t('settings.wipeReadOnly')}</p>
      )}
      {open.value && (
        <WipeDialog
          rpc={rpc}
          restart={restart}
          onClose={() => {
            open.value = false;
          }}
        />
      )}
    </section>
  );
}

function WipeDialog({ rpc, restart, onClose }: { rpc: RpcClient; restart: () => void; onClose: () => void }) {
  const typed = useSignal('');
  const busy = useSignal(false);
  const failed = useSignal(false);
  const word = t('settings.wipeWord');
  const confirmed = typed.value.trim().toLocaleUpperCase() === word.toLocaleUpperCase();
  const wipe = async (): Promise<void> => {
    busy.value = true;
    failed.value = false;
    try {
      await rpc.call('collection.wipe', {});
      restart();
    } catch {
      busy.value = false;
      failed.value = true;
    }
  };
  return (
    <Dialog title={t('settings.wipeTitle')} onClose={busy.value ? () => undefined : onClose}>
      <form
        class="settings__wipe"
        onSubmit={(event) => {
          event.preventDefault();
          if (confirmed && !busy.value) void wipe();
        }}
      >
        <p>{t('settings.wipeQuestion')}</p>
        <label for="settings-wipe-word">{t('settings.wipeConfirmLabel', { word })}</label>
        <input
          id="settings-wipe-word"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck={false}
          value={typed.value}
          disabled={busy.value}
          onInput={(event) => {
            typed.value = event.currentTarget.value;
          }}
        />
        {busy.value && <p role="status">{t('settings.wiping')}</p>}
        {failed.value && <p role="alert">{t('settings.wipeError')}</p>}
        <div class="dialog__actions">
          <button type="button" class="button" disabled={busy.value} onClick={onClose}>
            {t('settings.cancel')}
          </button>
          <button type="submit" class="button button--danger" disabled={!confirmed || busy.value}>
            {t('settings.wipeConfirm')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
