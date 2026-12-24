// Rich-text field editor (§10.4, FR-046, D-51): a contenteditable area in a closed shadow root,
// filled from field HTML that passed the rich-text profile and reported back through the same
// profile. Shortcuts: Ctrl/Cmd+B/I/U, Ctrl/Cmd+Shift+C cloze (with Alt: the same number, as
// Anki), Ctrl/Cmd+Shift+X HTML source. Images arrive by paste, drop or the toolbar's picker and
// are stored through `onImage` (media.add) and shown through the media route.
import { useSignal, type ReadonlySignal } from '@preact/signals';
import type { Ref } from 'preact';
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { t } from '../../i18n';
import {
  applySelection,
  caretBack,
  ensureSelection,
  execute,
  format,
  insertCloze,
  insertNodes,
  rangeHtml,
  readSelection,
  type FormatCommand,
} from './editing';
import { clozeNumber, displayToField, fieldToDisplay, mediaUrl, sanitizeField } from './sanitizeField';
import { EDITOR_CSS } from './shadowCss';
import './fieldEditor.css';

export interface FieldEditorHandle {
  focus(): void;
  /** The field HTML in stored form (sanitised, media names). */
  value(): string;
  selectAll(): void;
  command(name: FormatCommand | 'foreColor' | 'createLink', value?: string): void;
  cloze(sameNumber: boolean): void;
  insertFiles(files: readonly File[]): Promise<void>;
  toggleSource(): void;
  /** True while the HTML source view is shown. */
  readonly source: ReadonlySignal<boolean>;
}

export interface FieldEditorProps {
  /** Accessible name: the field name. */
  label: string;
  /** Field HTML; a change from outside (not from this editor's own input) reloads the editor. */
  value: string;
  onInput: (html: string) => void;
  onFocus?: (() => void) | undefined;
  /** The number for a new cloze across the whole note (Anki's rule); default: this field only. */
  nextCloze?: ((sameNumber: boolean) => number) | undefined;
  /** Stores an image file and returns its stored media name. */
  onImage?: ((file: File) => Promise<string>) | undefined;
  /** Reports a failed image store. */
  onImageError?: ((error: unknown) => void) | undefined;
  invalid?: boolean | undefined;
  errorText?: string | undefined;
  handleRef?: Ref<FieldEditorHandle> | undefined;
}

interface Parts {
  root: ShadowRoot;
  editable: HTMLDivElement;
}

const isImage = (file: File): boolean => file.type.startsWith('image/');

/** Files of a paste or drop: `files`, or the file items where a browser lists them only there. */
function transferFiles(data: DataTransfer): File[] {
  const files = [...((data.files as FileList | undefined) ?? [])];
  if (files.length > 0) return files;
  return [...((data.items as DataTransferItemList | undefined) ?? [])]
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
}

const KEY_COMMANDS: Readonly<Record<string, FormatCommand | undefined>> = {
  KeyB: 'bold',
  KeyI: 'italic',
  KeyU: 'underline',
};

