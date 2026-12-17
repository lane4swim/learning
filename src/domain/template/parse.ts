// Template parser (FR-056): text, {{[filter:…]Field}} and {{#Field}}/{{^Field}} … {{/Field}}
// sections. A `{{` without a closing `}}` is text. Errors are returned, never thrown (TC-142).
import type { TemplateError } from './types';

export type TemplateNode =
  | { kind: 'text'; text: string }
  | { kind: 'field'; name: string; filters: string[]; position: number }
  | { kind: 'section'; name: string; inverted: boolean; children: TemplateNode[]; position: number };

export type ParseResult = { ok: true; nodes: TemplateNode[] } | { ok: false; error: TemplateError };

interface Open {
  name: string;
  inverted: boolean;
  children: TemplateNode[];
  position: number;
}

export function parseTemplate(template: string): ParseResult {
  const root: TemplateNode[] = [];
  const stack: Open[] = [];
  const current = () => stack.at(-1)?.children ?? root;
  const text = (t: string) => {
    if (t === '') return;
    const nodes = current();
    const last = nodes.at(-1);
    if (last?.kind === 'text') last.text += t;
    else nodes.push({ kind: 'text', text: t });
  };

  let i = 0;
  while (i < template.length) {
    const start = template.indexOf('{{', i);
    if (start < 0) break;
    const end = template.indexOf('}}', start + 2);
    if (end < 0) break;
    text(template.slice(i, start));
    i = end + 2;
    const tag = template.slice(start + 2, end).trim();
    const sigil = tag[0];
    if (sigil === '#' || sigil === '^') {
      stack.push({ name: tag.slice(1).trim(), inverted: sigil === '^', children: [], position: start });
    } else if (sigil === '/') {
      const name = tag.slice(1).trim();
      const open = stack.pop();
      if (!open) return { ok: false, error: { message: `{{/${name}}} closes no section`, position: start } };
      if (open.name !== name) {
        const opener = `${open.inverted ? '^' : '#'}${open.name}`;
        return { ok: false, error: { message: `{{/${name}}} does not close {{${opener}}}`, position: start } };
      }
      current().push({
        kind: 'section',
        name: open.name,
        inverted: open.inverted,
        children: open.children,
        position: open.position,
      });
    } else {
      const parts = tag.split(':').map((p) => p.trim());
      const name = parts.pop() ?? '';
      current().push({ kind: 'field', name, filters: parts, position: start });
    }
  }
  text(template.slice(i));
  const open = stack.at(-1);
  if (open) {
    return {
      ok: false,
      error: { message: `Unclosed section {{${open.inverted ? '^' : '#'}${open.name}}}`, position: open.position },
    };
  }
  return { ok: true, nodes: root };
}

/** The field names used with a given filter anywhere in the nodes. */
export function fieldsWithFilter(nodes: readonly TemplateNode[], filter: string): Set<string> {
  const found = new Set<string>();
  const walk = (list: readonly TemplateNode[]) => {
    for (const node of list) {
      if (node.kind === 'field' && node.filters.includes(filter)) found.add(node.name);
      if (node.kind === 'section') walk(node.children);
    }
  };
  walk(nodes);
  return found;
}
