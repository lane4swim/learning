// TC-194 (AC-IU-040-1, AC-IU-040-2, AC-IU-040-4; SCR-001, FR-025…FR-028, §10.5, §10.6): the deck
// list renders the tree with counts and collapse state, the loading, empty and error states, and
// the create, rename and delete dialogs with inline validation and typed confirmation.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { RecallError } from '../../../shared/errors';
import DecksView from './index';
import { deferred, renderWith, scriptedRpc } from './testing';

const zero = { new: 0, learn: 0, review: 0 };

function node(id: number, name: string, extra: Record<string, unknown> = {}, children: unknown[] = []) {
  const label = name.split('::').pop() ?? name;
  return { id, name, label, dyn: 0, collapsed: false, hasCards: false, counts: zero, children, ...extra };
}

const TREE = [
  node(1, 'Default'),
  node(10, 'Languages', { collapsed: true, hasCards: true, counts: { new: 2, learn: 1, review: 3 } }, [
    node(11, 'Languages::German', { hasCards: true, counts: { new: 2, learn: 0, review: 3 } }),
  ]),
];

afterEach(cleanup);

describe('TC-194 deck list (SCR-001)', () => {
  it('shows a loading state, then the tree with coloured counts', async () => {
    const pending = deferred<unknown>();
    const rpc = scriptedRpc({ 'decks.tree': () => pending.promise });
    renderWith(rpc, <DecksView />);
    expect(screen.getByRole('heading', { level: 2, name: 'Decks' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Loading');
    pending.resolve(TREE);
    const languages = await screen.findByRole('link', { name: 'Languages' });
    expect(languages.getAttribute('href')).toBe('/deck/10');
    const counts = screen.getByLabelText('2 new, 1 learning, 3 to review');
    expect(within(counts).getByText('2').className).toContain('count--new');
    expect(within(counts).getByText('1').className).toContain('count--learn');
    expect(within(counts).getByText('3').className).toContain('count--review');
    expect(within(screen.getByLabelText('0 new, 0 learning, 0 to review')).getAllByText('0')[0]?.className).toContain(
      'count--zero',
    );
  });

  it('hides the subdecks of a collapsed deck and stores the new state when toggled (FR-028)', async () => {
    const rpc = scriptedRpc({ 'decks.tree': () => TREE, 'decks.setCollapsed': () => ({}) });
    renderWith(rpc, <DecksView />);
    const toggle = await screen.findByRole('button', { name: 'Expand Languages' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link', { name: 'German' })).toBeNull();
    fireEvent.click(toggle);
    expect(await screen.findByRole('link', { name: 'German' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Collapse Languages' }).getAttribute('aria-expanded')).toBe('true');
    expect(rpc.calls).toContainEqual({ method: 'decks.setCollapsed', params: { id: 10, collapsed: false } });
  });

  it('shows the welcome card when the collection has no cards (§10.6)', async () => {
    const rpc = scriptedRpc({ 'decks.tree': () => [node(1, 'Default')] });
    renderWith(rpc, <DecksView />);
    const welcome = await screen.findByRole('region', { name: 'Welcome to Rekal' });
    expect(within(welcome).getByRole('link', { name: 'Import cards (CSV/TSV)' }).getAttribute('href')).toBe('/import');
    expect(within(welcome).getByRole('link', { name: 'Restore a backup' }).getAttribute('href')).toBe(
      '/import?kind=backup',
    );
    fireEvent.click(within(welcome).getByRole('button', { name: 'Create a deck' }));
    expect(screen.getByRole('dialog', { name: 'Create deck' })).toBeTruthy();
  });

  it('shows the decorative welcome artwork (D-75)', async () => {
    const rpc = scriptedRpc({ 'decks.tree': () => [node(1, 'Default')] });
    renderWith(rpc, <DecksView />);
    const welcome = await screen.findByRole('region', { name: 'Welcome to Rekal' });
    const art = welcome.querySelector('img.welcome__art');
    expect(art?.getAttribute('src')).toMatch(/icons\/welcome\.svg$/);
    expect(art?.getAttribute('alt')).toBe('');
    expect(within(welcome).queryAllByRole('img')).toHaveLength(0);
  });

  it('shows an error with a retry', async () => {
    let fail = true;
    const rpc = scriptedRpc({
      'decks.tree': () => {
        if (fail) throw new RecallError('INTERNAL', 'boom');
        return TREE;
      },
    });
    renderWith(rpc, <DecksView />);
    expect(await screen.findByText('The decks could not be loaded.')).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Languages' })).toBeTruthy();
  });

  it('creates a deck; an invalid name shows an inline error and keeps the dialog open (§10.5)', async () => {
    const rpc = scriptedRpc({
      'decks.tree': () => TREE,
      'decks.create': (params) => {
        const { name } = params as { name: string };
        if (name === 'default') {
          throw new RecallError('VALIDATION', 'dup', { field: 'name', reason: 'duplicate' });
        }
        return node(20, name);
      },
    });
    renderWith(rpc, <DecksView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create deck' }));
    const dialog = screen.getByRole('dialog', { name: 'Create deck' });
    const input = within(dialog).getByLabelText('Deck name');
    expect(document.activeElement).toBe(input);
    fireEvent.input(input, { target: { value: 'default' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(await within(dialog).findByText('A deck with this name already exists.')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.input(input, { target: { value: 'Spanish' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(rpc.calls.filter((c) => c.method === 'decks.tree')).toHaveLength(2);
  });

  it('renames a deck from its menu with the current name filled in', async () => {
    const rpc = scriptedRpc({ 'decks.tree': () => TREE, 'decks.rename': () => node(1, 'Main') });
    renderWith(rpc, <DecksView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Options for Default' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const input = within(screen.getByRole('dialog', { name: 'Rename deck' })).getByLabelText<HTMLInputElement>(
      'Deck name',
    );
    expect(input.value).toBe('Default');
    fireEvent.input(input, { target: { value: 'Main' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    await waitFor(() => {
      expect(rpc.calls).toContainEqual({ method: 'decks.rename', params: { id: 1, name: 'Main' } });
    });
  });

  it('deletes only after showing the card count and typing the deck name (§10.4, FR-026)', async () => {
    const rpc = scriptedRpc({
      'decks.tree': () => TREE,
      'decks.deleteInfo': () => ({ cards: 9, decks: 2 }),
      'decks.delete': () => ({ cards: 9, decks: 2 }),
    });
    renderWith(rpc, <DecksView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Options for Languages' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete deck' });
    expect(await within(dialog).findByText('This deletes 9 cards in 2 decks. It cannot be undone.')).toBeTruthy();
    const confirm = within(dialog).getByRole('button', { name: 'Delete' });
    expect(confirm.hasAttribute('disabled')).toBe(true);
    fireEvent.input(within(dialog).getByLabelText('Type “Languages” to confirm'), { target: { value: 'Languages' } });
    expect(confirm.hasAttribute('disabled')).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(rpc.calls).toContainEqual({ method: 'decks.delete', params: { id: 10 } });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('closes a dialog with Escape', async () => {
    const rpc = scriptedRpc({ 'decks.tree': () => TREE });
    renderWith(rpc, <DecksView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create deck' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps Tab inside a dialog and returns focus to the opener', async () => {
    const rpc = scriptedRpc({ 'decks.tree': () => TREE });
    renderWith(rpc, <DecksView />);
    const opener = await screen.findByRole('button', { name: 'Create deck' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Create deck' });
    const input = within(dialog).getByLabelText('Deck name');
    const save = within(dialog).getByRole('button', { name: 'Save' });
    save.focus();
    fireEvent.keyDown(save, { key: 'Tab' });
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(save);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(opener);
  });
});
