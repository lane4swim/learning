// SCR-010 import (FR-017, FR-018, FR-022, FR-024, FR-131, FR-133, UC-001, UC-003): pick or drop a
// file; a backup shows its contents and is restored after confirmation; a CSV/TSV file shows the
// preview and mapping; progress with cancel; then the SCR-011 report. The worker reads the file.
import { useEffect, useMemo } from 'preact/hooks';
import { useRpc } from '../../app/RpcContext';
import { t } from '../../i18n';
import { createImportStore, problemKey } from '../../state/importStore';
import { BackupSummary } from './BackupSummary';
import { FilePicker, type Device } from './FilePicker';
import { Progress } from './Progress';
import { BackupReport, TextReport } from './Report';
import { TextMapping } from './TextMapping';
import '../decks/decks.css';
import './import.css';

export type { Device };

function browserDevice(): Device {
  return { userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints };
}

export interface ImportScreenProps {
  device?: Device;
  query?: Readonly<Record<string, string>>;
}

export function ImportScreen({ device = browserDevice(), query = {} }: ImportScreenProps) {
  const rpc = useRpc();
  const store = useMemo(() => createImportStore(rpc), [rpc]);
  useEffect(
    () => () => {
      store.cancel();
    },
    [store],
  );
  const phase = store.phase.value;
  const problem = store.problem.value;

  return (
    <section class="view import" aria-labelledby="view-title">
      <div class="view__header">
        <h2 id="view-title">{t('views.import')}</h2>
      </div>
      {problem && (
        <p role="alert" class="import-alert">
          {t(problemKey(problem))}
        </p>
      )}
      {store.cancelled.value && (
        <p role="status" class="import-status">
          {t('import.cancelled')}
        </p>
      )}

      {(phase.name === 'pick' || phase.name === 'inspecting') && (
        <FilePicker
          device={device}
          intro={query.kind === 'backup' ? t('import.introBackup') : t('import.intro')}
          busy={phase.name === 'inspecting'}
          onFile={(file, via) => void store.choose(file, via)}
        />
      )}
      {phase.name === 'backup' && <BackupSummary store={store} info={phase.info} />}
      {phase.name === 'text' && <TextMapping store={store} info={phase.info} />}
      {phase.name === 'running' && (
        <Progress
          progress={phase.progress}
          onCancel={() => {
            store.cancel();
          }}
        />
      )}
      {phase.name === 'textReport' && (
        <TextReport
          report={phase.report}
          onAgain={() => {
            store.reset();
          }}
        />
      )}
      {phase.name === 'backupReport' && (
        <BackupReport
          report={phase.report}
          onAgain={() => {
            store.reset();
          }}
        />
      )}
    </section>
  );
}
