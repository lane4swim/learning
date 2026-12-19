// TC-218 (AC-IU-042-1; FR-046) and TC-244 (AC-IU-042-2; D-51): the field editor. jsdom has no
// execCommand and no selection inside shadow trees, so these tests drive the Range-based paths
// through the handle (selectAll) and read the closed shadow root through a spy on attachShadow;
// tests/e2e/editor/ covers the browsers' own editing commands.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { createRef } from 'preact';
import { useSignal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldEditor, type FieldEditorHandle } from './FieldEditor';
import { FieldToolbar } from './FieldToolbar';
import { mediaUrl } from './sanitizeField';

let roots: Array<{ host: Element; init: ShadowRootInit; root: ShadowRoot }> = [];

beforeEach(() => {
  roots = [];
  const original = Element.prototype.attachShadow; // eslint-disable-line @typescript-eslint/unbound-method
  vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (this: Element, init: ShadowRootInit) {
    const root = original.call(this, init);
    roots.push({ host: this, init, root });
    return root;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function editableOf(index = 0): HTMLElement {
  const entry = roots[index];
  const editable = entry?.root.querySelector<HTMLElement>('[contenteditable="true"]');
  if (!editable) throw new Error('no editable area');
  return editable;
}

interface HarnessProps {
  initial: string[];
  onImage?: (file: File) => Promise<string>;
  changes?: string[][];
  handles?: Array<{ current: FieldEditorHandle | null }>;
}

/** Two fields and one toolbar acting on the field that had the focus last, like the Add screen. */
function Harness({ initial, onImage, changes = [], handles = [] }: HarnessProps) {
  const state = useSignal(initial);
  const active = useSignal<FieldEditorHandle | null>(null);
  const fields = state.value;
  const refs = initial.map((_, i) => handles[i] ?? createRef<FieldEditorHandle>());
  return (
    <div>
      <FieldToolbar editor={active.value} />
      {fields.map((value, i) => (
        <FieldEditor
          key={i}
          label={`Field ${String(i + 1)}`}
          value={value}
          handleRef={refs[i]}
          onFocus={() => {
            active.value = refs[i]?.current ?? null;
          }}
          nextCloze={(same) => {
            const numbers = state.value.join(' ').match(/\{\{c(\d+)::/g) ?? [];
            const max = Math.max(0, ...numbers.map((m) => Number(m.slice(3, -2))));
            return same ? Math.max(max, 1) : max + 1;
          }}
          onImage={onImage}
          onInput={(html) => {
            const next = state.value.map((f, j) => (j === i ? html : f));
            changes.push(next);
            state.value = next;
          }}
        />
      ))}
    </div>
  );
}

function focusField(index: number): HTMLElement {
  const editable = editableOf(index);
  // jsdom focuses contenteditable elements and fires focus itself; act() lets Preact render.
  void act(() => {
    editable.focus();
  });
  fireEvent.focus(editable);
  return editable;
}

const last = (changes: string[][]): string[] => changes[changes.length - 1] ?? [];

describe('TC-244 field editor isolation (D-51)', () => {
  it('keeps the editable area in a closed shadow root with its own styles', () => {
    render(<FieldEditor label="Front" value="Hund" onInput={() => undefined} />);
    expect(roots).toHaveLength(1);
    expect(roots[0]?.init.mode).toBe('closed');
    expect(roots[0]?.host.shadowRoot).toBeNull();
    const editable = editableOf();
    expect(editable.getAttribute('role')).toBe('textbox');
    expect(editable.getAttribute('aria-label')).toBe('Front');
    expect(editable.getAttribute('aria-multiline')).toBe('true');
    expect(editable.textContent).toBe('Hund');
    // The light DOM holds no field content.
    expect(document.body.textContent).not.toContain('Hund');
    const styles = roots[0]?.root.querySelectorAll('style') ?? [];
    expect(styles).toHaveLength(1);
    expect(styles[0]?.textContent).toMatch(/:host/);
  });

  it('cleans field HTML before it enters the editor', () => {
    const dirty =
      '<script>window.ran = true</script><b onclick="window.ran = true">bold</b>' +
      '<img src="https://tracker.example/p.gif"><img src="cat.png" onerror="window.ran = true">' +
      '<iframe src="x.html"></iframe><form><input></form><style>* { color: red }</style>' +
      '<a href="javascript:void(0)">js</a>';
    render(<FieldEditor label="Front" value={dirty} onInput={() => undefined} />);
    const editable = editableOf();
    expect(editable.innerHTML).toBe(`<b>bold</b><img src="${mediaUrl('cat.png')}"><a>js</a>`);
    expect(roots[0]?.root.querySelectorAll('style')).toHaveLength(1);
    expect((window as unknown as { ran?: boolean }).ran).toBeUndefined();
  });

  it('cleans what the user produced again before it is reported for saving', () => {
    const changes: string[][] = [];
    render(<Harness initial={['']} changes={changes} />);
    const editable = focusField(0);
    // Content that got into the DOM some other way (an extension, a drag from another page).
    const bad = document.createElement('b');
    bad.setAttribute('onclick', 'alert(1)');
    bad.textContent = 'x';
    const remote = document.createElement('img');
    remote.src = 'https://tracker.example/p.gif';
    editable.append(bad, remote);
    fireEvent.input(editable);
    expect(last(changes)).toEqual(['<b>x</b>']);
  });

  it('cleans pasted HTML and keeps local images as bare names', () => {
    const changes: string[][] = [];
    render(<Harness initial={['']} changes={changes} />);
    const editable = focusField(0);
    const paste = new Event('paste', { bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: {
        files: [],
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? '<b onmouseover="x()">hi</b><script>1</script><img src="https://example.org/x.png"><img src="dog.png">'
            : 'hi',
      },
    });
    editable.dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    expect(last(changes)).toEqual(['<b>hi</b><img src="dog.png">']);
    expect(editable.innerHTML).toContain(`src="${mediaUrl('dog.png')}"`);
  });
});

describe('TC-218 field editor', () => {
  it('reports input as sanitised HTML with media names', () => {
    const changes: string[][] = [];
    render(<Harness initial={['<img src="cat.png">']} changes={changes} />);
    const editable = focusField(0);
    editable.append(' Katze');
    fireEvent.input(editable);
    expect(last(changes)).toEqual(['<img src="cat.png"> Katze']);
  });

  it('bold, italic and underline from the toolbar and the keyboard', () => {
    const changes: string[][] = [];
    const handle = createRef<FieldEditorHandle>();
    render(<Harness initial={['Hund']} changes={changes} handles={[handle]} />);
    focusField(0);
    handle.current?.selectAll();
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }));
    expect(last(changes)).toEqual(['<b>Hund</b>']);

    handle.current?.selectAll();
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }));
    expect(last(changes)[0]).toMatch(/^<i><b>Hund<\/b><\/i>$/);

    handle.current?.selectAll();
    fireEvent.keyDown(editableOf(0), { key: 'u', code: 'KeyU', ctrlKey: true });
    expect(last(changes)[0]).toBe('<u><i><b>Hund</b></i></u>');
  });

  it('wraps the selection in a cloze with Ctrl/Cmd+Shift+C, numbering on; Alt keeps the number', () => {
    const changes: string[][] = [];
    const first = createRef<FieldEditorHandle>();
    const second = createRef<FieldEditorHandle>();
    render(<Harness initial={['Paris', 'Berlin']} changes={changes} handles={[first, second]} />);

    focusField(0);
    first.current?.selectAll();
    fireEvent.keyDown(editableOf(0), { key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true });
    expect(last(changes)).toEqual(['{{c1::Paris}}', 'Berlin']);

    focusField(1);
    second.current?.selectAll();
    fireEvent.keyDown(editableOf(1), { key: 'C', code: 'KeyC', metaKey: true, shiftKey: true });
    expect(last(changes)).toEqual(['{{c1::Paris}}', '{{c2::Berlin}}']);

    second.current?.selectAll();
    fireEvent.keyDown(editableOf(1), { key: 'Ç', code: 'KeyC', ctrlKey: true, shiftKey: true, altKey: true });
    expect(last(changes)).toEqual(['{{c1::Paris}}', '{{c2::{{c2::Berlin}}}}']);
  });

  it('the cloze button inserts an empty cloze at the caret', () => {
    const changes: string[][] = [];
    render(<Harness initial={['']} changes={changes} />);
    focusField(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cloze deletion' }));
    expect(last(changes)).toEqual(['{{c1::}}']);
  });

  it('toggles an HTML source view whose content is cleaned when it is left', async () => {
    const changes: string[][] = [];
    render(<Harness initial={['<b>Hund</b>']} changes={changes} />);
    focusField(0);
    const toggle = screen.getByRole('button', { name: 'HTML source' });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    const source = await screen.findByRole('textbox', { name: 'Field 1 (HTML)' });
    expect((source as HTMLTextAreaElement).value).toBe('<b>Hund</b>');
    fireEvent.input(source, { target: { value: '<i>Katze</i><script>window.ran = 1</script>' } });
    fireEvent.click(toggle);
    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: 'Field 1 (HTML)' })).toBeNull();
    });
    expect(last(changes)).toEqual(['<i>Katze</i>']);
    expect(editableOf(0).innerHTML).toBe('<i>Katze</i>');
  });

  it('stores a picked image through onImage and inserts it by its stored name', async () => {
    const changes: string[][] = [];
    const onImage = vi.fn((file: File) => Promise.resolve(`stored-${file.name}`));
    render(<Harness initial={['Katze ']} changes={changes} onImage={onImage} />);
    focusField(0);
    const picker = screen.getByLabelText('Insert image');
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'cat.png', { type: 'image/png' });
    fireEvent.change(picker, { target: { files: [file] } });
    await waitFor(() => {
      expect(last(changes)).toEqual(['Katze <img src="stored-cat.png">']);
    });
    expect(onImage).toHaveBeenCalledWith(file);
    expect(editableOf(0).innerHTML).toContain(`<img src="${mediaUrl('stored-cat.png')}">`);
  });

  it('reloads when the value changes from outside, not while the user types', () => {
    const { rerender } = render(<FieldEditor label="Front" value="a" onInput={() => undefined} />);
    rerender(<FieldEditor label="Front" value="" onInput={() => undefined} />);
    expect(editableOf().innerHTML).toBe('');
  });

  it('marks an invalid field for assistive technology', () => {
    render(
      <FieldEditor label="Front" value="" invalid errorText="The first field is empty." onInput={() => undefined} />,
    );
    const editable = editableOf();
    expect(editable.getAttribute('aria-invalid')).toBe('true');
    expect(editable.getAttribute('aria-description')).toBe('The first field is empty.');
  });
});
