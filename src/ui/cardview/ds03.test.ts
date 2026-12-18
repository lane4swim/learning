// TC-199: the DS-03 starter corpus — at least 10 hand-made note types covering real-world
// HTML/CSS, cloze, media and script cases (§14.2), with an inventory and a licence file; every
// card renders and passes through the card view sanitiser. Plan IU-031.
/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DS03_DIR, readInventory, readNotetypeFile, renderCorpus } from '../../../tests/fixtures/ds03/load';
import { sanitizeCard } from './sanitize';

const inventory = readInventory();

describe('TC-199 DS-03 starter corpus', () => {
  it('has at least 10 note types, all listed in the inventory', () => {
    const files = readdirSync(`${DS03_DIR}notetypes`)
      .map((f) => `notetypes/${f}`)
      .sort();
    expect(files.length).toBeGreaterThanOrEqual(10);
    expect(inventory.notetypes.map((e) => e.file).sort()).toEqual(files);
    const media = readdirSync(`${DS03_DIR}media`)
      .map((f) => `media/${f}`)
      .sort();
    expect(inventory.media.map((e) => e.file).sort()).toEqual(media);
  });

  it('covers HTML, CSS, cloze, media and scripts (§14.2) and the TC-092 cases', () => {
    const covered = new Set(inventory.notetypes.flatMap((e) => e.covers));
    for (const need of [
      'html',
      'css',
      'cloze',
      'media',
      'script',
      'bodySelectors',
      'nightMode',
      'fontFace',
      'fixedOverlay',
      'svg',
      'remote',
      'typeAnswer',
    ]) {
      expect(covered.has(need), need).toBe(true);
    }
  });

  it('names the source and licence of every entry and ships the licence file', () => {
    for (const entry of [...inventory.notetypes, ...inventory.media]) {
      expect(entry.source, entry.file).toBe('hand-made');
      expect(entry.licence, entry.file).toBe('CC0-1.0');
    }
    expect(readFileSync(`${DS03_DIR}LICENSE.md`, 'utf8')).toContain('CC0 1.0');
  });

  it('every inventory entry matches its file', () => {
    for (const entry of inventory.notetypes) {
      const file = readNotetypeFile(entry.file);
      expect(file.name).toBe(entry.name);
      expect(file.notes).toHaveLength(entry.notes);
      for (const note of file.notes) expect(note.fields).toHaveLength(file.flds.length);
    }
  });

  it('every card side renders and sanitises; script cases report removals', () => {
    const cards = renderCorpus();
    expect(cards.length).toBeGreaterThanOrEqual(30);
    for (const { id, card } of cards) {
      const result = sanitizeCard(card.html, { mediaUrl: (n) => `/media/${n}`, fontPrefix: 'rc-', knownFamilies: [] });
      const box = document.createElement('div');
      box.append(result.fragment);
      expect(box.innerHTML, id).not.toMatch(/<script|onerror=|onclick=|javascript:|tracker\.example/i);
      if (id.startsWith('08-') || (id.startsWith('10-') && id.endsWith('back')))
        expect(result.removed.length, id).toBeGreaterThan(0);
    }
  });

  it('referenced media files exist', () => {
    for (const name of ['cat.svg', 'flag.svg']) expect(existsSync(`${DS03_DIR}media/${name}`)).toBe(true);
  });
});
