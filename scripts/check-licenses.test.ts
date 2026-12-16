// TC-105: the licence check fails for licences outside the AGPL-compatible allowlist.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkLockfile } from './check-licenses.mjs';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

describe('TC-105 licence check', () => {
  it('names every package whose licence is not allowed', () => {
    const problems = checkLockfile(read('tests/fixtures/licenses/package-lock.json'));
    expect(problems.map((p) => p.name).sort()).toEqual(['bad-missing', 'bad-proprietary', 'bad-sspl']);
    expect(problems.find((p) => p.name === 'bad-sspl')?.license).toBe('SSPL-1.0');
  });

  it('accepts SPDX OR-expressions when one alternative is allowed', () => {
    const problems = checkLockfile(read('tests/fixtures/licenses/package-lock.json'));
    expect(problems.map((p) => p.name)).not.toContain('ok-dual');
  });

  it('passes for the real lockfile', () => {
    expect(checkLockfile(read('package-lock.json'))).toEqual([]);
  });
});
