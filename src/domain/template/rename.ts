// Field references in templates follow the Fields dialog (FR-037), as Anki's
// rename_and_remove_fields does: a renamed field is renamed in every tag that names it
// ({{F}}, {{#F}}, {{^F}}, {{/F}}, {{filter:…:F}}); a removed field's tags are dropped, and a
// section of a removed field keeps its content. The same tag syntax as parse.ts: the name is the
// last `:`-separated part, trimmed.

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches every tag naming `name`: groups are the sigil and the filter prefix. */
function tagsNaming(name: string): RegExp {
  return new RegExp(`\\{\\{\\s*([#^/]?)\\s*((?:[^{}:]*:)*)\\s*${escape(name)}\\s*\\}\\}`, 'g');
}

export function renameFieldRefs(template: string, from: string, to: string): string {
  return template.replace(tagsNaming(from), (_match, sigil: string, filters: string) => {
    const prefix = filters
      .split(':')
      .slice(0, -1)
      .map((filter) => `${filter.trim()}:`)
      .join('');
    return `{{${sigil}${prefix}${to}}}`;
  });
}

export function removeFieldRefs(template: string, name: string): string {
  return template.replace(tagsNaming(name), '');
}
