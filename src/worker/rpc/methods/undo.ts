// Undo (API-014, FR-077): `undo` reverts the newest command and returns `{label, restoredCard?}`,
// or null when there is nothing to undo; `undo.peek` returns `{label}` of that command or null,
// so the UI can name the action before undoing it.
import { peekUndo, undoLast } from '../../services/undo';
import type { MethodTable } from '../types';

export const methods: MethodTable = {
  undo: (_params, ctx) => undoLast(ctx.services),
  'undo.peek': (_params, ctx) => peekUndo(ctx.services),
};
