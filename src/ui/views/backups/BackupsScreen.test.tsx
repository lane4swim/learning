// SCR-014 backups screen (TC-236 component part): lists the local backups with the status,
// restores only after confirmation, and shows the Check collection and Check media reports.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RpcProvider } from '../../app/RpcContext';
import type { RpcClient } from '../../state/rpcClient';
import { BackupsScreen } from './BackupsScreen';

const BACKUP = { file: 'a.recall', created: Date.UTC(2027, 1, 1, 9), kind: 'manual', size: 2048, includesMedia: true };
const STATUS = { lastBackup: BACKUP, lastError: null, lastSaved: null, reminderDue: false };
const FIXED = {
  orphanedCards: 2,
  notesWithoutNotetype: 0,
  cardsWithoutDeck: 0,
  invalidDue: 0,
  invalidOdue: 0,
  fieldCounts: 1,
  missingCards: 0,
};

function rpcWith(answers: Record<string, unknown>) {
  const calls: Array<[string, unknown]> = [];
  const rpc: RpcClient = {
    call: <T,>(method: string, params?: unknown) => {
      calls.push([method, params]);
      return Promise.resolve(answers[method] as T);
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, calls, methods: () => calls.map(([m]) => m) };
}

function setup(answers: Record<string, unknown>) {
  const held = rpcWith({ 'backup.list': [BACKUP], 'backup.status': STATUS, ...answers });
  render(
    <RpcProvider rpc={held.rpc}>
      <BackupsScreen deliver={vi.fn(() => Promise.resolve('download' as const))} />
    </RpcProvider>,
  );
  return held;
}

afterEach(cleanup);

describe('BackupsScreen', () => {
  it('lists the backups and the status', async () => {
    setup({});
    expect(await screen.findByText(/Manual · 2 KB · with media/)).toBeTruthy();
    expect(screen.getByText('No backup file has been saved yet.')).toBeTruthy();
  });

  it('restores only after confirmation', async () => {
    const { calls, methods } = setup({
      'backup.restore': {
        kind: 'backup',
        database: 'x',
        counts: { notes: 3, cards: 4, revlog: 0, media: 0 },
        warnings: [],
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of / }));
    expect(methods()).not.toContain('backup.restore');
    const dialog = screen.getByRole('dialog', { name: 'Restore backup' });
    fireEvent.click(dialog.querySelector('.button--primary') as HTMLElement);
    await waitFor(() => {
      expect(screen.getByText('Backup restored: 3 notes, 4 cards.')).toBeTruthy();
    });
    expect(calls.find(([m]) => m === 'backup.restore')?.[1]).toEqual({ file: 'a.recall' });
  });

  it('shows the Check collection report after confirmation', async () => {
    setup({ 'collection.check': { fixed: FIXED, rebuilt: { notes: 5, dailyStats: 2 }, durationMs: 1 } });
    fireEvent.click(await screen.findByRole('button', { name: 'Check collection' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    const report = await screen.findByRole('region', { name: 'Check collection: report' });
    expect(report.textContent).toContain('2 cards without a note were deleted.');
    expect(report.textContent).toContain('1 note with the wrong number of fields was fixed.');
    expect(report.textContent).toContain('Search data of 5 notes updated; 2 statistics records rebuilt.');
  });

  it('shows missing and unused media and deletes the unused files after confirmation', async () => {
    const { calls } = setup({
      'media.check': { missing: [{ name: 'gone.png', noteIds: [1, 2] }], unused: ['old.jpg'] },
      'media.deleteUnused': { deleted: 1 },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check media' }));
    const report = await screen.findByRole('region', { name: 'Check media: report' });
    expect(report.textContent).toContain('gone.png (2 notes)');
    expect(report.textContent).toContain('old.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Delete unused files' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(screen.getByText('1 file deleted.')).toBeTruthy();
    });
    expect(calls.find(([m]) => m === 'media.deleteUnused')?.[1]).toEqual({ names: ['old.jpg'] });
  });
});