export function FieldEditor(props: FieldEditorProps) {
  const latest = useRef(props);
  latest.current = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const parts = useRef<Parts | null>(null);
  const saved = useRef<Range | null>(null);
  /** The value this editor reported last, or loaded last. */
  const current = useRef<string | null>(null);
  const source = useSignal(false);
  const sourceText = useSignal('');

  const handle = useMemo<FieldEditorHandle>(() => {
    const editable = (): HTMLDivElement | null => parts.current?.editable ?? null;

    const emit = (): void => {
      const area = editable();
      if (!area) return;
      const html = displayToField(area.innerHTML);
      current.current = html;
      latest.current.onInput(html);
    };

    /** The selection inside the area, else the last one, else the end of the content. */
    const range = (): Range | null => {
      const p = parts.current;
      if (!p) return null;
      const live = readSelection(p.root, p.editable);
      if (live) return live;
      if (saved.current && p.editable.contains(saved.current.startContainer)) return saved.current;
      const end = p.editable.ownerDocument.createRange();
      end.selectNodeContents(p.editable);
      end.collapse(false);
      return end;
    };

    const focusArea = (): void => {
      editable()?.focus({ preventScroll: true });
    };

    const keep = (next: Range): void => {
      saved.current = next;
      applySelection(next);
    };

    /**
     * Focuses the area and puts the browser's selection where the edit goes. `native` says
     * whether the browser's editing commands can work there (else the Range fallbacks do).
     */
    const prepare = (): { area: HTMLDivElement; at: Range; native: boolean } | null => {
      const p = parts.current;
      const at = range();
      if (!p || !at) return null;
      focusArea();
      return { area: p.editable, at, native: ensureSelection(p.root, p.editable, at) };
    };

    /** After a browser command: remember where its selection ended up. */
    const settle = (): void => {
      const p = parts.current;
      if (p) saved.current = readSelection(p.root, p.editable) ?? saved.current;
      emit();
    };

    const insertImages = async (files: readonly File[]): Promise<void> => {
      const store = latest.current.onImage;
      if (!store) return;
      for (const file of files.filter(isImage)) {
        let name: string;
        try {
          name = await store(file);
        } catch (error) {
          latest.current.onImageError?.(error);
          continue;
        }
        const target = prepare();
        if (!target) return;
        if (target.native && execute(target.area.ownerDocument, 'insertImage', mediaUrl(name))) {
          settle();
          continue;
        }
        const img = target.area.ownerDocument.createElement('img');
        img.setAttribute('src', mediaUrl(name));
        keep(insertNodes(target.at, [img]));
        emit();
      }
    };

    return {
      focus: focusArea,
      value: () => {
        const area = editable();
        return area ? displayToField(area.innerHTML) : '';
      },
      selectAll() {
        const area = editable();
        if (!area) return;
        const all = area.ownerDocument.createRange();
        all.selectNodeContents(area);
        keep(all);
      },
      command(name, value) {
        const target = prepare();
        if (!target) return;
        const next = format(target.area, target.at, name, value, target.native);
        if (target.native) settle();
        else {
          keep(next);
          emit();
        }
      },
      cloze(sameNumber) {
        const target = prepare();
        if (!target) return;
        const n = latest.current.nextCloze?.(sameNumber) ?? clozeNumber([current.current ?? ''], sameNumber);
        const open = `{{c${String(n)}::`;
        const doc = target.area.ownerDocument;
        if (target.native) {
          // The browser's own insertion keeps its caret and undo stack (WebKit cannot take a
          // caret set inside a shadow tree by script).
          if (
            target.at.collapsed
              ? execute(doc, 'insertText', `${open}}}`)
              : execute(doc, 'insertHTML', `${open}${rangeHtml(target.at)}}}`)
          ) {
            if (target.at.collapsed && parts.current) caretBack(parts.current.root, 2);
            settle();
            return;
          }
        }
        keep(insertCloze(target.at, n));
        emit();
      },
      insertFiles: insertImages,
      toggleSource() {
        const area = editable();
        if (!area) return;
        if (!source.value) {
          sourceText.value = displayToField(area.innerHTML);
          source.value = true;
          queueMicrotask(() => textareaRef.current?.focus());
          return;
        }
        const html = sanitizeField(sourceText.value);
        area.replaceChildren(fieldToDisplay(html));
        source.value = false;
        current.current = html;
        latest.current.onInput(html);
        queueMicrotask(focusArea);
      },
      source,
    };
  }, [source, sourceText]);

  useImperativeHandle(props.handleRef ?? null, () => handle, [handle]);

  // Builds the closed shadow root once and wires the editing events.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || parts.current) return;
    const doc = host.ownerDocument;
    const root = host.attachShadow({ mode: 'closed' });
    const style = doc.createElement('style');
    style.textContent = EDITOR_CSS;
    const editable = doc.createElement('div');
    editable.className = 'editable';
    editable.setAttribute('contenteditable', 'true');
    editable.setAttribute('role', 'textbox');
    editable.setAttribute('aria-multiline', 'true');
    editable.setAttribute('spellcheck', 'true');
    root.append(style, editable);
    parts.current = { root, editable };
    editable.replaceChildren(fieldToDisplay(latest.current.value));
    current.current = latest.current.value;

    const remember = (): void => {
      const range = readSelection(root, editable);
      if (range) saved.current = range;
    };
    const emit = (): void => {
      const html = displayToField(editable.innerHTML);
      current.current = html;
      latest.current.onInput(html);
    };
    const insertHtml = (html: string): void => {
      const live = readSelection(root, editable);
      if (live) {
        const holder = doc.createElement('div');
        holder.append(fieldToDisplay(html));
        if (execute(doc, 'insertHTML', holder.innerHTML)) {
          saved.current = readSelection(root, editable) ?? saved.current;
          emit();
          return;
        }
      }
      const at = live ?? saved.current;
      const range = at ?? doc.createRange();
      if (!at) {
        range.selectNodeContents(editable);
        range.collapse(false);
      }
      const next = insertNodes(range, [...fieldToDisplay(html).childNodes]);
      saved.current = next;
      applySelection(next);
      emit();
    };
    const insertText = (text: string): void => {
      // execCommand keeps the browser's undo stack; the Range-based insertion is the fallback.
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      if (typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, text)) return;
      const at = readSelection(root, editable) ?? saved.current;
      if (!at) return;
      saved.current = insertNodes(at, [doc.createTextNode(text)]);
      applySelection(saved.current);
      emit();
    };
    const transfer = (data: DataTransfer | null, event: Event): void => {
      if (!data) return;
      const files = transferFiles(data).filter(isImage);
      const html = data.getData('text/html');
      const text = data.getData('text/plain');
      if (files.length === 0 && html === '' && event.type === 'drop') return; // plain text drop: the browser's
      event.preventDefault();
      if (files.length > 0) void handle.insertFiles(files);
      else if (html !== '') insertHtml(html);
      else if (text !== '') insertText(text);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      if (event.shiftKey && event.code === 'KeyC') {
        event.preventDefault();
        handle.cloze(event.altKey);
      } else if (event.shiftKey && event.code === 'KeyX') {
        event.preventDefault();
        handle.toggleSource();
      } else if (!event.shiftKey && !event.altKey) {
        const command = KEY_COMMANDS[event.code];
        if (command === undefined) return;
        event.preventDefault();
        handle.command(command);
      }
    };
    const onFocus = (): void => {
      latest.current.onFocus?.();
    };
    const onPaste = (event: ClipboardEvent): void => {
      transfer(event.clipboardData, event);
    };
    const onDragOver = (event: DragEvent): void => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const onDrop = (event: DragEvent): void => {
      const point = caretAt(doc, event.clientX, event.clientY, editable);
      if (point) {
        saved.current = point;
        applySelection(point);
      }
      transfer(event.dataTransfer, event);
    };

    editable.addEventListener('input', emit);
    editable.addEventListener('keydown', onKeyDown);
    editable.addEventListener('keyup', remember);
    editable.addEventListener('mouseup', remember);
    editable.addEventListener('blur', remember);
    editable.addEventListener('focus', onFocus);
    editable.addEventListener('paste', onPaste);
    editable.addEventListener('dragover', onDragOver);
    editable.addEventListener('drop', onDrop);
  }, [handle]);

  // Reloads on a change from outside (after Add, switching note types, loading a note).
  useLayoutEffect(() => {
    const p = parts.current;
    if (!p || props.value === current.current) return;
    p.editable.replaceChildren(fieldToDisplay(props.value));
    current.current = props.value;
    saved.current = null;
    if (source.value) sourceText.value = sanitizeField(props.value);
  }, [props.value, source, sourceText]);

  useEffect(() => {
    const editable = parts.current?.editable;
    if (!editable) return;
    editable.setAttribute('aria-label', props.label);
    if (props.invalid) editable.setAttribute('aria-invalid', 'true');
    else editable.removeAttribute('aria-invalid');
    if (props.invalid && props.errorText) editable.setAttribute('aria-description', props.errorText);
    else editable.removeAttribute('aria-description');
  }, [props.label, props.invalid, props.errorText]);

  const showSource = source.value;
  return (
    <div class={`field-editor${props.invalid ? ' field-editor--invalid' : ''}`}>
      <div ref={hostRef} class="field-editor__host" data-invalid={props.invalid ? '' : undefined} hidden={showSource} />
      {showSource && (
        <textarea
          ref={textareaRef}
          class="field-editor__source"
          aria-label={t('editor.htmlLabel', { field: props.label })}
          aria-invalid={props.invalid ? 'true' : undefined}
          spellcheck={false}
          value={sourceText.value}
          onFocus={() => {
            latest.current.onFocus?.();
          }}
          onInput={(event) => {
            sourceText.value = event.currentTarget.value;
            const html = sanitizeField(sourceText.value);
            current.current = html;
            latest.current.onInput(html);
          }}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyX') {
              event.preventDefault();
              handle.toggleSource();
            }
          }}
        />
      )}
    </div>
  );
}

/** The caret position under a drop point, if it is inside the editable area. */
function caretAt(doc: Document, x: number, y: number, editable: HTMLElement): Range | null {
  const withRange = doc as unknown as { caretRangeFromPoint?: (x: number, y: number) => Range | null };
  const withPosition = doc as Document & {
    caretPositionFromPoint?(x: number, y: number, options?: unknown): { offsetNode: Node; offset: number } | null;
  };
  let range: Range | null = null;
  if (typeof withPosition.caretPositionFromPoint === 'function') {
    const root = editable.getRootNode();
    const position = withPosition.caretPositionFromPoint(x, y, { shadowRoots: [root] });
    if (position) {
      range = doc.createRange();
      range.setStart(position.offsetNode, position.offset);
    }
  } else if (typeof withRange.caretRangeFromPoint === 'function') {
    range = withRange.caretRangeFromPoint(x, y);
  }
  return range && editable.contains(range.startContainer) ? range : null;
}
