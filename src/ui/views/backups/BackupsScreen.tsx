// SCR-014 backups (FR-117, FR-118, FR-009, FR-054): the backup-file status, the local backups with
// Create, Download and Restore (after confirmation; the restore of IU-016), and a Maintenance
// section with Check collection and Check media (progress, cancel, reports, deleting unused files
// after confirmation).
import { useSignal } from '@preact/signals';
import { useContext, useEffect, useMemo } from 'preact/hooks';
import { toRecallError } from '../../../shared/errors';
import { RpcContext } from '../../app/RpcContext';
import { deliver as browserDeliver } from '../../files/deliver';
import { i18n, t } from '../../i18n';
import { toastStore } from '../../state/toastStore';
import type { CheckReport, MediaCheckResult } from '../../../worker/services/check';
import type { BackupMeta } from '../../../worker/store/backups';
import { Dialog } from '../decks/Dialog';
import { createBackupsStore, type BackupsStore, type Deliver } from './backupsStore';
import '../decks/decks.css';
import './backups.css';

const report = (error: unknown): void => {
  toastStore().reportError(toRecallError(error));
};

const dateOf = (ms: number): string =>
  new Intl.DateTimeFormat(i18n().locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(ms);

function sizeOf(bytes: number): string {
  if (bytes >= 1024 * 1024) return t('backups.sizeMb', { value: Math.round((bytes / (1024 * 1024)) * 10) / 10 });
  return t('backups.size', { value: Math.max(1, Math.round(bytes / 1024)) });
}

export function BackupsScreen({ deliver = browserDeliver }: { deliver?: Deliver }) {
  const rpc = useContext(RpcContext);
  const store = useMemo(() => (rpc ? createBackupsStore(rpc, deliver) : null), [rpc, deliver]);
  const notice = useSignal<string | null>(null);
  const onNotice = (text: string): void => {
    notice.value = text;
  };
  useEffect(() => {
    store?.refresh().catch(report);
  }, [store]);
  return (
    <section class="view backups" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.backups')}</h2>
      <p class="backups__intro">{t('backups.intro')}</p>
      <p class="backups__notice" role="status">
        {notice.value}
      </p>
      {store && (
        <>
          <Status store={store} />
          <LocalBackups store={store} onNotice={onNotice} />
          <Maintenance store={store} onNotice={onNotice} />
          <ProgressDialog store={store} />
        </>
      )}
    </section>
  );
}

function Status({ store }: { store: BackupsStore }) {
  const status = store.status.value;
  if (!status) return null;
  return (
    <section class="backups__section" aria-labelledby="backups-status">
      <h3 id="backups-status">{t('backups.status')}</h3>
      <p>
        {status.lastSaved === null
          ? t('backups.neverSaved')
          : t('backups.lastSaved', { date: dateOf(status.lastSaved) })}
      </p>
      {status.lastError && (
        <p class="backups__error">{t('backups.lastError', { date: dateOf(status.lastError.at) })}</p>
      )}
    </section>
  );
}

function LocalBackups({ store, onNotice }: { store: BackupsStore; onNotice: (text: string) => void }) {
  const includeMedia = useSignal(false);
  const restoring = useSignal<BackupMeta | null>(null);
  const busy = store.running.value.name !== 'idle';
  const list = store.backups.value;
  return (
    <section class="backups__section" aria-labelledby="backups-local">
      <h3 id="backups-local">{t('backups.local')}</h3>
      <div class="backups__create">
        <label class="backups__check">
          <input
            type="checkbox"
            checked={includeMedia.value}
            onChange={(event) => {
              includeMedia.value = event.currentTarget.checked;
            }}
          />
          {t('backups.includeMedia')}
        </label>
        <button
          type="button"
          class="button button--primary"
          disabled={busy}
          onClick={() => {
            store
              .create(includeMedia.value)
              .then((created) => {
                if (created) onNotice(t('backups.created'));
              })
              .catch(report);
          }}
        >
          {t('backups.create')}
        </button>
      </div>
      {store.load.value === 'ready' && list.length === 0 && <p>{t('backups.empty')}</p>}
      {list.length > 0 && (
        <ul class="backups__list">
          {list.map((backup) => {
            const date = dateOf(backup.created);
            return (
              <li key={backup.file} class="backups__item">
                <div class="backups__meta">
                  <span class="backups__date">{date}</span>
                  <span class="backups__details">
                    {t(`backups.kind.${backup.kind}`)} · {sizeOf(backup.size)} ·{' '}
                    {backup.includesMedia ? t('backups.withMedia') : t('backups.withoutMedia')}
                  </span>
                </div>
                <div class="backups__actions">
                  <button
                    type="button"
                    class="button"
                    disabled={busy}
                    aria-label={t('backups.downloadLabel', { date })}
                    onClick={() => {
                      store.download(backup.file).catch(report);
                    }}
                  >
                    {t('backups.download')}
                  </button>
                  <button
                    type="button"
                    class="button"
                    disabled={busy}
                    aria-label={t('backups.restoreLabel', { date })}
                    onClick={() => {
                      restoring.value = backup;
                    }}
                  >
                    {t('backups.restore')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {restoring.value && (
        <Dialog
          title={t('backups.restoreTitle')}
          onClose={() => {
            restoring.value = null;
          }}
        >
          <p class="dialog__text">{t('backups.restoreText', { date: dateOf(restoring.value.created) })}</p>
          <div class="dialog__actions">
            <button
              type="button"
              class="button"
              onClick={() => {
                restoring.value = null;
              }}
            >
              {t('backups.cancel')}
            </button>
            <button
              type="button"
              class="button button--primary"
              onClick={() => {
                const file = restoring.value?.file;
                restoring.value = null;
                if (!file) return;
                store
                  .restore(file)
                  .then((result) => {
                    if (result) {
                      onNotice(t('backups.restored', { notes: result.counts.notes, cards: result.counts.cards }));
                    }
                  })
                  .catch(report);
              }}
            >
              {t('backups.restore')}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function Maintenance({ store, onNotice }: { store: BackupsStore; onNotice: (text: string) => void }) {
  const confirmCheck = useSignal(false);
  const busy = store.running.value.name !== 'idle';
  return (
    <section class="backups__section" aria-labelledby="backups-maintenance">
      <h3 id="backups-maintenance">{t('backups.maintenance')}</h3>
      <p class="field__hint">{t('backups.maintenanceHint')}</p>
      <div class="backups__actions">
        <button
          type="button"
          class="button"
          disabled={busy}
          onClick={() => {
            confirmCheck.value = true;
          }}
        >
          {t('backups.checkCollection')}
        </button>
        <button
          type="button"
          class="button"
          disabled={busy}
          onClick={() => {
            store.checkMedia().catch(report);
          }}
        >
          {t('backups.checkMedia')}
        </button>
      </div>
      {confirmCheck.value && (
        <Dialog
          title={t('backups.checkCollection')}
          onClose={() => {
            confirmCheck.value = false;
          }}
        >
          <p class="dialog__text">{t('backups.checkCollectionText')}</p>
          <div class="dialog__actions">
            <button
              type="button"
              class="button"
              onClick={() => {
                confirmCheck.value = false;
              }}
            >
              {t('backups.cancel')}
            </button>
            <button
              type="button"
              class="button button--primary"
              onClick={() => {
                confirmCheck.value = false;
                store.checkCollection().catch(report);
              }}
            >
              {t('backups.check')}
            </button>
          </div>
        </Dialog>
      )}
      {store.checkReport.value && <CheckReportView report={store.checkReport.value} />}
      {store.mediaReport.value && (
        <MediaReportView store={store} report={store.mediaReport.value} onNotice={onNotice} />
      )}
    </section>
  );
}

function CheckReportView({ report: result }: { report: CheckReport }) {
  const fixes: Array<[string, number]> = Object.entries<number>({ ...result.fixed }).filter(([, count]) => count > 0);
  return (
    <section class="backups__report" aria-labelledby="backups-check-report">
      <h4 id="backups-check-report">{t('backups.checkReport')}</h4>
      {fixes.length === 0 ? (
        <p>{t('backups.nothingFixed')}</p>
      ) : (
        <ul>
          {fixes.map(([key, count]) => (
            <li key={key}>{t(`backups.fixed.${key}`, { count })}</li>
          ))}
        </ul>
      )}
      <p>{t('backups.rebuilt', { notes: result.rebuilt.notes, stats: result.rebuilt.dailyStats })}</p>
    </section>
  );
}

function MediaReportView({
  store,
  report: result,
  onNotice,
}: {
  store: BackupsStore;
  report: MediaCheckResult;
  onNotice: (text: string) => void;
}) {
  const confirmDelete = useSignal(false);
  const fine = result.missing.length === 0 && result.unused.length === 0;
  return (
    <section class="backups__report" aria-labelledby="backups-media-report">
      <h4 id="backups-media-report">{t('backups.mediaReport')}</h4>
      {fine && <p>{t('backups.mediaFine')}</p>}
      {result.missing.length > 0 && (
        <>
          <p>{t('backups.missing', { count: result.missing.length })}</p>
          <ul class="backups__files">
            {result.missing.map((file) => (
              <li key={file.name}>{t('backups.missingItem', { name: file.name, count: file.noteIds.length })}</li>
            ))}
          </ul>
        </>
      )}
      {result.unused.length > 0 && (
        <>
          <p>{t('backups.unused', { count: result.unused.length })}</p>
          <ul class="backups__files">
            {result.unused.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <button
            type="button"
            class="button"
            disabled={store.running.value.name !== 'idle'}
            onClick={() => {
              confirmDelete.value = true;
            }}
          >
            {t('backups.deleteUnused')}
          </button>
        </>
      )}
      {confirmDelete.value && (
        <Dialog
          title={t('backups.deleteTitle')}
          onClose={() => {
            confirmDelete.value = false;
          }}
        >
          <p class="dialog__text">{t('backups.deleteText', { count: result.unused.length })}</p>
          <div class="dialog__actions">
            <button
              type="button"
              class="button"
              onClick={() => {
                confirmDelete.value = false;
              }}
            >
              {t('backups.cancel')}
            </button>
            <button
              type="button"
              class="button button--danger"
              onClick={() => {
                confirmDelete.value = false;
                store
                  .deleteUnused()
                  .then((count) => {
                    onNotice(t('backups.deleted', { count }));
                  })
                  .catch(report);
              }}
            >
              {t('backups.delete')}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function ProgressDialog({ store }: { store: BackupsStore }) {
  const running = store.running.value;
  if (running.name !== 'restore' && running.name !== 'check') return null;
  const title = running.name === 'restore' ? t('backups.restoring') : t('backups.checking');
  const progress = running.progress;
  const value =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : undefined;
  return (
    <Dialog
      title={title}
      onClose={() => {
        store.cancel();
      }}
    >
      <div
        class="backups__progress"
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(value === undefined ? {} : { 'aria-valuenow': value })}
      >
        <span class="backups__progress-fill" style={{ width: `${String(value ?? 0)}%` }} />
      </div>
      <p class="dialog__text">{value === undefined ? t('backups.preparing') : t('backups.percent', { value })}</p>
      <div class="dialog__actions">
        <button
          type="button"
          class="button"
          onClick={() => {
            store.cancel();
          }}
        >
          {t('backups.cancel')}
        </button>
      </div>
    </Dialog>
  );
}
