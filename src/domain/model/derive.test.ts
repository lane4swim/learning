// TC-135: guid generator (plan IU-006, BR-060).
import { describe, expect, it } from 'vitest';
import { GUID_ALPHABET, guidFromBytes, newGuid } from './derive';

/** Deterministic random bytes for the test (xorshift32, fixed seed). */
function seeded(seed: number): (bytes: Uint8Array) => void {
  let x = seed >>> 0 || 1;
  return (bytes) => {
    for (let i = 0; i < bytes.length; i++) {
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      x >>>= 0;
      bytes[i] = x & 0xff;
    }
  };
}

describe('TC-135 guid generator', () => {
  it("uses Anki's base91 alphabet", () => {
    expect(GUID_ALPHABET).toBe(
      'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-./:;<=>?@[]^_`{|}~',
    );
    expect(new Set(GUID_ALPHABET).size).toBe(91);
  });

  it('encodes 64 bits in base 91, left-padded to 10 characters', () => {
    expect(guidFromBytes(new Uint8Array(8))).toBe('aaaaaaaaaa');
    expect(guidFromBytes(Uint8Array.of(0, 0, 0, 0, 0, 0, 0, 1))).toBe('aaaaaaaaab');
    expect(guidFromBytes(Uint8Array.of(0, 0, 0, 0, 0, 0, 0, 91))).toBe('aaaaaaaaba');
    expect(guidFromBytes(Uint8Array.of(0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef))).toBe('arNV`.x:p~');
    expect(guidFromBytes(new Uint8Array(8).fill(0xff))).toBe('Rj&Z5m[>Zp');
  });

  it('rejects anything but 8 bytes', () => {
    expect(() => guidFromBytes(new Uint8Array(7))).toThrow(RangeError);
  });

  it('draws 100 000 unique 10-character guids from the alphabet with a fixed seed', () => {
    const random = seeded(20261217);
    const seen = new Set<string>();
    const allowed = new Set(GUID_ALPHABET);
    for (let i = 0; i < 100_000; i++) {
      const guid = newGuid(random);
      expect(guid).toHaveLength(10);
      for (const ch of guid) if (!allowed.has(ch)) throw new Error(`unexpected character ${ch} in ${guid}`);
      seen.add(guid);
    }
    expect(seen.size).toBe(100_000);
  });
});
