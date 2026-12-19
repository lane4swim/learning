// One option input of SCR-008 with its label, help text, inline error and warning (§10.5).
import { t } from '../../i18n';
import type { FieldDef } from './form';

export const inputId = (key: string): string => `option-${key.replace(/\./g, '-')}`;

interface FieldProps {
  def: FieldDef;
  value: string | boolean | undefined;
  error: string | undefined;
  warning: string | undefined;
  onChange: (value: string | boolean) => void;
}

export function OptionField({ def, value, error, warning, onChange }: FieldProps) {
  const id = inputId(def.key);
  const label = t(`options.field.${def.key}`);
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hintId, error ? errorId : null, warning ? `${id}-warning` : null].filter(Boolean).join(' ');
  const hint = (
    <p id={hintId} class="field__hint">
      {t(`options.help.${def.key}`)}
    </p>
  );
  const messages = (
    <>
      {error && (
        <p id={errorId} class="field__error">
          {t(`options.error.${error}`)}
        </p>
      )}
      {warning && (
        <p id={`${id}-warning`} class="field__hint options__warning">
          {t(`options.warning.${warning}`)}
        </p>
      )}
    </>
  );

  if (def.kind === 'bool') {
    return (
      <div class="options__check">
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          aria-describedby={describedBy}
          onChange={(event) => {
            onChange(event.currentTarget.checked);
          }}
        />
        <div>
          <label for={id} class="field__label">
            {label}
          </label>
          {hint}
          {messages}
        </div>
      </div>
    );
  }

  const common = {
    id,
    class: 'field__input',
    'aria-invalid': error ? ('true' as const) : undefined,
    'aria-describedby': describedBy,
  };
  let control;
  if (def.kind === 'select') {
    control = (
      <select
        {...common}
        value={String(value)}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
      >
        {def.choices?.map(([choice, key]) => (
          <option key={choice} value={String(choice)}>
            {t(`options.choice.${key}`)}
          </option>
        ))}
      </select>
    );
  } else if (def.kind === 'params') {
    control = (
      <textarea
        {...common}
        class="field__input options__params"
        rows={3}
        value={String(value ?? '')}
        spellcheck={false}
        onInput={(event) => {
          onChange(event.currentTarget.value);
        }}
      />
    );
  } else {
    control = (
      <input
        {...common}
        type="text"
        inputMode={def.kind === 'steps' ? 'text' : def.kind === 'int' ? 'numeric' : 'decimal'}
        autoComplete="off"
        spellcheck={false}
        value={String(value ?? '')}
        onInput={(event) => {
          onChange(event.currentTarget.value);
        }}
      />
    );
  }
  return (
    <div class="field">
      <label for={id} class="field__label">
        {label}
      </label>
      {control}
      {hint}
      {messages}
    </div>
  );
}
