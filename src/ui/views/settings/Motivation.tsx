// Settings › Motivation (SCR-013; FR-139, FR-144): the switch for the daily goal, streak and
// achievements, and the streak pause (holiday).
import type { ReadonlySignal } from '@preact/signals';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { toRecallError } from '../../../shared/errors';
import { t } from '../../i18n';
import type { MotivationStore } from '../../state/motivationStore';
import type { RpcClient } from '../../state/rpcClient';
import { toastStore } from '../../state/toastStore';

export interface MotivationSettings {
  readonly motivation: ReadonlySignal<boolean>;
  setMotivation(enabled: boolean): Promise<void>;
}

function reportError(error: unknown): void {
  toastStore().reportError(toRecallError(error));
}

export function Motivation({
  rpc,
  settings,
  store,
}: {
  rpc: RpcClient;
  settings: MotivationSettings;
  store: MotivationStore;
}) {
  const busy = useSignal(false);
  const enabled = settings.motivation.value;
  useEffect(() => {
    if (enabled) void store.refresh(rpc);
  }, [rpc, store, enabled]);
  const streak = store.today.value?.streak;
  // A pause asked for today may start tomorrow (BR-073); the store reports `paused` from then on.
  const pausing = busy.value;

  return (
    <section class="settings__group" aria-labelledby="settings-motivation">
      <h3 id="settings-motivation">{t('motivation.settings.title')}</h3>
      <label class="settings__check">
        <input
          type="checkbox"
          checked={enabled}
          aria-describedby="settings-motivation-hint"
          onChange={(event) => {
            settings.setMotivation(event.currentTarget.checked).catch(reportError);
          }}
        />
        <span>{t('motivation.settings.enabled')}</span>
      </label>
      <p id="settings-motivation-hint" class="settings__hint">
        {t('motivation.settings.hint')}
      </p>
      {enabled && streak && (
        <div>
          <button
            type="button"
            class="button"
            disabled={pausing}
            aria-describedby="settings-pause-hint"
            onClick={() => {
              busy.value = true;
              store
                .setPaused(rpc, !isPaused(store))
                .catch(reportError)
                .finally(() => {
                  busy.value = false;
                });
            }}
          >
            {isPaused(store) ? t('motivation.settings.resume') : t('motivation.settings.pause')}
          </button>
          <p id="settings-pause-hint" class="settings__hint">
            {t('motivation.settings.pauseHint')}
          </p>
        </div>
      )}
    </section>
  );
}

function isPaused(store: MotivationStore): boolean {
  return store.today.value?.streak.paused ?? false;
}
