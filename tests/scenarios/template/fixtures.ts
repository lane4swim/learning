// Builders for the template scenario tables (plan IU-030).
import type { Notetype, NotetypeTemplate } from '../../../src/domain/model/types';
import type { CardContext } from '../../../src/domain/template/types';

export function template(
  name: string,
  qfmt: string,
  afmt = '{{FrontSide}}',
  did: number | null = null,
): NotetypeTemplate {
  return { name, ord: 0, qfmt, afmt, bqfmt: '', bafmt: '', did, bfont: '', bsize: 0 };
}

export function notetype(
  fieldNames: string[],
  templates: NotetypeTemplate[],
  type: 0 | 1 = 0,
  name = 'Basic',
): Notetype {
  return {
    id: 1,
    name,
    type,
    mod: 0,
    sortf: 0,
    css: '.card { color: black; }',
    flds: fieldNames.map((f, ord) => ({ name: f, ord, sticky: false, rtl: false, font: 'Arial', size: 20 })),
    tmpls: templates.map((t, ord) => ({ ...t, ord })),
  };
}

export interface ContextSpec {
  fields: Record<string, string>;
  qfmt: string;
  afmt?: string;
  ord?: number;
  tags?: string[];
  deckName?: string;
  flags?: number;
  cloze?: boolean;
  templateName?: string;
}

/** A card context: field order follows the object's key order. */
export function context(spec: ContextSpec): CardContext {
  const names = Object.keys(spec.fields);
  const tmpl = template(
    spec.templateName ?? (spec.cloze ? 'Cloze' : 'Card 1'),
    spec.qfmt,
    spec.afmt ?? '{{FrontSide}}',
  );
  return {
    notetype: notetype(names, [tmpl], spec.cloze ? 1 : 0, spec.cloze ? 'Cloze' : 'Basic'),
    fields: names.map((n) => spec.fields[n] ?? ''),
    tags: spec.tags ?? ['t1', 't2'],
    ord: spec.ord ?? 0,
    deckName: spec.deckName ?? 'Lang::German',
    flags: spec.flags ?? 0,
  };
}
