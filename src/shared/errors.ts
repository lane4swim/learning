/** Error codes of spec §9.5, including CANCELLED (spec v0.10). */
export const ERROR_CODES = [
  'IMPORT_CORRUPT',
  'BACKUP_VERSION_UNSUPPORTED',
  'IMPORT_QUOTA',
  'STORAGE_QUOTA',
  'DB_LOCKED_ELSEWHERE',
  'DB_VERSION_NEWER',
  'NOT_FOUND',
  'CANCELLED',
  'VALIDATION',
  'TEMPLATE_ERROR',
  'INTERNAL',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** The error shape carried in an RPC response (spec §9.1). */
export interface ErrorPayload {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

/** An expected, coded failure. Anything else that is thrown becomes INTERNAL. */
export class RecallError extends Error {
  readonly code: ErrorCode;
  readonly details: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'RecallError';
    this.code = code;
    this.details = details;
  }

  toPayload(): ErrorPayload {
    return this.details === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, details: this.details };
  }
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

function domErrorName(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string') {
    return error.name;
  }
  return undefined;
}

/** Maps any thrown value to a RecallError: coded errors pass through, quota errors become STORAGE_QUOTA. */
export function toRecallError(error: unknown): RecallError {
  if (error instanceof RecallError) return error;
  const name = domErrorName(error);
  const message = error instanceof Error ? error.message : String(error);
  if (name === 'QuotaExceededError') return new RecallError('STORAGE_QUOTA', message);
  if (name === 'VersionError') return new RecallError('DB_VERSION_NEWER', message);
  return new RecallError('INTERNAL', message, name === undefined ? undefined : { name });
}
