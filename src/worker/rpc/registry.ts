import type { MethodModule, MethodTable } from './types';

/** Merges method modules; a method name defined twice is a programming error. */
export function mergeMethods(modules: Record<string, MethodModule>): MethodTable {
  const table: MethodTable = {};
  for (const [file, module] of Object.entries(modules)) {
    for (const [name, method] of Object.entries(module.methods)) {
      if (Object.hasOwn(table, name)) throw new Error(`RPC method ${name} is defined twice (${file})`);
      table[name] = method;
    }
  }
  return table;
}

/** All methods of src/worker/rpc/methods/<area>.ts, discovered at build time (no central list). */
export function discoverMethods(): MethodTable {
  return mergeMethods(import.meta.glob<MethodModule>(['./methods/*.ts', '!./methods/*.test.ts'], { eager: true }));
}
