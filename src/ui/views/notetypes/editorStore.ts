// State of the note type editor (SCR-007): the draft, the selected card type and template tab,
// inline problems (client-side template parse errors and the worker's refusals) and the live
// preview. The preview renders the unsaved draft in the page with the pure template engine (§7)
// for a sample note of the type (search.run note:"Name", then notes.get), or for the field names
// as placeholders when the type has no notes; it never saves.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { Note, Notetype } from '../../../domain/model/types';
import { clozeNumbers } from '../../../domain/template/cloze';
import { fieldsWithFilter, parseTemplate } from '../../../domain/template/parse';
import { renderCard } from '../../../domain/template/render';
import type { RenderResult, Side } from '../../../domain/template/types';
import { toRecallError } from '../../../shared/errors';
import type { RpcClient } from '../../state/rpcClient';
import type { SearchResult } from '../../../worker/services/search';
import type { NotetypeSummary, SaveNotetypeResult } from '../../../worker/services/notetypes';
import * as ops from './draft';
import type { Draft } from './draft';

export type Tab = 'front' | 'back' | 'css';
export type LoadStatus = 'loading' | 'ready' | 'notFound' | 'error';

export interface TemplateProblem {
  index: number;
  side: Side;
  message: string;
  position: number;
}

/** A refusal of notetypes.save that is not about one template text. */
export interface SaveProblem {
  /** The draft part it is about: the field list, the card type list or the name. */
  area: 'flds' | 'tmpls' | 'name' | 'other';
  reason: string | null;
  message: string;
}

export interface Sample {
  id: number;
  label: string;
}

export interface NotetypeEditorStore {
  readonly status: ReadonlySignal<LoadStatus>;
  readonly draft: ReadonlySignal<Draft | null>;
  readonly noteCount: ReadonlySignal<number>;
  readonly selected: ReadonlySignal<number>;
  readonly tab: ReadonlySignal<Tab>;
  readonly side: ReadonlySignal<Side>;
  readonly samples: ReadonlySignal<readonly Sample[]>;
  readonly sampleId: ReadonlySignal<number | null>;
  /** Parse errors of the draft's templates, then the worker's TEMPLATE_ERROR after a save. */
  readonly templateProblems: ReadonlySignal<readonly TemplateProblem[]>;
  readonly saveProblem: ReadonlySignal<SaveProblem | null>;
  readonly preview: ReadonlySignal<RenderResult | null>;
  readonly dirty: ReadonlySignal<boolean>;
  readonly busy: ReadonlySignal<boolean>;
  load(id: number): Promise<void>;
  edit(change: (draft: Draft) => Draft): void;
  select(index: number): void;
  setTab(tab: Tab): void;
  setSide(side: Side): void;
  chooseSample(id: number): Promise<void>;
  /** Saves the draft; false when a template does not parse or the worker refuses it. */
  save(): Promise<SaveNotetypeResult | false>;
  discard(): void;
}

/** The search for a note type's notes: the name quoted, its wildcards escaped (FR-097). */
export function notesQuery(name: string): string {
  return `note:"${name.replace(/[\\"*_]/g, '\\$&')}"`;
}

const SAMPLE_LIMIT = 20;

function parseProblems(draft: Draft): TemplateProblem[] {
  const out: TemplateProblem[] = [];
  draft.tmpls.forEach((tmpl, index) => {
    for (const [side, text] of [
      ['front', tmpl.qfmt],
      ['back', tmpl.afmt],
    ] as const) {
      const parsed = parseTemplate(text);
      if (!parsed.ok) out.push({ index, side, message: parsed.error.message, position: parsed.error.position });
    }
  });
  return out;
}

/** The fields of the sample note in draft order: new fields are empty. */
function sampleFields(draft: Draft, note: Note | null): string[] {
  if (note) return draft.flds.map((field) => (field.ord === null ? '' : (note.fields[field.ord] ?? '')));
  const parsed = draft.notetype.type === 1 ? parseTemplate(draft.tmpls[0]?.qfmt ?? '') : null;
  const clozeFields = parsed?.ok ? fieldsWithFilter(parsed.nodes, 'cloze') : new Set<string>();
  return draft.flds.map((field) => (clozeFields.has(field.name) ? `{{c1::(${field.name})}}` : `(${field.name})`));
}

