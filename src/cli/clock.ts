import { SystemClock } from '../infra/clock.js';

export function createCliClock(): SystemClock {
  return new SystemClock();
}
