import test from 'node:test';
import assert from 'node:assert/strict';
import {
  _testOnly_getWatcherPhaseSequence,
  _testOnly_getWatcherRetryKey,
  _testOnly_getWatcherTarget,
  _testOnly_getWatcherWarningContext,
  runWatchers,
} from '../../app/run-watchers.js';
import { RetryableSwapError } from '../../domain/errors.js';
import { FileSwapStore } from '../../infra/fs-store.js';
import type { EvmWatcherClient } from '../../evm/client.js';
import { hash256Hex } from '../../symbol/symbol-encoder.js';
import type { SymbolWatcherClient } from '../../symbol/symbol-watcher.js';

const revealedSecretHex = '22'.repeat(32);
const revealedSecretHashHex = hash256Hex(revealedSecretHex);

function createCapturingLogger() {
  const warnings: Record<string, unknown>[] = [];
  return {
    logger: {
      warn(payload: Record<string, unknown>) {
        warnings.push(payload);
      },
      info() {},
      error() {},
    } as never,
    warnings,
  };
}

test('runWatchers completes after EVM claim and Symbol proof confirmations', async () => {
  const store = new FileSwapStore('./tmp-test-watchers');
  const now = new Date('2026-03-29T00:00:00.000Z');
  const clock = { now: () => now };
  const record = {
    swapId: 'swap-1',
    status: 'SYMBOL_PROOF_ANNOUNCED',
    secretHashHex: revealedSecretHashHex,
    proofHex: revealedSecretHex,
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 10,
    symbolProofTxHash: 'b'.repeat(64),
    symbolLockConfirmedHeight: 190,
    evmClaimConfirmedBlock: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '1',
    evmRefundTimestamp: 1,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'44'.repeat(32)}`,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  await store.save(record as never);

  const evmClient: EvmWatcherClient = {
    async isTransactionConfirmed() {
      return { confirmed: true, blockNumber: 100 };
    },
    async getCurrentTimestamp() {
      return 10;
    },
    async extractProofFromClaimTransaction() {
      return revealedSecretHex;
    },
  };

  const symbolClient: SymbolWatcherClient = {
    async getConfirmedTransaction() {
      return { confirmed: true, height: 200 };
    },
    async getChainHeight() {
      return 200;
    },
  };

  const result = await runWatchers(
    {
      swapId: 'swap-1',
      evmMinConfirmations: 1,
      symbolMinConfirmations: 1,
    },
    store,
    evmClient,
    symbolClient,
    clock,
  );

  assert.equal(result.record.status, 'COMPLETED');
  assert.equal(result.retryable, undefined);
});

test('runWatchers keeps swap in claim-broadcast state when secret extraction is temporarily unavailable', async () => {
  const store = new FileSwapStore('./tmp-test-watchers-retryable-claim');
  const now = new Date('2026-03-29T00:00:00.000Z');
  const clock = { now: () => now };
  const record = {
    swapId: 'swap-retryable-claim',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: revealedSecretHashHex,
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 10,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '1',
    evmRefundTimestamp: 1,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'44'.repeat(32)}`,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  await store.save(record as never);
  const { logger, warnings } = createCapturingLogger();

  const evmClient: EvmWatcherClient = {
    async isTransactionConfirmed() {
      return { confirmed: true, blockNumber: 100 };
    },
    async getCurrentTimestamp() {
      return 10;
    },
    async extractProofFromClaimTransaction() {
      throw new RetryableSwapError('EVM_CLAIM_NOT_FOUND', `Claim transaction not found: ${record.evmClaimTxHash}`);
    },
  };

  const symbolClient: SymbolWatcherClient = {
    async getConfirmedTransaction() {
      return { confirmed: false };
    },
    async getChainHeight() {
      return 200;
    },
  };

  const result = await runWatchers(
    {
      swapId: record.swapId,
      evmMinConfirmations: 1,
      symbolMinConfirmations: 1,
    },
    store,
    evmClient,
    symbolClient,
    clock,
    logger,
  );

  assert.equal(result.record.status, 'EVM_CLAIM_BROADCAST');
  assert.equal(result.record.error, undefined);
  assert.deepEqual(result.retryable, {
    phase: 'evm_claim_confirmation',
    status: 'EVM_CLAIM_BROADCAST',
    target: record.evmClaimTxHash,
    retryKey: `${record.swapId}:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:${record.evmClaimTxHash}`,
    code: 'EVM_CLAIM_NOT_FOUND',
    error: `Claim transaction not found: ${record.evmClaimTxHash}`,
  });

  const persisted = await store.load(record.swapId);
  assert.equal(persisted.status, 'EVM_CLAIM_BROADCAST');
  assert.equal(persisted.error, undefined);
  assert.deepEqual(persisted.retryState, {
    retryKey: `${record.swapId}:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:${record.evmClaimTxHash}`,
    phase: 'evm_claim_confirmation',
    status: 'EVM_CLAIM_BROADCAST',
    target: record.evmClaimTxHash,
    code: 'EVM_CLAIM_NOT_FOUND',
    error: `Claim transaction not found: ${record.evmClaimTxHash}`,
    count: 1,
    firstSeenAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
  });
  assert.deepEqual(warnings, [
    {
      event: 'watchers_retryable_error',
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: record.evmClaimTxHash,
      retryKey: `${record.swapId}:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:${record.evmClaimTxHash}`,
      code: 'EVM_CLAIM_NOT_FOUND',
      error: `Claim transaction not found: ${record.evmClaimTxHash}`,
      retryCount: 1,
      retrySummary: {
        active: true,
        stalled: false,
        warningCode: undefined,
        retryKey: `${record.swapId}:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:${record.evmClaimTxHash}`,
        phase: 'evm_claim_confirmation',
        code: 'EVM_CLAIM_NOT_FOUND',
        target: record.evmClaimTxHash,
        count: 1,
        firstSeenAt: now.toISOString(),
        lastSeenAt: now.toISOString(),
      },
      warnings: [],
      warningCode: undefined,
    },
  ]);
});

