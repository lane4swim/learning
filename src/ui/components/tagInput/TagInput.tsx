// Tag input (§10.4, FR-051): the note's tags as chips and a combobox that suggests existing tags
// (notes.tags, by prefix). Space, Enter, comma and leaving the input turn the typed text into tags;
// Backspace in the empty input removes the last one. Tags render as text, never as HTML.
import { useSignal } from '@preact/signals';
import { useId, useRef } from 'preact/hooks';
import { t } from '../../i18n';
import './tagInput.css';

export interface TagInputProps {
  label: string;
  tags: readonly string[];
  onChange: (tags: string[]) => void;
  /** Existing tags starting with the prefix (case-insensitive). */
  suggest?: (prefix: string) => Promise<string[]>;
  inputId?: string;
}

const SEPARATORS = /[\s,]+/u;

function merge(tags: readonly string[], added: readonly string[]): string[] {
  const out = [...tags];
  for (const tag of added) {
    if (tag !== '' && !out.some((other) => other.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out;
}

export function TagInput({ label, tags, onChange, suggest, inputId }: TagInputProps) {
  const text = useSignal('');
  const options = useSignal<readonly string[]>([]);
  const active = useSignal(-1);
  const request = useRef(0);
  const baseId = useId();
  const id = inputId ?? `${baseId}-input`;
  const listId = `${baseId}-list`;
  const optionId = (index: number) => `${baseId}-option-${String(index)}`;

  const close = (): void => {
    request.current += 1;
    options.value = [];
    active.value = -1;
  };

  const commit = (value: string): void => {
    const added = value.split(SEPARATORS).filter((tag) => tag !== '');
    text.value = '';
    close();
    if (added.length > 0) onChange(merge(tags, added));
  };

  const lookup = (value: string): void => {
    const prefix = value.trim();
    if (!suggest || prefix === '' || SEPARATORS.test(prefix)) {
      close();
      return;
    }
    const ticket = ++request.current;
    void suggest(prefix).then(
      (found) => {
        if (ticket !== request.current) return;
        options.value = found.filter((tag) => !tags.some((other) => other.toLowerCase() === tag.toLowerCase()));
        active.value = -1;
      },
      () => {
        if (ticket === request.current) close();
      },
    );
  };

  const choose = (tag: string): void => {
    text.value = '';
    close();
    onChange(merge(tags, [tag]));
  };

  const open = options.value.length > 0;
  const activeOption = options.value[active.value];

  return (
    <div class="tag-input">
      <ul class="tag-input__chips" aria-label={label}>
        {tags.map((tag) => (
          <li key={tag} class="tag-input__chip">
            <span>{tag}</span>
            <button
              type="button"
              class="tag-input__remove"
              aria-label={t('editor.removeTag', { tag })}
              onClick={() => {
                onChange(tags.filter((other) => other !== tag));
              }}
            >
              <span aria-hidden="true">×</span>
            </button>
          </li>
        ))}
      </ul>
      <div class="tag-input__field">
        <input
          id={id}
          type="text"
          class="tag-input__input"
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeOption === undefined ? undefined : optionId(active.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellcheck={false}
          value={text.value}
          onInput={(event) => {
            text.value = event.currentTarget.value;
            lookup(text.value);
          }}
          onBlur={() => {
            if (text.value.trim() !== '') commit(text.value);
            else close();
          }}
          onKeyDown={(event) => {
            const count = options.value.length;
            switch (event.key) {
              case 'ArrowDown':
                if (count === 0) return;
                event.preventDefault();
                active.value = (active.value + 1) % count;
                return;
              case 'ArrowUp':
                if (count === 0) return;
                event.preventDefault();
                active.value = active.value <= 0 ? count - 1 : active.value - 1;
                return;
              case 'Escape':
                if (!open) return;
                event.preventDefault();
                event.stopPropagation();
                close();
                return;
              case 'Enter':
                if (event.ctrlKey || event.metaKey) {
                  if (text.value.trim() !== '') commit(text.value);
                  return; // Ctrl/Cmd+Enter submits the note.
                }
                event.preventDefault();
                if (activeOption !== undefined) choose(activeOption);
                else commit(text.value);
                return;
              case ' ':
              case ',':
                event.preventDefault();
                commit(text.value);
                return;
              case 'Backspace':
                if (text.value === '' && tags.length > 0) {
                  event.preventDefault();
                  onChange(tags.slice(0, -1));
                }
                return;
              default:
            }
          }}
        />
        <ul
          id={listId}
          role="listbox"
          class="tag-input__options"
          aria-label={t('editor.tagSuggestions')}
          hidden={!open}
        >
          {options.value.map((tag, index) => (
            <li
              key={tag}
              id={optionId(index)}
              role="option"
              aria-selected={index === active.value}
              class={`tag-input__option${index === active.value ? ' tag-input__option--active' : ''}`}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(tag);
              }}
            >
              {tag}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
