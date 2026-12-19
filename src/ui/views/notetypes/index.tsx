// SCR-006 note types (/notetypes) and SCR-007 note type editor (/notetypes/:id), plan IU-044.
import { useContext } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { t } from '../../i18n';
import type { ViewProps } from '../../routes';
import { NotetypeEditor } from './NotetypeEditor';
import { NotetypeList } from './NotetypeList';
import '../decks/decks.css';
import './notetypes.css';

export default function NotetypesView({ route }: ViewProps) {
  const rpc = useContext(RpcContext);
  const id = route.params.id;
  if (!rpc) {
    return (
      <section class="view notetypes" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.notetypes')}</h2>
      </section>
    );
  }
  return id === undefined ? <NotetypeList rpc={rpc} /> : <NotetypeEditor rpc={rpc} id={Number(id)} />;
}
