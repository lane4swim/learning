// The SCR-008 form model: field definitions by section, preset ↔ text values, and the inline
// errors of BR-040 (validatePreset) plus parse errors (steps syntax, numbers).
import type { Preset } from '../../../domain/model/types';
import { MIX, NEW_GATHER, NEW_SORT, REVIEW_ORDER, orderOptions } from '../../../domain/scheduler/order';
import { formatSteps, parseSteps, validatePreset, type OptionIssue } from '../../../domain/scheduler/validateOptions';

export type SectionId = 'limits' | 'new' | 'lapses' | 'order' | 'fsrs' | 'burying' | 'audio' | 'timer' | 'advanced';

export const SECTIONS: readonly SectionId[] = [
  'limits',
  'new',
  'lapses',
  'order',
  'fsrs',
  'burying',
  'audio',
  'timer',
  'advanced',
];

type Kind = 'int' | 'number' | 'steps' | 'select' | 'bool' | 'ease' | 'params';

export interface FieldDef {
  /** The validation path (OptionIssue.field), also the i18n key `options.field.<key>`. */
  key: string;
  section: SectionId;
  kind: Kind;
  /** select: value → i18n key suffix of `options.choice.`. */
  choices?: ReadonlyArray<readonly [number, string]>;
  step?: string;
}

export const FIELDS: readonly FieldDef[] = [
  { key: 'new.perDay', section: 'limits', kind: 'int' },
  { key: 'rev.perDay', section: 'limits', kind: 'int' },
  { key: 'new.delays', section: 'new', kind: 'steps' },
  { key: 'new.ints.0', section: 'new', kind: 'int' },
  { key: 'new.ints.1', section: 'new', kind: 'int' },
  {
    key: 'new.order',
    section: 'new',
    kind: 'select',
    choices: [
      [1, 'insertSequential'],
      [0, 'insertRandom'],
    ],
  },
  { key: 'lapse.delays', section: 'lapses', kind: 'steps' },
  { key: 'lapse.minInt', section: 'lapses', kind: 'int' },
  { key: 'lapse.leechFails', section: 'lapses', kind: 'int' },
  {
    key: 'lapse.leechAction',
    section: 'lapses',
    kind: 'select',
    choices: [
      [1, 'leechTag'],
      [0, 'leechSuspend'],
    ],
  },
  {
    key: 'newGatherPriority',
    section: 'order',
    kind: 'select',
    choices: [
      [NEW_GATHER.DECK, 'gatherDeck'],
      [NEW_GATHER.ASCENDING_POSITION, 'gatherPosition'],
      [NEW_GATHER.RANDOM_NOTES, 'gatherRandomNotes'],
      [NEW_GATHER.RANDOM_CARDS, 'gatherRandomCards'],
    ],
  },
  {
    key: 'newSortOrder',
    section: 'order',
    kind: 'select',
    choices: [
      [NEW_SORT.GATHERED, 'sortGathered'],
      [NEW_SORT.TEMPLATE, 'sortTemplate'],
      [NEW_SORT.RANDOM, 'sortRandom'],
    ],
  },
  {
    key: 'newMix',
    section: 'order',
    kind: 'select',
    choices: [
      [MIX.MIX, 'mix'],
      [MIX.AFTER_REVIEWS, 'after'],
      [MIX.BEFORE_REVIEWS, 'before'],
    ],
  },
  {
    key: 'interdayLearningMix',
    section: 'order',
    kind: 'select',
    choices: [
      [MIX.MIX, 'mix'],
      [MIX.AFTER_REVIEWS, 'after'],
      [MIX.BEFORE_REVIEWS, 'before'],
    ],
  },
  {
    key: 'reviewOrder',
    section: 'order',
    kind: 'select',
    choices: [
      [REVIEW_ORDER.DUE_THEN_RANDOM, 'dueRandom'],
      [REVIEW_ORDER.DUE_THEN_DECK, 'dueDeck'],
      [REVIEW_ORDER.INTERVALS_ASCENDING, 'intervalsAscending'],
      [REVIEW_ORDER.INTERVALS_DESCENDING, 'intervalsDescending'],
      [REVIEW_ORDER.RETRIEVABILITY_ASCENDING, 'overdueness'],
    ],
  },
  { key: 'desiredRetention', section: 'fsrs', kind: 'number', step: '0.01' },
  { key: 'fsrsParams', section: 'fsrs', kind: 'params' },
  { key: 'new.bury', section: 'burying', kind: 'bool' },
  { key: 'rev.bury', section: 'burying', kind: 'bool' },
  { key: 'buryInterdayLearning', section: 'burying', kind: 'bool' },
  { key: 'autoplay', section: 'audio', kind: 'bool' },
  { key: 'replayq', section: 'audio', kind: 'bool' },
  { key: 'timer', section: 'timer', kind: 'bool' },
  { key: 'maxTaken', section: 'timer', kind: 'int' },
  { key: 'rev.maxIvl', section: 'advanced', kind: 'int' },
  { key: 'new.initialFactor', section: 'advanced', kind: 'ease', step: '0.01' },
  { key: 'rev.ease4', section: 'advanced', kind: 'number', step: '0.01' },
  { key: 'rev.ivlFct', section: 'advanced', kind: 'number', step: '0.01' },
  { key: 'rev.hardFactor', section: 'advanced', kind: 'number', step: '0.01' },
  { key: 'lapse.mult', section: 'advanced', kind: 'number', step: '0.01' },
];

