// Backup reminder (FR-118, TC-236 component part): shown in the writer tab when backup.status says
// reminderDue; 'Save backup file' downloads the newest backup, delivers it and marks it saved;
// 'Later' hides it for the rest of the session.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RpcClient } from '../../state/rpcClient';
import { flush } from '../../state/testing';
import { BackupReminderBanner, createBackupReminder } from './BackupReminderBanner';

const BLOB = new Blob(['zip']);
const NEWEST = { file: 'recall-2027-02-01.recall', created: 2, kind: 'auto', size: 3, includesMedia: false };

function rpcWith(answers: Record<string, unknown>): RpcClient & { calls: Array<[string, unknown]> } {
  const calls: Array<[string, unknown]> = [];
  return {
    calls,
    call: <T,>(method: string, params?: unknown) => {
      calls.push([method, params]);
      const answer = answers[method];
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer as T);
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
}

const due = (reminderDue: boolean) => ({ lastBackup: NEWEST, lastError: null, lastSaved: null, reminderDue });

afterEach(cleanup);

describe('BackupReminderBanner', () => {
  it('saves the newest backup as a file and marks it saved', async () => {
    const rpc = rpcWith({
      'backup.status': due(true),
      'backup.list': [NEWEST, { ...NEWEST, file: 'older.recall', created: 1 }],
      'backup.download': { blob: BLOB, fileName: NEWEST.file },
      'backup.markSaved': due(false),
    });
    const deliver = vi.fn(() => Promise.resolve('download' as const));
    render(<BackupReminderBanner rpc={rpc} active reminder={createBackupReminder()} deliver={deliver} />);
    await act(flush);
    expect(screen.getByText('No backup file saved for 30 days')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save backup file' }));
    await act(flush);
    expect(rpc.calls.find(([m]) => m === 'backup.download')?.[1]).toEqual({ file: NEWEST.file });
    expect(deliver).toHaveBeenCalledWith(BLOB, NEWEST.file);
    expect(rpc.calls.map(([m]) => m)).toContain('backup.markSaved');
    expect(screen.queryByText('No backup file saved for 30 days')).toBeNull();
  });

  it('creates a backup first when none is stored, and stays when the user cancels the save', async () => {
    const rpc = rpcWith({
      'backup.status': due(true),
      'backup.list': [],
      'backup.create': NEWEST,
      'backup.download': { blob: BLOB, fileName: NEWEST.file },
    });
    const deliver = vi.fn(() => Promise.resolve('cancelled' as const));
    render(<BackupReminderBanner rpc={rpc} active reminder={createBackupReminder()} deliver={deliver} />);
    await act(flush);
    fireEvent.click(screen.getByRole('button', { name: 'Save backup file' }));
    await act(flush);
    expect(rpc.calls.map(([m]) => m)).toEqual(['backup.status', 'backup.list', 'backup.create', 'backup.download']);
    expect(screen.getByText('No backup file saved for 30 days')).toBeTruthy();
  });

  it("'Later' hides it for the session, even after a remount", async () => {
    const rpc = rpcWith({ 'backup.status': due(true) });
    const reminder = createBackupReminder();
    const first = render(<BackupReminderBanner rpc={rpc} active reminder={reminder} />);
    await act(flush);
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByText('No backup file saved for 30 days')).toBeNull();
    first.unmount();
    render(<BackupReminderBanner rpc={rpc} active reminder={reminder} />);
    await act(flush);
    expect(screen.queryByText('No backup file saved for 30 days')).toBeNull();
  });

  it('shows nothing when no reminder is due, and asks nothing in a read-only tab', async () => {
    const rpc = rpcWith({ 'backup.status': due(false) });
    const { container, rerender } = render(
      <BackupReminderBanner rpc={rpc} active={false} reminder={createBackupReminder()} />,
    );
    await act(flush);
    expect(rpc.calls).toEqual([]);
    rerender(<BackupReminderBanner rpc={rpc} active reminder={createBackupReminder()} />);
    await act(flush);
    expect(container.textContent).toBe('');
  });
});
