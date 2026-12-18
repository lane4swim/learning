// Template renderer (FR-056…FR-059): fills a parsed template from the note's fields and the
// card's special fields. Field values are inserted as stored; sanitising is the card view's job
// (BR-054, IU-031). Media names stay relative (IU-031 rewrites them).
import { stripHtml } from '../model/derive';
import { activeClozeTexts, renderCloze } from './cloze';
import { applyFilter } from './filters';
import { parseTemplate, type TemplateNode } from './parse';
import { compareAnswer, expectedAnswer } from './typeAnswer';
import type { CardContext, RenderResult, Side, TemplateError } from './types';

const SOUND = /\[sound:([^\]]+)\]/g;

/** A field counts as empty when nothing but whitespace remains after stripping HTML (BR-050). */
export function isEmptyField(value: string): boolean {
  return stripHtml(value).replace(/[\s\u200b]/g, '') === '';
}

interface Scope {
  side: Side;
  values: ReadonlyMap<string, string>;
  /** Card number for cloze filters: ord + 1. */
  n: number;
  /** Rendered front for {{FrontSide}} on the back. */
  frontSide: string;
  typed: string | undefined;
}

interface Output {
  html: string;
  audio: string[];
  type?: { expected?: string; comparison?: string };
}

function soundsIn(html: string): string[] {
  return [...html.matchAll(SOUND)].map((m) => m[1] ?? '');
}

const unknown = (name: string) => `{unknown field ${name}}`;

function renderNodes(nodes: readonly TemplateNode[], scope: Scope, out: Output): void {
  for (const node of nodes) {
    if (node.kind === 'text') {
      out.html += node.text;
      out.audio.push(...soundsIn(node.text));
      continue;
    }
    if (node.kind === 'section') {
      const value = scope.values.get(node.name);
      if (value === undefined) {
        out.html += unknown(node.name);
        continue;
      }
      if (isEmptyField(value) === node.inverted) renderNodes(node.children, scope, out);
      continue;
    }
    if (node.name === 'FrontSide' && !scope.values.has('FrontSide') && node.filters.length === 0) {
      out.html += scope.side === 'back' ? scope.frontSide : '';
      continue;
    }
    const value = scope.values.get(node.name);
    if (value === undefined) {
      out.html += unknown(node.name);
      continue;
    }
    if (node.filters[0] === 'type') {
      const cloze = node.filters[1] === 'cloze';
      if (scope.side === 'front') {
        out.html += `[[type:${cloze ? 'cloze:' : ''}${node.name}]]`;
        out.type = {};
      } else {
        const expected = expectedAnswer(cloze ? activeClozeTexts(value, scope.n).join(', ') : value);
        const comparison = compareAnswer(expected, scope.typed ?? '');
        out.html += comparison;
        out.type = { expected, comparison };
      }
      continue;
    }
    let text = value;
    for (const filter of [...node.filters].reverse()) {
      if (filter === 'cloze') text = renderCloze(text, scope.n, scope.side);
      else if (filter === 'cloze-only') text = activeClozeTexts(text, scope.n).join(', ');
      else text = applyFilter(filter, text, node.name);
    }
    out.html += text;
    out.audio.push(...soundsIn(text));
  }
}

/** Field values by name: special fields first, so a note field of the same name wins. */
function values(ctx: CardContext, templateName: string): Map<string, string> {
  const map = new Map<string, string>([
    ['Tags', ctx.tags.join(' ')],
    ['Type', ctx.notetype.name],
    ['Deck', ctx.deckName],
    ['Subdeck', ctx.deckName.split('::').at(-1) ?? ''],
    ['Card', templateName],
    ['CardFlag', ctx.flags > 0 ? `flag${String(ctx.flags)}` : ''],
  ]);
  ctx.notetype.flds.forEach((field, i) => map.set(field.name, ctx.fields[i] ?? ''));
  return map;
}

type SideResult = { ok: true; out: Output } | { ok: false; error: TemplateError };

function renderSide(template: string, scope: Scope): SideResult {
  const parsed = parseTemplate(template);
  if (!parsed.ok) return parsed;
  const out: Output = { html: '', audio: [] };
  renderNodes(parsed.nodes, scope, out);
  return { ok: true, out };
}

const TYPE_SLOT = /\[\[type:[^\]]*\]\]/g;

/** The template of a card: cloze note types have one template for every card number. */
export function templateFor(ctx: CardContext) {
  return ctx.notetype.type === 1 ? ctx.notetype.tmpls[0] : ctx.notetype.tmpls[ctx.ord];
}

/** Renders one side of a card (API-015 without cardId); `typed` is the typed answer (back). */
export function renderCard(ctx: CardContext, side: Side, typed?: string): RenderResult {
  const tmpl = templateFor(ctx);
  if (!tmpl) {
    return {
      ok: false,
      error: { message: `The note type has no template ${String(ctx.ord + 1)}`, position: 0, side, template: '' },
    };
  }
  const scope: Scope = { side: 'front', values: values(ctx, tmpl.name), n: ctx.ord + 1, frontSide: '', typed };
  const front = renderSide(tmpl.qfmt, scope);
  if (!front.ok) return { ok: false, error: { ...front.error, side: 'front', template: tmpl.name } };
  let out = front.out;
  if (side === 'back') {
    const back = renderSide(tmpl.afmt, { ...scope, side: 'back', frontSide: front.out.html.replace(TYPE_SLOT, '') });
    if (!back.ok) return { ok: false, error: { ...back.error, side: 'back', template: tmpl.name } };
    out = back.out;
  }
  return {
    ok: true,
    card: {
      side,
      html: out.html,
      css: ctx.notetype.css,
      bodyClasses: ['card', `card${String(ctx.ord + 1)}`],
      audio: out.audio,
      ...(out.type ? { typeAnswer: out.type } : {}),
    },
  };
}
