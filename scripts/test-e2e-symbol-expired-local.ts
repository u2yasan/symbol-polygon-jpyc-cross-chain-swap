import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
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
        symbolDurationBlocks: 150,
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
    assert.equal(record.status, 'SYMBOL_LOCK_ANNOUNCED');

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
    assert.equal(record.symbolLockConfirmedHeight, 100);

    context.symbolWatcher.setChainHeight(250);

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

    assert.equal(record.status, 'SYMBOL_EXPIRED');
    assert.equal(record.proofHex, undefined);

    const persisted = await context.store.load(record.swapId);
    const bobBalance = await context.token.balanceOf(context.bob.address);
    const aliceBalance = await context.token.balanceOf(context.alice.address);
    const htlcBalance = await context.token.balanceOf(context.htlcAddress);

    assert.equal(persisted.status, 'SYMBOL_EXPIRED');
    assert.equal(persisted.error, undefined);
    assert.equal(persisted.evmLockTxHash, undefined);
    assert.equal(bobBalance.toString(), ERC20_AMOUNT);
    assert.equal(aliceBalance.toString(), '0');
    assert.equal(htlcBalance.toString(), '0');

    console.log(JSON.stringify({
      ok: true,
      status: persisted.status,
      swapId: persisted.swapId,
      symbolLockTxHash: persisted.symbolLockTxHash,
      symbolLockConfirmedHeight: persisted.symbolLockConfirmedHeight,
      symbolDurationBlocks: persisted.symbolDurationBlocks,
      finalChainHeight: 250,
    }, null, 2));
  } finally {
    await context.cleanup();
  }
}

await main();
