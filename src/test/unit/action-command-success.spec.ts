import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileSwapStore } from '../../infra/fs-store.js';
import { runSymbolLockCommand } from '../../cli/commands/symbol-lock.js';
import { runEvmLockCommand } from '../../cli/commands/evm-lock.js';
import { runEvmClaimCommand } from '../../cli/commands/evm-claim.js';
import { runEvmRefundCommand } from '../../cli/commands/evm-refund.js';
import { runSymbolProofCommand } from '../../cli/commands/symbol-proof.js';
import type { SwapRecord } from '../../domain/types.js';
import { hash256Hex } from '../../symbol/symbol-encoder.js';

function baseRecord(overrides: Partial<SwapRecord> = {}): SwapRecord {
  return {
    swapId: 'swap-1',
    status: 'INIT',
    proofHex: '11'.repeat(32),
    secretHashHex: hash256Hex('11'.repeat(32)),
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
    evmRefundSeconds: 3600,
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: '2026-03-30T00:00:00.000Z',
    updatedAt: '2026-03-30T00:00:00.000Z',
    retryState: {
      retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
      phase: 'evm_claim_confirmation',
      status: 'EVM_CLAIM_BROADCAST',
      target: '0xabc',
      code: 'EVM_CLAIM_READ_UNAVAILABLE',
      error: 'temporary claim read failure',
      count: 3,
      firstSeenAt: '2026-03-29T23:00:00.000Z',
      lastSeenAt: '2026-03-29T23:05:00.000Z',
    },
    ...overrides,
  } satisfies SwapRecord;
}

function captureStdout() {
  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  return {
    restore() {
      process.stdout.write = originalWrite;
    },
    parse() {
      return JSON.parse(output);
    },
  };
}

function assertStalledWarningEnvelope(parsed: any, command: string) {
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, command);
  assert.deepEqual(parsed.data.warnings, ['WATCH_RETRY_STALLED']);
  assert.equal(parsed.data.retrySummary.active, true);
  assert.equal(parsed.data.retrySummary.stalled, true);
  assert.equal(parsed.data.retrySummary.warningCode, 'WATCH_RETRY_STALLED');
}

test('runSymbolLockCommand includes retry warning context in success envelope', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-lock-success-'));
  const store = new FileSwapStore(swapDataDir);
  await store.save(baseRecord());
  const stdout = captureStdout();

  try {
    await runSymbolLockCommand(
      ['--swap-id', 'swap-1'],
      {
        loadEnv: () => ({
          SWAP_DATA_DIR: swapDataDir,
          ALICE_SYMBOL_PRIVATE_KEY: 'A'.repeat(64),
        } as never),
        createStore: (dir: string) => new FileSwapStore(dir),
        createClock: () => ({ now: () => new Date('2026-03-30T00:10:00.000Z') }),
        lockSwap: async () => ({
          ...baseRecord(),
          status: 'SYMBOL_LOCK_ANNOUNCED',
          symbolLockTxHash: 'a'.repeat(64),
        } as never),
      },
    );
  } finally {
    stdout.restore();
  }

  const parsed = stdout.parse();
  assertStalledWarningEnvelope(parsed, 'symbol-lock');
});

test('runEvmLockCommand includes retry warning context in success envelope', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'evm-lock-success-'));
  const store = new FileSwapStore(swapDataDir);
  await store.save(baseRecord({ status: 'SYMBOL_LOCK_CONFIRMED' }));
  const stdout = captureStdout();
  const previousEnv = {
    SWAP_DATA_DIR: process.env.SWAP_DATA_DIR,
    EVM_RPC_URL: process.env.EVM_RPC_URL,
    EVM_CHAIN_ID: process.env.EVM_CHAIN_ID,
    EVM_HTLC_CONTRACT_ADDRESS: process.env.EVM_HTLC_CONTRACT_ADDRESS,
    BOB_EVM_PRIVATE_KEY: process.env.BOB_EVM_PRIVATE_KEY,
  };
  process.env.SWAP_DATA_DIR = swapDataDir;
  process.env.EVM_RPC_URL = 'http://localhost:8545';
  process.env.EVM_CHAIN_ID = '61';
  process.env.EVM_HTLC_CONTRACT_ADDRESS = '0x1111111111111111111111111111111111111111';
  process.env.BOB_EVM_PRIVATE_KEY = '0x' + '55'.repeat(32);

  try {
    await runEvmLockCommand(
      ['--swap-id', 'swap-1'],
      {
        createStore: (dir: string) => new FileSwapStore(dir),
        createEvmClient: () => ({
          async assertExpectedContractBytecode() {},
          async getSignerAddress() {
            return '0x4444444444444444444444444444444444444444';
          },
          async getLockPrerequisiteStatus() {
            return {
              amount: '500',
              balance: '500',
              allowance: '500',
              spenderAddress: '0x1111111111111111111111111111111111111111',
              hasEnoughBalance: true,
              hasEnoughAllowance: true,
              hasEnoughNativeGas: true,
              estimatedGasCostWei: '1',
              nativeBalanceWei: '2',
            };
          },
          async lock() {
            return `0x${'11'.repeat(32)}`;
          },
        }) as never,
        createClock: () => ({ now: () => new Date('2026-03-30T00:10:00.000Z') }),
      },
    );
  } finally {
    stdout.restore();
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }

  const parsed = stdout.parse();
  assertStalledWarningEnvelope(parsed, 'evm-lock');
});

