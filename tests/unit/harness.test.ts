// TC-101 (node part): the unit-test harness runs domain-level tests under Node.
import { describe, expect, it } from 'vitest';

describe('TC-101 harness (node project)', () => {
  it('runs in a Node environment without DOM globals', () => {
    expect(typeof process.versions.node).toBe('string');
    expect(typeof (globalThis as { document?: unknown }).document).toBe('undefined');
  });

  it('runs on Node 24 (D-30)', () => {
    const major = Number(process.versions.node.split('.')[0]);
    expect(major).toBe(24);
  });
});
