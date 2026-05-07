import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { RetryableSwapError } from '../src/domain/errors.js';
import {
  ALICE_SYMBOL_PRIVATE_KEY,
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
      },
      context.env,
      context.clock,
    );
    let record = created.record;
    await context.store.save(record);

    record = await lockSymbolSwap(
      record.swapId,
      context.store,
      context.clock,
      async () => createSignedSymbolTx(SYMBOL_LOCK_TX_HASH),
      ALICE_SYMBOL_PRIVATE_KEY,
    );
    assert.equal(record.status, 'SYMBOL_LOCK_ANNOUNCED');

    const retryableSymbolWatcher = {
      async getConfirmedTransaction(hash: string): Promise<{ confirmed: boolean; height?: number }> {
        throw new RetryableSwapError(
          'SYMBOL_CONFIRMED_TX_UNAVAILABLE',
          `Unable to fetch Symbol confirmed transaction: simulated e2e watcher read failure for ${hash}`,
        );
      },
      async getChainHeight(): Promise<number> {
        return 100;
      },
    };

    const result = await runWatchers(
      {
        swapId: record.swapId,
        evmMinConfirmations: 1,
        symbolMinConfirmations: 1,
      },
      context.store,
      context.evmClient as never,
      retryableSymbolWatcher as never,
      context.clock,
    );

    assert.equal(result.record.status, 'SYMBOL_LOCK_ANNOUNCED');
    assert.deepEqual(result.retryable, {
      phase: 'symbol_lock_confirmation',
      status: 'SYMBOL_LOCK_ANNOUNCED',
      target: SYMBOL_LOCK_TX_HASH,
      retryKey: `${record.swapId}:symbol_lock_confirmation:SYMBOL_CONFIRMED_TX_UNAVAILABLE:${SYMBOL_LOCK_TX_HASH}`,
      code: 'SYMBOL_CONFIRMED_TX_UNAVAILABLE',
      error: `Unable to fetch Symbol confirmed transaction: simulated e2e watcher read failure for ${SYMBOL_LOCK_TX_HASH}`,
    });

    const persisted = await context.store.load(record.swapId);
    const bobBalance = await context.token.balanceOf(context.bob.address);
    const htlcBalance = await context.token.balanceOf(context.htlcAddress);

    assert.equal(persisted.status, 'SYMBOL_LOCK_ANNOUNCED');
    assert.equal(persisted.error, undefined);
    assert.equal(persisted.symbolLockTxHash, SYMBOL_LOCK_TX_HASH);
    assert.equal(bobBalance.toString(), ERC20_AMOUNT);
    assert.equal(htlcBalance.toString(), '0');

    console.log(JSON.stringify({
      ok: true,
      status: persisted.status,
      swapId: persisted.swapId,
      retryable: result.retryable,
      symbolLockTxHash: persisted.symbolLockTxHash,
    }, null, 2));
  } finally {
    await context.cleanup();
  }
}

await main();
