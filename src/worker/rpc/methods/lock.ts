// Writer lock state and takeover (FR-116, §11.4). The takeover screen is IU-033.
import type { MethodTable } from '../types';

export const methods: MethodTable = {
  'lock.status': (_params, ctx) => ({ state: ctx.services.lock.state }),
  'lock.takeOver': async (_params, ctx) => ({ state: await ctx.services.lock.acquire({ steal: true }) }),
};
