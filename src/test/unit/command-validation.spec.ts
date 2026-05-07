import test from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError } from '../../domain/errors.js';
import { claimEvmSwap } from '../../app/claim-evm.js';
import { lockSymbolSwap } from '../../app/lock-symbol.js';
import { proveSymbolSwap } from '../../app/prove-symbol.js';
import { FileSwapStore } from '../../infra/fs-store.js';

test('claimEvmSwap rejects missing secret as validation error', async () => {
  const store = new FileSwapStore('./tmp-test-claim-evm-missing-secret');
  const now = new Date('2026-03-30T00:00:00.000Z');
  const clock = { now: () => now };

  await store.save({
    swapId: 'swap-claim-missing-secret',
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

  await assert.rejects(
    claimEvmSwap(
      'swap-claim-missing-secret',
      store,
      {} as never,
      clock,
      '0x' + '55'.repeat(32),
      async () => {
        throw new ValidationError('Local claim proof material is missing for swap swap-claim-missing-secret');
      },
    ),
    (error: unknown) => error instanceof ValidationError && error.message.includes('Local claim proof material is missing'),
  );
});

test('lockSymbolSwap rejects missing symbol private key as validation error', async () => {
  const store = new FileSwapStore('./tmp-test-symbol-lock-missing-key');
  const now = new Date('2026-03-30T00:00:00.000Z');
  const clock = { now: () => now };

  await store.save({
    swapId: 'swap-symbol-lock-missing-key',
    status: 'INIT',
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
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });

  await assert.rejects(
    lockSymbolSwap('swap-symbol-lock-missing-key', store, clock),
    (error: unknown) => error instanceof ValidationError && error.message.includes('Symbol private key is required'),
  );
});

test('proveSymbolSwap rejects missing key or secret as validation error', async () => {
  const store = new FileSwapStore('./tmp-test-symbol-proof-missing-input');
  const now = new Date('2026-03-30T00:00:00.000Z');
  const clock = { now: () => now };

  await store.save({
    swapId: 'swap-symbol-proof-missing-input',
    status: 'EVM_CLAIM_CONFIRMED',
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
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });

  await assert.rejects(
    proveSymbolSwap('swap-symbol-proof-missing-input', store, clock),
    (error: unknown) => error instanceof ValidationError && error.message.includes('requires a private key and the revealed EVM claim proof'),
  );
});
