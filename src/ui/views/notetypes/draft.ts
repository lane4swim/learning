// The unsaved note type of the editor (SCR-007): fields and card types keep their stored `ord` as
// identity and carry `ord: null` when new (D-56). Every operation returns a new draft. Renaming or
// deleting a field rewrites the draft's templates at once, as notetypes.save does on the worker,
// so the live preview shows what will be saved. Row keys are kept beside the lists, so nothing
// extra reaches the worker.
import type { Notetype, NotetypeField, NotetypeTemplate } from '../../../domain/model/types';
import { removeFieldRefs, renameFieldRefs } from '../../../domain/template/rename';
import type { Incoming, NotetypeInput } from '../../../worker/services/notetypes';

export type DraftField = Incoming<NotetypeField>;
export type DraftTemplate = Incoming<NotetypeTemplate>;

export interface Draft {
  notetype: Notetype;
  flds: readonly DraftField[];
  tmpls: readonly DraftTemplate[];
  sortf: number;
  css: string;
  fieldKeys: readonly number[];
  templateKeys: readonly number[];
}

export type FieldNameProblem = 'empty' | 'invalid' | 'duplicate';

let keys = 0;
const nextKey = (): number => (keys += 1);

const byOrd = <T extends { ord: number }>(a: T, b: T): number => a.ord - b.ord;

export function draftOf(notetype: Notetype): Draft {
  const flds = [...notetype.flds].sort(byOrd);
  const tmpls = [...notetype.tmpls].sort(byOrd);
  return {
    notetype,
    flds,
    tmpls,
    sortf: Math.min(Math.max(notetype.sortf, 0), Math.max(flds.length - 1, 0)),
    css: notetype.css,
    fieldKeys: flds.map(nextKey),
    templateKeys: tmpls.map(nextKey),
  };
}

/** The draft as notetypes.save takes it. */
export function toInput(draft: Draft): NotetypeInput {
  return { ...draft.notetype, css: draft.css, sortf: draft.sortf, flds: [...draft.flds], tmpls: [...draft.tmpls] };
}

/** The draft as a note type for the renderer: list positions stand in for the ords. */
export function toRenderable(draft: Draft): Notetype {
  return {
    ...draft.notetype,
    css: draft.css,
    sortf: draft.sortf,
    flds: draft.flds.map((field, ord) => ({ ...field, ord })),
    tmpls: draft.tmpls.map((tmpl, ord) => ({ ...tmpl, ord })),
  };
}

