// SCR-008 deck options (FR-029, FR-030, FR-086): preset selector with add, clone and delete;
// the option sections of §11.2 with inline validation (BR-040); the decks that use the preset;
// the collection-wide FSRS switch, which computes memory states with progress (API-022).
import { useSignal } from '@preact/signals';
import { useContext, useEffect, useMemo } from 'preact/hooks';
import { toRecallError } from '../../../shared/errors';
import { RpcContext } from '../../app/RpcContext';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { ViewProps } from '../../routes';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { toastStore } from '../../state/toastStore';
import { Dialog } from '../decks/Dialog';
import { FIELDS, SECTIONS } from './form';
import { OptionField, inputId } from './Fields';
import { DEFAULT_PRESET_ID, createOptionsStore, type OptionsStore } from './optionsStore';
import { Optimize } from './optimize/Optimize';
import '../decks/decks.css';
import './options.css';

const report = (error: unknown): void => {
  toastStore().reportError(toRecallError(error));
};

export default function OptionsView({ route }: ViewProps) {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view options" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.options')}</h2>
      </section>
    );
  }
  return <OptionsScreen rpc={rpc} presetId={Number(route.params.presetId)} />;
}

function OptionsScreen({ rpc, presetId }: { rpc: RpcClient; presetId: number }) {
  const store = useMemo(() => createOptionsStore(rpc), [rpc]);
  useEffect(() => {
    void store.load(presetId);
  }, [store, presetId]);

  const status = store.status.value;
  const details = store.details.value;
  return (
    <section class="view options" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.options')}</h2>
      {status === 'loading' && !details ? (
        <p role="status">{t('common.loading')}</p>
      ) : status === 'notFound' || status === 'error' ? (
        <div role="alert">
          <p>{t(status === 'notFound' ? 'options.notFound' : 'options.loadError')}</p>
          <Link to={{ name: 'decks' }}>{t('options.backToDecks')}</Link>
        </div>
      ) : details ? (
        <Editor store={store} />
      ) : null}
    </section>
  );
}

type DialogState = { name: 'add' } | { name: 'clone' } | { name: 'delete' } | null;

function Editor({ store }: { store: OptionsStore }) {
  const details = store.details.value;
  const dialog = useSignal<DialogState>(null);
  if (!details) return null;
  const preset = details.preset;
  const values = store.values.value;
  const errors = store.errors.value;
  const warnings = store.warnings.value;
  const busy = store.busy.value;
  const isDefault = preset.id === DEFAULT_PRESET_ID;

  const onSave = async (event: Event): Promise<void> => {
    event.preventDefault();
    try {
      if (await store.save()) {
        toastStore().push({ kind: 'info', messageKey: 'options.saved' });
      } else {
        const target = ['name', ...FIELDS.map((f) => f.key)].find((key) => key in store.errors.value);
        if (target) document.getElementById(inputId(target))?.focus();
      }
    } catch (error) {
      report(error);
    }
  };

  return (
    <>
      <div class="options__presets">
        <div class="field">
          <label for="option-preset" class="field__label">
            {t('options.preset')}
          </label>
          <select
            id="option-preset"
            class="field__input"
            value={String(preset.id)}
            onChange={(event) => {
              routeStore().navigate({ name: 'options', params: { presetId: event.currentTarget.value } });
            }}
          >
            {store.presets.value.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {t('options.presetOption', { name: p.name, decks: p.decks.length })}
              </option>
            ))}
          </select>
        </div>
        <div class="options__preset-actions">
          <button type="button" class="button" disabled={busy} onClick={() => (dialog.value = { name: 'add' })}>
            {t('options.add')}
          </button>
          <button type="button" class="button" disabled={busy} onClick={() => (dialog.value = { name: 'clone' })}>
            {t('options.clone')}
          </button>
          <button
            type="button"
            class="button"
            disabled={busy || isDefault}
            title={isDefault ? t('options.defaultCannotDelete') : undefined}
            onClick={() => (dialog.value = { name: 'delete' })}
          >
            {t('options.delete')}
          </button>
        </div>
      </div>

      <form class="options__form" onSubmit={(event) => void onSave(event)} noValidate>
        <div class="field">
          <label for={inputId('name')} class="field__label">
            {t('options.name')}
          </label>
          <input
            id={inputId('name')}
            class="field__input"
            type="text"
            autoComplete="off"
            value={String(values.name ?? '')}
            aria-invalid={errors.name ? 'true' : undefined}
            aria-describedby={errors.name ? `${inputId('name')}-error` : undefined}
            onInput={(event) => {
              store.set('name', event.currentTarget.value);
            }}
          />
          {errors.name && (
            <p id={`${inputId('name')}-error`} class="field__error">
              {t(`options.error.${errors.name}`)}
            </p>
          )}
        </div>

        <UsedBy store={store} />

        {SECTIONS.map((section) => (
          <fieldset key={section} class="options__section">
            <legend>{t(`options.section.${section}`)}</legend>
            {section === 'fsrs' && <FsrsSwitch store={store} />}
            {section === 'fsrs' && <Optimize store={store} />}
            {FIELDS.filter((field) => field.section === section).map((field) => (
              <OptionField
                key={field.key}
                def={field}
                value={values[field.key]}
                error={errors[field.key]}
                warning={warnings[field.key]}
                onChange={(value) => {
                  store.set(field.key, value);
                }}
              />
            ))}
          </fieldset>
        ))}

        <div class="options__footer">
          <button type="submit" class="button button--primary" disabled={busy || !store.dirty.value}>
            {t('options.save')}
          </button>
        </div>
      </form>

      {dialog.value?.name === 'add' || dialog.value?.name === 'clone' ? (
        <NameDialog
          title={t(dialog.value.name === 'add' ? 'options.addTitle' : 'options.cloneTitle')}
          initial={dialog.value.name === 'clone' ? t('options.copyName', { name: preset.name }) : ''}
          submit={async (name) => {
            const id = await store.clone(name, dialog.value?.name === 'add');
            routeStore().navigate({ name: 'options', params: { presetId: String(id) } });
          }}
          onClose={() => (dialog.value = null)}
        />
      ) : null}
      {dialog.value?.name === 'delete' && (
        <Dialog title={t('options.deleteTitle')} onClose={() => (dialog.value = null)}>
          <p class="dialog__text">
            {t('options.deleteQuestion', {
              name: preset.name,
              decks: details.decks.filter((d) => d.presetId === preset.id).length,
            })}
          </p>
          <div class="dialog__actions">
            <button type="button" class="button" onClick={() => (dialog.value = null)}>
              {t('options.cancel')}
            </button>
            <button
              type="button"
              class="button button--danger"
              disabled={busy}
              onClick={() => {
                void store
                  .remove()
                  .then(() => {
                    dialog.value = null;
                    routeStore().navigate({ name: 'options', params: { presetId: String(DEFAULT_PRESET_ID) } });
                  })
                  .catch(report);
              }}
            >
              {t('options.delete')}
            </button>
          </div>
        </Dialog>
      )}
      <ComputeDialog store={store} />
    </>
  );
}

