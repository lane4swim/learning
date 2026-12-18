// TC-210: the About screen (SCR-018, FR-127) shows the AGPL notice, the copyright and attribution
// notices (incl. Anki), the third-party licences generated from the lockfile, and the source link
// of the running build. Plan IU-032.
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { cleanup, render, screen, within } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import AboutView, { buildCommit, sourceUrl } from './index';
import thirdParty from './thirdParty.json';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

function setCommitMeta(content: string | null): void {
  document.head.querySelector('meta[name="build-commit"]')?.remove();
  if (content === null) return;
  const meta = document.createElement('meta');
  meta.name = 'build-commit';
  meta.content = content;
  document.head.append(meta);
}

afterEach(() => {
  cleanup();
  setCommitMeta(null);
});

describe('TC-210 About (FR-127)', () => {
  it('links to the source of the running build', () => {
    setCommitMeta(COMMIT);
    render(<AboutView />);
    const link = screen.getByRole('link', { name: /source code/i });
    expect(link.getAttribute('href')).toBe(`https://github.com/lane4swim/learning/tree/${COMMIT}`);
    expect(screen.getByText(COMMIT.slice(0, 12), { exact: false })).toBeTruthy();
  });

  it('reads the build commit from the meta tag; without one it links to the repository', () => {
    setCommitMeta(COMMIT);
    expect(buildCommit(document)).toBe(COMMIT);
    expect(sourceUrl(COMMIT)).toBe(`https://github.com/lane4swim/learning/tree/${COMMIT}`);
    setCommitMeta(null);
    expect(buildCommit(document)).toBeNull();
    expect(sourceUrl(null)).toBe('https://github.com/lane4swim/learning');
    setCommitMeta('not a sha"><script>');
    expect(buildCommit(document)).toBeNull();
  });

  it('shows the AGPL notice, the copyright and the Anki attribution', () => {
    setCommitMeta(COMMIT);
    render(<AboutView />);
    expect(screen.getByRole('heading', { level: 2, name: 'About' })).toBeTruthy();
    const licence = screen.getByRole('region', { name: 'Licence' });
    expect(licence.textContent).toContain('GNU Affero General Public License');
    expect(licence.textContent).toContain('version 3');
    expect(licence.textContent).toMatch(/WITHOUT ANY WARRANTY/i);
    expect(within(licence).getByRole('link', { name: 'LICENSE' }).getAttribute('href')).toBe(
      `${import.meta.env.BASE_URL}LICENSE`,
    );
    expect(licence.textContent).toMatch(/Copyright ©/);
    const attribution = screen.getByRole('region', { name: 'Acknowledgements' });
    expect(attribution.textContent).toContain('Anki');
    expect(attribution.textContent).toContain('Ankitects');
  });

  it('lists every third-party package that ships in the app with its licence text', () => {
    render(<AboutView />);
    const list = screen.getByRole('region', { name: 'Third-party licences' });
    for (const entry of thirdParty) {
      expect(list.textContent).toContain(`${entry.name} ${entry.version}`);
      expect(list.textContent).toContain(entry.license);
    }
    expect(within(list).getAllByRole('group')).toHaveLength(thirdParty.length);
  });

  it('the generated list matches the runtime packages of package-lock.json', () => {
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
      packages: Record<string, { version?: string; license?: string; dev?: boolean; link?: boolean }>;
    };
    const runtime = Object.entries(lock.packages)
      .filter(([path, e]) => path !== '' && !e.dev && !e.link)
      .map(([path, e]) => ({
        name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length),
        version: e.version,
        license: e.license,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    expect(thirdParty.map(({ name, version, license }) => ({ name, version, license }))).toEqual(runtime);
    for (const entry of thirdParty) expect(entry.text.length).toBeGreaterThan(100);
  });
});
