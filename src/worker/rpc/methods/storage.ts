// storage.status → {persisted, usage, quota} (FR-007).
import type { MethodTable } from '../types';

export const methods: MethodTable = {
  'storage.status': (_params, ctx) => ctx.services.storage.status(),
};
