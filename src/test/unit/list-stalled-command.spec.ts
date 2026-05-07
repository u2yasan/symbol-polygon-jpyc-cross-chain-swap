import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runListStalledCommand } from '../../cli/commands/list-stalled.js';
import { formatCliError } from '../../cli/error.js';
import { FileSwapStore } from '../../infra/fs-store.js';

test('runListStalledCommand returns only persisted stalled retry swaps ordered by retry count and recency', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-list-stalled-command-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  process.env.SWAP_DATA_DIR = swapDataDir;

  await store.save({
    swapId: 'swap-normal',
    status: 'EVM_HTLC_CONFIRMED',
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
    createdAt: '2026-03-30T00:00:00.000Z',
    updatedAt: '2026-03-30T00:00:00.000Z',
  });

  await store.save({
    swapId: 'swap-stalled-older',
    status: 'SYMBOL_LOCK_ANNOUNCED',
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
    symbolLockTxHash: '44'.repeat(32),
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    retryState: {
      retryKey: `swap-stalled-older:symbol_lock_confirmation:SYMBOL_CONFIRMED_TX_UNAVAILABLE:${'44'.repeat(32)}`,
      phase: 'symbol_lock_confirmation',
      status: 'SYMBOL_LOCK_ANNOUNCED',
      target: '44'.repeat(32),
      code: 'SYMBOL_CONFIRMED_TX_UNAVAILABLE',
      error: 'temporary symbol read failure',
      count: 4,
      firstSeenAt: '2026-03-29T23:50:00.000Z',
      lastSeenAt: '2026-03-30T00:00:00.000Z',
    },
    createdAt: '2026-03-29T23:00:00.000Z',
    updatedAt: '2026-03-30T00:00:00.000Z',
  });

  await store.save({
    swapId: 'swap-stalled-newer',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '24'.repeat(32),
    evmSwapIdHex: `0x${'35'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'C'.repeat(64),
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
    evmClaimTxHash: `0x${'55'.repeat(32)}`,
    retryState: {
      retryKey: `swap-stalled-newer:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0x${'55'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'55'.repeat(32)}`,
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 6,
      firstSeenAt: '2026-03-30T00:50:00.000Z',
      lastSeenAt: '2026-03-30T01:00:00.000Z',
    },
    createdAt: '2026-03-30T00:30:00.000Z',
    updatedAt: '2026-03-30T01:00:00.000Z',
  });

  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runListStalledCommand([], {
      now: () => new Date('2026-03-31T08:00:00.000Z'),
    });
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, 'list-stalled');
  assert.deepEqual(Object.keys(parsed.data), ['generatedAt', 'storeStats', 'appliedFilters', 'count', 'swaps', 'errors']);
  assert.equal(parsed.data.generatedAt, '2026-03-31T08:00:00.000Z');
  assert.deepEqual(parsed.data.storeStats, {
    scannedRecords: 3,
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
    oldestRetryAgeSeconds: 115800,
    newestRetryAgeSeconds: 111600,
    oldestUpdatedAt: '2026-03-30T00:00:00.000Z',
    newestUpdatedAt: '2026-03-30T01:00:00.000Z',
    oldestUpdatedAgeSeconds: 115200,
    newestUpdatedAgeSeconds: 111600,
  });
  assert.deepEqual(parsed.data.appliedFilters, { countOnly: false });
  assert.equal(parsed.data.count, 2);
  assert.deepEqual(parsed.data.errors, []);
  assert.deepEqual(
    parsed.data.swaps.map((swap: { swapId: string }) => swap.swapId),
    ['swap-stalled-newer', 'swap-stalled-older'],
  );
  assert.deepEqual(Object.keys(parsed.data.swaps[0]).slice(-8), [
    'retrySummary',
    'warnings',
    'phase',
    'nextAction',
    'terminal',
    'outcome',
    'watchRecommended',
    'manualActionRequired',
  ]);
  assert.deepEqual(parsed.data.swaps[0].warnings, ['WATCH_RETRY_STALLED']);
  assert.equal(parsed.data.swaps[0].retrySummary.count, 6);
  assert.equal(parsed.data.swaps[0].manualActionRequired, false);
  assert.deepEqual(parsed.data.swaps[1].warnings, ['WATCH_RETRY_STALLED']);
  assert.equal(parsed.data.swaps[1].retrySummary.count, 4);
  assert.equal(parsed.data.swaps[1].manualActionRequired, false);
});

test('runListStalledCommand reports corrupted records in errors and continues scanning', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-list-stalled-corrupt-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  process.env.SWAP_DATA_DIR = swapDataDir;

  await store.save({
    swapId: 'swap-stalled-only',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '24'.repeat(32),
    evmSwapIdHex: `0x${'35'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'C'.repeat(64),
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
    evmClaimTxHash: `0x${'55'.repeat(32)}`,
    retryState: {
      retryKey: `swap-stalled-only:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0x${'55'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'55'.repeat(32)}`,
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 6,
      firstSeenAt: '2026-03-30T00:50:00.000Z',
      lastSeenAt: '2026-03-30T01:00:00.000Z',
    },
    createdAt: '2026-03-30T00:30:00.000Z',
    updatedAt: '2026-03-30T01:00:00.000Z',
  });

  writeFileSync(store.getPath('swap-corrupted'), '{"swapId":', 'utf8');
  writeFileSync(store.getPath('swap-broken'), '{"swapId"', 'utf8');

  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runListStalledCommand([], {
      now: () => new Date('2026-03-31T08:10:00.000Z'),
    });
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.generatedAt, '2026-03-31T08:10:00.000Z');
  assert.deepEqual(parsed.data.storeStats, {
    scannedRecords: 1,
    corruptFiles: 2,
    matchedBeforeLimit: 1,
    oldestRetryFirstSeenAt: '2026-03-30T00:50:00.000Z',
    newestRetryLastSeenAt: '2026-03-30T01:00:00.000Z',
    oldestRetryPhase: 'evm_claim_confirmation',
    newestRetryPhase: 'evm_claim_confirmation',
    distinctRetryPhases: ['evm_claim_confirmation'],
    distinctRetryStatuses: ['EVM_CLAIM_BROADCAST'],
    hasMultiPhaseBacklog: false,
    hasMultiStatusBacklog: false,
    minRetryCount: 6,
    maxRetryCount: 6,
    oldestRetryStatus: 'EVM_CLAIM_BROADCAST',
    newestRetryStatus: 'EVM_CLAIM_BROADCAST',
    oldestRetryAgeSeconds: 112800,
    newestRetryAgeSeconds: 112200,
    oldestUpdatedAt: '2026-03-30T01:00:00.000Z',
    newestUpdatedAt: '2026-03-30T01:00:00.000Z',
    oldestUpdatedAgeSeconds: 112200,
    newestUpdatedAgeSeconds: 112200,
  });
  assert.deepEqual(parsed.data.appliedFilters, { countOnly: false });
  assert.equal(parsed.data.count, 1);
  assert.equal(parsed.data.swaps[0].swapId, 'swap-stalled-only');
  assert.equal(parsed.data.errors.length, 2);
  assert.deepEqual(
    parsed.data.errors.map((entry: { path: string }) => entry.path.split('/').pop()),
    ['swap-broken.json', 'swap-corrupted.json'],
  );
  assert.deepEqual(
    parsed.data.errors.map((entry: { swapId: string }) => entry.swapId),
    ['swap-broken', 'swap-corrupted'],
  );
  assert.equal(parsed.data.errors[0].code, 'STORE_CORRUPTION');
  assert.equal(parsed.data.errors[1].code, 'STORE_CORRUPTION');
});

