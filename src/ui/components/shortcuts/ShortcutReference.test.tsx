// TC-247 (AC-IU-052-2): `?` opens the keyboard shortcut reference outside text inputs; Settings
// opens it with openShortcuts(); Escape and the close button close it.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { ShortcutReference, closeShortcuts, openShortcuts } from './ShortcutReference';

afterEach(() => {
  closeShortcuts();
  cleanup();
});

describe('ShortcutReference', () => {
  it('opens with ? outside text inputs and lists the review, Browser and editor keys', () => {
    render(<ShortcutReference />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document.body, { key: '?' });
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    for (const name of ['Review', 'Browser', 'Editor']) expect(screen.getByRole('heading', { name })).toBeTruthy();
    expect(dialog.textContent).toContain('Show the answer, then rate Good');
    expect(dialog.textContent).toContain('Select all');
    expect(dialog.textContent).toContain('Cloze deletion');
    expect(dialog.textContent).toContain('Ctrl+Shift+P / ⌘⇧P');
    expect(dialog.textContent).toContain('Show or hide the card preview');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ignores ? typed into a text field, a select or an editable element', () => {
    render(
      <>
        <ShortcutReference />
        <input aria-label="text" />
        <textarea aria-label="area" />
        <div contentEditable aria-label="editable" />
      </>,
    );
    for (const label of ['text', 'area', 'editable']) {
      fireEvent.keyDown(screen.getByLabelText(label), { key: '?' });
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    fireEvent.keyDown(document.body, { key: '?', ctrlKey: true });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens from code (the Settings screen) and closes with its button', async () => {
    render(<ShortcutReference />);
    await act(() => {
      openShortcuts();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
