// Quiet achievements (FR-143, BR-076): conditions over derived facts and once-only unlocks. The
// worker supplies the facts and stores unlocks in meta.settings.achievements; firstImport is
// unlocked by the import event itself. Pure.

export const ACHIEVEMENTS = [
  'firstMature',
  'mature100',
  'mature1000',
  'streak7',
  'streak30',
  'firstImport',
  'firstBackupFile',
] as const;

export type AchievementId = (typeof ACHIEVEMENTS)[number];

/** Unlock times, epoch ms. */
export type Unlocks = Partial<Record<AchievementId, number>>;

export interface AchievementFacts {
  /** Mature cards (type 2, ivl ≥ 21), suspended excluded. */
  mature: number;
  bestStreak: number;
  /** A backup file was delivered (backup.markSaved). */
  backupSaved: boolean;
}

const TARGETS: Partial<Record<AchievementId, { fact: 'mature' | 'bestStreak'; target: number }>> = {
  firstMature: { fact: 'mature', target: 1 },
  mature100: { fact: 'mature', target: 100 },
  mature1000: { fact: 'mature', target: 1000 },
  streak7: { fact: 'bestStreak', target: 7 },
  streak30: { fact: 'bestStreak', target: 30 },
};

export const isAchievementId = (value: string): value is AchievementId =>
  (ACHIEVEMENTS as readonly string[]).includes(value);

/** The achievements whose condition holds now, in display order (firstImport is event-only). */
export function achievedIds(facts: AchievementFacts): AchievementId[] {
  return ACHIEVEMENTS.filter((id) => {
    if (id === 'firstBackupFile') return facts.backupSaved;
    const goal = TARGETS[id];
    return goal !== undefined && facts[goal.fact] >= goal.target;
  });
}

/** The ids of `achieved` that are not stored yet, unlocked at `now`. */
export function newUnlocks(achieved: readonly AchievementId[], stored: Unlocks, now: number): Unlocks {
  const out: Unlocks = {};
  for (const id of achieved) if (stored[id] === undefined) out[id] = now;
  return out;
}

/** Valid stored unlocks only (a newer version's ids or broken values are dropped from the view). */
export function parseUnlocks(value: unknown): Unlocks {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const out: Unlocks = {};
  for (const [id, at] of Object.entries(value)) {
    if (isAchievementId(id) && typeof at === 'number' && Number.isFinite(at) && at >= 0) out[id] = at;
  }
  return out;
}

/** Progress towards a counted condition, capped at its target. */
export function progressOf(id: AchievementId, facts: AchievementFacts): { value: number; target: number } | undefined {
  const goal = TARGETS[id];
  if (!goal) return undefined;
  return { value: Math.min(facts[goal.fact], goal.target), target: goal.target };
}
