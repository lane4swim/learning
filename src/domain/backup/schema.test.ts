// TC-176: the JSON Schemas of format version 1 (docs/backup-format/v1/) validate a written backup
// and reject records with wrong types (§8.5). Plan IU-012.
import Ajv2020 from 'ajv/dist/2020';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import cardSchema from '../../../docs/backup-format/v1/card.schema.json';
import collectionSchema from '../../../docs/backup-format/v1/collection.schema.json';
import manifestSchema from '../../../docs/backup-format/v1/manifest.schema.json';
import noteSchema from '../../../docs/backup-format/v1/note.schema.json';
import revlogSchema from '../../../docs/backup-format/v1/revlog.schema.json';
import { generateFixture } from '../../../tools/gen-backup-fixture/fixture';

const ajv = new Ajv2020({ allErrors: true, strict: true });
const validate = {
  manifest: ajv.compile(manifestSchema),
  collection: ajv.compile(collectionSchema),
  note: ajv.compile(noteSchema),
  card: ajv.compile(cardSchema),
  revlog: ajv.compile(revlogSchema),
};

const decode = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);
const json = (bytes: Uint8Array | undefined): Record<string, unknown> =>
  JSON.parse(decode(bytes)) as Record<string, unknown>;
const lines = (bytes: Uint8Array | undefined): Array<Record<string, unknown>> =>
  decode(bytes)
    .split('\n')
    .filter((l) => l !== '')
    .map((l) => JSON.parse(l) as Record<string, unknown>);

async function written(): Promise<Record<string, Uint8Array>> {
  const { bytes } = await generateFixture();
  return unzipSync(bytes);
}

function without(record: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}

function errors(fn: { errors?: unknown }): unknown {
  return fn.errors;
}

describe('TC-176 backup format v1 JSON Schemas', () => {
  it('a written backup passes every schema', async () => {
    const entries = await written();
    expect(validate.manifest(json(entries['manifest.json'])), JSON.stringify(errors(validate.manifest))).toBe(true);
    expect(validate.collection(json(entries['collection.json'])), JSON.stringify(errors(validate.collection))).toBe(
      true,
    );
    const pairs = [
      ['notes.jsonl', validate.note],
      ['cards.jsonl', validate.card],
      ['revlog.jsonl', validate.revlog],
    ] as const;
    for (const [entry, check] of pairs) {
      const records = lines(entries[entry]);
      expect(records.length).toBeGreaterThan(0);
      for (const record of records) expect(check(record), `${entry}: ${JSON.stringify(errors(check))}`).toBe(true);
    }
  });

  it('unknown fields are allowed everywhere (BR-063)', async () => {
    const entries = await written();
    const [note] = lines(entries['notes.jsonl']);
    expect(validate.note({ ...note, someFutureField: [1, 2] })).toBe(true);
    expect(validate.manifest({ ...json(entries['manifest.json']), signedBy: 'x' })).toBe(true);
  });

  it.each([
    ['note: fields is a string', 'note', (r: Record<string, unknown>) => ({ ...r, fields: 'a' })],
    ['note: derived sfld present', 'note', (r: Record<string, unknown>) => ({ ...r, sfld: 'a' })],
    ['note: derived searchText present', 'note', (r: Record<string, unknown>) => ({ ...r, searchText: 'a' })],
    ['note: id is a string', 'note', (r: Record<string, unknown>) => ({ ...r, id: '1' })],
    ['note: guid missing', 'note', (r: Record<string, unknown>) => without(r, 'guid')],
    ['card: due is a string', 'card', (r: Record<string, unknown>) => ({ ...r, due: '1' })],
    ['card: queue out of range', 'card', (r: Record<string, unknown>) => ({ ...r, queue: 7 })],
    ['card: fractional id', 'card', (r: Record<string, unknown>) => ({ ...r, id: 1.5 })],
    ['revlog: ease 5', 'revlog', (r: Record<string, unknown>) => ({ ...r, ease: 5 })],
    ['revlog: time is null', 'revlog', (r: Record<string, unknown>) => ({ ...r, time: null })],
  ] as const)('rejects %s', async (_why, kind, change) => {
    const entries = await written();
    const source = { note: 'notes.jsonl', card: 'cards.jsonl', revlog: 'revlog.jsonl' }[kind];
    const [record] = lines(entries[source]);
    if (!record) throw new Error('no record');
    expect(validate[kind](change(record))).toBe(false);
  });

  it.each([
    ['formatVersion is a string', (m: Record<string, unknown>) => ({ ...m, formatVersion: '1' })],
    ['format is wrong', (m: Record<string, unknown>) => ({ ...m, format: 'zip' })],
    [
      'a file hash is not hex',
      (m: Record<string, unknown>) => ({ ...m, files: { 'notes.jsonl': { size: 1, sha256: 'x' } } }),
    ],
    ['counts missing', (m: Record<string, unknown>) => without(m, 'counts')],
    ['scope is deck without rootDeckId', (m: Record<string, unknown>) => ({ ...m, scope: 'deck' })],
  ])('rejects a manifest whose %s', async (_why, change) => {
    const manifest = json((await written())['manifest.json']);
    expect(validate.manifest(change(manifest))).toBe(false);
  });

  it.each([
    ['a deck without name', (c: Record<string, unknown>) => ({ ...c, decks: [{ id: 1 }] })],
    [
      'config.crt as a string',
      (c: Record<string, unknown>) => ({ ...c, config: { ...(c.config as object), crt: 'x' } }),
    ],
    ['notetypes not an array', (c: Record<string, unknown>) => ({ ...c, notetypes: {} })],
    [
      'a preset with new.perDay as a string',
      (c: Record<string, unknown>) => {
        const [preset] = c.presets as Array<Record<string, unknown>>;
        return { ...c, presets: [{ ...preset, new: { ...(preset?.new as object), perDay: '20' } }] };
      },
    ],
  ])('rejects collection.json with %s', async (_why, change) => {
    const collection = json((await written())['collection.json']);
    expect(validate.collection(change(collection))).toBe(false);
  });
});
