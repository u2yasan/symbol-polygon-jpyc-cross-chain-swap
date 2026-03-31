import test from 'node:test';
import assert from 'node:assert/strict';
import { EvmHtlcClient } from '../../evm/client.js';
import { RetryableSwapError } from '../../domain/errors.js';

function createClient(): EvmHtlcClient {
  return new EvmHtlcClient({
    rpcUrl: 'http://localhost:8545',
    chainId: 61,
    contractAddress: '0x1111111111111111111111111111111111111111',
  });
}

test('isTransactionConfirmed wraps provider read failures as retryable', async () => {
  const client = createClient();
  (client as unknown as { provider: unknown }).provider = {
    async getTransactionReceipt() {
      throw new Error('rpc timeout');
    },
  };

  await assert.rejects(
    client.isTransactionConfirmed(`0x${'11'.repeat(32)}`, 1),
    (error: unknown) => {
      assert.ok(error instanceof RetryableSwapError);
      assert.equal(error.code, 'EVM_CONFIRMATION_CHECK_UNAVAILABLE');
      assert.match(error.message, /Unable to check EVM transaction confirmation/);
      assert.match(error.message, /rpc timeout/);
      return true;
    },
  );
});

test('extractSecretFromClaimTransaction wraps provider read failures as retryable', async () => {
  const client = createClient();
  (client as unknown as { provider: unknown }).provider = {
    async getTransaction() {
      throw new Error('rpc unavailable');
    },
  };

  await assert.rejects(
    client.extractSecretFromClaimTransaction(`0x${'22'.repeat(32)}`),
    (error: unknown) => {
      assert.ok(error instanceof RetryableSwapError);
      assert.equal(error.code, 'EVM_CLAIM_READ_UNAVAILABLE');
      assert.match(error.message, /Unable to read claim transaction/);
      assert.match(error.message, /rpc unavailable/);
      return true;
    },
  );
});

test('getCurrentTimestamp rejects invalid block timestamp as retryable', async () => {
  const client = createClient();
  (client as unknown as { provider: unknown }).provider = {
    async getBlock() {
      return { timestamp: 'invalid' };
    },
  };

  await assert.rejects(
    client.getCurrentTimestamp(),
    (error: unknown) => {
      assert.ok(error instanceof RetryableSwapError);
      assert.equal(error.code, 'EVM_BLOCK_TIMESTAMP_INVALID');
      assert.match(error.message, /Latest EVM block has invalid timestamp/);
      return true;
    },
  );
});

test('isTransactionConfirmed rejects inconsistent receipt height as retryable', async () => {
  const client = createClient();
  (client as unknown as { provider: unknown }).provider = {
    async getTransactionReceipt() {
      return { blockNumber: 100 };
    },
    async getBlockNumber() {
      return 99;
    },
  };

  await assert.rejects(
    client.isTransactionConfirmed(`0x${'33'.repeat(32)}`, 1),
    (error: unknown) => {
      assert.ok(error instanceof RetryableSwapError);
      assert.equal(error.code, 'EVM_CONFIRMATION_HEIGHT_INCONSISTENT');
      assert.match(error.message, /current block 99 below receipt block 100/);
      return true;
    },
  );
});
