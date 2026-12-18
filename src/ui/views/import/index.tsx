// SCR-010/SCR-011 import screen (IU-013). Without an RPC client (frame component tests) only the
// heading renders.
import { useContext } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { t } from '../../i18n';
import type { ViewProps } from '../../routes';
import { ImportScreen } from './ImportScreen';

export default function ImportView({ route }: Partial<ViewProps>) {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view import" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.import')}</h2>
      </section>
    );
  }
  return <ImportScreen query={route?.query ?? {}} />;
}
