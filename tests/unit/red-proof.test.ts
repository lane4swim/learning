// TC-102 red proof: this test fails on purpose and is removed in the next commit.
import { expect, it } from 'vitest';

it('TC-102 red proof: deliberately failing test', () => {
  expect(1 + 1).toBe(3);
});
