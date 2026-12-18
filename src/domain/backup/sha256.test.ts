// Streaming SHA-256 (FIPS 180-4) for the backup manifest (§8.5, NFR-PERF-006): known vectors,
// every split of the input, and agreement with Web Crypto.
import { describe, expect, it } from 'vitest';
import { Sha256, streamingSha256 } from './sha256';

const text = (s: string) => new TextEncoder().encode(s);
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');

function bytes(length: number, seed: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(length);
  let x = seed >>> 0 || 1;
  for (let i = 0; i < length; i += 1) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    out[i] = x & 0xff;
  }
  return out;
}

describe('Sha256', () => {
  it.each<[string, string, string]>([
    ['empty input', '', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['"abc" (FIPS 180-4 example)', 'abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    [
      '448-bit message: padding needs a second block',
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    ],
  ])('%s', (_why, input, expected) => {
    expect(new Sha256().update(text(input)).hex()).toBe(expected);
  });

  it('one million "a" fed in uneven chunks', () => {
    const hash = new Sha256();
    const chunk = text('a'.repeat(997));
    let left = 1_000_000;
    while (left > 0) {
      const n = Math.min(left, chunk.length);
      hash.update(chunk.subarray(0, n));
      left -= n;
    }
    expect(hash.hex()).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });

  it('gives the same digest for every split point around the block boundaries', () => {
    const data = bytes(200, 7);
    const whole = new Sha256().update(data).hex();
    for (let cut = 0; cut <= data.length; cut += 1) {
      expect(new Sha256().update(data.subarray(0, cut)).update(data.subarray(cut)).hex()).toBe(whole);
    }
  });

  it('agrees with Web Crypto for lengths 0…300 and a 1 MiB input', async () => {
    for (const length of [...Array.from({ length: 301 }, (_, i) => i), 1 << 20]) {
      const data = bytes(length, length + 1);
      expect(new Sha256().update(data).hex(), `length ${String(length)}`).toBe(
        hex(await crypto.subtle.digest('SHA-256', data)),
      );
    }
  });

  it('refuses updates after the digest', () => {
    const hash = new Sha256();
    hash.hex();
    expect(() => hash.update(text('x'))).toThrow();
  });
});

describe('streamingSha256', () => {
  it('is a backup Hasher that keeps no input buffered', async () => {
    const hasher = streamingSha256();
    hasher.update(text('ab'));
    hasher.update(text('c'));
    await expect(hasher.digest()).resolves.toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
