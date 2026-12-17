// TC-156: the DS-04 generator is reproducible (D-26, AC-IU-023-3; plan IU-023).
import { describe, expect, it } from 'vitest';
import summary from '../../../../tests/fixtures/ds04/summary.json';
import { GENERATOR_VERSION, PROFILES, serializeHistory, simulateProfile, summarize } from './simulate';

describe('TC-156 DS-04 generator', () => {
  it('has several profiles', () => {
    expect(PROFILES.length).toBeGreaterThanOrEqual(3);
  });

  it.each(PROFILES)('profile $name: the same seed gives byte-identical output with ≥ 10k reviews', (profile) => {
    const first = serializeHistory(simulateProfile(profile));
    const second = serializeHistory(simulateProfile(profile));
    expect(second).toBe(first);
    const history = simulateProfile(profile);
    expect(history.revlog.length).toBeGreaterThanOrEqual(10_000);
  });

  it('a different seed gives a different history', () => {
    const [profile] = PROFILES;
    if (!profile) throw new Error('no profile');
    const a = serializeHistory(simulateProfile(profile));
    const b = serializeHistory(simulateProfile({ ...profile, seed: profile.seed + 1 }));
    expect(b).not.toBe(a);
  });

  it('matches the committed summary in tests/fixtures/ds04/summary.json', () => {
    expect(summary.generatorVersion).toBe(GENERATOR_VERSION);
    expect(summary.profiles).toEqual(PROFILES.map((profile) => summarize(profile, simulateProfile(profile))));
  });

  it('writes well-formed cards and revlog entries', () => {
    const [profile] = PROFILES;
    if (!profile) throw new Error('no profile');
    const { cards, revlog } = simulateProfile(profile);
    const ids = new Set(cards.map((c) => c.id));
    expect(ids.size).toBe(cards.length);
    expect(new Set(revlog.map((r) => r.id)).size).toBe(revlog.length);
    for (const entry of revlog) {
      expect(ids.has(entry.cid)).toBe(true);
      expect([1, 2, 3, 4]).toContain(entry.ease);
      expect([0, 1, 2]).toContain(entry.type);
    }
    for (let i = 1; i < revlog.length; i += 1) {
      expect(revlog[i]?.id ?? 0).toBeGreaterThan(revlog[i - 1]?.id ?? 0);
    }
  });
});
