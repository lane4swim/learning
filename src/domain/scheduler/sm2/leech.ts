// Leech rule (BR-035).

/**
 * True when a card with `lapses` (after the lapse) is a leech: at the threshold and every
 * ceil(threshold / 2) lapses after it. A threshold of 0 or less turns the rule off.
 */
export function isLeech(lapses: number, leechFails: number): boolean {
  if (leechFails <= 0 || lapses < leechFails) return false;
  return (lapses - leechFails) % Math.ceil(leechFails / 2) === 0;
}