test('runWatchers increments retryState count for the same retry key across runs', async () => {
  const store = new FileSwapStore('./tmp-test-watchers-retryable-increment');
  const firstNow = new Date('2026-03-29T00:00:00.000Z');
  const secondNow = new Date('2026-03-29T00:05:00.000Z');
  let now = firstNow;
  const clock = { now: () => now };
  const record = {
    swapId: 'swap-retryable-increment',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: revealedSecretHashHex,
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 10,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '1',
    evmRefundTimestamp: 1,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'44'.repeat(32)}`,
    createdAt: firstNow.toISOString(),
    updatedAt: firstNow.toISOString(),
  };

  await store.save(record as never);

  const evmClient: EvmWatcherClient = {
    async isTransactionConfirmed() {
      return { confirmed: true, blockNumber: 100 };
    },
    async getCurrentTimestamp() {
      return 10;
    },
    async extractProofFromClaimTransaction() {
      throw new RetryableSwapError('EVM_CLAIM_NOT_FOUND', `Claim transaction not found: ${record.evmClaimTxHash}`);
    },
  };

  const symbolClient: SymbolWatcherClient = {
    async getConfirmedTransaction() {
      return { confirmed: false };
    },
    async getChainHeight() {
      return 200;
    },
  };

  await runWatchers(
    {
      swapId: record.swapId,
      evmMinConfirmations: 1,
      symbolMinConfirmations: 1,
    },
    store,
    evmClient,
    symbolClient,
    clock,
  );

  now = secondNow;

  const result = await runWatchers(
    {
      swapId: record.swapId,
      evmMinConfirmations: 1,
      symbolMinConfirmations: 1,
    },
    store,
    evmClient,
    symbolClient,
    clock,
  );

  assert.equal(result.record.retryState?.count, 2);
  assert.equal(result.record.retryState?.firstSeenAt, firstNow.toISOString());
  assert.equal(result.record.retryState?.lastSeenAt, secondNow.toISOString());

  const persisted = await store.load(record.swapId);
  assert.equal(persisted.retryState?.count, 2);
  assert.equal(persisted.retryState?.firstSeenAt, firstNow.toISOString());
  assert.equal(persisted.retryState?.lastSeenAt, secondNow.toISOString());
});

test('runWatchers emits WATCH_RETRY_STALLED in retryable log payload after repeated retries', async () => {
  const store = new FileSwapStore('./tmp-test-watchers-retryable-stalled-log');
  const firstNow = new Date('2026-03-29T00:00:00.000Z');
  const secondNow = new Date('2026-03-29T00:05:00.000Z');
  const thirdNow = new Date('2026-03-29T00:10:00.000Z');
  let now = firstNow;
  const clock = { now: () => now };
  const record = {
    swapId: 'swap-retryable-stalled-log',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: revealedSecretHashHex,
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 10,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '1',
    evmRefundTimestamp: 1,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'44'.repeat(32)}`,
    createdAt: firstNow.toISOString(),
    updatedAt: firstNow.toISOString(),
  };

  await store.save(record as never);
  const { logger, warnings } = createCapturingLogger();

  const evmClient: EvmWatcherClient = {
    async isTransactionConfirmed() {
      return { confirmed: true, blockNumber: 100 };
    },
    async getCurrentTimestamp() {
      return 10;
    },
    async extractProofFromClaimTransaction() {
      throw new RetryableSwapError('EVM_CLAIM_READ_UNAVAILABLE', 'temporary claim read failure');
    },
  };

  const symbolClient: SymbolWatcherClient = {
    async getConfirmedTransaction() {
      return { confirmed: false };
    },
    async getChainHeight() {
      return 200;
    },
  };

  await runWatchers(
    {
      swapId: record.swapId,
      evmMinConfirmations: 1,
      symbolMinConfirmations: 1,
    },
    store,
    evmClient,
    symbolClient,
    clock,
    logger,
  );

  now = secondNow;
  await runWatchers(
    {
      swapId: record.swapId,
      evmMinConfirmations: 1,
      symbolMinConfirmations: 1,
    },
    store,
    evmClient,
    symbolClient,
    clock,
    logger,
  );

  now = thirdNow;
  await runWatchers(
    {
      swapId: record.swapId,
      evmMinConfirmations: 1,
      symbolMinConfirmations: 1,
    },
    store,
    evmClient,
    symbolClient,
    clock,
    logger,
  );

  assert.equal(warnings.length, 4);
  assert.deepEqual(warnings[2], {
    event: 'watchers_retryable_error',
    phase: 'evm_claim_confirmation',
    status: 'EVM_CLAIM_BROADCAST',
    target: record.evmClaimTxHash,
    retryKey: `${record.swapId}:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:${record.evmClaimTxHash}`,
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    error: 'temporary claim read failure',
    retryCount: 3,
    retrySummary: {
      active: true,
      stalled: true,
      warningCode: 'WATCH_RETRY_STALLED',
      retryKey: `${record.swapId}:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:${record.evmClaimTxHash}`,
      phase: 'evm_claim_confirmation',
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      target: record.evmClaimTxHash,
      count: 3,
      firstSeenAt: firstNow.toISOString(),
      lastSeenAt: thirdNow.toISOString(),
    },
    warnings: ['WATCH_RETRY_STALLED'],
    warningCode: 'WATCH_RETRY_STALLED',
  });
  assert.deepEqual(warnings[3], {
    event: 'watchers_retry_stalled',
    phase: 'evm_claim_confirmation',
    status: 'EVM_CLAIM_BROADCAST',
    target: record.evmClaimTxHash,
    retryKey: `${record.swapId}:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:${record.evmClaimTxHash}`,
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    error: 'temporary claim read failure',
    retryCount: 3,
    retrySummary: {
      active: true,
      stalled: true,
      warningCode: 'WATCH_RETRY_STALLED',
      retryKey: `${record.swapId}:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:${record.evmClaimTxHash}`,
      phase: 'evm_claim_confirmation',
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      target: record.evmClaimTxHash,
      count: 3,
      firstSeenAt: firstNow.toISOString(),
      lastSeenAt: thirdNow.toISOString(),
    },
    warnings: ['WATCH_RETRY_STALLED'],
    warningCode: 'WATCH_RETRY_STALLED',
  });
});

