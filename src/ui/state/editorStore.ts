// State of the Add and Edit screens (SCR-002, ADR-010): the note type and deck, the field values,
// tags, sticky fields per note type, the inline error and duplicate warning, and the preview
// (render.card with a note draft, FR-067). Field values are field HTML; every value sent to
// notes.add / notes.update passes the D-51 rich-text profile once more. Values are replaced,
// never mutated. Sticky fields and the last note type and deck live for the app session.
import { batch, computed, effect, signal, type ReadonlySignal } from '@preact/signals';
import type { Note } from '../../domain/model/types';
import type { RenderedCard, Side } from '../../domain/template/types';
import { RecallError, toRecallError } from '../../shared/errors';
import { clozeNumber, isEmptyField, sanitizeField } from '../components/fieldEditor/sanitizeField';
import type { RpcClient } from './rpcClient';

export interface EditorNotetype {
  id: number;
  name: string;
  /** 0 standard, 1 cloze. */
  type: 0 | 1;
  fields: string[];
}

export interface EditorDeck {
  id: number;
  /** Full name, e.g. "Languages::German". */
  name: string;
}

interface DeckNode {
  id: number;
  name: string;
  dyn: 0 | 1;
  children: DeckNode[];
}

export type EditorStatus = 'loading' | 'ready' | 'notFound' | 'error';
export type FieldProblem = 'firstFieldEmpty' | 'noCloze' | 'noCards';

export interface PreviewState {
  open: boolean;
  side: Side;
  ord: number;
  /** Card ordinals the draft can show; null while unknown. */
  ords: readonly number[] | null;
  card: RenderedCard | null;
  error: string | null;
}

export interface AddOutcome {
  noteId: number;
  duplicate: boolean;
}

export interface SaveOutcome {
  /** False when nothing had changed and nothing was written. */
  changed: boolean;
  warnings: string[];
}

export interface EditorStore {
  readonly status: ReadonlySignal<EditorStatus>;
  readonly notetypes: ReadonlySignal<readonly EditorNotetype[]>;
  /** Decks that take notes (no filtered decks), by name. */
  readonly decks: ReadonlySignal<readonly EditorDeck[]>;
  readonly notetype: ReadonlySignal<EditorNotetype | null>;
  readonly deckId: ReadonlySignal<number | null>;
  readonly noteId: ReadonlySignal<number | null>;
  readonly fields: ReadonlySignal<readonly string[]>;
  readonly tags: ReadonlySignal<readonly string[]>;
  /** Sticky flags of the current note type's fields. */
  readonly sticky: ReadonlySignal<readonly boolean[]>;
  /** The inline error of the first field (or of the note), shown after a refused submit. */
  readonly problem: ReadonlySignal<FieldProblem | null>;
  /** The note just added has the same first field as another one (FR-048). */
  readonly duplicate: ReadonlySignal<boolean>;
  readonly busy: ReadonlySignal<boolean>;
  readonly preview: ReadonlySignal<PreviewState>;
  loadAdd(choice?: { notetypeId?: number | undefined; deckId?: number | undefined }): Promise<void>;
  loadEdit(noteId: number): Promise<void>;
  setNotetype(id: number): void;
  setDeck(id: number): void;
  setField(index: number, html: string): void;
  setTags(tags: readonly string[]): void;
  toggleSticky(index: number): void;
  /** notes.add; null when refused (the problem is set) or failed (thrown). */
  add(): Promise<AddOutcome | null>;
  /** notes.update with the changed note; null when refused. */
  save(): Promise<SaveOutcome | null>;
  remove(): Promise<void>;
  /** Next cloze number across the note (Anki's rule). */
  nextCloze(sameNumber: boolean): number;
  suggestTags(prefix: string): Promise<string[]>;
  /** media.add; returns the stored name. */
  storeImage(file: File): Promise<string>;
  setPreviewOpen(open: boolean): void;
  setPreviewSide(side: Side): void;
  setPreviewOrd(ord: number): void;
  dispose(): void;
}

interface StickyMemory {
  flags: readonly boolean[];
  values: readonly string[];
}

// App-session memory (sticky fields per note type, the last note type and deck of Add).
const stickyMemory = signal<ReadonlyMap<number, StickyMemory>>(new Map());
let lastChoice: { notetypeId?: number | undefined; deckId?: number | undefined } = {};

/** Forgets sticky fields and the last choice (tests). */
export function resetEditorMemory(): void {
  stickyMemory.value = new Map();
  lastChoice = {};
}

