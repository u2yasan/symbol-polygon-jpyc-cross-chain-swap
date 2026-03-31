import test from 'node:test';
import assert from 'node:assert/strict';
import { createSwap } from '../../app/create-swap.js';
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
  CREATE_REQUIRE_HTLC_VERIFICATION: false,
  SWAP_DATA_DIR: './tmp-test-data',
};

test('createSwap persists an ETC/ERC20 swap record', async () => {
  const store = new FileSwapStore('./tmp-test-data');
  const clock = { now: () => new Date('2026-03-29T00:00:00.000Z') };

  const record = await createSwap(
    {
      symbolAmountRelative: '1000000',
      erc20Amount: '500000000000000000',
    },
    env,
    store,
    clock,
  );

  assert.equal(record.status, 'INIT');
  assert.equal(record.evmChainId, 61);
  assert.equal(record.evmAmount, '500000000000000000');
  assert.match(record.evmSwapIdHex, /^0x[0-9a-f]{64}$/);
});
