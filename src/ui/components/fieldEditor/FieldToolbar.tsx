// The field editor's toolbar (FR-046): B/I/U, sub/sup, colour, lists, link, clear formatting,
// cloze, image and HTML source. It acts on one editor (the field that had the focus last); the
// buttons keep the editor's selection (no focus change on mouse down).
import { useSignal } from '@preact/signals';
import type { TargetedMouseEvent } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { t } from '../../i18n';
import type { FormatCommand } from './editing';
import type { FieldEditorHandle } from './FieldEditor';

export interface FieldToolbarProps {
  editor: FieldEditorHandle | null;
}

const keepSelection = (event: TargetedMouseEvent<HTMLElement>): void => {
  event.preventDefault();
};

const BUTTONS: ReadonlyArray<{ command: FormatCommand; key: string; glyph: string; shortcut?: string }> = [
  { command: 'bold', key: 'editor.bold', glyph: 'B', shortcut: 'Ctrl+B' },
  { command: 'italic', key: 'editor.italic', glyph: 'I', shortcut: 'Ctrl+I' },
  { command: 'underline', key: 'editor.underline', glyph: 'U', shortcut: 'Ctrl+U' },
  { command: 'subscript', key: 'editor.subscript', glyph: 'x₂' },
  { command: 'superscript', key: 'editor.superscript', glyph: 'x²' },
  { command: 'insertUnorderedList', key: 'editor.bulletList', glyph: '•≡' },
  { command: 'insertOrderedList', key: 'editor.numberList', glyph: '1≡' },
  { command: 'removeFormat', key: 'editor.clearFormatting', glyph: 'T̸' },
];

/** A link target with a scheme the profile keeps (http, https, mailto); bare hosts get https. */
function linkTarget(raw: string): string | null {
  const value = raw.trim();
  if (value === '') return null;
  if (/^(https?:|mailto:)/i.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  return `https://${value}`;
}

export function FieldToolbar({ editor }: FieldToolbarProps) {
  const linkOpen = useSignal(false);
  const linkValue = useSignal('');
  const linkId = useId();
  const linkInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (linkOpen.value) linkInput.current?.focus();
  }, [linkOpen.value]);
  const source = editor?.source.value ?? false;

  const applyLink = (): void => {
    const target = linkTarget(linkValue.value);
    linkOpen.value = false;
    linkValue.value = '';
    if (target) editor?.command('createLink', target);
    else editor?.focus();
  };

  return (
    <div class="field-toolbar" role="toolbar" aria-label={t('editor.toolbar')}>
      {BUTTONS.map((button) => (
        <button
          key={button.command}
          type="button"
          class={`field-toolbar__button field-toolbar__button--${button.command}`}
          aria-label={t(button.key)}
          title={button.shortcut ? `${t(button.key)} (${button.shortcut})` : t(button.key)}
          disabled={source}
          onMouseDown={keepSelection}
          onClick={() => editor?.command(button.command)}
        >
          <span class="field-toolbar__glyph" aria-hidden="true" data-glyph={button.glyph} />
        </button>
      ))}
      <label class="field-toolbar__button field-toolbar__colour" title={t('editor.textColour')}>
        <span class="field-toolbar__glyph" aria-hidden="true" data-glyph="A" />
        <input
          type="color"
          aria-label={t('editor.textColour')}
          disabled={source}
          onChange={(event) => editor?.command('foreColor', event.currentTarget.value)}
        />
      </label>
      <button
        type="button"
        class="field-toolbar__button"
        aria-label={t('editor.link')}
        aria-expanded={linkOpen.value}
        aria-controls={linkOpen.value ? linkId : undefined}
        title={t('editor.link')}
        disabled={source}
        onMouseDown={keepSelection}
        onClick={() => {
          linkOpen.value = !linkOpen.value;
        }}
      >
        <span class="field-toolbar__glyph" aria-hidden="true" data-glyph="🔗︎" />
      </button>
      <button
        type="button"
        class="field-toolbar__button field-toolbar__button--cloze"
        aria-label={t('editor.cloze')}
        title={`${t('editor.cloze')} (${t('editor.clozeHint')})`}
        disabled={source}
        onMouseDown={keepSelection}
        onClick={(event) => editor?.cloze(event.altKey)}
      >
        <span class="field-toolbar__glyph" aria-hidden="true" data-glyph="[…]" />
      </button>
      <label class="field-toolbar__button field-toolbar__image" title={t('editor.image')}>
        <span class="field-toolbar__glyph" aria-hidden="true" data-glyph="🖼︎" />
        <input
          type="file"
          accept="image/*"
          multiple
          class="visually-hidden"
          aria-label={t('editor.image')}
          disabled={source}
          onChange={(event) => {
            const input = event.currentTarget;
            const files = [...(input.files ?? [])];
            input.value = '';
            void editor?.insertFiles(files);
          }}
        />
      </label>
      <button
        type="button"
        class="field-toolbar__button"
        aria-label={t('editor.htmlSource')}
        aria-pressed={source}
        title={`${t('editor.htmlSource')} (Ctrl+Shift+X)`}
        onMouseDown={keepSelection}
        onClick={() => editor?.toggleSource()}
      >
        <span class="field-toolbar__glyph" aria-hidden="true" data-glyph="</>" />
      </button>
      {linkOpen.value && (
        <div class="field-toolbar__link" id={linkId}>
          <label>
            <span>{t('editor.linkUrl')}</span>
            <input
              type="url"
              ref={linkInput}
              value={linkValue.value}
              onInput={(event) => {
                linkValue.value = event.currentTarget.value;
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.stopPropagation();
                  applyLink();
                } else if (event.key === 'Escape') {
                  event.stopPropagation();
                  linkOpen.value = false;
                  editor?.focus();
                }
              }}
            />
          </label>
          <button type="button" class="button" onClick={applyLink}>
            {t('editor.linkApply')}
          </button>
          <button
            type="button"
            class="button"
            onClick={() => {
              linkOpen.value = false;
              editor?.focus();
            }}
          >
            {t('editor.linkCancel')}
          </button>
        </div>
      )}
    </div>
  );
}
