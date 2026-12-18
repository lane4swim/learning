// Parameter checks of import.run / export.run for io kind 'text' (§9.5: VALIDATION with details.field).
import type { ColumnMapping } from '../../../../domain/csv/mapping';
import { mappingProblem } from '../../../../domain/csv/mapping';
import { SEPARATORS, type Separator } from '../../../../domain/csv/parse';
import type { TsvColumns } from '../../../../domain/csv/tsv';
import { RecallError } from '../../../../shared/errors';

export type DuplicatePolicy = 'skip' | 'update' | 'duplicate';

export interface TextImportOptions {
  duplicates: DuplicatePolicy;
  notetypeId?: number;
  deckId?: number;
  separator?: Separator;
  html?: boolean;
  /** Tags added to every imported or updated note. */
  tags: string[];
  mapping?: ColumnMapping;
}

const invalid = (field: string, message: string) => new RecallError('VALIDATION', message, { field });

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFile(value: unknown): value is Blob & { name?: string } {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

const isColumn = (value: unknown): value is number | null => value === null || Number.isInteger(value);

function parseMapping(value: unknown): ColumnMapping {
  const field = 'options.mapping';
  if (!isRecord(value)) throw invalid(field, 'options.mapping must be an object');
  const { columns, fields, tags, guid, notetype, deck } = value;
  if (
    typeof columns !== 'number' ||
    !Array.isArray(fields) ||
    !fields.every(isColumn) ||
    ![tags, guid, notetype, deck].every(isColumn)
  ) {
    throw invalid(field, 'options.mapping must be {columns, fields[], tags, guid, notetype, deck}');
  }
  const mapping: ColumnMapping = {
    columns,
    fields,
    tags: tags as number | null,
    guid: guid as number | null,
    notetype: notetype as number | null,
    deck: deck as number | null,
  };
  const problem = mappingProblem(mapping);
  if (problem !== null) throw invalid(field, `options.mapping: ${problem}`);
  return mapping;
}

/** The checked options of import.run (`params.options`); existence of ids is checked later. */
export function importOptions(raw: unknown): TextImportOptions {
  const value = raw ?? {};
  if (!isRecord(value)) throw invalid('options', 'options must be an object');
  const { duplicates = 'skip', notetypeId, deckId, separator, html, tags = [], mapping } = value;
  if (duplicates !== 'skip' && duplicates !== 'update' && duplicates !== 'duplicate') {
    throw invalid('options.duplicates', 'options.duplicates must be skip, update or duplicate');
  }
  if (notetypeId !== undefined && !Number.isSafeInteger(notetypeId)) {
    throw invalid('options.notetypeId', 'options.notetypeId must be an integer');
  }
  if (deckId !== undefined && !Number.isSafeInteger(deckId)) {
    throw invalid('options.deckId', 'options.deckId must be an integer');
  }
  if (separator !== undefined && !SEPARATORS.includes(separator as Separator)) {
    throw invalid('options.separator', 'options.separator must be tab, comma, semicolon or pipe');
  }
  if (html !== undefined && typeof html !== 'boolean') throw invalid('options.html', 'options.html must be a boolean');
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string' && tag !== '' && !/\s/u.test(tag))) {
    throw invalid('options.tags', 'options.tags must be an array of tags without spaces');
  }
  return {
    duplicates,
    tags: tags as string[],
    ...(notetypeId === undefined ? {} : { notetypeId: notetypeId as number }),
    ...(deckId === undefined ? {} : { deckId: deckId as number }),
    ...(separator === undefined ? {} : { separator: separator as Separator }),
    ...(html === undefined ? {} : { html }),
    ...(mapping === undefined ? {} : { mapping: parseMapping(mapping) }),
  };
}

/** The checked params of export.run for kind 'text' (FR-023, BR-064); every column is on by default. */
export function exportOptions(params: Record<string, unknown>): TsvColumns {
  const { scope, options = {} } = params;
  if (scope !== undefined && scope !== 'collection') {
    throw invalid('scope', 'Only scope "collection" is supported (FR-134 is not in release 1)');
  }
  if (!isRecord(options)) throw invalid('options', 'options must be an object');
  const columns: TsvColumns = { html: true, guid: true, notetype: true, deck: true };
  for (const key of ['html', 'guid', 'notetype', 'deck'] as const) {
    const value = options[key];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') throw invalid(`options.${key}`, `options.${key} must be a boolean`);
    columns[key] = value;
  }
  return columns;
}
