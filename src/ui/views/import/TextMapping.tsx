// CSV/TSV preview and column mapping (FR-022, WF-07 step 2): 10 preview rows, a role per column,
// note type, deck, duplicate policy, HTML and extra tags. Cell texts are rendered as text.
import { t } from '../../i18n';
import {
  fieldIndex,
  type ColumnRole,
  type DuplicatePolicy,
  type ImportStore,
  type TextInspectResult,
} from '../../state/importStore';
import { formatNumber, separatorName, textWarning } from './format';

const POLICIES: DuplicatePolicy[] = ['skip', 'update', 'duplicate'];
const SPECIAL: ColumnRole[] = ['tags', 'notetype', 'deck', 'guid'];

function RoleSelect({ store, column, fieldCount }: { store: ImportStore; column: number; fieldCount: number }) {
  const role = store.choices.value.roles[column] ?? 'ignore';
  const names = store.fieldNames.value;
  const fieldLabel = (index: number) => names?.[index] ?? t('import.fieldNumber', { n: index + 1 });
  return (
    <select
      class="import-select"
      aria-label={t('import.column', { n: column + 1 })}
      value={role}
      onChange={(event) => {
        store.setRole(column, event.currentTarget.value as ColumnRole);
      }}
    >
      <option value="ignore">{t('import.role.ignore')}</option>
      {Array.from({ length: fieldCount }, (_, index) => (
        <option key={index} value={`field:${String(index)}`}>
          {fieldLabel(index)}
        </option>
      ))}
      {SPECIAL.map((special) => (
        <option key={special} value={special}>
          {t(`import.role.${special}`)}
        </option>
      ))}
    </select>
  );
}

export function TextMapping({ store, info }: { store: ImportStore; info: TextInspectResult }) {
  const choices = store.choices.value;
  const names = store.fieldNames.value;
  const mappedFields = choices.roles.map(fieldIndex).filter((index): index is number => index !== null);
  // Without a chosen note type, offer as many field positions as there are columns.
  const fieldCount = names?.length ?? Math.max(info.columns, ...mappedFields.map((index) => index + 1));
  const rows = info.counts.rows;
  return (
    <form
      class="import-mapping"
      onSubmit={(event) => {
        event.preventDefault();
        void store.start();
      }}
    >
      <div class="import-file-info">
        <p>
          <strong>{info.fileName}</strong> ·{' '}
          {info.truncated ? t('import.rowsAtLeast', { rows: formatNumber(rows) }) : t('import.rows', { rows })} ·{' '}
          {t('import.separatorIs', { name: separatorName(info.separator) })}
        </p>
        {info.warnings.length > 0 && (
          <ul class="import-warnings">
            {info.warnings.map((warning, i) => (
              <li key={i}>{textWarning(warning)}</li>
            ))}
          </ul>
        )}
      </div>

      <div class="import-grid">
        <label class="field">
          <span class="field__label">{t('import.notetype')}</span>
          <select
            class="import-select"
            value={choices.notetypeId === null ? '' : String(choices.notetypeId)}
            onChange={(event) => {
              const value = event.currentTarget.value;
              store.setNotetype(value === '' ? null : Number(value));
            }}
          >
            <option value="">{t('import.notetypeAuto')}</option>
            {store.notetypes.value.map((nt) => (
              <option key={nt.id} value={String(nt.id)}>
                {nt.name}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          <span class="field__label">{t('import.deck')}</span>
          <select
            class="import-select"
            value={choices.deckId === null ? '' : String(choices.deckId)}
            onChange={(event) => {
              const value = event.currentTarget.value;
              store.setDeck(value === '' ? null : Number(value));
            }}
          >
            <option value="">{t('import.deckAuto')}</option>
            {store.decks.value.map((deck) => (
              <option key={deck.id} value={String(deck.id)}>
                {deck.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div class="import-table-wrap">
        <table class="import-table">
          <caption>{t('import.preview')}</caption>
          <thead>
            <tr>
              {choices.roles.map((_, column) => (
                <th key={column} scope="col">
                  <RoleSelect store={store} column={column} fieldCount={fieldCount} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {info.preview.map((row, r) => (
              <tr key={r}>
                {choices.roles.map((_, column) => (
                  <td key={column}>{row[column] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <fieldset class="import-group">
        <legend>{t('import.duplicates')}</legend>
        {POLICIES.map((policy) => (
          <label key={policy} class="import-check">
            <input
              type="radio"
              name="import-duplicates"
              value={policy}
              checked={choices.duplicates === policy}
              onChange={() => {
                store.setDuplicates(policy);
              }}
            />
            <span>{t(`import.duplicates.${policy}`)}</span>
          </label>
        ))}
      </fieldset>

      <label class="import-check">
        <input
          type="checkbox"
          checked={choices.html}
          onChange={(event) => {
            store.setHtml(event.currentTarget.checked);
          }}
        />
        <span>{t('import.html')}</span>
      </label>

      <label class="field">
        <span class="field__label">{t('import.tags')}</span>
        <input
          class="field__input"
          type="text"
          autoComplete="off"
          value={choices.tags}
          onInput={(event) => {
            store.setTags(event.currentTarget.value);
          }}
        />
      </label>

      {!store.canImport.value && <p class="import-hint">{t('import.needField')}</p>}
      <div class="import-actions">
        <button type="submit" class="button button--primary button--large" disabled={!store.canImport.value}>
          {t('import.start')}
        </button>
        <button
          type="button"
          class="button"
          onClick={() => {
            store.reset();
          }}
        >
          {t('import.another')}
        </button>
      </div>
    </form>
  );
}
