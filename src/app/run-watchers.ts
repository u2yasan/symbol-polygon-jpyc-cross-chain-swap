import type { Logger } from 'pino';
import type { EvmWatcherClient } from '../evm/client.js';
import type { SymbolWatcherClient } from '../symbol/symbol-watcher.js';
import { isSymbolLockExpired, isSymbolTransactionConfirmed } from '../symbol/symbol-watcher.js';
import { transitionSwapRecord, validateSwapRecord } from '../domain/swap.js';
import type { RetryState, SwapRecord, WatcherPhase } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import { createModuleLogger } from '../infra/logger.js';
import type { SwapStore } from '../infra/swap-store.js';
import { RetryableSwapError } from '../domain/errors.js';
import { ValidationError } from '../domain/errors.js';
import { markSwapFailed } from './fail-swap.js';
import { buildRetrySummary, getRetryWarnings, RETRY_STALLED_THRESHOLD } from './retry-summary.js';
import { scrubSensitiveFields } from './sensitive-fields.js';
import { hash256Hex } from '../symbol/symbol-encoder.js';

export interface RunWatchersOptions {
  swapId: string;
  evmMinConfirmations: number;
  symbolMinConfirmations: number;
}

export interface WatcherRetryableContext {
  phase: WatcherPhase;
  status: SwapRecord['status'];
  target?: string;
  retryKey: string;
  code: string;
  error: string;
}

export interface RunWatchersResult {
  record: SwapRecord;
  retryable?: WatcherRetryableContext;
}

export async function runWatchers(
  options: RunWatchersOptions,
  store: SwapStore,
  evmClient: EvmWatcherClient,
  symbolClient: SymbolWatcherClient,
  clock: Clock,
  providedLogger?: Logger,
): Promise<RunWatchersResult> {
  let record = await store.load(options.swapId);
  const logger = providedLogger ?? createModuleLogger('app.run-watchers', options.swapId);
  let phase: WatcherPhase = 'symbol_lock_confirmation';

  try {
    phase = 'symbol_lock_confirmation';
    record = await handleSymbolLockConfirmation(record, store, symbolClient, clock, logger, options.symbolMinConfirmations);
    phase = 'symbol_expiration';
    record = await handleSymbolExpiration(record, store, symbolClient, clock, logger);
    phase = 'evm_lock_confirmation';
    record = await handleEvmLockConfirmation(record, store, evmClient, clock, logger, options.evmMinConfirmations);
    phase = 'evm_claim_confirmation';
    record = await handleEvmClaimConfirmation(record, store, evmClient, clock, logger, options.evmMinConfirmations);
    phase = 'evm_refund_confirmation';
    record = await handleEvmRefundConfirmation(record, store, evmClient, clock, logger, options.evmMinConfirmations);
    phase = 'symbol_proof_confirmation';
    record = await handleSymbolProofConfirmation(record, store, symbolClient, clock, logger, options.symbolMinConfirmations);
    return { record };
  } catch (error) {
    if (error instanceof RetryableSwapError) {
      const target = getWatcherTarget(record, phase);
      const retryKey = getWatcherRetryKey(options.swapId, phase, error.code, target);
      const retryable = {
        phase,
        status: record.status,
        target,
        retryKey,
        code: error.code,
        error: error.message,
      } satisfies WatcherRetryableContext;
      const nextRecord = withRetryState(record, retryable, clock);
      await store.save(nextRecord);
      const warningContext = getWatcherWarningContext(nextRecord);
      logger.warn({
        event: 'watchers_retryable_error',
        ...retryable,
        retryCount: nextRecord.retryState?.count,
        ...warningContext,
      });
      if (warningContext.warningCode === 'WATCH_RETRY_STALLED' && nextRecord.retryState?.count === RETRY_STALLED_THRESHOLD) {
        logger.warn({
          event: 'watchers_retry_stalled',
          ...retryable,
          retryCount: nextRecord.retryState.count,
          ...warningContext,
        });
      }
      return { record: nextRecord, retryable };
    }

    logger.error({ event: 'watchers_failed', error: error instanceof Error ? error.message : String(error) });
    await markSwapFailed(record, error, store, clock);
    throw error;
  }
}

export function _testOnly_getWatcherPhaseSequence(): WatcherPhase[] {
  return [
    'symbol_lock_confirmation',
    'symbol_expiration',
    'evm_lock_confirmation',
    'evm_claim_confirmation',
    'evm_refund_confirmation',
    'symbol_proof_confirmation',
  ];
}

