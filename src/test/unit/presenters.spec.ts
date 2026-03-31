import test from 'node:test';
import assert from 'node:assert/strict';
import {
  presentCreateResult,
  presentEvmClaimResult,
  presentEvmLockResult,
  presentEvmRefundResult,
  presentListStalledResult,
  presentStatusResult,
  presentSymbolLockResult,
  presentSymbolProofResult,
  presentWatchResult,
} from '../../cli/presenters.js';
import type { SwapRecord } from '../../domain/types.js';

test('presentCreateResult includes HTLC bytecode verification result when provided', () => {
  const result = presentCreateResult(
    {
      swapId: 'swap-1',
      status: 'INIT',
      secretHex: '11'.repeat(32),
      secretHashHex: '22'.repeat(32),
      evmSwapIdHex: `0x${'33'.repeat(32)}`,
      symbolNodeUrl: 'http://localhost:3000',
      symbolNetworkType: 152,
      symbolGenerationHash: 'A'.repeat(64),
      symbolEpochAdjustment: 1,
      symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
      symbolMosaicIdHex: '72c0212e67a08bce',
      symbolAmountRelative: '1',
      symbolDurationBlocks: 100,
      evmRpcUrl: 'http://localhost:8545',
      evmChainId: 61,
      evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
      evmTokenAddress: '0x2222222222222222222222222222222222222222',
      evmAmount: '500',
      evmRefundTimestamp: 1000,
      evmAliceAddress: '0x3333333333333333333333333333333333333333',
      evmBobAddress: '0x4444444444444444444444444444444444444444',
      createdAt: '2026-03-29T00:00:00.000Z',
      updatedAt: '2026-03-29T00:00:00.000Z',
    },
    '/tmp/swap-1.json',
    {
      verificationRequired: true,
      verificationPerformed: true,
      verificationSource: 'env+cli',
    },
    {
      chainId: 61,
      contractAddress: '0x1111111111111111111111111111111111111111',
      status: {
        contractAddress: '0x1111111111111111111111111111111111111111',
        actualBytecodeHash: '0xabc',
        expectedBytecodeHash: '0xabc',
        matches: true,
      },
    },
  );

  assert.equal(result.evmChainId, 61);
  assert.equal(result.evmHtlcContractAddress, '0x1111111111111111111111111111111111111111');
  assert.equal(result.verificationRequired, true);
  assert.equal(result.verificationPerformed, true);
  assert.equal(result.verificationSource, 'env+cli');
  assert.equal(result.htlcBytecodeVerified, true);
});

