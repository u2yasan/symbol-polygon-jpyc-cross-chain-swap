import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStatusCommand } from '../../cli/commands/status.js';
import { FileSwapStore } from '../../infra/fs-store.js';

test('runStatusCommand writes derived operator status fields in CLI envelope', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-status-command-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  process.env.SWAP_DATA_DIR = swapDataDir;

  await store.save({
    swapId: 'swap-status-command-1',
    status: 'EVM_CLAIM_CONFIRMED',
    proofHex: '11'.repeat(32),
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

  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runStatusCommand(['--swap-id', 'swap-status-command-1']);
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
  assert.equal(parsed.command, 'status');
  assert.equal(parsed.data.swapId, 'swap-status-command-1');
  assert.equal(parsed.data.phase, 'evm');
  assert.equal(parsed.data.nextAction, 'run symbol-proof');
  assert.equal(parsed.data.outcome, 'in_progress');
  assert.equal(parsed.data.watchRecommended, false);
  assert.equal(parsed.data.manualActionRequired, true);
  assert.equal(parsed.data.terminal, false);
  assert.deepEqual(parsed.data.warnings, []);
  assert.equal(parsed.data.retrySummary.active, false);
  assert.equal(parsed.data.retrySummary.stalled, false);
  assert.equal(parsed.data.retrySummary.warningCode, undefined);
});

test('runStatusCommand surfaces stalled retry warning codes from persisted retry state', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-polygon-status-command-stalled-'));
  const store = new FileSwapStore(swapDataDir);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  process.env.SWAP_DATA_DIR = swapDataDir;

  await store.save({
    swapId: 'swap-status-command-stalled',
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
      retryKey: `swap-status-command-stalled:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0x${'44'.repeat(32)}`,
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: `0x${'44'.repeat(32)}`,
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 4,
      firstSeenAt: '2026-03-29T23:50:00.000Z',
      lastSeenAt: '2026-03-30T00:00:00.000Z',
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
    await runStatusCommand(['--swap-id', 'swap-status-command-stalled']);
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
  }

  const parsed = JSON.parse(output);
  assert.deepEqual(parsed.data.warnings, ['WATCH_RETRY_STALLED']);
  assert.equal(parsed.data.retrySummary.active, true);
  assert.equal(parsed.data.retrySummary.stalled, true);
  assert.equal(parsed.data.retrySummary.warningCode, 'WATCH_RETRY_STALLED');
});
