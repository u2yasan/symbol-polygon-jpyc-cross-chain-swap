import type { SwapRecord } from '../domain/types.js';
import type { EvmContractBytecodeStatus } from '../evm/client.js';
import type { SwapStoreReadError } from '../infra/fs-store.js';
import type { WatcherRetryableContext } from '../app/run-watchers.js';
import { buildRetrySummary, getRetryWarnings } from '../app/retry-summary.js';

export function presentSwapRecord(record: SwapRecord): Record<string, unknown> {
  return {
    swapId: record.swapId,
    status: record.status,
    secretHashHex: record.secretHashHex,
    evmSwapIdHex: record.evmSwapIdHex,
    symbolRecipientAddress: record.symbolRecipientAddress,
    symbolAmountRelative: record.symbolAmountRelative,
    symbolLockTxHash: record.symbolLockTxHash,
    symbolProofTxHash: record.symbolProofTxHash,
    evmChainId: record.evmChainId,
    evmHtlcContractAddress: record.evmHtlcContractAddress,
    evmTokenAddress: record.evmTokenAddress,
    evmAmount: record.evmAmount,
    evmRefundSeconds: record.evmRefundSeconds,
    evmAliceAddress: record.evmAliceAddress,
    evmBobAddress: record.evmBobAddress,
    evmRefundTimestamp: record.evmRefundTimestamp,
    evmLockTxHash: record.evmLockTxHash,
    evmClaimTxHash: record.evmClaimTxHash,
    evmRefundTxHash: record.evmRefundTxHash,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    error: record.error,
    retryState: record.retryState,
  };
}

export function presentStatusResult(record: SwapRecord): Record<string, unknown> {
  const retrySummary = buildRetrySummary(record.retryState);
  return {
    ...presentSwapRecord(record),
    retrySummary,
    warnings: getRetryWarnings(retrySummary),
    phase: phaseFor(record.status),
    nextAction: nextActionFor(record.status),
    terminal: isTerminalStatus(record.status),
    outcome: outcomeFor(record.status),
    watchRecommended: watchRecommendedFor(record.status),
    manualActionRequired: manualActionRequiredFor(record.status),
  };
}

export function presentWatchResult(
  previousRecord: SwapRecord | undefined,
  record: SwapRecord,
  retryable?: WatcherRetryableContext,
): Record<string, unknown> {
  return {
    ...presentStatusResult(record),
    advanced: previousRecord ? previousRecord.status !== record.status : false,
    previousStatus: previousRecord?.status ?? record.status,
    nextStatus: record.status,
    retryable,
  };
}

interface PresentListStalledOptions {
  countOnly?: boolean;
  limit?: number;
  warningCode?: string;
  updatedSince?: string;
}

