// Import screen (SCR-010, SCR-011; FR-017, FR-018, FR-022, FR-024, FR-131, FR-133):
// TC-201 file picker and drop, TC-202 CSV preview and mapping, TC-203 backup contents, restore
// confirmation and §9.5 error messages; the report of both kinds (SCR-011).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { RecallError } from '../../../shared/errors';
import { RpcProvider } from '../../app/RpcContext';
import { ImportScreen, type Device } from './ImportScreen';
import { controlledRpc, type Answer } from './testing';

const DESKTOP: Device = {
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  platform: 'Linux x86_64',
  maxTouchPoints: 0,
};
const IPHONE: Device = {
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  platform: 'iPhone',
  maxTouchPoints: 5,
};
const IPAD_DESKTOP_MODE: Device = {
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  platform: 'MacIntel',
  maxTouchPoints: 5,
};

const NOTETYPES = [
  { id: 11, name: 'Basic', type: 0, fields: ['Front', 'Back'] },
  { id: 12, name: 'Basic (and reversed card)', type: 0, fields: ['Front', 'Back'] },
  { id: 13, name: 'Cloze', type: 1, fields: ['Text', 'Back Extra'] },
];
const zero = { new: 0, learn: 0, review: 0 };
const TREE = [
  { id: 1, name: 'Default', label: 'Default', dyn: 0, collapsed: false, hasCards: false, counts: zero, children: [] },
  {
    id: 20,
    name: 'Lang',
    label: 'Lang',
    dyn: 0,
    collapsed: false,
    hasCards: false,
    counts: zero,
    children: [
      {
        id: 21,
        name: 'Lang::German',
        label: 'German',
        dyn: 0,
        collapsed: false,
        hasCards: false,
        counts: zero,
        children: [],
      },
    ],
  },
  {
    id: 30,
    name: 'Filtered',
    label: 'Filtered',
    dyn: 1,
    collapsed: false,
    hasCards: false,
    counts: zero,
    children: [],
  },
];

const TEXT_INSPECT = {
  kind: 'text',
  fileName: 'vocab.txt',
  encoding: 'utf-8',
  bom: false,
  separator: '\t',
  html: true,
  detectedHeaders: { separator: '\t', html: true, notetype: 'Basic', deck: 'Lang::German', tagsColumn: 3 },
  columns: 3,
  mapping: { columns: 3, fields: [0, 1], tags: 2, guid: null, notetype: null, deck: null },
  notetypeId: 11,
  deckId: 21,
  preview: Array.from({ length: 10 }, (_, i) => [`front ${String(i)}`, `back ${String(i)}`, 'tag']),
  counts: { rows: 240 },
  truncated: true,
  warnings: [{ line: 4, code: 'headerUnknown', header: 'colour' }],
};

const BACKUP_INSPECT = {
  kind: 'backup',
  manifest: {
    formatVersion: 1,
    createdAt: '2026-12-01T08:30:00.000Z',
    app: { version: '0.4.2', commit: 'abc1234' },
    collectionId: 'c0ffee',
    includesMedia: true,
  },
  counts: { notes: 1234, cards: 2345, revlog: 34567, media: 12 },
  warnings: [],
};

function setup(device: Device = DESKTOP, answers: Record<string, Answer> = {}, query: Record<string, string> = {}) {
  const control = controlledRpc({ 'notetypes.list': () => NOTETYPES, 'decks.tree': () => TREE, ...answers });
  render(
    <RpcProvider rpc={control.rpc}>
      <ImportScreen device={device} query={query} />
    </RpcProvider>,
  );
  return control;
}

function fileInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  return input;
}

