// Formatting helpers of the import screens: numbers and dates in the UI language, and the
// messages of the worker's warning and skip codes.
import { i18n, t } from '../../i18n';
import type { RestoreReport, TextImportReport } from '../../state/importStore';

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(i18n().locale.value).format(value);
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(i18n().locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

type TextWarning = TextImportReport['warnings'][number];
type RestoreWarning = RestoreReport['warnings'][number];

export function textWarning(warning: TextWarning): string {
  switch (warning.code) {
    case 'headerUnknown':
    case 'headerValue':
      return t(`import.warning.${warning.code}`, { line: warning.line, header: warning.header });
    case 'encoding':
      return t('import.warning.encoding');
    case 'noRows':
      return t('import.warning.noRows');
  }
}

export function restoreWarning(warning: RestoreWarning): string {
  return t(`import.warning.${warning.code}`, { name: warning.name });
}

export function skippedRow(row: TextImportReport['skipped'][number]): string {
  return t('import.skippedRow', {
    line: row.line,
    reason: t(`import.skip.${row.reason}`, { expected: row.expected ?? 0, actual: row.actual ?? 0 }),
  });
}

const SEPARATOR_KEYS: Record<string, string> = { '\t': 'tab', ',': 'comma', ';': 'semicolon', '|': 'pipe' };

export function separatorName(separator: string): string {
  const key = SEPARATOR_KEYS[separator];
  return key === undefined ? separator : t(`import.separator.${key}`);
}