export function presentListStalledResult(
  records: SwapRecord[],
  errors: SwapStoreReadError[] = [],
  options: PresentListStalledOptions = {},
  generatedAt: string,
): Record<string, unknown> {
  const generatedAtMs = Date.parse(generatedAt);
  const appliedFilters = {
    countOnly: options.countOnly ?? false,
    ...(options.limit === undefined ? {} : { limit: options.limit }),
    ...(options.warningCode === undefined ? {} : { warningCode: options.warningCode }),
    ...(options.updatedSince === undefined ? {} : { updatedSince: options.updatedSince }),
  };
  const warningCode = options.warningCode;
  const stalledRecords = records
    .filter((record) => {
      const retrySummary = buildRetrySummary(record.retryState);
      const warnings = getRetryWarnings(retrySummary);
      return warningCode === undefined
        ? warnings.includes('WATCH_RETRY_STALLED')
        : warnings.includes(warningCode);
    })
    .filter((record) => options.updatedSince === undefined || String(record.updatedAt) >= options.updatedSince)
    .sort((left, right) => compareStalledStatusResults(presentStatusResult(left), presentStatusResult(right)));
  const matchedBeforeLimit = stalledRecords.length;
  const limitedRecords = options.limit === undefined ? stalledRecords : stalledRecords.slice(0, options.limit);
  const limited = limitedRecords.map((record) => presentStatusResult(record));
  const retryWindow = stalledRecords
    .map((record) => record.retryState)
    .filter((retryState): retryState is NonNullable<SwapRecord['retryState']> => retryState !== undefined);
  const oldestRetryState = selectRetryBoundary(retryWindow, 'firstSeenAt', 'oldest');
  const newestRetryState = selectRetryBoundary(retryWindow, 'lastSeenAt', 'newest');
  const oldestRetryFirstSeenAt = retryWindow.reduce<string | undefined>(
    (oldest, retryState) => (oldest === undefined || retryState.firstSeenAt < oldest ? retryState.firstSeenAt : oldest),
    undefined,
  );
  const newestRetryLastSeenAt = retryWindow.reduce<string | undefined>(
    (newest, retryState) => (newest === undefined || retryState.lastSeenAt > newest ? retryState.lastSeenAt : newest),
    undefined,
  );
  const oldestRetryAgeSeconds = ageSecondsFrom(generatedAtMs, oldestRetryFirstSeenAt);
  const newestRetryAgeSeconds = ageSecondsFrom(generatedAtMs, newestRetryLastSeenAt);
  const distinctRetryPhases = Array.from(new Set(retryWindow.map((retryState) => retryState.phase))).sort();
  const distinctRetryStatuses = Array.from(new Set(retryWindow.map((retryState) => retryState.status))).sort();
  const hasMultiPhaseBacklog = distinctRetryPhases.length > 1;
  const hasMultiStatusBacklog = distinctRetryStatuses.length > 1;
  const retryCounts = retryWindow.map((retryState) => retryState.count);
  const minRetryCount = retryCounts.length === 0 ? undefined : Math.min(...retryCounts);
  const maxRetryCount = retryCounts.length === 0 ? undefined : Math.max(...retryCounts);
  const oldestUpdatedAt = stalledRecords.reduce<string | undefined>(
    (oldest, record) => (oldest === undefined || record.updatedAt < oldest ? record.updatedAt : oldest),
    undefined,
  );
  const newestUpdatedAt = stalledRecords.reduce<string | undefined>(
    (newest, record) => (newest === undefined || record.updatedAt > newest ? record.updatedAt : newest),
    undefined,
  );
  const oldestUpdatedAgeSeconds = ageSecondsFrom(generatedAtMs, oldestUpdatedAt);
  const newestUpdatedAgeSeconds = ageSecondsFrom(generatedAtMs, newestUpdatedAt);
  const storeStats = {
    scannedRecords: records.length,
    corruptFiles: errors.length,
    matchedBeforeLimit,
    ...(oldestRetryFirstSeenAt === undefined ? {} : { oldestRetryFirstSeenAt }),
    ...(newestRetryLastSeenAt === undefined ? {} : { newestRetryLastSeenAt }),
    ...(oldestRetryState === undefined ? {} : { oldestRetryPhase: oldestRetryState.phase }),
    ...(newestRetryState === undefined ? {} : { newestRetryPhase: newestRetryState.phase }),
    ...(distinctRetryPhases.length === 0 ? {} : { distinctRetryPhases }),
    ...(distinctRetryStatuses.length === 0 ? {} : { distinctRetryStatuses }),
    ...(distinctRetryPhases.length === 0 ? {} : { hasMultiPhaseBacklog }),
    ...(distinctRetryStatuses.length === 0 ? {} : { hasMultiStatusBacklog }),
    ...(minRetryCount === undefined ? {} : { minRetryCount }),
    ...(maxRetryCount === undefined ? {} : { maxRetryCount }),
    ...(oldestRetryState === undefined ? {} : { oldestRetryStatus: oldestRetryState.status }),
    ...(newestRetryState === undefined ? {} : { newestRetryStatus: newestRetryState.status }),
    ...(oldestRetryAgeSeconds === undefined ? {} : { oldestRetryAgeSeconds }),
    ...(newestRetryAgeSeconds === undefined ? {} : { newestRetryAgeSeconds }),
    ...(oldestUpdatedAt === undefined ? {} : { oldestUpdatedAt }),
    ...(newestUpdatedAt === undefined ? {} : { newestUpdatedAt }),
    ...(oldestUpdatedAgeSeconds === undefined ? {} : { oldestUpdatedAgeSeconds }),
    ...(newestUpdatedAgeSeconds === undefined ? {} : { newestUpdatedAgeSeconds }),
  };

  if (options.countOnly) {
    return {
      generatedAt,
      storeStats,
      appliedFilters,
      count: limited.length,
      errors,
    };
  }

  return {
      generatedAt,
      storeStats,
      appliedFilters,
      count: limited.length,
      swaps: limited,
      errors,
  };
}

function ageSecondsFrom(referenceMs: number, timestamp: string | undefined): number | undefined {
  if (timestamp === undefined || Number.isNaN(referenceMs)) {
    return undefined;
  }

  const timestampMs = Date.parse(timestamp);
  if (Number.isNaN(timestampMs)) {
    return undefined;
  }

  return Math.max(0, Math.floor((referenceMs - timestampMs) / 1000));
}

