// About (SCR-018, FR-127, D-05, D-10): licence, copyright and attribution notices, third-party
// licences, and the link to the complete corresponding source of the running build.
import { t } from '../../i18n';
import thirdParty from './thirdParty.json';
import './about.css';

export const REPOSITORY = 'https://github.com/lane4swim/learning';

/** The build commit from the page's build-commit meta tag (vite.config.ts), or null. */
export function buildCommit(doc: Document): string | null {
  const value = doc.querySelector<HTMLMetaElement>('meta[name="build-commit"]')?.content ?? '';
  return /^[0-9a-f]{7,40}$/.test(value) ? value : null;
}

/** FR-127: the repository at the commit the build was made from. */
export function sourceUrl(commit: string | null): string {
  return commit ? `${REPOSITORY}/tree/${commit}` : REPOSITORY;
}

export default function AboutView() {
  const commit = buildCommit(document);
  return (
    <section class="view about" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.about')}</h2>

      <section aria-labelledby="about-licence">
        <h3 id="about-licence">{t('about.licenceTitle')}</h3>
        <p>{t('about.copyright')}</p>
        <p>{t('about.licence')}</p>
        <p>{t('about.warranty')}</p>
        <p>
          <a href={`${import.meta.env.BASE_URL}LICENSE`}>LICENSE</a>
        </p>
      </section>

      <section aria-labelledby="about-source">
        <h3 id="about-source">{t('about.sourceTitle')}</h3>
        <p>{t('about.sourceText')}</p>
        <p>
          <a href={sourceUrl(commit)} rel="noopener">
            {t('about.sourceLink')}
          </a>
        </p>
        <p>{t('about.build', { commit: commit ? commit.slice(0, 12) : t('about.unknownBuild') })}</p>
      </section>

      <section aria-labelledby="about-thanks">
        <h3 id="about-thanks">{t('about.thanksTitle')}</h3>
        <p>{t('about.anki')}</p>
        <p>{t('about.fsrs')}</p>
      </section>

      <section aria-labelledby="about-third-party">
        <h3 id="about-third-party">{t('about.thirdPartyTitle')}</h3>
        <p>{t('about.thirdPartyText')}</p>
        {thirdParty.map((entry) => (
          <details key={entry.name} class="about__package" aria-label={entry.name}>
            <summary>
              {entry.name} {entry.version} · {entry.license}
            </summary>
            <pre class="about__licence">{entry.text}</pre>
          </details>
        ))}
      </section>
    </section>
  );
}