test('runListStalledCommand applies --limit after stalled sort order', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-list-stalled-limit-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  process.env.SWAP_DATA_DIR = swapDataDir;

  await store.save({
    swapId: 'swap-stalled-one',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '24'.repeat(32),
    evmSwapIdHex: `0x${'35'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'C'.repeat(64),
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
    evmClaimTxHash: `0x${'55'.repeat(32)}`,
    retryState: {
      retryKey: `swap-stalled-one:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0x${'55'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'55'.repeat(32)}`,
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 6,
      firstSeenAt: '2026-03-30T00:50:00.000Z',
      lastSeenAt: '2026-03-30T01:00:00.000Z',
    },
    createdAt: '2026-03-30T00:30:00.000Z',
    updatedAt: '2026-03-30T01:00:00.000Z',
  });
  await store.save({
    swapId: 'swap-stalled-two',
    status: 'SYMBOL_LOCK_ANNOUNCED',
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
    symbolLockTxHash: '44'.repeat(32),
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    retryState: {
      retryKey: `swap-stalled-two:symbol_lock_confirmation:SYMBOL_CONFIRMED_TX_UNAVAILABLE:${'44'.repeat(32)}`,
      phase: 'symbol_lock_confirmation',
      status: 'SYMBOL_LOCK_ANNOUNCED',
      target: '44'.repeat(32),
      code: 'SYMBOL_CONFIRMED_TX_UNAVAILABLE',
      error: 'temporary symbol read failure',
      count: 4,
      firstSeenAt: '2026-03-29T23:50:00.000Z',
      lastSeenAt: '2026-03-30T00:00:00.000Z',
    },
    createdAt: '2026-03-29T23:00:00.000Z',
    updatedAt: '2026-03-30T00:00:00.000Z',
  });

  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runListStalledCommand(['--limit', '1', '--warning-code', 'WATCH_RETRY_STALLED'], {
      now: () => new Date('2026-03-31T08:20:00.000Z'),
    });
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.generatedAt, '2026-03-31T08:20:00.000Z');
  assert.deepEqual(parsed.data.storeStats, {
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
    oldestRetryAgeSeconds: 117000,
    newestRetryAgeSeconds: 112800,
    oldestUpdatedAt: '2026-03-30T00:00:00.000Z',
    newestUpdatedAt: '2026-03-30T01:00:00.000Z',
    oldestUpdatedAgeSeconds: 116400,
    newestUpdatedAgeSeconds: 112800,
  });
  assert.deepEqual(parsed.data.appliedFilters, {
    countOnly: false,
    limit: 1,
    warningCode: 'WATCH_RETRY_STALLED',
  });
  assert.equal(parsed.data.count, 1);
  assert.equal(parsed.data.swaps.length, 1);
  assert.equal(parsed.data.swaps[0].swapId, 'swap-stalled-one');
});

test('runListStalledCommand applies --updated-since to persisted stalled swaps', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-list-stalled-updated-since-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  process.env.SWAP_DATA_DIR = swapDataDir;

  await store.save({
    swapId: 'swap-stalled-old',
    status: 'SYMBOL_LOCK_ANNOUNCED',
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
    symbolLockTxHash: '44'.repeat(32),
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    retryState: {
      retryKey: `swap-stalled-old:symbol_lock_confirmation:SYMBOL_CONFIRMED_TX_UNAVAILABLE:${'44'.repeat(32)}`,
      phase: 'symbol_lock_confirmation',
      status: 'SYMBOL_LOCK_ANNOUNCED',
      target: '44'.repeat(32),
      code: 'SYMBOL_CONFIRMED_TX_UNAVAILABLE',
      error: 'temporary symbol read failure',
      count: 4,
      firstSeenAt: '2026-03-29T23:50:00.000Z',
      lastSeenAt: '2026-03-30T00:00:00.000Z',
    },
    createdAt: '2026-03-29T23:00:00.000Z',
    updatedAt: '2026-03-30T00:00:00.000Z',
  });

  await store.save({
    swapId: 'swap-stalled-new',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '24'.repeat(32),
    evmSwapIdHex: `0x${'35'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'C'.repeat(64),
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
    evmClaimTxHash: `0x${'55'.repeat(32)}`,
    retryState: {
      retryKey: `swap-stalled-new:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0x${'55'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'55'.repeat(32)}`,
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 6,
      firstSeenAt: '2026-03-30T00:50:00.000Z',
      lastSeenAt: '2026-03-30T01:00:00.000Z',
    },
    createdAt: '2026-03-30T00:30:00.000Z',
    updatedAt: '2026-03-30T01:00:00.000Z',
  });

  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runListStalledCommand(['--updated-since', '2026-03-30T00:30:00.000Z'], {
      now: () => new Date('2026-03-31T08:30:00.000Z'),
    });
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.generatedAt, '2026-03-31T08:30:00.000Z');
  assert.deepEqual(parsed.data.storeStats, {
    scannedRecords: 2,
    corruptFiles: 0,
    matchedBeforeLimit: 1,
    oldestRetryFirstSeenAt: '2026-03-30T00:50:00.000Z',
    newestRetryLastSeenAt: '2026-03-30T01:00:00.000Z',
    oldestRetryPhase: 'evm_claim_confirmation',
    newestRetryPhase: 'evm_claim_confirmation',
    distinctRetryPhases: ['evm_claim_confirmation'],
    distinctRetryStatuses: ['EVM_CLAIM_BROADCAST'],
    hasMultiPhaseBacklog: false,
    hasMultiStatusBacklog: false,
    minRetryCount: 6,
    maxRetryCount: 6,
    oldestRetryStatus: 'EVM_CLAIM_BROADCAST',
    newestRetryStatus: 'EVM_CLAIM_BROADCAST',
    oldestRetryAgeSeconds: 114000,
    newestRetryAgeSeconds: 113400,
    oldestUpdatedAt: '2026-03-30T01:00:00.000Z',
    newestUpdatedAt: '2026-03-30T01:00:00.000Z',
    oldestUpdatedAgeSeconds: 113400,
    newestUpdatedAgeSeconds: 113400,
  });
  assert.deepEqual(parsed.data.appliedFilters, {
    countOnly: false,
    updatedSince: '2026-03-30T00:30:00.000Z',
  });
  assert.equal(parsed.data.count, 1);
  assert.equal(parsed.data.swaps[0].swapId, 'swap-stalled-new');
});

