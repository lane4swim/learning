// SCR-012 export screen (IU-017). Without an RPC client (frame component tests) only the heading renders.
import { useContext } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { t } from '../../i18n';
import { ExportScreen } from './ExportScreen';

export default function ExportView() {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view export" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.export')}</h2>
      </section>
    );
  }
  return <ExportScreen />;
}
