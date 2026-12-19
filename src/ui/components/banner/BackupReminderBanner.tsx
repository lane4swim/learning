// Backup reminder (FR-118): in the writer tab, when backup.status reports reminderDue (no backup
// file saved for 30 days), a banner offers to save the newest local backup as a file. Saving
// downloads it (backup.download), hands it to the file delivery and marks it saved
// (backup.markSaved, as the export screen does). 'Later' hides it for the rest of the session.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { toRecallError } from '../../../shared/errors';
import type { BackupMeta } from '../../../worker/store/backups';
import { deliver as browserDeliver, type DeliveryOutcome } from '../../files/deliver';
import { t } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import { toastStore } from '../../state/toastStore';
import './banner.css';

type Deliver = (blob: Blob, fileName: string) => Promise<DeliveryOutcome>;

export interface BackupReminder {
  readonly visible: ReadonlySignal<boolean>;
  readonly busy: ReadonlySignal<boolean>;
  check(rpc: RpcClient): Promise<void>;
  save(rpc: RpcClient, deliver: Deliver): Promise<void>;
  later(): void;
}

export function createBackupReminder(): BackupReminder {
  const due = signal(false);
  const postponed = signal(false);
  const busy = signal(false);
  return {
    visible: computed(() => due.value && !postponed.value),
    busy: computed(() => busy.value),
    async check(rpc) {
      const status = await rpc.call<{ reminderDue: boolean }>('backup.status');
      due.value = status.reminderDue;
    },
    async save(rpc, deliver) {
      if (busy.value) return;
      busy.value = true;
      try {
        const [newest] = await rpc.call<BackupMeta[]>('backup.list');
        const file = newest ?? (await rpc.call<BackupMeta>('backup.create', {}));
        const download = await rpc.call<{ blob: Blob; fileName: string }>('backup.download', { file: file.file });
        const outcome = await deliver(download.blob, download.fileName);
        if (outcome === 'cancelled') return;
        await rpc.call('backup.markSaved');
        due.value = false;
      } finally {
        busy.value = false;
      }
    },
    later() {
      postponed.value = true;
    },
  };
}

let shared: BackupReminder | undefined;
/** The reminder of this page (session): 'Later' lasts until the page is reloaded. */
export function backupReminder(): BackupReminder {
  shared ??= createBackupReminder();
  return shared;
}

export interface BackupReminderBannerProps {
  rpc: RpcClient;
  /** True in the writer tab once the collection is open. */
  active: boolean;
  reminder?: BackupReminder;
  deliver?: Deliver;
}

export function BackupReminderBanner({
  rpc,
  active,
  reminder = backupReminder(),
  deliver = browserDeliver,
}: BackupReminderBannerProps) {
  useEffect(() => {
    if (active) reminder.check(rpc).catch(() => undefined);
  }, [active, rpc, reminder]);

  if (!active || !reminder.visible.value) return null;
  return (
    <section class="banner" aria-labelledby="backup-reminder-title">
      <div>
        {/* Not a heading: views own the page's level-2 heading. */}
        <p id="backup-reminder-title" class="banner__text banner__title">
          {t('backups.reminderTitle')}
        </p>
        <p class="banner__text">{t('backups.reminderText')}</p>
      </div>
      <div class="banner__actions">
        <button
          type="button"
          class="banner__action"
          disabled={reminder.busy.value}
          onClick={() => {
            reminder.save(rpc, deliver).catch((error: unknown) => {
              toastStore().reportError(toRecallError(error));
            });
          }}
        >
          {t('backups.reminderSave')}
        </button>
        <button
          type="button"
          class="banner__action banner__action--secondary"
          onClick={() => {
            reminder.later();
          }}
        >
          {t('backups.reminderLater')}
        </button>
      </div>
    </section>
  );
}