test('runListStalledCommand supports --count-only for monitoring payloads', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-list-stalled-count-only-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  process.env.SWAP_DATA_DIR = swapDataDir;

  await store.save({
    swapId: 'swap-stalled-count-only',
    status: 'EVM_CLAIM_BROADCAST',
    secretHashHex: '24'.repeat(32),
    evmSwapIdHex: `0x${'35'.repeat(32)}`,
    symbolNodeUrl: 'http://localhost:3000',
    symbolNetworkType: 152,
    symbolGenerationHash: 'C'.repeat(64),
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
    evmClaimTxHash: `0x${'55'.repeat(32)}`,
    retryState: {
      retryKey: `swap-stalled-count-only:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0x${'55'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'55'.repeat(32)}`,
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 6,
      firstSeenAt: '2026-03-30T00:50:00.000Z',
      lastSeenAt: '2026-03-30T01:00:00.000Z',
    },
    createdAt: '2026-03-30T00:30:00.000Z',
    updatedAt: '2026-03-30T01:00:00.000Z',
  });

  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runListStalledCommand(['--count-only'], {
      now: () => new Date('2026-03-31T08:40:00.000Z'),
    });
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.deepEqual(Object.keys(parsed.data), ['generatedAt', 'storeStats', 'appliedFilters', 'count', 'errors']);
  assert.equal(parsed.data.generatedAt, '2026-03-31T08:40:00.000Z');
  assert.deepEqual(parsed.data.storeStats, {
    scannedRecords: 1,
    corruptFiles: 0,
    matchedBeforeLimit: 1,
    oldestRetryFirstSeenAt: '2026-03-30T00:50:00.000Z',
    newestRetryLastSeenAt: '2026-03-30T01:00:00.000Z',
    oldestRetryPhase: 'evm_claim_confirmation',
    newestRetryPhase: 'evm_claim_confirmation',
    distinctRetryPhases: ['evm_claim_confirmation'],
    distinctRetryStatuses: ['EVM_CLAIM_BROADCAST'],
    hasMultiPhaseBacklog: false,
    hasMultiStatusBacklog: false,
    minRetryCount: 6,
    maxRetryCount: 6,
    oldestRetryStatus: 'EVM_CLAIM_BROADCAST',
    newestRetryStatus: 'EVM_CLAIM_BROADCAST',
    oldestRetryAgeSeconds: 114600,
    newestRetryAgeSeconds: 114000,
    oldestUpdatedAt: '2026-03-30T01:00:00.000Z',
    newestUpdatedAt: '2026-03-30T01:00:00.000Z',
    oldestUpdatedAgeSeconds: 114000,
    newestUpdatedAgeSeconds: 114000,
  });
  assert.deepEqual(parsed.data.appliedFilters, { countOnly: true });
  assert.equal(parsed.data.count, 1);
  assert.equal(parsed.data.swaps, undefined);
  assert.deepEqual(parsed.data.errors, []);
});

test('runListStalledCommand rejects unsupported warning codes and invalid limits', async () => {
  await assert.rejects(
    () => runListStalledCommand(['--warning-code', 'NOT_REAL']),
    (error: unknown) => {
      assert.deepEqual(formatCliError(error), {
        error: true,
        retryable: false,
        code: 'INVALID_ARGUMENT',
        name: 'CliUsageError',
        message: '--warning-code must be WATCH_RETRY_STALLED',
      });
      return true;
    },
  );

  await assert.rejects(
    () => runListStalledCommand(['--limit', '0']),
    (error: unknown) => {
      assert.deepEqual(formatCliError(error), {
        error: true,
        retryable: false,
        code: 'INVALID_ARGUMENT',
        name: 'CliUsageError',
        message: '--limit must be a positive integer',
      });
      return true;
    },
  );

  await assert.rejects(
    () => runListStalledCommand(['--updated-since', 'not-a-date']),
    (error: unknown) => {
      assert.deepEqual(formatCliError(error), {
        error: true,
        retryable: false,
        code: 'INVALID_ARGUMENT',
        name: 'CliUsageError',
        message: '--updated-since must be an ISO-8601 timestamp',
      });
      return true;
    },
  );
});