/** Anki's field name rules, as the worker checks them (D-56). */
export function fieldNameProblem(draft: Draft, name: string, index: number | null): FieldNameProblem | null {
  if (name.trim() === '' || name !== name.trim()) return 'empty';
  if (/[:{}"]/u.test(name) || /^[#/^]/u.test(name)) return 'invalid';
  const lower = name.toLowerCase();
  if (draft.flds.some((field, i) => i !== index && field.name.toLowerCase() === lower)) return 'duplicate';
  return null;
}

const mapTemplates = (draft: Draft, change: (text: string) => string): DraftTemplate[] =>
  draft.tmpls.map((tmpl) => ({
    ...tmpl,
    qfmt: change(tmpl.qfmt),
    afmt: change(tmpl.afmt),
    bqfmt: change(tmpl.bqfmt),
    bafmt: change(tmpl.bafmt),
  }));

function move<T>(items: readonly T[], from: number, to: number): T[] {
  const out = [...items];
  const [item] = out.splice(from, 1);
  if (item !== undefined) out.splice(to, 0, item);
  return out;
}

/** Index of `tracked` after moving the item at `from` to `to`. */
function follow(tracked: number, from: number, to: number): number {
  if (tracked === from) return to;
  if (from < tracked && to >= tracked) return tracked - 1;
  if (from > tracked && to <= tracked) return tracked + 1;
  return tracked;
}

export function addField(draft: Draft, name: string): Draft {
  const template = draft.flds[0];
  const field: DraftField = {
    name,
    ord: null,
    sticky: false,
    rtl: false,
    font: template?.font ?? 'Arial',
    size: template?.size ?? 20,
  };
  return { ...draft, flds: [...draft.flds, field], fieldKeys: [...draft.fieldKeys, nextKey()] };
}

export function renameField(draft: Draft, index: number, name: string): Draft {
  const before = draft.flds[index];
  if (!before || before.name === name) return draft;
  return {
    ...draft,
    flds: draft.flds.map((field, i) => (i === index ? { ...field, name } : field)),
    tmpls: mapTemplates(draft, (text) => renameFieldRefs(text, before.name, name)),
  };
}

export function moveField(draft: Draft, from: number, to: number): Draft {
  if (to < 0 || to >= draft.flds.length || from === to) return draft;
  return {
    ...draft,
    flds: move(draft.flds, from, to),
    fieldKeys: move(draft.fieldKeys, from, to),
    sortf: follow(draft.sortf, from, to),
  };
}

export function deleteField(draft: Draft, index: number): Draft {
  const removed = draft.flds[index];
  if (!removed || draft.flds.length <= 1) return draft;
  const sortf = draft.sortf === index ? 0 : draft.sortf > index ? draft.sortf - 1 : draft.sortf;
  return {
    ...draft,
    flds: draft.flds.filter((_, i) => i !== index),
    fieldKeys: draft.fieldKeys.filter((_, i) => i !== index),
    tmpls: mapTemplates(draft, (text) => removeFieldRefs(text, removed.name)),
    sortf,
  };
}

export function updateField(draft: Draft, index: number, patch: Partial<Omit<DraftField, 'ord' | 'name'>>): Draft {
  return { ...draft, flds: draft.flds.map((field, i) => (i === index ? { ...field, ...patch } : field)) };
}

export function setSortField(draft: Draft, index: number): Draft {
  return index >= 0 && index < draft.flds.length ? { ...draft, sortf: index } : draft;
}

/** A new card type: a copy of `from` with the next free "Card N" name (Anki's Add). */
export function addTemplate(draft: Draft, from: number, baseName: (n: number) => string): Draft {
  const source = draft.tmpls[from] ?? draft.tmpls[0];
  const taken = new Set(draft.tmpls.map((tmpl) => tmpl.name.toLowerCase()));
  let n = draft.tmpls.length + 1;
  while (taken.has(baseName(n).toLowerCase())) n += 1;
  const tmpl: DraftTemplate = {
    name: baseName(n),
    ord: null,
    qfmt: source?.qfmt ?? '',
    afmt: source?.afmt ?? '',
    bqfmt: '',
    bafmt: '',
    did: null,
  };
  return { ...draft, tmpls: [...draft.tmpls, tmpl], templateKeys: [...draft.templateKeys, nextKey()] };
}

export function updateTemplate(
  draft: Draft,
  index: number,
  patch: Partial<Pick<DraftTemplate, 'name' | 'qfmt' | 'afmt'>>,
): Draft {
  return { ...draft, tmpls: draft.tmpls.map((tmpl, i) => (i === index ? { ...tmpl, ...patch } : tmpl)) };
}

export function moveTemplate(draft: Draft, from: number, to: number): Draft {
  if (to < 0 || to >= draft.tmpls.length || from === to) return draft;
  return { ...draft, tmpls: move(draft.tmpls, from, to), templateKeys: move(draft.templateKeys, from, to) };
}

export function deleteTemplate(draft: Draft, index: number): Draft {
  if (draft.tmpls.length <= 1 || !draft.tmpls[index]) return draft;
  return {
    ...draft,
    tmpls: draft.tmpls.filter((_, i) => i !== index),
    templateKeys: draft.templateKeys.filter((_, i) => i !== index),
  };
}

export function setCss(draft: Draft, css: string): Draft {
  return { ...draft, css };
}