function selectRetryBoundary(
  retryWindow: Array<NonNullable<SwapRecord['retryState']>>,
  field: 'firstSeenAt' | 'lastSeenAt',
  direction: 'oldest' | 'newest',
): NonNullable<SwapRecord['retryState']> | undefined {
  return retryWindow.reduce<NonNullable<SwapRecord['retryState']> | undefined>((selected, retryState) => {
    if (selected === undefined) {
      return retryState;
    }

    if (direction === 'oldest') {
      if (retryState[field] < selected[field]) {
        return retryState;
      }
      if (retryState[field] > selected[field]) {
        return selected;
      }
    } else {
      if (retryState[field] > selected[field]) {
        return retryState;
      }
      if (retryState[field] < selected[field]) {
        return selected;
      }
    }

    return retryState.status < selected.status ? retryState : selected;
  }, undefined);
}

export function presentCreateResult(
  record: SwapRecord,
  path: string,
  verification: {
    verificationRequired: boolean;
    verificationPerformed: boolean;
    verificationSource: 'none' | 'cli' | 'env' | 'env+cli';
  },
  htlcBytecodeCheck?: {
    chainId: number;
    contractAddress: string;
    status: EvmContractBytecodeStatus;
  },
): Record<string, unknown> {
  return {
    swapId: record.swapId,
    status: record.status,
    secretHashHex: record.secretHashHex,
    evmSwapIdHex: record.evmSwapIdHex,
    evmChainId: record.evmChainId,
    evmHtlcContractAddress: record.evmHtlcContractAddress,
    path,
    verificationRequired: verification.verificationRequired,
    verificationPerformed: verification.verificationPerformed,
    verificationSource: verification.verificationSource,
    htlcBytecodeVerified: htlcBytecodeCheck?.status.matches ?? false,
    htlcBytecodeCheck,
  };
}

export function presentSymbolLockResult(record: SwapRecord): Record<string, unknown> {
  return presentSymbolActionResult(record, {
    symbolLockTxHash: record.symbolLockTxHash,
  });
}

export function presentSymbolProofResult(record: SwapRecord): Record<string, unknown> {
  return presentSymbolActionResult(record, {
    symbolProofTxHash: record.symbolProofTxHash,
  });
}

export function presentEvmLockResult(record: SwapRecord): Record<string, unknown> {
  return presentEvmActionResult(record, {
    evmLockTxHash: record.evmLockTxHash,
  });
}

export function presentEvmClaimResult(record: SwapRecord): Record<string, unknown> {
  return presentEvmActionResult(record, {
    evmClaimTxHash: record.evmClaimTxHash,
  });
}

export function presentEvmRefundResult(record: SwapRecord): Record<string, unknown> {
  return presentEvmActionResult(record, {
    evmRefundTxHash: record.evmRefundTxHash,
  });
}

function presentSymbolActionResult(
  record: SwapRecord,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  const retrySummary = buildRetrySummary(record.retryState);
  return {
    swapId: record.swapId,
    status: record.status,
    previousStatus: previousStatusFor(record.status),
    nextStatus: record.status,
    symbolNodeUrl: record.symbolNodeUrl,
    symbolRecipientAddress: record.symbolRecipientAddress,
    retrySummary,
    warnings: getRetryWarnings(retrySummary),
    ...fields,
  };
}

function presentEvmActionResult(
  record: SwapRecord,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  const retrySummary = buildRetrySummary(record.retryState);
  return {
    swapId: record.swapId,
    status: record.status,
    previousStatus: previousStatusFor(record.status),
    nextStatus: record.status,
    evmChainId: record.evmChainId,
    evmHtlcContractAddress: record.evmHtlcContractAddress,
    retrySummary,
    warnings: getRetryWarnings(retrySummary),
    ...fields,
  };
}

function previousStatusFor(status: SwapRecord['status']): SwapRecord['status'] {
  switch (status) {
    case 'SYMBOL_LOCK_ANNOUNCED':
      return 'SYMBOL_LOCK_BUILT';
    case 'SYMBOL_PROOF_ANNOUNCED':
      return 'EVM_CLAIM_CONFIRMED';
    case 'EVM_HTLC_LOCKED':
      return 'EVM_HTLC_PREPARED';
    case 'EVM_CLAIM_BROADCAST':
      return 'EVM_HTLC_CONFIRMED';
    case 'EVM_REFUND_BROADCAST':
      return 'EVM_HTLC_LOCKED';
    default:
      return status;
  }
}