export function _testOnly_getWatcherTarget(record: SwapRecord, phase: WatcherPhase): string | undefined {
  return getWatcherTarget(record, phase);
}

export function _testOnly_getWatcherRetryKey(
  swapId: string,
  phase: WatcherPhase,
  code: string,
  target?: string,
): string {
  return getWatcherRetryKey(swapId, phase, code, target);
}

export function _testOnly_getWatcherWarningContext(record: SwapRecord): Record<string, unknown> {
  return getWatcherWarningContext(record);
}

async function handleSymbolLockConfirmation(
  record: SwapRecord,
  store: SwapStore,
  symbolClient: SymbolWatcherClient,
  clock: Clock,
  logger: Logger,
  symbolMinConfirmations: number,
): Promise<SwapRecord> {
  if (record.status !== 'SYMBOL_LOCK_ANNOUNCED' || !record.symbolLockTxHash) {
    return record;
  }

  const confirmed = await isSymbolTransactionConfirmed(symbolClient, record.symbolLockTxHash, symbolMinConfirmations);
  if (!confirmed.confirmed) {
    return record;
  }

  const nextRecord = transitionSwapRecord(
    record,
    'SYMBOL_LOCK_CONFIRMED',
    {
      symbolLockConfirmedHeight: confirmed.height,
      error: undefined,
      retryState: undefined,
    },
    clock.now().toISOString(),
  );
  await store.save(nextRecord);
  logger.info({ event: 'symbol_lock_confirmed', status: nextRecord.status });
  return nextRecord;
}

async function handleSymbolExpiration(
  record: SwapRecord,
  store: SwapStore,
  symbolClient: SymbolWatcherClient,
  clock: Clock,
  logger: Logger,
): Promise<SwapRecord> {
  if (record.status !== 'SYMBOL_LOCK_CONFIRMED' || !record.symbolLockConfirmedHeight) {
    return record;
  }

  const expired = await isSymbolLockExpired(symbolClient, record.symbolLockConfirmedHeight, record.symbolDurationBlocks);
  if (!expired) {
    return record;
  }

  const nextRecord = transitionSwapRecord(
    record,
    'SYMBOL_EXPIRED',
    scrubSensitiveFields({ error: undefined, retryState: undefined }),
    clock.now().toISOString(),
  );
  await store.save(nextRecord);
  logger.info({ event: 'symbol_lock_expired', status: nextRecord.status });
  return nextRecord;
}

async function handleEvmLockConfirmation(
  record: SwapRecord,
  store: SwapStore,
  evmClient: EvmWatcherClient,
  clock: Clock,
  logger: Logger,
  evmMinConfirmations: number,
): Promise<SwapRecord> {
  if (record.status !== 'EVM_HTLC_LOCKED' || !record.evmLockTxHash) {
    return record;
  }

  const confirmed = await evmClient.isTransactionConfirmed(record.evmLockTxHash, evmMinConfirmations);
  if (!confirmed.confirmed) {
    return record;
  }

  const nextRecord = transitionSwapRecord(
    record,
    'EVM_HTLC_CONFIRMED',
    {
      evmLockConfirmedBlock: confirmed.blockNumber,
      error: undefined,
      retryState: undefined,
    },
    clock.now().toISOString(),
  );
  await store.save(nextRecord);
  logger.info({ event: 'evm_lock_confirmed', status: nextRecord.status });
  return nextRecord;
}

async function handleEvmClaimConfirmation(
  record: SwapRecord,
  store: SwapStore,
  evmClient: EvmWatcherClient,
  clock: Clock,
  logger: Logger,
  evmMinConfirmations: number,
): Promise<SwapRecord> {
  if (record.status !== 'EVM_CLAIM_BROADCAST' || !record.evmClaimTxHash) {
    return record;
  }

  const confirmed = await evmClient.isTransactionConfirmed(record.evmClaimTxHash, evmMinConfirmations);
  if (!confirmed.confirmed) {
    return record;
  }

  const proofHex = await evmClient.extractProofFromClaimTransaction(record.evmClaimTxHash);
  if (hash256Hex(proofHex) !== record.secretHashHex) {
    throw new ValidationError('Revealed EVM claim proof does not match the expected swap secret hash');
  }
  const nextRecord = transitionSwapRecord(
    record,
    'EVM_CLAIM_CONFIRMED',
    {
      proofHex,
      evmClaimConfirmedBlock: confirmed.blockNumber,
      error: undefined,
      retryState: undefined,
    },
    clock.now().toISOString(),
  );
  await store.save(nextRecord);
  logger.info({ event: 'evm_claim_confirmed', status: nextRecord.status });
  return nextRecord;
}

