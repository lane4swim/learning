// TC-103: the lint rules of ADR-010 and NFR-MAINT-002 are active.
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: process.cwd(), ignore: false });

async function ruleIds(file: string): Promise<string[]> {
  const [result] = await eslint.lintFiles([file]);
  return (result?.messages ?? []).map((m) => m.ruleId ?? `fatal: ${m.message}`);
}

describe('TC-103 lint rules', () => {
  it('reports useState and useReducer imported from preact/hooks', async () => {
    const ids = await ruleIds('tests/fixtures/lint/use-state.tsx');
    expect(ids.filter((id) => id === 'no-restricted-imports')).toHaveLength(2);
  });

  it('reports useState imported from preact/compat', async () => {
    const ids = await ruleIds('tests/fixtures/lint/use-state-compat.tsx');
    expect(ids).toContain('no-restricted-imports');
  });

  it('reports `any` in src/domain/', async () => {
    const ids = await ruleIds('tests/fixtures/lint/src/domain/uses-any.ts');
    expect(ids.filter((id) => id === '@typescript-eslint/no-explicit-any')).toHaveLength(2);
  });
});