test('presentWatchResult includes retryable watcher context when provided', () => {
  const previous: SwapRecord = {
    swapId: 'swap-1',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'44'.repeat(32)}`,
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
    retryState: {
      retryKey: `swap-1:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'44'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'44'.repeat(32)}`,
      code: 'EVM_CLAIM_NOT_FOUND',
      error: `Claim transaction not found: 0x${'44'.repeat(32)}`,
      count: 2,
      firstSeenAt: '2026-03-28T23:59:00.000Z',
      lastSeenAt: '2026-03-29T00:00:00.000Z',
    },
  };

  const result = presentWatchResult(
    previous,
    {
      swapId: 'swap-1',
      status: 'EVM_CLAIM_BROADCAST',
      secretHashHex: '22'.repeat(32),
      evmSwapIdHex: `0x${'33'.repeat(32)}`,
      symbolNodeUrl: 'http://localhost:3000',
      symbolNetworkType: 152,
      symbolGenerationHash: 'A'.repeat(64),
      symbolEpochAdjustment: 1,
      symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
      symbolMosaicIdHex: '72c0212e67a08bce',
      symbolAmountRelative: '1',
      symbolDurationBlocks: 100,
      evmRpcUrl: 'http://localhost:8545',
      evmChainId: 61,
      evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
      evmTokenAddress: '0x2222222222222222222222222222222222222222',
      evmAmount: '500',
      evmRefundTimestamp: 1000,
      evmAliceAddress: '0x3333333333333333333333333333333333333333',
      evmBobAddress: '0x4444444444444444444444444444444444444444',
      evmClaimTxHash: `0x${'44'.repeat(32)}`,
      createdAt: '2026-03-29T00:00:00.000Z',
      updatedAt: '2026-03-29T00:00:00.000Z',
      retryState: {
        retryKey: `swap-1:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'44'.repeat(32)}`,
        phase: 'evm_claim_confirmation',
        status: 'EVM_CLAIM_BROADCAST',
        target: `0x${'44'.repeat(32)}`,
        code: 'EVM_CLAIM_NOT_FOUND',
        error: `Claim transaction not found: 0x${'44'.repeat(32)}`,
        count: 2,
        firstSeenAt: '2026-03-28T23:59:00.000Z',
        lastSeenAt: '2026-03-29T00:00:00.000Z',
      },
    },
    {
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'44'.repeat(32)}`,
      retryKey: `swap-1:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'44'.repeat(32)}`,
      code: 'EVM_CLAIM_NOT_FOUND',
      error: `Claim transaction not found: 0x${'44'.repeat(32)}`,
    },
  );

  assert.equal(result.swapId, 'swap-1');
  assert.equal(result.advanced, false);
  assert.equal(result.previousStatus, 'EVM_CLAIM_BROADCAST');
  assert.equal(result.nextStatus, 'EVM_CLAIM_BROADCAST');
  assert.equal(result.phase, 'evm');
  assert.equal(result.nextAction, 'run watch');
  assert.equal(result.outcome, 'in_progress');
  assert.equal(result.watchRecommended, true);
  assert.equal(result.manualActionRequired, false);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.retrySummary, {
    active: true,
    stalled: false,
    warningCode: undefined,
    retryKey: `swap-1:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'44'.repeat(32)}`,
    phase: 'evm_claim_confirmation',
    code: 'EVM_CLAIM_NOT_FOUND',
    target: `0x${'44'.repeat(32)}`,
    count: 2,
    firstSeenAt: '2026-03-28T23:59:00.000Z',
    lastSeenAt: '2026-03-29T00:00:00.000Z',
  });
  assert.deepEqual(result.retryState, {
    retryKey: `swap-1:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'44'.repeat(32)}`,
    phase: 'evm_claim_confirmation',
    status: 'EVM_CLAIM_BROADCAST',
    target: `0x${'44'.repeat(32)}`,
    code: 'EVM_CLAIM_NOT_FOUND',
    error: `Claim transaction not found: 0x${'44'.repeat(32)}`,
    count: 2,
    firstSeenAt: '2026-03-28T23:59:00.000Z',
    lastSeenAt: '2026-03-29T00:00:00.000Z',
  });
  assert.deepEqual(result.retryable, {
    phase: 'evm_claim_confirmation',
    status: 'EVM_CLAIM_BROADCAST',
    target: `0x${'44'.repeat(32)}`,
    retryKey: `swap-1:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'44'.repeat(32)}`,
    code: 'EVM_CLAIM_NOT_FOUND',
    error: `Claim transaction not found: 0x${'44'.repeat(32)}`,
  });
});