function phaseFor(status: SwapRecord['status']): 'setup' | 'symbol' | 'evm' | 'completion' | 'terminal' {
  switch (status) {
    case 'INIT':
      return 'setup';
    case 'SYMBOL_LOCK_BUILT':
    case 'SYMBOL_LOCK_ANNOUNCED':
    case 'SYMBOL_LOCK_CONFIRMED':
      return 'symbol';
    case 'EVM_HTLC_PREPARED':
    case 'EVM_HTLC_LOCKED':
    case 'EVM_HTLC_CONFIRMED':
    case 'EVM_CLAIM_BROADCAST':
    case 'EVM_CLAIM_CONFIRMED':
    case 'EVM_REFUND_BROADCAST':
      return 'evm';
    case 'SYMBOL_PROOF_ANNOUNCED':
    case 'SYMBOL_PROOF_CONFIRMED':
      return 'completion';
    case 'COMPLETED':
    case 'EVM_REFUND_CONFIRMED':
    case 'SYMBOL_EXPIRED':
    case 'FAILED':
      return 'terminal';
  }
}

function nextActionFor(status: SwapRecord['status']): string {
  switch (status) {
    case 'INIT':
      return 'run symbol-lock';
    case 'SYMBOL_LOCK_BUILT':
    case 'SYMBOL_LOCK_ANNOUNCED':
      return 'run watch';
    case 'SYMBOL_LOCK_CONFIRMED':
      return 'run evm-lock';
    case 'EVM_HTLC_PREPARED':
    case 'EVM_HTLC_LOCKED':
      return 'run watch';
    case 'EVM_HTLC_CONFIRMED':
      return 'run evm-claim';
    case 'EVM_CLAIM_BROADCAST':
      return 'run watch';
    case 'EVM_CLAIM_CONFIRMED':
      return 'run symbol-proof';
    case 'SYMBOL_PROOF_ANNOUNCED':
      return 'run watch';
    case 'SYMBOL_PROOF_CONFIRMED':
      return 'await completion watcher';
    case 'EVM_REFUND_BROADCAST':
      return 'run watch';
    case 'COMPLETED':
      return 'none';
    case 'EVM_REFUND_CONFIRMED':
      return 'none';
    case 'SYMBOL_EXPIRED':
      return 'none';
    case 'FAILED':
      return 'inspect error and retry manually';
  }
}

function isTerminalStatus(status: SwapRecord['status']): boolean {
  switch (status) {
    case 'COMPLETED':
    case 'EVM_REFUND_CONFIRMED':
    case 'SYMBOL_EXPIRED':
    case 'FAILED':
      return true;
    default:
      return false;
  }
}

function outcomeFor(status: SwapRecord['status']): 'in_progress' | 'completed' | 'refunded' | 'expired' | 'failed' {
  switch (status) {
    case 'COMPLETED':
      return 'completed';
    case 'EVM_REFUND_CONFIRMED':
      return 'refunded';
    case 'SYMBOL_EXPIRED':
      return 'expired';
    case 'FAILED':
      return 'failed';
    default:
      return 'in_progress';
  }
}

function watchRecommendedFor(status: SwapRecord['status']): boolean {
  switch (status) {
    case 'SYMBOL_LOCK_ANNOUNCED':
    case 'EVM_HTLC_LOCKED':
    case 'EVM_CLAIM_BROADCAST':
    case 'SYMBOL_PROOF_ANNOUNCED':
    case 'EVM_REFUND_BROADCAST':
      return true;
    default:
      return false;
  }
}

function manualActionRequiredFor(status: SwapRecord['status']): boolean {
  switch (status) {
    case 'INIT':
    case 'SYMBOL_LOCK_CONFIRMED':
    case 'EVM_HTLC_CONFIRMED':
    case 'EVM_CLAIM_CONFIRMED':
    case 'FAILED':
      return true;
    default:
      return false;
  }
}

function compareStalledStatusResults(left: Record<string, unknown>, right: Record<string, unknown>): number {
  const leftRetrySummary = left.retrySummary as { count?: number } | undefined;
  const rightRetrySummary = right.retrySummary as { count?: number } | undefined;
  const countDiff = (rightRetrySummary?.count ?? 0) - (leftRetrySummary?.count ?? 0);
  if (countDiff !== 0) {
    return countDiff;
  }

  const leftUpdatedAt = typeof left.updatedAt === 'string' ? left.updatedAt : '';
  const rightUpdatedAt = typeof right.updatedAt === 'string' ? right.updatedAt : '';
  const updatedAtDiff = rightUpdatedAt.localeCompare(leftUpdatedAt);
  if (updatedAtDiff !== 0) {
    return updatedAtDiff;
  }

  const leftSwapId = typeof left.swapId === 'string' ? left.swapId : '';
  const rightSwapId = typeof right.swapId === 'string' ? right.swapId : '';
  return leftSwapId.localeCompare(rightSwapId);
}
