// The scheduler day of the Browser's Due column: review and interday learning cards store their
// due date as a day number since the collection's creation (§11.1), which the page turns into a
// date relative to today.
import { dayNumber } from '../../../domain/scheduler/day';
import type { WorkerServices } from '../../rpc/types';
import { createReader } from '../../store/repo';
import { collectionDb, deviceEnv, type CollectionEnv } from '../collection';
import { readConfig } from '../queue';

export interface BrowseToday {
  /** Today's scheduler day number. */
  today: number;
  /** The time it was read, epoch ms. */
  now: number;
}

export async function browseToday(
  services: WorkerServices,
  env: Pick<CollectionEnv, 'now' | 'timezoneOffset'> = deviceEnv,
): Promise<BrowseToday> {
  const config = await readConfig(createReader(await collectionDb(services)));
  const now = env.now();
  return { today: dayNumber(config, now, env.timezoneOffset(now)), now };
}
