// TC-122: the string coverage check fails when a key exists in one locale only, and passes for the committed files.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkMessages } from './check-i18n.mjs';

const dirs: string[] = [];
function tree(files: Record<string, Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'recall-i18n-'));
  dirs.push(root);
  for (const [path, messages] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(messages));
  }
  return root;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('TC-122 i18n coverage check', () => {
  it('passes for the committed message files', () => {
    expect(checkMessages('src/ui/i18n')).toEqual([]);
  });

  it('fails when a key exists in one locale only', () => {
    const root = tree({
      'en/nav.json': { decks: 'Decks', add: 'Add' },
      'de/nav.json': { decks: 'Stapel' },
    });
    expect(checkMessages(root)).toEqual([expect.stringContaining('nav.add') as unknown]);
  });

  it('fails when an area file is missing in a locale', () => {
    const root = tree({ 'en/stats.json': { title: 'Statistics' }, 'de/nav.json': {}, 'en/nav.json': {} });
    expect(checkMessages(root).join('\n')).toMatch(/de\/stats\.json/);
  });

  it('fails on a message with unbalanced braces', () => {
    const root = tree({ 'en/a.json': { x: '{count, plural, one {#}' }, 'de/a.json': { x: '{count}' } });
    expect(checkMessages(root).join('\n')).toMatch(/en\/a\.json.*x/);
  });

  it('fails on an empty message', () => {
    const root = tree({ 'en/a.json': { x: '' }, 'de/a.json': { x: 'y' } });
    expect(checkMessages(root).join('\n')).toMatch(/empty/);
  });
});
