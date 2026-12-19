// SCR-009 statistics (IU-048). Without an RPC client (frame component tests) only the heading renders.
import { useContext } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { t } from '../../i18n';
import { StatsScreen } from './StatsScreen';

export default function StatsView() {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view stats" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.stats')}</h2>
      </section>
    );
  }
  return <StatsScreen />;
}