export const PREVIEW_DELAY_MS = 120;
const MAX_TEMPLATES = 50;
const NO_CLOZE = 'no cloze found';

function flatten(nodes: readonly DeckNode[]): EditorDeck[] {
  const out: EditorDeck[] = [];
  const walk = (list: readonly DeckNode[]): void => {
    for (const node of list) {
      if (node.dyn !== 1) out.push({ id: node.id, name: node.name });
      walk(node.children);
    }
  };
  walk(nodes);
  return out.sort((a, b) => (a.id === 1 ? -1 : b.id === 1 ? 1 : a.name.localeCompare(b.name)));
}

function defaultNotetype(list: readonly EditorNotetype[], wanted?: number): EditorNotetype | null {
  return (
    list.find((nt) => nt.id === wanted) ??
    list.find((nt) => nt.id === lastChoice.notetypeId) ??
    list.find((nt) => nt.name === 'Basic') ??
    list[0] ??
    null
  );
}

function clozeOrds(fields: readonly string[]): number[] {
  const numbers = new Set<number>();
  for (const field of fields) {
    for (const match of field.matchAll(/\{\{c(\d+)::/g)) numbers.add(Number(match[1]));
  }
  return [...numbers]
    .filter((n) => n > 0)
    .sort((a, b) => a - b)
    .map((n) => n - 1);
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

function reasonOf(error: RecallError): string | undefined {
  const details = error.details;
  if (typeof details !== 'object' || details === null) return undefined;
  const reason = (details as { reason?: unknown }).reason;
  return typeof reason === 'string' ? reason : undefined;
}

function isMissingTemplate(error: unknown): boolean {
  const e = toRecallError(error);
  if (e.code !== 'TEMPLATE_ERROR') return false;
  const details = e.details as { template?: unknown } | undefined;
  return details?.template === '';
}

export function createEditorStore(rpc: RpcClient): EditorStore {
  const status = signal<EditorStatus>('loading');
  const notetypes = signal<readonly EditorNotetype[]>([]);
  const decks = signal<readonly EditorDeck[]>([]);
  const notetypeId = signal<number | null>(null);
  const deckId = signal<number | null>(null);
  const noteId = signal<number | null>(null);
  const fields = signal<readonly string[]>([]);
  const tags = signal<readonly string[]>([]);
  const problem = signal<FieldProblem | null>(null);
  const duplicate = signal(false);
  const busy = signal(false);
  const preview = signal<PreviewState>({ open: false, side: 'front', ord: 0, ords: null, card: null, error: null });
  /** Edit mode: what was loaded, to save only a changed note. */
  let original: { fields: readonly string[]; tags: readonly string[] } | null = null;
  const templateCounts = new Map<number, number>();
  let previewTicket = 0;
  let previewTimer: ReturnType<typeof setTimeout> | undefined;

  const notetype = computed(() => notetypes.value.find((nt) => nt.id === notetypeId.value) ?? null);
  const sticky = computed(() => {
    const nt = notetype.value;
    if (!nt) return [];
    const flags = stickyMemory.value.get(nt.id)?.flags ?? [];
    return nt.fields.map((_, i) => flags[i] ?? false);
  });

  const setPreview = (change: Partial<PreviewState>): void => {
    preview.value = { ...preview.value, ...change };
  };

  /** Fields for a note type: sticky values where the type has them, else empty. */
  const freshFields = (nt: EditorNotetype, carry: readonly string[] = []): string[] => {
    const memory = stickyMemory.value.get(nt.id);
    return nt.fields.map((_, i) => (memory?.flags[i] ? (memory.values[i] ?? '') : (carry[i] ?? '')));
  };

  const loadLists = async (withDecks: boolean): Promise<void> => {
    const [types, tree] = await Promise.all([
      rpc.call<EditorNotetype[]>('notetypes.list', {}),
      withDecks ? rpc.call<DeckNode[]>('decks.tree', {}) : Promise.resolve([]),
    ]);
    notetypes.value = types;
    decks.value = flatten(tree);
  };

  const fail = (error: unknown): void => {
    status.value = toRecallError(error).code === 'NOT_FOUND' ? 'notFound' : 'error';
  };

  async function templateCount(nt: EditorNotetype): Promise<number> {
    const known = templateCounts.get(nt.id);
    if (known !== undefined) return known;
    let count = 0;
    while (count < MAX_TEMPLATES) {
      try {
        await rpc.call('render.card', {
          noteDraft: { mid: nt.id, fields: nt.fields.map(() => '') },
          ord: count,
          side: 'front',
        });
      } catch (error) {
        if (isMissingTemplate(error)) break;
      }
      count += 1;
    }
    templateCounts.set(nt.id, Math.max(count, 1));
    return Math.max(count, 1);
  }

  async function renderPreview(): Promise<void> {
    const nt = notetype.value;
    const state = preview.value;
    if (!nt || !state.open) return;
    const ticket = ++previewTicket;
    const draft = {
      mid: nt.id,
      fields: fields.value.map(sanitizeField),
      tags: [...tags.value],
      ...(deckId.value === null ? {} : { did: deckId.value }),
    };
    let ords: number[];
    if (nt.type === 1) {
      ords = clozeOrds(fields.value);
    } else {
      const count = await templateCount(nt);
      ords = Array.from({ length: count }, (_, i) => i);
    }
    if (ticket !== previewTicket) return;
    const ord = ords.includes(state.ord) ? state.ord : (ords[0] ?? 0);
    if (ords.length === 0) {
      setPreview({ ords, ord, card: null, error: null });
      return;
    }
    try {
      const card = await rpc.call<RenderedCard>('render.card', { noteDraft: draft, ord, side: preview.value.side });
      if (ticket !== previewTicket) return;
      setPreview({ ords, ord, card, error: null });
    } catch (error) {
      if (ticket !== previewTicket) return;
      setPreview({ ords, ord, card: null, error: toRecallError(error).message });
    }
  }

  const schedulePreview = (): void => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => void renderPreview(), PREVIEW_DELAY_MS);
  };

  // Re-renders the preview when the draft or the preview choice changes.
  const stopPreviewEffect = effect(() => {
    const state = preview.value;
    const draft = [fields.value, tags.value, notetypeId.value, deckId.value];
    if (state.open && draft.length > 0) schedulePreview();
  });

  const rememberSticky = (nt: EditorNotetype, flags: readonly boolean[], values: readonly string[]): void => {
    const next = new Map(stickyMemory.value);
    next.set(nt.id, { flags, values: values.map((value, i) => (flags[i] ? value : '')) });
    stickyMemory.value = next;
  };

  const firstFieldProblem = (): FieldProblem | null => (isEmptyField(fields.value[0] ?? '') ? 'firstFieldEmpty' : null);

  const refusal = (error: unknown): FieldProblem | null => {
    const e = toRecallError(error);
    if (e.code !== 'VALIDATION') return null;
    const reason = reasonOf(e);
    if (reason === NO_CLOZE) return 'noCloze';
    if (reason === 'noCards') return 'noCards';
    return null;
  };

  return {
    status: computed(() => status.value),
    notetypes: computed(() => notetypes.value),
    decks: computed(() => decks.value),
    notetype,
    deckId: computed(() => deckId.value),
    noteId: computed(() => noteId.value),
    fields: computed(() => fields.value),
    tags: computed(() => tags.value),
    sticky,
    problem: computed(() => problem.value),
    duplicate: computed(() => duplicate.value),
    busy: computed(() => busy.value),
    preview: computed(() => preview.value),

    async loadAdd(choice = {}) {
      status.value = 'loading';
      try {
        await loadLists(true);
      } catch (error) {
        fail(error);
        return;
      }
      const nt = defaultNotetype(notetypes.value, choice.notetypeId);
      const deck =
        decks.value.find((d) => d.id === choice.deckId) ??
        decks.value.find((d) => d.id === lastChoice.deckId) ??
        decks.value[0];
      batch(() => {
        notetypeId.value = nt?.id ?? null;
        deckId.value = deck?.id ?? null;
        fields.value = nt ? freshFields(nt) : [];
        tags.value = [];
        noteId.value = null;
        original = null;
        status.value = 'ready';
      });
    },

    async loadEdit(id) {
      status.value = 'loading';
      try {
        const [result] = await Promise.all([
          rpc.call<{ note: Note; cardIds: number[] }>('notes.get', { noteId: id }),
          loadLists(false),
        ]);
        const nt = notetypes.value.find((n) => n.id === result.note.mid);
        if (!nt) throw new RecallError('NOT_FOUND', `Note type ${String(result.note.mid)} does not exist`);
        const loaded = nt.fields.map((_, i) => result.note.fields[i] ?? '');
        batch(() => {
          noteId.value = id;
          notetypeId.value = nt.id;
          deckId.value = null;
          fields.value = loaded;
          tags.value = result.note.tags;
          original = { fields: loaded.map(sanitizeField), tags: result.note.tags };
          status.value = 'ready';
        });
      } catch (error) {
        fail(error);
      }
    },

    setNotetype(id) {
      const nt = notetypes.value.find((n) => n.id === id);
      if (!nt || noteId.value !== null) return;
      batch(() => {
        notetypeId.value = nt.id;
        fields.value = freshFields(nt, fields.value);
        problem.value = null;
        duplicate.value = false;
        setPreview({ ord: 0, ords: null, card: null, error: null });
      });
      lastChoice = { ...lastChoice, notetypeId: nt.id };
    },

    setDeck(id) {
      deckId.value = id;
      lastChoice = { ...lastChoice, deckId: id };
    },

    setField(index, html) {
      if (fields.value[index] === html) return;
      batch(() => {
        fields.value = fields.value.map((value, i) => (i === index ? html : value));
        duplicate.value = false;
        if (problem.value === 'firstFieldEmpty' && index === 0 && !isEmptyField(html)) problem.value = null;
        if (problem.value === 'noCloze' || problem.value === 'noCards') problem.value = null;
      });
    },

    setTags(next) {
      tags.value = [...next];
    },

    toggleSticky(index) {
      const nt = notetype.value;
      if (!nt) return;
      const flags = sticky.value.map((flag, i) => (i === index ? !flag : flag));
      rememberSticky(nt, flags, fields.value);
    },

    async add() {
      const nt = notetype.value;
      const deck = deckId.value;
      if (!nt || deck === null || busy.value) return null;
      const empty = firstFieldProblem();
      if (empty) {
        problem.value = empty;
        return null;
      }
      busy.value = true;
      const sent = fields.value.map(sanitizeField);
      try {
        const result = await rpc.call<{ noteId: number; duplicate: boolean }>('notes.add', {
          notetypeId: nt.id,
          deckId: deck,
          fields: sent,
          tags: [...tags.value],
        });
        lastChoice = { notetypeId: nt.id, deckId: deck };
        const flags = sticky.value;
        rememberSticky(nt, flags, sent);
        batch(() => {
          fields.value = sent.map((value, i) => (flags[i] ? value : ''));
          problem.value = null;
          duplicate.value = result.duplicate;
        });
        return { noteId: result.noteId, duplicate: result.duplicate };
      } catch (error) {
        const refused = refusal(error);
        if (refused) {
          problem.value = refused;
          return null;
        }
        throw error;
      } finally {
        busy.value = false;
      }
    },

    async save() {
      const id = noteId.value;
      if (id === null || busy.value) return null;
      const empty = firstFieldProblem();
      if (empty) {
        problem.value = empty;
        return null;
      }
      const sent = fields.value.map(sanitizeField);
      if (original && sameList(sent, original.fields) && sameList(tags.value, original.tags)) {
        return { changed: false, warnings: [] };
      }
      busy.value = true;
      try {
        const result = await rpc.call<{ warnings: string[] }>('notes.update', {
          noteId: id,
          fields: sent,
          tags: [...tags.value],
        });
        original = { fields: sent, tags: tags.value };
        problem.value = null;
        return { changed: true, warnings: result.warnings };
      } catch (error) {
        const refused = refusal(error);
        if (refused) {
          problem.value = refused;
          return null;
        }
        throw error;
      } finally {
        busy.value = false;
      }
    },

    async remove() {
      const id = noteId.value;
      if (id === null || busy.value) return;
      busy.value = true;
      try {
        await rpc.call('notes.delete', { noteIds: [id] });
      } finally {
        busy.value = false;
      }
    },

    nextCloze: (same) => clozeNumber(fields.value, same),

    suggestTags: (prefix) => rpc.call<string[]>('notes.tags', { prefix, limit: 20 }),

    async storeImage(file) {
      const name = file.name !== '' ? file.name : `pasted-${String(Date.now())}.${file.type.split('/')[1] ?? 'png'}`;
      const result = await rpc.call<{ storedName: string }>('media.add', { name, bytes: file });
      return result.storedName;
    },

    setPreviewOpen(open) {
      setPreview({ open });
    },
    setPreviewSide(side) {
      setPreview({ side });
    },
    setPreviewOrd(ord) {
      setPreview({ ord });
    },

    dispose() {
      stopPreviewEffect();
      clearTimeout(previewTimer);
      previewTicket += 1;
    },
  };
}