test('runWatchers clears retryState after the watcher advances successfully', async () => {
  const store = new FileSwapStore('./tmp-test-watchers-retryable-clear');
  const now = new Date('2026-03-29T00:00:00.000Z');
  const clock = { now: () => now };
  const record = {
    swapId: 'swap-retryable-clear',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: revealedSecretHashHex,
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 10,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '1',
    evmRefundTimestamp: 1,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'44'.repeat(32)}`,
    retryState: {
      retryKey: `swap-retryable-clear:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'44'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'44'.repeat(32)}`,
      code: 'EVM_CLAIM_NOT_FOUND',
      error: `Claim transaction not found: 0x${'44'.repeat(32)}`,
      count: 3,
      firstSeenAt: '2026-03-28T23:50:00.000Z',
      lastSeenAt: '2026-03-28T23:59:00.000Z',
    },
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  await store.save(record as never);

  const evmClient: EvmWatcherClient = {
    async isTransactionConfirmed() {
      return { confirmed: true, blockNumber: 100 };
    },
    async getCurrentTimestamp() {
      return 10;
    },
    async extractProofFromClaimTransaction() {
      return revealedSecretHex;
    },
  };

  const symbolClient: SymbolWatcherClient = {
    async getConfirmedTransaction() {
      return { confirmed: false };
    },
    async getChainHeight() {
      return 200;
    },
  };

  const result = await runWatchers(
    {
      swapId: record.swapId,
      evmMinConfirmations: 1,
      symbolMinConfirmations: 1,
    },
    store,
    evmClient,
    symbolClient,
    clock,
  );

  assert.equal(result.record.status, 'EVM_CLAIM_CONFIRMED');
  assert.equal(result.record.retryState, undefined);

  const persisted = await store.load(record.swapId);
  assert.equal(persisted.status, 'EVM_CLAIM_CONFIRMED');
  assert.equal(persisted.retryState, undefined);
});

test('watcher phase sequence is stable for retryable error logging', () => {
  assert.deepEqual(_testOnly_getWatcherPhaseSequence(), [
    'symbol_lock_confirmation',
    'symbol_expiration',
    'evm_lock_confirmation',
    'evm_claim_confirmation',
    'evm_refund_confirmation',
    'symbol_proof_confirmation',
  ]);
});

test('watcher retryable target mapping is stable', () => {
  const record = {
    symbolLockTxHash: 'a'.repeat(64),
    symbolLockConfirmedHeight: 123,
    evmLockTxHash: `0x${'11'.repeat(32)}`,
    evmClaimTxHash: `0x${'22'.repeat(32)}`,
    evmRefundTxHash: `0x${'33'.repeat(32)}`,
    symbolProofTxHash: 'b'.repeat(64),
  };

  assert.equal(_testOnly_getWatcherTarget(record as never, 'symbol_lock_confirmation'), 'a'.repeat(64));
  assert.equal(_testOnly_getWatcherTarget(record as never, 'symbol_expiration'), '123');
  assert.equal(_testOnly_getWatcherTarget(record as never, 'evm_lock_confirmation'), `0x${'11'.repeat(32)}`);
  assert.equal(_testOnly_getWatcherTarget(record as never, 'evm_claim_confirmation'), `0x${'22'.repeat(32)}`);
  assert.equal(_testOnly_getWatcherTarget(record as never, 'evm_refund_confirmation'), `0x${'33'.repeat(32)}`);
  assert.equal(_testOnly_getWatcherTarget(record as never, 'symbol_proof_confirmation'), 'b'.repeat(64));
});

test('watcher retry key format is stable', () => {
  assert.equal(
    _testOnly_getWatcherRetryKey(
      'swap-1',
      'evm_claim_confirmation',
      'EVM_CLAIM_NOT_FOUND',
      `0x${'22'.repeat(32)}`,
    ),
    `swap-1:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'22'.repeat(32)}`,
  );
  assert.equal(
    _testOnly_getWatcherRetryKey('swap-1', 'symbol_expiration', 'SYMBOL_CHAIN_INFO_UNAVAILABLE'),
    'swap-1:symbol_expiration:SYMBOL_CHAIN_INFO_UNAVAILABLE:none',
  );
});

test('watcher warning context is empty when retry state is absent', () => {
  const context = _testOnly_getWatcherWarningContext({
    swapId: 'swap-1',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: revealedSecretHashHex,
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 10,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '1',
    evmRefundTimestamp: 1,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: '2026-03-30T00:00:00.000Z',
    updatedAt: '2026-03-30T00:00:00.000Z',
  } as never);

  assert.deepEqual(context, {
    retrySummary: {
      active: false,
      stalled: false,
      warningCode: undefined,
    },
    warnings: [],
    warningCode: undefined,
  });
});

test('watcher warning context emits WATCH_RETRY_STALLED for persisted stalled retries', () => {
  const context = _testOnly_getWatcherWarningContext({
    swapId: 'swap-1',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: revealedSecretHashHex,
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 10,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '1',
    evmRefundTimestamp: 1,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    retryState: {
      retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:none',
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 3,
      firstSeenAt: '2026-03-30T00:00:00.000Z',
      lastSeenAt: '2026-03-30T00:05:00.000Z',
    },
    createdAt: '2026-03-30T00:00:00.000Z',
    updatedAt: '2026-03-30T00:05:00.000Z',
  } as never);

  assert.equal(context.warningCode, 'WATCH_RETRY_STALLED');
  assert.deepEqual(context.warnings, ['WATCH_RETRY_STALLED']);
  assert.equal((context.retrySummary as { warningCode: string }).warningCode, 'WATCH_RETRY_STALLED');
});
