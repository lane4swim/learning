// Tag input (§10.4, FR-051): chips with autocomplete from notes.tags. Plan IU-042.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { useSignal } from '@preact/signals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TagInput } from './TagInput';

afterEach(cleanup);

function Harness({ initial = [], suggest }: { initial?: string[]; suggest: (prefix: string) => Promise<string[]> }) {
  const tags = useSignal(initial);
  return (
    <>
      <TagInput
        label="Tags"
        tags={tags.value}
        onChange={(next) => {
          tags.value = next;
        }}
        suggest={suggest}
      />
      <output data-testid="tags">{tags.value.join('|')}</output>
    </>
  );
}

const tagsShown = () => screen.getByTestId('tags').textContent;

describe('tag input', () => {
  it('adds tags on space, Enter and comma, and removes them with their chip button or Backspace', () => {
    render(<Harness suggest={() => Promise.resolve([])} />);
    const input = screen.getByRole('combobox', { name: 'Tags' });
    fireEvent.input(input, { target: { value: 'verbs' } });
    fireEvent.keyDown(input, { key: ' ' });
    fireEvent.input(input, { target: { value: 'lang::de' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.input(input, { target: { value: 'a,b' } });
    fireEvent.keyDown(input, { key: ',' });
    expect(tagsShown()).toBe('verbs|lang::de|a|b');

    fireEvent.click(screen.getByRole('button', { name: 'Remove tag lang::de' }));
    expect(tagsShown()).toBe('verbs|a|b');
    fireEvent.keyDown(input, { key: 'Backspace' });
    expect(tagsShown()).toBe('verbs|a');
  });

  it('keeps a typed tag when the input loses the focus and ignores case duplicates', () => {
    render(<Harness initial={['Verbs']} suggest={() => Promise.resolve([])} />);
    const input = screen.getByRole('combobox', { name: 'Tags' });
    fireEvent.input(input, { target: { value: 'verbs' } });
    fireEvent.blur(input);
    fireEvent.input(input, { target: { value: 'nouns' } });
    fireEvent.blur(input);
    expect(tagsShown()).toBe('Verbs|nouns');
  });

  it('suggests existing tags and takes one with the arrow keys and Enter', async () => {
    const suggest = vi.fn((prefix: string) =>
      Promise.resolve(['lang', 'lang::de', 'lang::fr'].filter((t) => t.startsWith(prefix))),
    );
    render(<Harness suggest={suggest} />);
    const input = screen.getByRole('combobox', { name: 'Tags' });
    fireEvent.input(input, { target: { value: 'lang::' } });
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['lang::de', 'lang::fr']);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe(options[1]?.id);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(tagsShown()).toBe('lang::fr');
    await waitFor(() => {
      expect(screen.queryAllByRole('option')).toHaveLength(0);
    });
    expect(suggest).toHaveBeenCalledWith('lang::');
  });

  it('takes a suggestion by click and closes the list with Escape', async () => {
    render(<Harness suggest={() => Promise.resolve(['house', 'horse'])} />);
    const input = screen.getByRole('combobox', { name: 'Tags' });
    fireEvent.input(input, { target: { value: 'ho' } });
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'horse' }));
    expect(tagsShown()).toBe('horse');
    fireEvent.input(input, { target: { value: 'ho' } });
    await screen.findAllByRole('option');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });
});
