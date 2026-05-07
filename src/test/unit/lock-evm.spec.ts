import test from 'node:test';
import assert from 'node:assert/strict';
import { lockEvmSwap } from '../../app/lock-evm.js';
import { FileSwapStore } from '../../infra/fs-store.js';
import { ValidationError } from '../../domain/errors.js';

test('lockEvmSwap rejects when ERC20 allowance is insufficient', async () => {
  const store = new FileSwapStore('./tmp-test-lock-evm');
  const now = new Date('2026-03-29T00:00:00.000Z');
  const clock = { now: () => now };

  await store.save({
    swapId: 'swap-lock-1',
    status: 'SYMBOL_LOCK_CONFIRMED',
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
    symbolLockConfirmedHeight: 1,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundSeconds: 3600,
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });

  const evmClient = {
    async assertExpectedContractBytecode() {
      return {
        contractAddress: '0x1111111111111111111111111111111111111111',
        actualBytecodeHash: '0xabc',
        expectedBytecodeHash: '0xabc',
        matches: true,
      };
    },
    async getSignerAddress() {
      return '0x4444444444444444444444444444444444444444';
    },
    async getLockPrerequisiteStatus() {
      return {
        ownerAddress: '0x4444444444444444444444444444444444444444',
        tokenAddress: '0x2222222222222222222222222222222222222222',
        spenderAddress: '0x1111111111111111111111111111111111111111',
        amount: '500',
        allowance: '0',
        balance: '1000',
        nativeBalanceWei: '1000000000000000000',
        estimatedGasLimit: '100000',
        estimatedGasPriceWei: '1',
        estimatedGasCostWei: '100000',
        hasEnoughAllowance: false,
        hasEnoughBalance: true,
        hasEnoughNativeGas: true,
      };
    },
    async lock() {
      return '0xdeadbeef';
    },
  };

  await assert.rejects(
    () => lockEvmSwap('swap-lock-1', store, evmClient as never, clock, '0x' + '55'.repeat(32)),
    (error: unknown) =>
      error instanceof ValidationError
      && error.message.includes('Insufficient ERC20 allowance'),
  );
});

test('lockEvmSwap rejects when native gas balance is insufficient', async () => {
  const store = new FileSwapStore('./tmp-test-lock-evm-native');
  const now = new Date('2026-03-29T00:00:00.000Z');
  const clock = { now: () => now };

  await store.save({
    swapId: 'swap-lock-2',
    status: 'SYMBOL_LOCK_CONFIRMED',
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
    symbolLockConfirmedHeight: 1,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundSeconds: 3600,
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });

  const evmClient = {
    async assertExpectedContractBytecode() {
      return {
        contractAddress: '0x1111111111111111111111111111111111111111',
        actualBytecodeHash: '0xabc',
        expectedBytecodeHash: '0xabc',
        matches: true,
      };
    },
    async getSignerAddress() {
      return '0x4444444444444444444444444444444444444444';
    },
    async getLockPrerequisiteStatus() {
      return {
        ownerAddress: '0x4444444444444444444444444444444444444444',
        tokenAddress: '0x2222222222222222222222222222222222222222',
        spenderAddress: '0x1111111111111111111111111111111111111111',
        amount: '500',
        allowance: '500',
        balance: '1000',
        nativeBalanceWei: '1000',
        estimatedGasLimit: '100000',
        estimatedGasPriceWei: '100',
        estimatedGasCostWei: '10000000',
        hasEnoughAllowance: true,
        hasEnoughBalance: true,
        hasEnoughNativeGas: false,
      };
    },
    async lock() {
      return '0xdeadbeef';
    },
  };

  await assert.rejects(
    () => lockEvmSwap('swap-lock-2', store, evmClient as never, clock, '0x' + '55'.repeat(32)),
    (error: unknown) =>
      error instanceof ValidationError
      && error.message.includes('Insufficient native gas balance'),
  );
});

test('lockEvmSwap rejects when configured HTLC bytecode is untrusted', async () => {
  const store = new FileSwapStore('./tmp-test-lock-evm-bytecode');
  const now = new Date('2026-03-29T00:00:00.000Z');
  const clock = { now: () => now };

  await store.save({
    swapId: 'swap-lock-3',
    status: 'SYMBOL_LOCK_CONFIRMED',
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
    symbolLockConfirmedHeight: 1,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
    evmRefundSeconds: 3600,
    evmRefundTimestamp: 1000,
    evmAliceAddress: '0x3333333333333333333333333333333333333333',
    evmBobAddress: '0x4444444444444444444444444444444444444444',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });

  const evmClient = {
    async assertExpectedContractBytecode() {
      throw new ValidationError('Configured HTLC bytecode mismatch: address=0x111 actual=0xdead expected=0xbeef');
    },
    async getSignerAddress() {
      return '0x4444444444444444444444444444444444444444';
    },
    async getLockPrerequisiteStatus() {
      throw new Error('should not be reached');
    },
    async lock() {
      throw new Error('should not be reached');
    },
  };

  await assert.rejects(
    () => lockEvmSwap('swap-lock-3', store, evmClient as never, clock, '0x' + '55'.repeat(32)),
    (error: unknown) =>
      error instanceof ValidationError
      && error.message.includes('Configured HTLC bytecode mismatch'),
  );
});