test('presentWatchResult marks when watcher advanced the swap status', () => {
  const previous: SwapRecord = {
    swapId: 'swap-1',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'44'.repeat(32)}`,
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
  };

  const result = presentWatchResult(
    previous,
    {
      ...previous,
      status: 'EVM_CLAIM_CONFIRMED',
    },
  );

  assert.equal(result.advanced, true);
  assert.equal(result.previousStatus, 'EVM_CLAIM_BROADCAST');
  assert.equal(result.nextStatus, 'EVM_CLAIM_CONFIRMED');
  assert.equal(result.phase, 'evm');
  assert.equal(result.nextAction, 'run symbol-proof');
  assert.equal(result.watchRecommended, false);
  assert.equal(result.manualActionRequired, true);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.retrySummary, {
    active: false,
    stalled: false,
    warningCode: undefined,
  });
  assert.equal(result.retryable, undefined);
});

test('action presenters include previous and next status audit fields', () => {
  const base: SwapRecord = {
    swapId: 'swap-1',
    status: 'EVM_HTLC_LOCKED',
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmLockTxHash: `0x${'11'.repeat(32)}`,
    evmClaimTxHash: `0x${'22'.repeat(32)}`,
    evmRefundTxHash: `0x${'33'.repeat(32)}`,
    symbolLockTxHash: 'a'.repeat(64),
    symbolProofTxHash: 'b'.repeat(64),
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
  };

  assert.equal(presentEvmLockResult(base).previousStatus, 'EVM_HTLC_PREPARED');
  assert.equal(presentEvmLockResult(base).nextStatus, 'EVM_HTLC_LOCKED');
  assert.equal(presentEvmLockResult(base).evmChainId, 61);
  assert.deepEqual(presentEvmLockResult(base).retrySummary, {
    active: false,
    stalled: false,
    warningCode: undefined,
  });
  assert.deepEqual(presentEvmLockResult(base).warnings, []);

  assert.equal(
    presentEvmClaimResult({ ...base, status: 'EVM_CLAIM_BROADCAST' }).previousStatus,
    'EVM_HTLC_CONFIRMED',
  );
  assert.equal(
    presentEvmRefundResult({ ...base, status: 'EVM_REFUND_BROADCAST' }).previousStatus,
    'EVM_HTLC_LOCKED',
  );
  assert.equal(
    presentSymbolLockResult({ ...base, status: 'SYMBOL_LOCK_ANNOUNCED' }).previousStatus,
    'SYMBOL_LOCK_BUILT',
  );
  assert.equal(
    presentSymbolProofResult({ ...base, status: 'SYMBOL_PROOF_ANNOUNCED' }).previousStatus,
    'EVM_CLAIM_CONFIRMED',
  );
  assert.deepEqual(
    presentSymbolLockResult({ ...base, status: 'SYMBOL_LOCK_ANNOUNCED' }).retrySummary,
    {
      active: false,
      stalled: false,
      warningCode: undefined,
    },
  );
  assert.deepEqual(
    presentSymbolLockResult({ ...base, status: 'SYMBOL_LOCK_ANNOUNCED' }).warnings,
    [],
  );
});

test('action presenters mirror persisted stalled retry warnings', () => {
  const base: SwapRecord = {
    swapId: 'swap-action-retry',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'22'.repeat(32)}`,
    symbolProofTxHash: 'b'.repeat(64),
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
    retryState: {
      retryKey: 'swap-action-retry:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: '0xabc',
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 3,
      firstSeenAt: '2026-03-28T23:00:00.000Z',
      lastSeenAt: '2026-03-29T00:00:00.000Z',
    },
  };

  const evmResult = presentEvmClaimResult(base);
  assert.deepEqual(evmResult.retrySummary, {
    active: true,
    stalled: true,
    warningCode: 'WATCH_RETRY_STALLED',
    retryKey: 'swap-action-retry:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
    phase: 'evm_claim_confirmation',
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    target: '0xabc',
    count: 3,
    firstSeenAt: '2026-03-28T23:00:00.000Z',
    lastSeenAt: '2026-03-29T00:00:00.000Z',
  });
  assert.deepEqual(evmResult.warnings, ['WATCH_RETRY_STALLED']);

  const symbolResult = presentSymbolProofResult({
    ...base,
    status: 'SYMBOL_PROOF_ANNOUNCED',
  });
  assert.deepEqual(symbolResult.retrySummary, {
    active: true,
    stalled: true,
    warningCode: 'WATCH_RETRY_STALLED',
    retryKey: 'swap-action-retry:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
    phase: 'evm_claim_confirmation',
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    target: '0xabc',
    count: 3,
    firstSeenAt: '2026-03-28T23:00:00.000Z',
    lastSeenAt: '2026-03-29T00:00:00.000Z',
  });
  assert.deepEqual(symbolResult.warnings, ['WATCH_RETRY_STALLED']);
});

test('action presenters keep retry summary fields in stable key order', () => {
  const base: SwapRecord = {
    swapId: 'swap-action-order',
    status: 'EVM_HTLC_LOCKED',
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmLockTxHash: `0x${'11'.repeat(32)}`,
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
  };

  assert.deepEqual(Object.keys(presentEvmLockResult(base)), [
    'swapId',
    'status',
    'previousStatus',
    'nextStatus',
    'evmChainId',
    'evmHtlcContractAddress',
    'retrySummary',
    'warnings',
    'evmLockTxHash',
  ]);
  assert.deepEqual(Object.keys(presentSymbolLockResult({
    ...base,
    status: 'SYMBOL_LOCK_ANNOUNCED',
    symbolLockTxHash: 'a'.repeat(64),
  })), [
    'swapId',
    'status',
    'previousStatus',
    'nextStatus',
    'symbolNodeUrl',
    'symbolRecipientAddress',
    'retrySummary',
    'warnings',
    'symbolLockTxHash',
  ]);
});

test('presentStatusResult includes derived phase, next action, and terminal flag', () => {
  const record: SwapRecord = {
    swapId: 'swap-1',
    status: 'EVM_CLAIM_CONFIRMED',
    secretHex: '11'.repeat(32),
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
  };

  const result = presentStatusResult(record);
  assert.equal(result.phase, 'evm');
  assert.equal(result.nextAction, 'run symbol-proof');
  assert.equal(result.terminal, false);
  assert.equal(result.outcome, 'in_progress');
  assert.equal(result.watchRecommended, false);
  assert.equal(result.manualActionRequired, true);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.retrySummary, {
    active: false,
    stalled: false,
    warningCode: undefined,
  });
});

