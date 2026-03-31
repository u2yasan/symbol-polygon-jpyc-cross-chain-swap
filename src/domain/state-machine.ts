import { StateTransitionError } from './errors.js';
import type { SwapStatus } from './types.js';

const transitionMap: Record<SwapStatus, ReadonlySet<SwapStatus>> = {
  INIT: new Set(['SYMBOL_LOCK_BUILT', 'FAILED']),
  SYMBOL_LOCK_BUILT: new Set(['SYMBOL_LOCK_ANNOUNCED', 'FAILED']),
  SYMBOL_LOCK_ANNOUNCED: new Set(['SYMBOL_LOCK_CONFIRMED', 'FAILED']),
  SYMBOL_LOCK_CONFIRMED: new Set(['EVM_HTLC_PREPARED', 'SYMBOL_EXPIRED', 'FAILED']),
  EVM_HTLC_PREPARED: new Set(['EVM_HTLC_LOCKED', 'FAILED']),
  EVM_HTLC_LOCKED: new Set(['EVM_HTLC_CONFIRMED', 'FAILED']),
  EVM_HTLC_CONFIRMED: new Set(['EVM_CLAIM_BROADCAST', 'EVM_REFUND_BROADCAST', 'FAILED']),
  EVM_CLAIM_BROADCAST: new Set(['EVM_CLAIM_CONFIRMED', 'FAILED']),
  EVM_CLAIM_CONFIRMED: new Set(['SYMBOL_PROOF_ANNOUNCED', 'FAILED']),
  SYMBOL_PROOF_ANNOUNCED: new Set(['SYMBOL_PROOF_CONFIRMED', 'FAILED']),
  SYMBOL_PROOF_CONFIRMED: new Set(['COMPLETED', 'FAILED']),
  COMPLETED: new Set(),
  EVM_REFUND_BROADCAST: new Set(['EVM_REFUND_CONFIRMED', 'FAILED']),
  EVM_REFUND_CONFIRMED: new Set(),
  SYMBOL_EXPIRED: new Set(),
  FAILED: new Set(),
};

const terminalStatuses: ReadonlySet<SwapStatus> = new Set([
  'COMPLETED',
  'EVM_REFUND_CONFIRMED',
  'SYMBOL_EXPIRED',
  'FAILED',
]);

export function canTransition(from: SwapStatus, to: SwapStatus): boolean {
  return transitionMap[from].has(to);
}

export function assertTransition(from: SwapStatus, to: SwapStatus): void {
  if (!canTransition(from, to)) {
    throw new StateTransitionError(from, to);
  }
}

export function isTerminalSwapStatus(status: SwapStatus): boolean {
  return terminalStatuses.has(status);
}
