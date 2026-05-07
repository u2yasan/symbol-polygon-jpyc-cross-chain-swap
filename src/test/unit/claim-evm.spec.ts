import test from 'node:test';
import assert from 'node:assert/strict';
import { claimEvmSwap } from '../../app/claim-evm.js';
import { FileSwapStore } from '../../infra/fs-store.js';
import { ValidationError } from '../../domain/errors.js';
import { hash256Hex } from '../../symbol/symbol-encoder.js';

test('claimEvmSwap rejects when native gas balance is insufficient', async () => {
  const store = new FileSwapStore('./tmp-test-claim-evm-native');
  const now = new Date('2026-03-29T00:00:00.000Z');
  const clock = { now: () => now };

  await store.save({
    swapId: 'swap-claim-1',
    status: 'EVM_HTLC_LOCKED',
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
    symbolLockConfirmedHeight: 1,
    evmRpcUrl: 'http://localhost:8545',
    evmChainId: 61,
    evmHtlcContractAddress: '0x1111111111111111111111111111111111111111',
    evmTokenAddress: '0x2222222222222222222222222222222222222222',
    evmAmount: '500',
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
      return '0x3333333333333333333333333333333333333333';
    },
    async getClaimPrerequisiteStatus() {
      return {
        ownerAddress: '0x3333333333333333333333333333333333333333',
        nativeBalanceWei: '1000',
        estimatedGasLimit: '100000',
        estimatedGasPriceWei: '100',
        estimatedGasCostWei: '10000000',
        hasEnoughNativeGas: false,
      };
    },
    async claim() {
      return '0xdeadbeef';
    },
  };

  await assert.rejects(
    () =>
      claimEvmSwap(
        'swap-claim-1',
        store,
        evmClient as never,
        clock,
        '0x' + '55'.repeat(32),
        async () => '11'.repeat(32),
      ),
    (error: unknown) =>
      error instanceof ValidationError
      && error.message.includes('Insufficient native gas balance for claim'),
  );
});