test('presentStatusResult distinguishes completed and failed terminal outcomes', () => {
  const completed = presentStatusResult({
    swapId: 'swap-completed',
    status: 'COMPLETED',
    secretHex: '11'.repeat(32),
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
  });
  const failed = presentStatusResult({
    swapId: 'swap-failed',
    status: 'FAILED',
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
    error: 'something broke',
  });

  assert.equal(completed.terminal, true);
  assert.equal(completed.outcome, 'completed');
  assert.equal(completed.manualActionRequired, false);
  assert.equal(completed.watchRecommended, false);

  assert.equal(failed.terminal, true);
  assert.equal(failed.outcome, 'failed');
  assert.equal(failed.manualActionRequired, true);
  assert.equal(failed.watchRecommended, false);
});

test('presentStatusResult keeps derived fields in stable key order', () => {
  const result = presentStatusResult({
    swapId: 'swap-order-status',
    status: 'EVM_CLAIM_CONFIRMED',
    secretHex: '11'.repeat(32),
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
  });

  assert.deepEqual(Object.keys(result).slice(-8), [
    'retrySummary',
    'warnings',
    'phase',
    'nextAction',
    'terminal',
    'outcome',
    'watchRecommended',
    'manualActionRequired',
  ]);
});

test('presentStatusResult includes persisted retryState when present', () => {
  const result = presentStatusResult({
    swapId: 'swap-status-retry',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
    retryState: {
      retryKey: 'swap-status-retry:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:none',
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 4,
      firstSeenAt: '2026-03-28T23:00:00.000Z',
      lastSeenAt: '2026-03-29T00:00:00.000Z',
    },
  });

  const retryState = result.retryState as { count: number; code: string };
  assert.equal(retryState.count, 4);
  assert.equal(retryState.code, 'EVM_CLAIM_READ_UNAVAILABLE');
  assert.deepEqual(result.warnings, ['WATCH_RETRY_STALLED']);
  assert.deepEqual(result.retrySummary, {
    active: true,
    stalled: true,
    warningCode: 'WATCH_RETRY_STALLED',
    retryKey: 'swap-status-retry:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:none',
    phase: 'evm_claim_confirmation',
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    target: undefined,
    count: 4,
    firstSeenAt: '2026-03-28T23:00:00.000Z',
    lastSeenAt: '2026-03-29T00:00:00.000Z',
  });
});

