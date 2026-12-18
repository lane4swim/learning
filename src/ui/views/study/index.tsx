// SCR-004 review (IU-022) for the route study/:id. Without an RPC client (frame component tests)
// only the heading renders.
import { useContext } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { t } from '../../i18n';
import type { ViewProps } from '../../routes';
import { StudyScreen } from './StudyScreen';

export default function StudyView({ route }: ViewProps) {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view study" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.study')}</h2>
      </section>
    );
  }
  return <StudyScreen deckId={Number(route.params.id)} />;
}