test('runEvmClaimCommand includes retry warning context in success envelope', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'evm-claim-success-'));
  const store = new FileSwapStore(swapDataDir);
  await store.save(baseRecord({ status: 'EVM_HTLC_CONFIRMED' }));
  const stdout = captureStdout();

  try {
    await runEvmClaimCommand(
      ['--swap-id', 'swap-1'],
      {
        loadEnv: () => ({
          SWAP_DATA_DIR: swapDataDir,
          EVM_RPC_URL: 'http://localhost:8545',
          EVM_CHAIN_ID: 61,
          EVM_HTLC_CONTRACT_ADDRESS: '0x1111111111111111111111111111111111111111',
          ALICE_EVM_PRIVATE_KEY: '0x' + '66'.repeat(32),
        } as never),
        createStore: (dir: string) => new FileSwapStore(dir),
        createProofStore: () => ({
          async loadProof() {
            return '11'.repeat(32);
          },
          async saveProof() {},
          async deleteProof() {},
          getPath() {
            return '/tmp/secret.json';
          },
        }) as never,
        createEvmClient: () => ({
          async assertExpectedContractBytecode() {},
          async getSignerAddress() {
            return '0x3333333333333333333333333333333333333333';
          },
          async getClaimPrerequisiteStatus() {
            return {
              hasEnoughNativeGas: true,
              estimatedGasCostWei: '1',
              nativeBalanceWei: '2',
            };
          },
          async claim() {
            return `0x${'22'.repeat(32)}`;
          },
        }) as never,
        createClock: () => ({ now: () => new Date('2026-03-30T00:10:00.000Z') }),
      },
    );
  } finally {
    stdout.restore();
  }

  const parsed = stdout.parse();
  assertStalledWarningEnvelope(parsed, 'evm-claim');
});

test('runEvmRefundCommand includes retry warning context in success envelope', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'evm-refund-success-'));
  const store = new FileSwapStore(swapDataDir);
  await store.save(baseRecord({ status: 'EVM_HTLC_CONFIRMED', evmRefundTimestamp: 1000 }));
  const stdout = captureStdout();
  const previousEnv = {
    SWAP_DATA_DIR: process.env.SWAP_DATA_DIR,
    EVM_RPC_URL: process.env.EVM_RPC_URL,
    EVM_CHAIN_ID: process.env.EVM_CHAIN_ID,
    EVM_HTLC_CONTRACT_ADDRESS: process.env.EVM_HTLC_CONTRACT_ADDRESS,
    BOB_EVM_PRIVATE_KEY: process.env.BOB_EVM_PRIVATE_KEY,
  };
  process.env.SWAP_DATA_DIR = swapDataDir;
  process.env.EVM_RPC_URL = 'http://localhost:8545';
  process.env.EVM_CHAIN_ID = '61';
  process.env.EVM_HTLC_CONTRACT_ADDRESS = '0x1111111111111111111111111111111111111111';
  process.env.BOB_EVM_PRIVATE_KEY = '0x' + '55'.repeat(32);

  try {
    await runEvmRefundCommand(
      ['--swap-id', 'swap-1'],
      {
        createStore: (dir: string) => new FileSwapStore(dir),
        createEvmClient: () => ({
          async getCurrentTimestamp() {
            return 1000;
          },
          async assertExpectedContractBytecode() {},
          async getSignerAddress() {
            return '0x4444444444444444444444444444444444444444';
          },
          async getRefundPrerequisiteStatus() {
            return {
              hasEnoughNativeGas: true,
              estimatedGasCostWei: '1',
              nativeBalanceWei: '2',
            };
          },
          async refund() {
            return `0x${'33'.repeat(32)}`;
          },
        }) as never,
        createClock: () => ({ now: () => new Date('2026-03-30T00:10:00.000Z') }),
      },
    );
  } finally {
    stdout.restore();
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }

  const parsed = stdout.parse();
  assertStalledWarningEnvelope(parsed, 'evm-refund');
});

test('runSymbolProofCommand includes retry warning context in success envelope', async () => {
  const swapDataDir = mkdtempSync(join(tmpdir(), 'symbol-proof-success-'));
  const store = new FileSwapStore(swapDataDir);
  await store.save(baseRecord({ status: 'EVM_CLAIM_CONFIRMED' }));
  const stdout = captureStdout();

  try {
    await runSymbolProofCommand(
      ['--swap-id', 'swap-1'],
      {
        loadEnv: () => ({
          SWAP_DATA_DIR: swapDataDir,
          BOB_SYMBOL_PRIVATE_KEY: 'B'.repeat(64),
        } as never),
        createStore: (dir: string) => new FileSwapStore(dir),
        createClock: () => ({ now: () => new Date('2026-03-30T00:10:00.000Z') }),
        proveSwap: async () => ({
          ...baseRecord({ status: 'EVM_CLAIM_CONFIRMED' }),
          status: 'SYMBOL_PROOF_ANNOUNCED',
          symbolProofTxHash: 'b'.repeat(64),
        } as never),
      },
    );
  } finally {
    stdout.restore();
  }

  const parsed = stdout.parse();
  assertStalledWarningEnvelope(parsed, 'symbol-proof');
});
