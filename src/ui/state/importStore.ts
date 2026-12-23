// Import state (SCR-010, SCR-011, ADR-010): the chosen file, its inspection, the CSV/TSV mapping,
// the running import with progress and cancel, and the report. Files go to the worker as Blobs;
// the page never parses them. Values are replaced, never mutated.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { BACKUP_EXTENSIONS } from '../../domain/backup/format';
import type { ColumnMapping } from '../../domain/csv/mapping';
import { toRecallError, type RecallError } from '../../shared/errors';
import type { Progress } from '../../shared/rpc';
import type { NotetypeSummary } from '../../worker/rpc/methods/notetypes';
import type { DeckNode } from '../../worker/services/decks';
import type { InspectResult as BackupInspect, RestoreReport } from '../../worker/services/io/backup/restore';
import type { TextImportReport, TextInspectResult } from '../../worker/services/io/text/import';
import type { DuplicatePolicy } from '../../worker/services/io/text/options';
import type { RpcClient } from './rpcClient';

export type { BackupInspect, NotetypeSummary, RestoreReport, TextImportReport, TextInspectResult, DuplicatePolicy };

/** FR-024: the extensions the picker offers (outside iOS) and dropped files must have (D-74). */
export const IMPORT_EXTENSIONS = [...BACKUP_EXTENSIONS, '.csv', '.tsv', '.txt'] as const;

export type ColumnRole = 'ignore' | `field:${number}` | 'tags' | 'guid' | 'notetype' | 'deck';

export interface TextChoices {
  /** null: the note type column, `#notetype:` or the current note type decide (D-42). */
  notetypeId: number | null;
  /** null: the deck column, `#deck:` or the current deck decide (D-42). */
  deckId: number | null;
  roles: ColumnRole[];
  duplicates: DuplicatePolicy;
  html: boolean;
  /** Extra tags as typed, separated by spaces. */
  tags: string;
}

export interface DeckChoice {
  id: number;
  name: string;
}

export type ImportPhase =
  | { name: 'pick' }
  | { name: 'inspecting'; file: File }
  | { name: 'backup'; file: File; info: BackupInspect }
  | { name: 'text'; file: File; info: TextInspectResult }
  | { name: 'running'; kind: 'backup' | 'text'; progress: Progress | null }
  | { name: 'textReport'; report: TextImportReport }
  | { name: 'backupReport'; report: RestoreReport };

/** What went wrong last; shown as an alert. */
export type ImportProblem = { kind: 'unsupported' } | { kind: 'error'; error: RecallError };

export interface ImportStore {
  readonly phase: ReadonlySignal<ImportPhase>;
  readonly problem: ReadonlySignal<ImportProblem | null>;
  /** True after a cancelled import (shown as a status message). */
  readonly cancelled: ReadonlySignal<boolean>;
  readonly choices: ReadonlySignal<TextChoices>;
  readonly notetypes: ReadonlySignal<readonly NotetypeSummary[]>;
  readonly decks: ReadonlySignal<readonly DeckChoice[]>;
  /** Field names of the chosen note type, or null when the file decides. */
  readonly fieldNames: ReadonlySignal<readonly string[] | null>;
  readonly mapping: ReadonlySignal<ColumnMapping | null>;
  /** A text import can start: at least one column is mapped to a field. */
  readonly canImport: ReadonlySignal<boolean>;
  choose(file: File, via: 'picker' | 'drop'): Promise<void>;
  setNotetype(id: number | null): void;
  setDeck(id: number | null): void;
  setRole(column: number, role: ColumnRole): void;
  setDuplicates(policy: DuplicatePolicy): void;
  setHtml(html: boolean): void;
  setTags(tags: string): void;
  /** Runs the text import or the restore of the inspected file. */
  start(): Promise<void>;
  cancel(): void;
  reset(): void;
}

