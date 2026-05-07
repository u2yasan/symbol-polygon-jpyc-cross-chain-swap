import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runWatchCommand } from '../../cli/commands/watch.js';
import { RetryableSwapError } from '../../domain/errors.js';
import { FileSwapStore } from '../../infra/fs-store.js';

test('runWatchCommand writes derived watcher fields and retryable context in CLI envelope', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-watch-command-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  const previousEvmMinConfirmations = process.env.EVM_MIN_CONFIRMATIONS;
  const previousSymbolMinConfirmations = process.env.SYMBOL_MIN_CONFIRMATIONS;
  const previousSymbolMaxRollbackBlocks = process.env.SYMBOL_MAX_ROLLBACK_BLOCKS;
  process.env.SWAP_DATA_DIR = swapDataDir;
  process.env.EVM_MIN_CONFIRMATIONS = '7';
  process.env.SYMBOL_MIN_CONFIRMATIONS = '40';
  process.env.SYMBOL_MAX_ROLLBACK_BLOCKS = '40';

  await store.save({
    swapId: 'swap-watch-command-1',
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
    createdAt: '2026-03-30T00:00:00.000Z',
    updatedAt: '2026-03-30T00:00:00.000Z',
  });

  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runWatchCommand(
      ['--swap-id', 'swap-watch-command-1'],
      {
        createStore: (dataDir: string) => new FileSwapStore(dataDir),
        createEvmClient: () => ({
          async isTransactionConfirmed() {
            return { confirmed: true, blockNumber: 100 };
          },
          async getCurrentTimestamp() {
            return 2000;
          },
          async extractProofFromClaimTransaction() {
            throw new RetryableSwapError(
              'EVM_CLAIM_NOT_FOUND',
              `Claim transaction not found: 0x${'44'.repeat(32)}`,
            );
          },
        }) as never,
        createSymbolWatcher: () => ({
          async getConfirmedTransaction() {
            return { confirmed: false };
          },
          async getChainHeight() {
            return 200;
          },
        }) as never,
        createClock: () => ({ now: () => new Date('2026-03-30T00:00:00.000Z') }),
      },
    );
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
    if (previousEvmMinConfirmations === undefined) {
      delete process.env.EVM_MIN_CONFIRMATIONS;
    } else {
      process.env.EVM_MIN_CONFIRMATIONS = previousEvmMinConfirmations;
    }
    if (previousSymbolMinConfirmations === undefined) {
      delete process.env.SYMBOL_MIN_CONFIRMATIONS;
    } else {
      process.env.SYMBOL_MIN_CONFIRMATIONS = previousSymbolMinConfirmations;
    }
    if (previousSymbolMaxRollbackBlocks === undefined) {
      delete process.env.SYMBOL_MAX_ROLLBACK_BLOCKS;
    } else {
      process.env.SYMBOL_MAX_ROLLBACK_BLOCKS = previousSymbolMaxRollbackBlocks;
    }
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, 'watch');
  assert.equal(parsed.data.swapId, 'swap-watch-command-1');
  assert.equal(parsed.data.phase, 'evm');
  assert.equal(parsed.data.nextAction, 'run watch');
  assert.equal(parsed.data.watchRecommended, true);
  assert.equal(parsed.data.manualActionRequired, false);
  assert.equal(parsed.data.advanced, false);
  assert.deepEqual(parsed.data.warnings, []);
  assert.equal(parsed.data.retrySummary.active, true);
  assert.equal(parsed.data.retrySummary.stalled, false);
  assert.equal(parsed.data.retrySummary.warningCode, undefined);
  assert.equal(parsed.data.retryState.count, 1);
  assert.equal(parsed.data.retryState.code, 'EVM_CLAIM_NOT_FOUND');
  assert.equal(parsed.data.retryable.code, 'EVM_CLAIM_NOT_FOUND');
});

test('runWatchCommand emits stalled warning when the same retry path repeats past the threshold', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-watch-command-stalled-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  const previousEvmMinConfirmations = process.env.EVM_MIN_CONFIRMATIONS;
  const previousSymbolMinConfirmations = process.env.SYMBOL_MIN_CONFIRMATIONS;
  const previousSymbolMaxRollbackBlocks = process.env.SYMBOL_MAX_ROLLBACK_BLOCKS;
  process.env.SWAP_DATA_DIR = swapDataDir;
  process.env.EVM_MIN_CONFIRMATIONS = '7';
  process.env.SYMBOL_MIN_CONFIRMATIONS = '40';
  process.env.SYMBOL_MAX_ROLLBACK_BLOCKS = '40';

  await store.save({
    swapId: 'swap-watch-command-stalled',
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
    retryState: {
      retryKey: `swap-watch-command-stalled:evm_claim_confirmation:EVM_CLAIM_NOT_FOUND:0x${'44'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'44'.repeat(32)}`,
      code: 'EVM_CLAIM_NOT_FOUND',
      error: `Claim transaction not found: 0x${'44'.repeat(32)}`,
      count: 2,
      firstSeenAt: '2026-03-29T23:58:00.000Z',
      lastSeenAt: '2026-03-29T23:59:00.000Z',
    },
    createdAt: '2026-03-30T00:00:00.000Z',
    updatedAt: '2026-03-30T00:00:00.000Z',
  });

  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runWatchCommand(
      ['--swap-id', 'swap-watch-command-stalled'],
      {
        createStore: (dataDir: string) => new FileSwapStore(dataDir),
        createEvmClient: () => ({
          async isTransactionConfirmed() {
            return { confirmed: true, blockNumber: 100 };
          },
          async getCurrentTimestamp() {
            return 2000;
          },
          async extractProofFromClaimTransaction() {
            throw new RetryableSwapError(
              'EVM_CLAIM_NOT_FOUND',
              `Claim transaction not found: 0x${'44'.repeat(32)}`,
            );
          },
        }) as never,
        createSymbolWatcher: () => ({
          async getConfirmedTransaction() {
            return { confirmed: false };
          },
          async getChainHeight() {
            return 200;
          },
        }) as never,
        createClock: () => ({ now: () => new Date('2026-03-30T00:00:00.000Z') }),
      },
    );
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
    if (previousEvmMinConfirmations === undefined) {
      delete process.env.EVM_MIN_CONFIRMATIONS;
    } else {
      process.env.EVM_MIN_CONFIRMATIONS = previousEvmMinConfirmations;
    }
    if (previousSymbolMinConfirmations === undefined) {
      delete process.env.SYMBOL_MIN_CONFIRMATIONS;
    } else {
      process.env.SYMBOL_MIN_CONFIRMATIONS = previousSymbolMinConfirmations;
    }
    if (previousSymbolMaxRollbackBlocks === undefined) {
      delete process.env.SYMBOL_MAX_ROLLBACK_BLOCKS;
    } else {
      process.env.SYMBOL_MAX_ROLLBACK_BLOCKS = previousSymbolMaxRollbackBlocks;
    }
  }

  const parsed = JSON.parse(output);
  assert.deepEqual(parsed.data.warnings, ['WATCH_RETRY_STALLED']);
  assert.equal(parsed.data.retrySummary.active, true);
  assert.equal(parsed.data.retrySummary.stalled, true);
  assert.equal(parsed.data.retrySummary.warningCode, 'WATCH_RETRY_STALLED');
  assert.equal(parsed.data.retryState.count, 3);
});