function choose(file: File): void {
  const input = fileInput();
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

const csv = (name = 'vocab.txt') => new File(['a\tb\tc'], name, { type: 'text/plain' });
const recall = (name = 'backup.recall') => new File(['PK'], name, { type: 'application/zip' });

afterEach(cleanup);

describe('TC-201 file picker and drop (FR-024, FR-131, IOS-04)', () => {
  it('filters the picker by the import extensions on desktop (.rekal and .recall, D-74)', () => {
    setup(DESKTOP);
    expect(screen.getByRole('heading', { level: 2, name: 'Import' })).toBeTruthy();
    expect(fileInput().getAttribute('accept')).toBe('.rekal,.recall,.csv,.tsv,.txt');
    expect(screen.getByLabelText('Choose a file')).toBe(fileInput());
  });

  it('does not filter on iPhone and on iPad in desktop mode, so .recall files can be picked', () => {
    setup(IPHONE);
    expect(fileInput().hasAttribute('accept')).toBe(false);
    cleanup();
    setup(IPAD_DESKTOP_MODE);
    expect(fileInput().hasAttribute('accept')).toBe(false);
  });

  it('sends a picked file to import.inspect as a Blob (any name on iOS: the worker checks the type)', async () => {
    const { calls } = setup(IPHONE);
    const file = new File(['PK'], 'backup.recall.zip');
    choose(file);
    await waitFor(() => {
      expect(calls.map((c) => c.method)).toContain('import.inspect');
    });
    expect((calls.find((c) => c.method === 'import.inspect')?.params as { file: File }).file).toBe(file);
  });

  it('accepts dropped files with the same extensions and refuses others without calling the worker', async () => {
    const { calls } = setup(DESKTOP, {
      'import.inspect': () => {
        throw new RecallError('IMPORT_CORRUPT', 'not a real file');
      },
    });
    const zone = () => screen.getByRole('region', { name: 'Drop a file here' });
    fireEvent.dragOver(zone(), { dataTransfer: { files: [], types: ['Files'] } });
    expect(zone().className).toContain('import-drop--active');
    fireEvent.drop(zone(), { dataTransfer: { files: [new File(['x'], 'photo.png')], types: ['Files'] } });
    expect((await screen.findByRole('alert')).textContent).toContain('.rekal, .csv, .tsv or .txt');
    expect(calls.some((c) => c.method === 'import.inspect')).toBe(false);
    // While a file is read, further drops are ignored; each of these is read (and refused) in turn.
    for (const [i, name] of ['a.recall', 'b.CSV', 'c.tsv', 'd.txt', 'e.Rekal'].entries()) {
      fireEvent.drop(zone(), { dataTransfer: { files: [new File(['x'], name)], types: ['Files'] } });
      await waitFor(() => {
        expect(calls.filter((c) => c.method === 'import.inspect')).toHaveLength(i + 1);
      });
      await screen.findByText('The file could not be read. Nothing was changed.');
    }
  });

  it('says "restore a backup" when opened from the welcome card', () => {
    setup(DESKTOP, {}, { kind: 'backup' });
    expect(screen.getByText(/Choose a \.rekal backup file/)).toBeTruthy();
  });
});

describe('TC-202 CSV preview and mapping (FR-022, WF-07)', () => {
  async function inspected() {
    const control = setup(DESKTOP, { 'import.inspect': () => TEXT_INSPECT });
    choose(csv());
    await screen.findByRole('table', { name: 'Preview' });
    return control;
  }

  it('shows 10 preview rows with the row count, warnings and the detected separator', async () => {
    await inspected();
    const table = screen.getByRole('table', { name: 'Preview' });
    expect(within(table).getAllByRole('row')).toHaveLength(11); // header row with the column roles + 10
    expect(screen.getByText('front 9')).toBeTruthy();
    expect(screen.getByText(/at least 240 rows/)).toBeTruthy();
    expect(screen.getByText(/Separator: tab/)).toBeTruthy();
    expect(screen.getByText(/Line 4: unknown header “colour”/)).toBeTruthy();
  });

  it('preselects note type, deck, field and tags columns from the # headers', async () => {
    await inspected();
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Note type' }).value).toBe('11');
    const deck = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Deck' });
    expect(deck.value).toBe('21');
    expect([...deck.options].map((o) => o.textContent)).toEqual([
      'From the file, else the current deck',
      'Default',
      'Lang',
      'Lang::German',
    ]);
    const roles = [1, 2, 3].map(
      (n) =>
        screen.getByRole<HTMLSelectElement>('combobox', { name: `Column ${String(n)}` }).selectedOptions[0]
          ?.textContent,
    );
    expect(roles).toEqual(['Front', 'Back', 'Tags']);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /Skip/ }).checked).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Fields contain HTML' }).checked).toBe(true);
  });

  it('lets the user change the mapping and sends it with the options to import.run', async () => {
    const { calls } = await inspected();
    fireEvent.change(screen.getByRole('combobox', { name: 'Note type' }), { target: { value: '13' } });
    expect(
      [...screen.getByRole<HTMLSelectElement>('combobox', { name: 'Column 1' }).options].map((o) => o.textContent),
    ).toEqual(['Ignore', 'Text', 'Back Extra', 'Tags', 'Note type', 'Deck', 'GUID']);
    // Choosing a role that another column has moves it: column 2 becomes Text, column 1 is ignored.
    fireEvent.change(screen.getByRole('combobox', { name: 'Column 2' }), { target: { value: 'field:0' } });
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Column 1' }).value).toBe('ignore');
    fireEvent.change(screen.getByRole('combobox', { name: 'Deck' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('radio', { name: /Update/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Fields contain HTML' }));
    fireEvent.input(screen.getByRole('textbox', { name: 'Add tags' }), { target: { value: 'imported  vocab ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Import$/ }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'import.run')).toBe(true);
    });
    const run = calls.find((c) => c.method === 'import.run');
    expect(run?.params).toEqual({
      kind: 'text',
      file: expect.any(File) as File,
      options: {
        duplicates: 'update',
        notetypeId: 13,
        html: false,
        tags: ['imported', 'vocab'],
        mapping: { columns: 3, fields: [1, null], tags: 2, guid: null, notetype: null, deck: null },
      },
    });
  });

  it('labels fields by number when the note type comes from the file, and needs one mapped field', async () => {
    await inspected();
    fireEvent.change(screen.getByRole('combobox', { name: 'Note type' }), { target: { value: '' } });
    const column1 = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Column 1' });
    expect(column1.selectedOptions[0]?.textContent).toBe('Field 1');
    fireEvent.change(column1, { target: { value: 'ignore' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Column 2' }), { target: { value: 'ignore' } });
    expect(screen.getByRole('button', { name: /^Import$/ }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Map at least one column to a field.')).toBeTruthy();
  });

  it('shows progress, cancels without changes, then shows the report with a link to the cards (SCR-011)', async () => {
    const { calls, held } = await inspected();
    fireEvent.click(screen.getByRole('button', { name: /^Import$/ }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'import.run')).toBe(true);
    });
    held('import.run').options?.onProgress?.({ phase: 'import.write', done: 120, total: 240 });
    expect((await screen.findByRole('progressbar', { name: 'Import progress' })).getAttribute('aria-valuenow')).toBe(
      '50',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect((await screen.findByRole('status')).textContent).toContain('Import cancelled. Nothing was changed.');
    // The mapping is still there; run again and finish.
    fireEvent.click(screen.getByRole('button', { name: /^Import$/ }));
    await waitFor(() => {
      expect(calls.filter((c) => c.method === 'import.run')).toHaveLength(2);
    });
    held('import.run').resolve({
      kind: 'text',
      counts: { rows: 240, added: 230, updated: 0, duplicates: 2, skipped: 10, cards: 460, decksCreated: 1 },
      skipped: [
        { line: 7, reason: 'duplicate' },
        { line: 9, reason: 'columnCount', expected: 3, actual: 2 },
      ],
      missingMedia: ['dog.png'],
      warnings: [{ code: 'encoding', encoding: 'windows-1252' }],
    });
    const report = await screen.findByRole('region', { name: 'Import finished' });
    expect(within(report).getByText('230').closest('div')?.textContent).toContain('Notes added');
    expect(within(report).getByText(/Line 7: a note with this first field exists already/)).toBeTruthy();
    expect(within(report).getByText(/Line 9: 2 columns instead of 3/)).toBeTruthy();
    expect(within(report).getByText('dog.png')).toBeTruthy();
    expect(within(report).getByText(/Windows-1252/)).toBeTruthy();
    expect(within(report).getByRole('link', { name: 'Show the cards added today' }).getAttribute('href')).toBe(
      '/browse?q=added%3A1',
    );
    fireEvent.click(within(report).getByRole('button', { name: 'Import another file' }));
    expect(screen.getByLabelText('Choose a file')).toBeTruthy();
  });
});

describe('TC-203 backup contents, confirmation and errors (FR-133, §9.5)', () => {
  it('shows date, app version and counts; restoring needs confirmation', async () => {
    const { calls, held } = setup(DESKTOP, { 'import.inspect': () => BACKUP_INSPECT });
    choose(recall());
    const summary = await screen.findByRole('region', { name: 'Backup file' });
    expect(summary.textContent).toContain('2026');
    expect(summary.textContent).toContain('0.4.2');
    expect(within(summary).getByText('1,234')).toBeTruthy();
    expect(within(summary).getByText('34,567')).toBeTruthy();
    expect(summary.textContent).toContain('Includes media');
    fireEvent.click(screen.getByRole('button', { name: 'Restore this backup' }));
    const dialog = screen.getByRole('dialog', { name: 'Replace your collection?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.some((c) => c.method === 'import.run')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Restore this backup' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Replace your collection?' })).getByRole('button', {
        name: 'Replace collection',
      }),
    );
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'import.run')).toBe(true);
    });
    expect(held('import.run').params).toEqual({ kind: 'backup', file: expect.any(File) as File });
    held('import.run').resolve({
      kind: 'backup',
      database: 'recall-2',
      counts: { notes: 1234, cards: 2345, revlog: 34567, media: 12 },
      warnings: [{ code: 'svgCleaned', name: 'chart.svg', removed: ['script'] }],
    });
    const report = await screen.findByRole('region', { name: 'Restore finished' });
    expect(within(report).getByText('2,345')).toBeTruthy();
    expect(within(report).getByText(/chart\.svg/)).toBeTruthy();
    expect(within(report).getByRole('link', { name: 'Go to the decks' }).getAttribute('href')).toBe('/');
  });

  it.each([
    ['IMPORT_CORRUPT', 'The file could not be read. Nothing was changed.'],
    ['BACKUP_VERSION_UNSUPPORTED', 'This backup comes from a newer app version. Update the app, then try again.'],
  ])('maps %s from import.inspect to its §9.5 message', async (code, message) => {
    setup(DESKTOP, {
      'import.inspect': () => {
        throw new RecallError(code as 'IMPORT_CORRUPT', 'detail');
      },
    });
    choose(recall());
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.getByLabelText('Choose a file')).toBeTruthy();
  });

  it('maps a failed restore (quota) to its message and keeps the backup summary', async () => {
    const { calls, held } = setup(DESKTOP, { 'import.inspect': () => BACKUP_INSPECT });
    choose(recall());
    fireEvent.click(await screen.findByRole('button', { name: 'Restore this backup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace collection' }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'import.run')).toBe(true);
    });
    held('import.run').reject(new RecallError('STORAGE_QUOTA', 'full'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Not enough storage space. The last change was not saved.',
    );
    expect(screen.getByRole('region', { name: 'Backup file' })).toBeTruthy();
  });
});
