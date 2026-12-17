// Screens shown before the app frame (FR-116, §9.5, plan IU-033): startup with migration progress,
// the startup error, and the takeover question for a tab that started read-only.
import { t } from '../../i18n';
import type { LockStore } from '../../state/lockStore';
import './startup.css';

function Shell({ children }: { children: preact.ComponentChildren }) {
  return (
    <main id="main" class="startup" tabIndex={-1}>
      <h1>{t('common.appName')}</h1>
      {children}
    </main>
  );
}

export function StartupScreen({ store }: { store: LockStore }) {
  const progress = store.progress.value;
  return (
    <Shell>
      <p role="status">{t('app.startup')}</p>
      {progress && (
        <>
          <p>{t('app.startupProgress', { done: progress.done, total: progress.total })}</p>
          <progress
            class="startup__progress"
            max={progress.total}
            value={progress.done}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
            aria-label={t('app.startup')}
          />
        </>
      )}
    </Shell>
  );
}

export function StartupError({ store, reload }: { store: LockStore; reload: () => void }) {
  const code = store.error.value?.code ?? 'INTERNAL';
  const newer = code === 'DB_VERSION_NEWER';
  return (
    <Shell>
      <div role="alert">
        <p>{t('app.startupFailed')}</p>
        <p>{t(`app.error.${code}`)}</p>
      </div>
      {(newer || code === 'INTERNAL') && (
        <button type="button" class="startup__action" onClick={reload}>
          {t('app.reload')}
        </button>
      )}
    </Shell>
  );
}

export function TakeoverScreen({ store }: { store: LockStore }) {
  return (
    <Shell>
      <h2>{t('app.takeoverQuestion')}</h2>
      <p>{t('app.takeoverHint')}</p>
      <button type="button" class="startup__action" onClick={() => void store.takeOver()}>
        {t('app.takeOver')}
      </button>
    </Shell>
  );
}