export type FormValues = Readonly<Record<string, string | boolean>>;

const FSRS_KEYS = ['fsrsParams6', 'fsrsParams5', 'fsrsWeights'] as const;

/** The FSRS parameters the scheduler uses: the first non-empty key (D-37). */
function currentParams(preset: Preset): number[] {
  for (const key of FSRS_KEYS) {
    const params = preset[key];
    if (params && params.length > 0) return params;
  }
  return [];
}

type Path = readonly [string, ...string[]];
const path = (key: string): Path => key.split('.') as unknown as Path;

function read(preset: Preset, key: string): unknown {
  let value: unknown = preset;
  for (const part of path(key)) value = (value as Record<string, unknown> | undefined)?.[part];
  return value;
}

const shallowCopy = (value: unknown): Record<string, unknown> =>
  (Array.isArray(value) ? [...(value as unknown[])] : { ...(value as object) }) as Record<string, unknown>;

function write(preset: Preset, key: string, value: unknown): Preset {
  const parts = path(key);
  const root = shallowCopy(preset);
  let cursor = root;
  for (const part of parts.slice(0, -1)) {
    cursor[part] = shallowCopy(cursor[part]);
    cursor = cursor[part] as Record<string, unknown>;
  }
  cursor[parts[parts.length - 1] ?? ''] = value;
  return root as unknown as Preset;
}

const round = (value: number): string => String(Math.round(value * 1e6) / 1e6);

export function toForm(preset: Preset): FormValues {
  const order = orderOptions(preset);
  const orderValues: Record<string, number> = {
    newGatherPriority: order.newGather,
    newSortOrder: order.newSort,
    newMix: order.newMix,
    interdayLearningMix: order.interdayMix,
    reviewOrder: order.reviewOrder,
  };
  const values: Record<string, string | boolean> = { name: preset.name };
  for (const field of FIELDS) {
    const raw = read(preset, field.key);
    switch (field.kind) {
      case 'steps':
        values[field.key] = formatSteps(raw as number[]);
        break;
      case 'bool':
        values[field.key] = field.key === 'timer' ? raw === 1 : raw === true;
        break;
      case 'select':
        values[field.key] = String(orderValues[field.key] ?? raw);
        break;
      case 'ease':
        values[field.key] = (Number(raw) / 1000).toFixed(2);
        break;
      case 'params':
        values[field.key] = currentParams(preset).join(', ');
        break;
      default:
        values[field.key] = round(Number(raw));
    }
  }
  return values;
}

const toNumber = (text: string): number => (text.trim() === '' ? Number.NaN : Number(text));

export interface FormResult {
  preset: Preset;
  errors: OptionIssue[];
  warnings: OptionIssue[];
}

/** Maps a validation path to the form field that shows it. */
export function fieldOf(issue: OptionIssue): string {
  return (FSRS_KEYS as readonly string[]).includes(issue.field) ? 'fsrsParams' : issue.field;
}

/** The preset the form describes, with parse errors and BR-040 errors and warnings by form field. */
export function fromForm(base: Preset, values: FormValues): FormResult {
  let preset: Preset = { ...base, name: String(values.name ?? base.name) };
  const parseErrors: OptionIssue[] = [];
  const initial = toForm(base);
  for (const field of FIELDS) {
    const value = values[field.key];
    if (value === undefined) continue;
    switch (field.kind) {
      case 'bool':
        preset = write(preset, field.key, field.key === 'timer' ? (value === true ? 1 : 0) : value === true);
        break;
      case 'steps': {
        const parsed = parseSteps(String(value));
        if (parsed.ok) preset = write(preset, field.key, parsed.minutes);
        else parseErrors.push({ field: field.key, message: parsed.reason });
        break;
      }
      case 'params': {
        if (value === initial[field.key]) break;
        const text = String(value).trim();
        const params = text === '' ? [] : text.split(/[\s,]+/u).map(Number);
        if (params.some((p) => Number.isNaN(p))) {
          parseErrors.push({ field: field.key, message: 'number' });
          break;
        }
        const five = params.length === 19;
        preset = { ...preset, fsrsParams6: five ? [] : params, fsrsParams5: five ? params : [], fsrsWeights: [] };
        break;
      }
      case 'ease':
        preset = write(preset, field.key, Math.round(toNumber(String(value)) * 1000));
        break;
      default: {
        const number = toNumber(String(value));
        if (Number.isNaN(number)) parseErrors.push({ field: field.key, message: 'number' });
        else preset = write(preset, field.key, number);
      }
    }
  }
  const checked = validatePreset(preset);
  const failed = new Set(parseErrors.map((e) => e.field));
  const errors = [...parseErrors, ...checked.errors.filter((e) => !failed.has(fieldOf(e)))].map((e) => ({
    ...e,
    field: fieldOf(e),
  }));
  const warnings = checked.warnings.map((w) => ({ ...w, field: fieldOf(w) }));
  return { preset, errors, warnings };
}
