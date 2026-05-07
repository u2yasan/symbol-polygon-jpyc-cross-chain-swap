import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockEvmSwap } from '../src/app/lock-evm.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { refundEvmSwap } from '../src/app/refund-evm.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { RetryableSwapError } from '../src/domain/errors.js';
import {
  ALICE_SYMBOL_PRIVATE_KEY,
  BOB_EVM_PRIVATE_KEY,
  ERC20_AMOUNT,
  SYMBOL_AMOUNT,
  SYMBOL_LOCK_TX_HASH,
  createSignedSymbolTx,
  setupLocalE2eContext,
} from './e2e-local-helpers.ts';

const connection = await network.connect({ network: 'hardhatMainnet', chainType: 'l1' });
const { ethers } = connection;

async function main(): Promise<void> {
  const context = await setupLocalE2eContext(ethers);
  try {
    const created = await createSwap(
      {
        symbolAmountRelative: SYMBOL_AMOUNT,
        erc20Amount: ERC20_AMOUNT,
        evmRefundSeconds: 3600,
      },
      context.env,
      context.clock,
    );
    let record = created.record;
    await context.store.save(record);
    assert.equal(record.status, 'INIT');

    record = await lockSymbolSwap(
      record.swapId,
      context.store,
      context.clock,
      async () => createSignedSymbolTx(SYMBOL_LOCK_TX_HASH),
      ALICE_SYMBOL_PRIVATE_KEY,
    );
    context.symbolWatcher.confirm(SYMBOL_LOCK_TX_HASH, 100);
    context.symbolWatcher.setChainHeight(100);

    ({ record } = await runWatchers(
      {
        swapId: record.swapId,
        evmMinConfirmations: 1,
        symbolMinConfirmations: 1,
      },
      context.store,
      context.evmClient as never,
      context.symbolWatcher,
      context.clock,
    ));
    assert.equal(record.status, 'SYMBOL_LOCK_CONFIRMED');

    record = await lockEvmSwap(record.swapId, context.store, context.evmClient as never, context.clock, BOB_EVM_PRIVATE_KEY);
    ({ record } = await runWatchers(
      {
        swapId: record.swapId,
        evmMinConfirmations: 1,
        symbolMinConfirmations: 1,
      },
      context.store,
      context.evmClient as never,
      context.symbolWatcher,
      context.clock,
    ));
    assert.equal(record.status, 'EVM_HTLC_CONFIRMED');

    await assert.rejects(
      refundEvmSwap(record.swapId, context.store, context.evmClient as never, context.clock, BOB_EVM_PRIVATE_KEY),
      (error: unknown) => {
        assert.ok(error instanceof RetryableSwapError);
        assert.equal(error.code, 'EVM_REFUND_NOT_YET_ELIGIBLE');
        assert.match(error.message, /not yet eligible/i);
        return true;
      },
    );

    const persisted = await context.store.load(record.swapId);
    const tokenAddress = (await context.token.getAddress()).toLowerCase();
    const bobBalance = await context.token.balanceOf(context.bob.address);
    const htlcBalance = await context.token.balanceOf(context.htlcAddress);

    assert.equal(persisted.status, 'EVM_HTLC_CONFIRMED');
    assert.equal(persisted.error, undefined);
    assert.equal(persisted.evmRefundTxHash, undefined);
    assert.equal(bobBalance.toString(), '0');
    assert.equal(htlcBalance.toString(), ERC20_AMOUNT);

    console.log(JSON.stringify({
      ok: true,
      status: persisted.status,
      swapId: persisted.swapId,
      tokenAddress,
      htlcAddress: context.htlcAddress,
      expectedErrorCode: 'EVM_REFUND_NOT_YET_ELIGIBLE',
      persistedStatusAfterFailure: persisted.status,
    }, null, 2));
  } finally {
    await context.cleanup();
  }
}

await main();