test('presentWatchResult keeps watch-specific fields in stable key order', () => {
  const previous: SwapRecord = {
    swapId: 'swap-order-watch',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '22'.repeat(32),
    evmSwapIdHex: `0x${'33'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'A'.repeat(64),
    symbolEpochAdjustment: 1,
    symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
    symbolMosaicIdHex: '72c0212e67a08bce',
    symbolAmountRelative: '1',
    symbolDurationBlocks: 100,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    evmClaimTxHash: `0x${'44'.repeat(32)}`,
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
  };
  const result = presentWatchResult(previous, previous);

  assert.deepEqual(Object.keys(result).slice(-12), [
    'retrySummary',
    'warnings',
    'phase',
    'nextAction',
    'terminal',
    'outcome',
    'watchRecommended',
    'manualActionRequired',
    'advanced',
    'previousStatus',
    'nextStatus',
    'retryable',
  ]);
});

test('presentListStalledResult keeps count-first output shape and sorts stalled swaps by retry count', () => {
  const result = presentListStalledResult([
    {
      swapId: 'swap-lower-count',
      status: 'SYMBOL_LOCK_ANNOUNCED',
      secretHashHex: '22'.repeat(32),
      evmSwapIdHex: `0x${'33'.repeat(32)}`,
      symbolNodeUrl: 'http://localhost:3000',
      symbolNetworkType: 152,
      symbolGenerationHash: 'A'.repeat(64),
      symbolEpochAdjustment: 1,
      symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
      symbolMosaicIdHex: '72c0212e67a08bce',
      symbolAmountRelative: '1',
      symbolDurationBlocks: 100,
      symbolLockTxHash: '44'.repeat(32),
      evmRpcUrl: 'http://localhost:8545',
      evmChainId: 61,
      evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
      evmTokenAddress: '0x2222222222222222222222222222222222222222',
      evmAmount: '500',
      evmRefundTimestamp: 1000,
      evmAliceAddress: '0x3333333333333333333333333333333333333333',
      evmBobAddress: '0x4444444444444444444444444444444444444444',
      createdAt: '2026-03-29T00:00:00.000Z',
      updatedAt: '2026-03-30T00:00:00.000Z',
      retryState: {
        retryKey: 'swap-lower-count:symbol_lock_confirmation:SYMBOL_CONFIRMED_TX_UNAVAILABLE:lock-hash',
        phase: 'symbol_lock_confirmation',
        status: 'SYMBOL_LOCK_ANNOUNCED',
        target: 'lock-hash',
        code: 'SYMBOL_CONFIRMED_TX_UNAVAILABLE',
        error: 'temporary symbol read failure',
        count: 4,
        firstSeenAt: '2026-03-29T23:50:00.000Z',
        lastSeenAt: '2026-03-30T00:00:00.000Z',
      },
    },
    {
      swapId: 'swap-higher-count',
      status: 'EVM_CLAIM_BROADCAST',
      secretHashHex: '23'.repeat(32),
      evmSwapIdHex: `0x${'34'.repeat(32)}`,
      symbolNodeUrl: 'http://localhost:3000',
      symbolNetworkType: 152,
      symbolGenerationHash: 'B'.repeat(64),
      symbolEpochAdjustment: 1,
      symbolRecipientAddress: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
      symbolMosaicIdHex: '72c0212e67a08bce',
      symbolAmountRelative: '1',
      symbolDurationBlocks: 100,
      evmRpcUrl: 'http://localhost:8545',
      evmChainId: 61,
      evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
      evmTokenAddress: '0x2222222222222222222222222222222222222222',
      evmAmount: '500',
      evmRefundTimestamp: 1000,
      evmAliceAddress: '0x3333333333333333333333333333333333333333',
      evmBobAddress: '0x4444444444444444444444444444444444444444',
      createdAt: '2026-03-30T00:30:00.000Z',
      updatedAt: '2026-03-30T01:00:00.000Z',
      retryState: {
        retryKey: 'swap-higher-count:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:claim-hash',
        phase: 'evm_claim_confirmation',
        status: 'EVM_CLAIM_BROADCAST',
        target: 'claim-hash',
        code: 'EVM_CLAIM_READ_UNAVAILABLE',
        error: 'temporary claim read failure',
        count: 6,
        firstSeenAt: '2026-03-30T00:50:00.000Z',
        lastSeenAt: '2026-03-30T01:00:00.000Z',
      },
    },
  ] as SwapRecord[], [], {}, '2026-03-31T09:00:00.000Z');

  assert.deepEqual(Object.keys(result), ['generatedAt', 'storeStats', 'appliedFilters', 'count', 'swaps', 'errors']);
  assert.equal(result.generatedAt, '2026-03-31T09:00:00.000Z');
  assert.deepEqual(result.storeStats, {
    scannedRecords: 2,
    corruptFiles: 0,
    matchedBeforeLimit: 2,
    oldestRetryFirstSeenAt: '2026-03-29T23:50:00.000Z',
    newestRetryLastSeenAt: '2026-03-30T01:00:00.000Z',
    oldestRetryPhase: 'symbol_lock_confirmation',
    newestRetryPhase: 'evm_claim_confirmation',
    distinctRetryPhases: ['evm_claim_confirmation', 'symbol_lock_confirmation'],
    distinctRetryStatuses: ['EVM_CLAIM_BROADCAST', 'SYMBOL_LOCK_ANNOUNCED'],
    hasMultiPhaseBacklog: true,
    hasMultiStatusBacklog: true,
    minRetryCount: 4,
    maxRetryCount: 6,
    oldestRetryStatus: 'SYMBOL_LOCK_ANNOUNCED',
    newestRetryStatus: 'EVM_CLAIM_BROADCAST',
    oldestRetryAgeSeconds: 119400,
    newestRetryAgeSeconds: 115200,
    oldestUpdatedAt: '2026-03-30T00:00:00.000Z',
    newestUpdatedAt: '2026-03-30T01:00:00.000Z',
    oldestUpdatedAgeSeconds: 118800,
    newestUpdatedAgeSeconds: 115200,
  });
  assert.deepEqual(result.appliedFilters, { countOnly: false });
  assert.equal(result.count, 2);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    (result.swaps as Array<{ swapId: string }>).map((swap) => swap.swapId),
    ['swap-higher-count', 'swap-lower-count'],
  );
  assert.deepEqual(Object.keys((result.swaps as Array<Record<string, unknown>>)[0]).slice(-8), [
    'retrySummary',
    'warnings',
    'phase',
    'nextAction',
    'terminal',
    'outcome',
    'watchRecommended',
    'manualActionRequired',
  ]);
});
