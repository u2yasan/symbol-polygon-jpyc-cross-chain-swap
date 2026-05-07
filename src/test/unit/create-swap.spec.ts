import test from 'node:test';
import assert from 'node:assert/strict';
import { createSwap } from '../../app/create-swap.js';
import { ValidationError } from '../../domain/errors.js';
import { FileSwapStore } from '../../infra/fs-store.js';
import type { CreateSwapEnv } from '../../config/env.js';

const env: CreateSwapEnv = {
  SYMBOL_NODE_URL: 'http://localhost:3000',
  SYMBOL_GENERATION_HASH: 'A'.repeat(64),
  SYMBOL_EPOCH_ADJUSTMENT: 1,
  SYMBOL_NETWORK_TYPE: 152,
  BOB_SYMBOL_ADDRESS: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
  EVM_RPC_URL: 'http://localhost:8545',
  EVM_CHAIN_ID: 61,
  EVM_HTLC_CONTRACT_ADDRESS: '0x1111111111111111111111111111111111111111',
  EVM_ERC20_TOKEN_ADDRESS: '0x2222222222222222222222222222222222222222',
  ALICE_EVM_ADDRESS: '0x3333333333333333333333333333333333333333',
  BOB_EVM_ADDRESS: '0x4444444444444444444444444444444444444444',
  EVM_MIN_CONFIRMATIONS: 7,
  SYMBOL_MIN_CONFIRMATIONS: 40,
  SYMBOL_MAX_ROLLBACK_BLOCKS: 40,
  CREATE_REQUIRE_HTLC_VERIFICATION: false,
  SWAP_DATA_DIR: './tmp-test-data',
};

test('createSwap builds an Polygon/JPYC swap record without persisting the raw preimage', async () => {
  const store = new FileSwapStore('./tmp-test-data');
  const clock = { now: () => new Date('2026-03-29T00:00:00.000Z') };

  const { record, proofHex } = await createSwap(
    {
      symbolAmountRelative: '1000000',
      erc20Amount: '500000000000000000',
    },
    env,
    clock,
  );

  assert.equal(record.status, 'INIT');
  assert.equal(record.evmChainId, 61);
  assert.equal(record.evmAmount, '500000000000000000');
  assert.equal(record.evmRefundSeconds, 7200);
  assert.equal(record.evmRefundTimestamp, undefined);
  assert.match(record.evmSwapIdHex, /^0x[0-9a-f]{64}$/);
  assert.equal(record.proofHex, undefined);
  assert.match(proofHex, /^[0-9a-f]{64}$/);
  await assert.rejects(() => store.load(record.swapId));
});

test('createSwap rejects unsafe timeout configurations where Symbol expires too close to EVM refund time', async () => {
  const clock = { now: () => new Date('2026-03-29T00:00:00.000Z') };

  await assert.rejects(
    () => createSwap(
      {
        symbolAmountRelative: '1000000',
        erc20Amount: '500000000000000000',
        symbolDurationBlocks: 100,
        evmRefundSeconds: 3000,
      },
      env,
      clock,
    ),
    (error: unknown) =>
      error instanceof ValidationError
      && error.message.includes('Unsafe swap timeout configuration'),
  );
});
