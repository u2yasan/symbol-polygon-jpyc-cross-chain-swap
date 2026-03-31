import { RetryableSwapError } from '../domain/errors.js';
import { canTransition } from '../domain/state-machine.js';
import { validateSwapRecord } from '../domain/swap.js';
import type { SwapRecord } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import type { SwapStore } from '../infra/swap-store.js';
import { scrubSensitiveFields } from './sensitive-fields.js';

const MAX_PERSISTED_ERROR_LENGTH = 500;

export async function markSwapFailed(
  record: SwapRecord,
  error: unknown,
  store: SwapStore,
  clock: Clock,
): Promise<SwapRecord> {
  if (error instanceof RetryableSwapError) {
    return record;
  }

  if (!canTransition(record.status, 'FAILED')) {
    return record;
  }

  const failed = validateSwapRecord({
    ...record,
    ...scrubSensitiveFields({
      status: 'FAILED',
      error: toErrorMessage(error),
      retryState: undefined,
      updatedAt: clock.now().toISOString(),
    }),
  });
  await store.save(failed);
  return failed;
}

export function toErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length <= MAX_PERSISTED_ERROR_LENGTH
    ? message
    : `${message.slice(0, MAX_PERSISTED_ERROR_LENGTH - 3)}...`;
}

export function _testOnly_maxPersistedErrorLength(): number {
  return MAX_PERSISTED_ERROR_LENGTH;
}
