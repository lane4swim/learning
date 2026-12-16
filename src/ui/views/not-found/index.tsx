// Shown for any path that is not a route of §10.1.
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';

export default function NotFoundView() {
  return (
    <section class="view" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.notFound')}</h2>
      <p>{t('views.notFoundText')}</p>
      <Link to={{ name: 'decks' }}>{t('views.backToDecks')}</Link>
    </section>
  );
}
