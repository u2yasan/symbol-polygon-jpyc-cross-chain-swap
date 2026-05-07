import type { SwapRecord } from '../domain/types.js';

export function scrubSensitiveFields(
  patch: Partial<Omit<SwapRecord, 'swapId' | 'createdAt'>>,
): Partial<Omit<SwapRecord, 'swapId' | 'createdAt'>> {
  return {
    ...patch,
    proofHex: undefined,
  };
}
