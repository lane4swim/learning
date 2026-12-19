// SCR-013 settings view (§10.1). Without an RPC client (frame tests) only the title is shown.
import { useContext } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { t } from '../../i18n';
import { lockStore } from '../../state/lockStore';
import { settingsStore } from '../../state/settingsStore';
import { SettingsScreen } from './SettingsScreen';

export default function SettingsView() {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view settings" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.settings')}</h2>
      </section>
    );
  }
  return <SettingsScreen rpc={rpc} store={settingsStore()} writer={lockStore().lock.value === 'writer'} />;
}
