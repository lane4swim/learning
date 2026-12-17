// DS-04 generator (D-26): writes tests/fixtures/ds04/summary.json and, with --out <dir>, the
// full histories as JSON Lines (one file per profile; not committed). Run: npm run gen:ds04.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GENERATOR_VERSION,
  PROFILES,
  serializeHistory,
  simulateProfile,
  summarize,
} from '../../src/domain/scheduler/fsrs/simulate';

export function main(args: readonly string[]): void {
  const outIndex = args.indexOf('--out');
  const out = outIndex >= 0 ? args[outIndex + 1] : undefined;
  const profiles = PROFILES.map((profile) => {
    const history = simulateProfile(profile);
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, `${profile.name}.jsonl`), serializeHistory(history));
    }
    return summarize(profile, history);
  });
  const summary = { generatorVersion: GENERATOR_VERSION, profiles };
  writeFileSync('tests/fixtures/ds04/summary.json', `${JSON.stringify(summary, null, 2)}\n`);
  for (const p of profiles) {
    console.log(`${p.name}: ${String(p.cards)} cards, ${String(p.reviews)} reviews, checksum ${p.checksum}`);
  }
}