async function handleEvmRefundConfirmation(
  record: SwapRecord,
  store: SwapStore,
  evmClient: EvmWatcherClient,
  clock: Clock,
  logger: Logger,
  evmMinConfirmations: number,
): Promise<SwapRecord> {
  if (record.status !== 'EVM_REFUND_BROADCAST' || !record.evmRefundTxHash) {
    return record;
  }

  const confirmed = await evmClient.isTransactionConfirmed(record.evmRefundTxHash, evmMinConfirmations);
  if (!confirmed.confirmed) {
    return record;
  }

  const nextRecord = transitionSwapRecord(
    record,
    'EVM_REFUND_CONFIRMED',
    scrubSensitiveFields({
      evmRefundConfirmedBlock: confirmed.blockNumber,
      error: undefined,
      retryState: undefined,
    }),
    clock.now().toISOString(),
  );
  await store.save(nextRecord);
  logger.info({ event: 'evm_refund_confirmed', status: nextRecord.status });
  return nextRecord;
}

async function handleSymbolProofConfirmation(
  record: SwapRecord,
  store: SwapStore,
  symbolClient: SymbolWatcherClient,
  clock: Clock,
  logger: Logger,
  symbolMinConfirmations: number,
): Promise<SwapRecord> {
  if (record.status !== 'SYMBOL_PROOF_ANNOUNCED' || !record.symbolProofTxHash) {
    return record;
  }

  const confirmed = await isSymbolTransactionConfirmed(symbolClient, record.symbolProofTxHash, symbolMinConfirmations);
  if (!confirmed.confirmed) {
    return record;
  }

  const proofConfirmed = transitionSwapRecord(
    record,
    'SYMBOL_PROOF_CONFIRMED',
    {
      symbolProofConfirmedHeight: confirmed.height,
      error: undefined,
      retryState: undefined,
    },
    clock.now().toISOString(),
  );
  await store.save(proofConfirmed);

  const completed = transitionSwapRecord(
    proofConfirmed,
    'COMPLETED',
    scrubSensitiveFields({ error: undefined, retryState: undefined }),
    clock.now().toISOString(),
  );
  await store.save(completed);
  logger.info({ event: 'swap_completed', status: completed.status });
  return completed;
}

function getWatcherTarget(record: SwapRecord, phase: WatcherPhase): string | undefined {
  switch (phase) {
    case 'symbol_lock_confirmation':
      return record.symbolLockTxHash;
    case 'symbol_expiration':
      return record.symbolLockConfirmedHeight?.toString();
    case 'evm_lock_confirmation':
      return record.evmLockTxHash;
    case 'evm_claim_confirmation':
      return record.evmClaimTxHash;
    case 'evm_refund_confirmation':
      return record.evmRefundTxHash;
    case 'symbol_proof_confirmation':
      return record.symbolProofTxHash;
  }
}

function getWatcherRetryKey(
  swapId: string,
  phase: WatcherPhase,
  code: string,
  target?: string,
): string {
  return [swapId, phase, code, target ?? 'none'].join(':');
}

function withRetryState(
  record: SwapRecord,
  retryable: WatcherRetryableContext,
  clock: Clock,
): SwapRecord {
  const nowIso = clock.now().toISOString();
  const previous = record.retryState;
  const sameRetry = previous?.retryKey === retryable.retryKey;
  const retryState: RetryState = {
    retryKey: retryable.retryKey,
    phase: retryable.phase,
    status: retryable.status,
    target: retryable.target,
    code: retryable.code,
    error: retryable.error,
    count: sameRetry ? previous.count + 1 : 1,
    firstSeenAt: sameRetry ? previous.firstSeenAt : nowIso,
    lastSeenAt: nowIso,
  };

  return validateSwapRecord({
    ...record,
    retryState,
    updatedAt: nowIso,
  });
}

function getWatcherWarningContext(record: SwapRecord): Record<string, unknown> {
  const retrySummary = buildRetrySummary(record.retryState);
  return {
    retrySummary,
    warnings: getRetryWarnings(retrySummary),
    warningCode: retrySummary.warningCode,
  };
}