export function hasImportExtension(name: string): boolean {
  const lower = name.toLowerCase();
  return IMPORT_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

export function fieldIndex(role: ColumnRole): number | null {
  return role.startsWith('field:') ? Number(role.slice(6)) : null;
}

/** The roles of the inspected mapping (WF-07: `#… column` headers preselect, the rest are fields). */
export function rolesOf(mapping: ColumnMapping, fieldCount: number | null): ColumnRole[] {
  const roles: ColumnRole[] = Array.from({ length: mapping.columns }, () => 'ignore');
  mapping.fields.forEach((column, index) => {
    if (column !== null && (fieldCount === null || index < fieldCount))
      roles[column] = `field:${String(index)}` as ColumnRole;
  });
  for (const key of ['tags', 'guid', 'notetype', 'deck'] as const) {
    const column = mapping[key];
    if (column !== null) roles[column] = key;
  }
  return roles;
}

/** The ColumnMapping of import.run for the chosen roles; field positions without a column are null. */
export function mappingOf(roles: readonly ColumnRole[], fieldCount: number | null): ColumnMapping {
  const indexes = roles.map(fieldIndex).filter((index): index is number => index !== null);
  const length = fieldCount ?? (indexes.length === 0 ? 0 : Math.max(...indexes) + 1);
  const fields: Array<number | null> = Array.from({ length }, () => null);
  const special = { tags: null, guid: null, notetype: null, deck: null } as Record<
    'tags' | 'guid' | 'notetype' | 'deck',
    number | null
  >;
  roles.forEach((role, column) => {
    const index = fieldIndex(role);
    if (index !== null && index < length) fields[index] = column;
    else if (role !== 'ignore' && index === null) special[role as keyof typeof special] = column;
  });
  return { columns: roles.length, fields, ...special };
}

function flatten(nodes: readonly DeckNode[]): DeckChoice[] {
  return nodes.flatMap((node) => [
    ...(node.dyn === 1 ? [] : [{ id: node.id, name: node.name }]),
    ...flatten(node.children),
  ]);
}

const EMPTY_CHOICES: TextChoices = {
  notetypeId: null,
  deckId: null,
  roles: [],
  duplicates: 'skip',
  html: true,
  tags: '',
};

export function createImportStore(rpc: RpcClient): ImportStore {
  const phase = signal<ImportPhase>({ name: 'pick' });
  const problem = signal<ImportProblem | null>(null);
  const cancelled = signal(false);
  const choices = signal<TextChoices>(EMPTY_CHOICES);
  const notetypes = signal<readonly NotetypeSummary[]>([]);
  const decks = signal<readonly DeckChoice[]>([]);
  /** The inspected phase to return to after a cancelled or failed run. */
  let inspected: Extract<ImportPhase, { name: 'backup' | 'text' }> | null = null;
  let controller: AbortController | null = null;

  const fieldNames = computed(() => {
    const id = choices.value.notetypeId;
    return id === null ? null : (notetypes.value.find((nt) => nt.id === id)?.fields ?? null);
  });
  const mapping = computed(() =>
    phase.value.name === 'text' ? mappingOf(choices.value.roles, fieldNames.value?.length ?? null) : null,
  );

  const update = (change: Partial<TextChoices>): void => {
    choices.value = { ...choices.value, ...change };
  };

  async function inspectText(file: File, info: TextInspectResult): Promise<void> {
    const [types, tree] = await Promise.all([
      rpc.call<NotetypeSummary[]>('notetypes.list'),
      rpc.call<DeckNode[]>('decks.tree'),
    ]);
    notetypes.value = types;
    decks.value = flatten(tree);
    const notetypeId =
      info.notetypeId !== undefined && types.some((nt) => nt.id === info.notetypeId) ? info.notetypeId : null;
    const fieldCount = notetypeId === null ? null : (types.find((nt) => nt.id === notetypeId)?.fields.length ?? null);
    choices.value = {
      ...EMPTY_CHOICES,
      notetypeId,
      deckId: info.deckId ?? null,
      roles: rolesOf(info.mapping, fieldCount),
      html: info.html,
    };
    inspected = { name: 'text', file, info };
    phase.value = inspected;
  }

  async function run(kind: 'backup' | 'text', params: Record<string, unknown>): Promise<void> {
    if (controller) return;
    const own = new AbortController();
    controller = own;
    problem.value = null;
    cancelled.value = false;
    phase.value = { name: 'running', kind, progress: null };
    try {
      const report = await rpc.call<TextImportReport | RestoreReport>('import.run', params, {
        signal: own.signal,
        onProgress: (progress) => {
          if (controller === own) phase.value = { name: 'running', kind, progress };
        },
      });
      inspected = null;
      phase.value = report.kind === 'text' ? { name: 'textReport', report } : { name: 'backupReport', report: report };
    } catch (error) {
      const coded = toRecallError(error);
      if (inspected) phase.value = inspected;
      if (coded.code === 'CANCELLED') cancelled.value = true;
      else problem.value = { kind: 'error', error: coded };
    } finally {
      controller = null;
    }
  }

  return {
    phase: computed(() => phase.value),
    problem: computed(() => problem.value),
    cancelled: computed(() => cancelled.value),
    choices: computed(() => choices.value),
    notetypes: computed(() => notetypes.value),
    decks: computed(() => decks.value),
    fieldNames,
    mapping,
    canImport: computed(() => (mapping.value?.fields ?? []).some((column) => column !== null)),

    async choose(file, via) {
      cancelled.value = false;
      if (via === 'drop' && !hasImportExtension(file.name)) {
        problem.value = { kind: 'unsupported' };
        return;
      }
      problem.value = null;
      inspected = null;
      phase.value = { name: 'inspecting', file };
      try {
        const info = await rpc.call<BackupInspect | TextInspectResult>('import.inspect', { file });
        if (info.kind === 'text') {
          await inspectText(file, info);
        } else {
          inspected = { name: 'backup', file, info };
          phase.value = inspected;
        }
      } catch (error) {
        phase.value = { name: 'pick' };
        problem.value = { kind: 'error', error: toRecallError(error) };
      }
    },

    setNotetype(id) {
      const count = id === null ? null : (notetypes.value.find((nt) => nt.id === id)?.fields.length ?? null);
      const roles = choices.value.roles.map((role): ColumnRole => {
        const index = fieldIndex(role);
        return index !== null && count !== null && index >= count ? 'ignore' : role;
      });
      update({ notetypeId: id, roles });
    },
    setDeck(id) {
      update({ deckId: id });
    },
    setRole(column, role) {
      const roles = choices.value.roles.map((current, i): ColumnRole => {
        if (i === column) return role;
        return role !== 'ignore' && current === role ? 'ignore' : current;
      });
      update({ roles });
    },
    setDuplicates(policy) {
      update({ duplicates: policy });
    },
    setHtml(html) {
      update({ html });
    },
    setTags(tags) {
      update({ tags });
    },

    async start() {
      const current = phase.value;
      if (current.name === 'backup') {
        await run('backup', { kind: 'backup', file: current.file });
        return;
      }
      if (current.name !== 'text' || !mapping.value) return;
      const chosen = choices.value;
      await run('text', {
        kind: 'text',
        file: current.file,
        options: {
          duplicates: chosen.duplicates,
          ...(chosen.notetypeId === null ? {} : { notetypeId: chosen.notetypeId }),
          ...(chosen.deckId === null ? {} : { deckId: chosen.deckId }),
          html: chosen.html,
          tags: chosen.tags.split(/\s+/u).filter((tag) => tag !== ''),
          mapping: mapping.value,
        },
      });
    },
    cancel() {
      controller?.abort();
    },
    reset() {
      controller?.abort();
      inspected = null;
      problem.value = null;
      cancelled.value = false;
      phase.value = { name: 'pick' };
    },
  };
}

/** For tests and views: the problem as an i18n key (§9.5 codes map to app.error.<CODE>). */
export function problemKey(problem: ImportProblem): string {
  return problem.kind === 'unsupported' ? 'import.unsupported' : `app.error.${problem.error.code}`;
}
