// Placeholder content for screens that later packages build; each view folder replaces its own use of it.
import { t } from '../i18n';

export function Placeholder({ title }: { title: string }) {
  return (
    <section class="view" aria-labelledby="view-title">
      <h2 id="view-title">{t(title)}</h2>
      <p>{t('views.placeholder')}</p>
    </section>
  );
}
