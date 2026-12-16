// String coverage check (FR-121, NFR-L10N-001): every area file exists in every locale with the
// same keys, and every message is non-empty with balanced ICU braces. Part of `npm run check`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @param {string} message @returns {boolean} */
function balanced(message) {
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < message.length; i++) {
    const ch = message[i];
    if (ch === "'") {
      if (message[i + 1] === "'") i++;
      else if (quoted || '{}#'.includes(message[i + 1] ?? '')) quoted = !quoted;
      continue;
    }
    if (quoted) continue;
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (depth < 0) return false;
  }
  return depth === 0 && !quoted;
}

/**
 * @param {string} root folder with <locale>/<area>.json files
 * @returns {string[]} problems; empty when the catalog is complete
 */
export function checkMessages(root) {
  const problems = [];
  const locales = readdirSync(root)
    .filter((d) => statSync(join(root, d)).isDirectory())
    .sort();
  /** @type {Map<string, Map<string, Record<string, unknown>>>} area → locale → messages */
  const areas = new Map();
  for (const locale of locales) {
    for (const file of readdirSync(join(root, locale)).filter((f) => f.endsWith('.json'))) {
      const area = file.slice(0, -'.json'.length);
      const messages = /** @type {Record<string, unknown>} */ (
        JSON.parse(readFileSync(join(root, locale, file), 'utf8'))
      );
      if (!areas.has(area)) areas.set(area, new Map());
      areas.get(area)?.set(locale, messages);
    }
  }
  for (const [area, byLocale] of [...areas].sort(([a], [b]) => a.localeCompare(b))) {
    const allKeys = new Set([...byLocale.values()].flatMap((m) => Object.keys(m)));
    for (const locale of locales) {
      const messages = byLocale.get(locale);
      if (!messages) {
        problems.push(`${locale}/${area}.json is missing`);
        continue;
      }
      for (const key of [...allKeys].sort()) {
        if (!(key in messages)) problems.push(`${locale}/${area}.json: missing key ${area}.${key}`);
      }
      for (const [key, message] of Object.entries(messages)) {
        if (typeof message !== 'string' || message.trim() === '') {
          problems.push(`${locale}/${area}.json: ${key} is empty or not a string`);
        } else if (!balanced(message)) {
          problems.push(`${locale}/${area}.json: ${key} has unbalanced braces`);
        }
      }
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ?? 'src/ui/i18n';
  const problems = existsSync(root) ? checkMessages(root) : [`${root} does not exist`];
  if (problems.length > 0) {
    console.error(`i18n check failed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`i18n check passed for ${root}.`);
}