function UsedBy({ store }: { store: OptionsStore }) {
  const details = store.details.value;
  if (!details) return null;
  const preset = details.preset;
  const isDefault = preset.id === DEFAULT_PRESET_ID;
  return (
    <fieldset class="options__section">
      <legend>{t('options.usedBy')}</legend>
      <p class="field__hint">{t(isDefault ? 'options.usedByDefaultHint' : 'options.usedByHint')}</p>
      <ul class="options__decks">
        {details.decks.map((deck) => {
          const uses = deck.presetId === preset.id;
          const id = `option-deck-${String(deck.id)}`;
          return (
            <li key={deck.id} class="options__check">
              <input
                id={id}
                type="checkbox"
                checked={uses}
                disabled={store.busy.value || (isDefault && uses)}
                onChange={(event) => {
                  store.assign(deck.id, event.currentTarget.checked).catch(report);
                }}
              />
              <label for={id}>{deck.name}</label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function FsrsSwitch({ store }: { store: OptionsStore }) {
  const details = store.details.value;
  const phase = store.fsrs.value;
  if (!details) return null;
  return (
    <div class="options__check">
      <input
        id="option-fsrs"
        type="checkbox"
        checked={details.fsrs}
        disabled={store.busy.value || phase.name === 'computing'}
        aria-describedby="option-fsrs-hint"
        onChange={(event) => {
          store.setFsrs(event.currentTarget.checked).catch(report);
        }}
      />
      <div>
        <label for="option-fsrs" class="field__label">
          {t('options.fsrs')}
        </label>
        <p id="option-fsrs-hint" class="field__hint">
          {t('options.fsrsHint')}
        </p>
        {phase.name === 'done' && (
          <p class="field__hint" role="status">
            {t('options.fsrsDone', { ...phase.result })}
          </p>
        )}
      </div>
    </div>
  );
}

function ComputeDialog({ store }: { store: OptionsStore }) {
  const phase = store.fsrs.value;
  if (phase.name !== 'computing') return null;
  const progress = phase.progress;
  const value =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : undefined;
  return (
    <Dialog
      title={t('options.computeTitle')}
      onClose={() => {
        store.cancelCompute();
      }}
    >
      <div
        class="options__progress"
        role="progressbar"
        aria-label={t('options.computeTitle')}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(value === undefined ? {} : { 'aria-valuenow': value })}
      >
        <span class="options__progress-fill" style={{ width: `${String(value ?? 0)}%` }} />
      </div>
      <p class="dialog__text">
        {value === undefined ? t('options.computePreparing') : t('options.computePercent', { value })}
      </p>
      <div class="dialog__actions">
        <button
          type="button"
          class="button"
          onClick={() => {
            store.cancelCompute();
          }}
        >
          {t('options.cancel')}
        </button>
      </div>
    </Dialog>
  );
}

interface NameDialogProps {
  title: string;
  initial: string;
  submit: (name: string) => Promise<void>;
  onClose: () => void;
}

function NameDialog({ title, initial, submit, onClose }: NameDialogProps) {
  const value = useSignal(initial);
  const error = useSignal<string | null>(null);
  const busy = useSignal(false);
  const onSubmit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (value.value.trim() === '') {
      error.value = t('options.error.required');
      return;
    }
    busy.value = true;
    try {
      await submit(value.value);
      onClose();
    } catch (caught) {
      report(caught);
    } finally {
      busy.value = false;
    }
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <form class="dialog__form" onSubmit={(event) => void onSubmit(event)} noValidate>
        <div class="field">
          <label for="option-new-name" class="field__label">
            {t('options.name')}
          </label>
          <input
            id="option-new-name"
            class="field__input"
            type="text"
            autoComplete="off"
            value={value.value}
            aria-invalid={error.value ? 'true' : undefined}
            aria-describedby={error.value ? 'option-new-name-error' : undefined}
            onInput={(event) => {
              value.value = event.currentTarget.value;
              error.value = null;
            }}
          />
          {error.value && (
            <p id="option-new-name-error" class="field__error">
              {error.value}
            </p>
          )}
        </div>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={onClose}>
            {t('options.cancel')}
          </button>
          <button type="submit" class="button button--primary" disabled={busy.value}>
            {t('options.create')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