export function createNotetypeEditorStore(rpc: RpcClient): NotetypeEditorStore {
  const status = signal<LoadStatus>('loading');
  const draft = signal<Draft | null>(null);
  const saved = signal<Draft | null>(null);
  const noteCount = signal(0);
  const selected = signal(0);
  const tab = signal<Tab>('front');
  const side = signal<Side>('front');
  const samples = signal<readonly Sample[]>([]);
  const sampleId = signal<number | null>(null);
  const sampleNote = signal<Note | null>(null);
  const serverTemplate = signal<TemplateProblem | null>(null);
  const saveProblem = signal<SaveProblem | null>(null);
  const busy = signal(false);
  let loadToken = 0;
  let sampleToken = 0;

  const templateProblems = computed<readonly TemplateProblem[]>(() => {
    const d = draft.value;
    if (!d) return [];
    const parsed = parseProblems(d);
    const server = serverTemplate.value;
    return parsed.length === 0 && server ? [server] : parsed;
  });

  const preview = computed<RenderResult | null>(() => {
    const d = draft.value;
    if (!d) return null;
    const notetype = ops.toRenderable(d);
    const fields = sampleFields(d, sampleNote.value);
    let ord = Math.min(selected.value, d.tmpls.length - 1);
    if (d.notetype.type === 1) {
      const numbers = fields.flatMap((value) => [...clozeNumbers(value)]);
      ord = numbers.length > 0 ? Math.min(...numbers) - 1 : 0;
    }
    return renderCard(
      { notetype, fields, tags: sampleNote.value?.tags ?? [], ord, deckName: 'Default', flags: 0 },
      side.value,
    );
  });

  const dirty = computed(() => draft.value !== saved.value);

  async function loadSamples(notetype: Notetype): Promise<void> {
    const token = ++sampleToken;
    try {
      const result = await rpc.call<SearchResult>('search.run', {
        query: notesQuery(notetype.name),
        mode: 'notes',
        sort: { column: 'created', desc: false },
        limit: SAMPLE_LIMIT,
      });
      if (token !== sampleToken) return;
      samples.value = result.rows.map((row) => ({ id: row.id, label: String(row.sortField) }));
      const first = samples.value[0];
      if (first) await chooseSample(first.id);
    } catch {
      // Without samples the preview uses placeholders.
      if (token === sampleToken) samples.value = [];
    }
  }

  async function chooseSample(id: number): Promise<void> {
    const token = ++sampleToken;
    sampleId.value = id;
    try {
      const { note } = await rpc.call<{ note: Note }>('notes.get', { noteId: id });
      if (token === sampleToken) sampleNote.value = note;
    } catch {
      if (token === sampleToken) sampleNote.value = null;
    }
  }

  function clearProblems(): void {
    serverTemplate.value = null;
    saveProblem.value = null;
  }

  return {
    status,
    draft,
    noteCount,
    selected,
    tab,
    side,
    samples,
    sampleId,
    templateProblems,
    saveProblem,
    preview,
    dirty,
    busy,
    async load(id) {
      const token = ++loadToken;
      status.value = 'loading';
      try {
        const [notetype, list] = await Promise.all([
          rpc.call<Notetype>('notetypes.get', { notetypeId: id }),
          rpc.call<NotetypeSummary[]>('notetypes.list', {}),
        ]);
        if (token !== loadToken) return;
        const next = ops.draftOf(notetype);
        draft.value = next;
        saved.value = next;
        noteCount.value = list.find((nt) => nt.id === id)?.notes ?? 0;
        selected.value = 0;
        clearProblems();
        status.value = 'ready';
        await loadSamples(notetype);
      } catch (error) {
        if (token !== loadToken) return;
        status.value = toRecallError(error).code === 'NOT_FOUND' ? 'notFound' : 'error';
      }
    },
    edit(change) {
      const d = draft.value;
      if (!d) return;
      const next = change(d);
      if (next === d) return;
      draft.value = next;
      selected.value = Math.min(selected.value, next.tmpls.length - 1);
      clearProblems();
    },
    select(index) {
      selected.value = index;
    },
    setTab(next) {
      tab.value = next;
    },
    setSide(next) {
      side.value = next;
    },
    chooseSample,
    async save() {
      const d = draft.value;
      if (!d || busy.value) return false;
      const problem = parseProblems(d)[0];
      if (problem) {
        selected.value = problem.index;
        tab.value = problem.side;
        return false;
      }
      busy.value = true;
      clearProblems();
      try {
        const result = await rpc.call<SaveNotetypeResult>('notetypes.save', { notetype: ops.toInput(d) });
        const notetype = await rpc.call<Notetype>('notetypes.get', { notetypeId: d.notetype.id });
        const next = ops.draftOf(notetype);
        draft.value = next;
        saved.value = next;
        selected.value = Math.min(selected.value, next.tmpls.length - 1);
        return result;
      } catch (error) {
        const recall = toRecallError(error);
        const details = (recall.details ?? {}) as Record<string, unknown>;
        if (recall.code === 'TEMPLATE_ERROR') {
          const index = d.tmpls.findIndex((tmpl) => tmpl.name === details.template);
          const at = details.side === 'back' ? 'back' : 'front';
          serverTemplate.value = {
            index: Math.max(index, 0),
            side: at,
            message: typeof details.message === 'string' ? details.message : recall.message,
            position: typeof details.position === 'number' ? details.position : 0,
          };
          selected.value = Math.max(index, 0);
          tab.value = at;
          return false;
        }
        if (recall.code === 'VALIDATION') {
          const field = details.field;
          saveProblem.value = {
            area: field === 'flds' || field === 'tmpls' || field === 'name' ? field : 'other',
            reason: typeof details.reason === 'string' ? details.reason : null,
            message: recall.message,
          };
          return false;
        }
        throw recall;
      } finally {
        busy.value = false;
      }
    },
    discard() {
      draft.value = saved.value;
      clearProblems();
    },
  };
}
