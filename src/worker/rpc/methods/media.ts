// media.add (API-009, FR-052, FR-053, FR-136) and media.get (blob-URL fallback, FR-061).
import { RecallError } from '../../../shared/errors';
import { addMedia, getMedia } from '../../services/media';
import type { MethodTable } from '../types';

function record(params: unknown, method: string): Record<string, unknown> {
  if (typeof params !== 'object' || params === null) {
    throw new RecallError('VALIDATION', `${method} expects an object parameter`);
  }
  return params as Record<string, unknown>;
}

function nameParam(params: Record<string, unknown>, method: string): string {
  const { name } = params;
  if (typeof name !== 'string') throw new RecallError('VALIDATION', `${method}: name must be a string`);
  return name;
}

/** Accepts the binary forms structured clone delivers: ArrayBuffer, typed arrays/DataView, Blob. */
async function bytesParam(value: unknown): Promise<Uint8Array> {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
  throw new RecallError('VALIDATION', 'media.add: bytes must be an ArrayBuffer, a typed array or a Blob');
}

export const methods: MethodTable = {
  'media.add': async (params, ctx) => {
    const p = record(params, 'media.add');
    const name = nameParam(p, 'media.add');
    const bytes = await bytesParam(p.bytes);
    return addMedia(ctx.services, name, bytes);
  },
  'media.get': (params, ctx) => {
    const name = nameParam(record(params, 'media.get'), 'media.get');
    return getMedia(ctx.services, name);
  },
};
