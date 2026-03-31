import crypto from 'node:crypto';

import { swapRecordSchema, type SwapRecord, type SwapStatus } from './types.js';
import { assertTransition } from './state-machine.js';

export function generateSwapId(): string {
  return crypto.randomUUID();
}

export function validateSwapRecord(value: unknown): SwapRecord {
  return swapRecordSchema.parse(value);
}

export function transitionSwapRecord(
  record: SwapRecord,
  nextStatus: SwapStatus,
  patch: Partial<Omit<SwapRecord, 'swapId' | 'createdAt'>> = {},
  nowIso: string,
): SwapRecord {
  assertTransition(record.status, nextStatus);

  return validateSwapRecord({
    ...record,
    ...patch,
    status: nextStatus,
    updatedAt: nowIso,
  });
}
