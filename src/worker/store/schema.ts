// Collection database schema (§8.4.1). IndexedDB version = app schema version (§8.9).
import { buildSchema, type Migration } from './migrations/runner';
import { v1 } from './migrations/v1';

/** Every schema version in order; forward-only. */
export const MIGRATIONS: readonly Migration[] = [v1];

export const SCHEMA_VERSION = MIGRATIONS.length;

export const schema = buildSchema(MIGRATIONS);
