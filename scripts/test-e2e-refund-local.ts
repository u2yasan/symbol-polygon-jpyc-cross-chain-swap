import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockEvmSwap } from '../src/app/lock-evm.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { refundEvmSwap } from '../src/app/refund-evm.js';
import { runWatchers } from '../src/app/run-watchers.js';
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

    record = await lockEvmSwap(record.swapId, context.store, context.evmClient as never, context.clock, BOB_EVM_PRIVATE_KEY);
    assert.equal(record.status, 'EVM_HTLC_LOCKED');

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

    await ethers.provider.send('evm_setNextBlockTimestamp', [record.evmRefundTimestamp + 1]);
    await ethers.provider.send('evm_mine', []);

    record = await refundEvmSwap(record.swapId, context.store, context.evmClient as never, context.clock, BOB_EVM_PRIVATE_KEY);
    assert.equal(record.status, 'EVM_REFUND_BROADCAST');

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
    assert.equal(record.status, 'EVM_REFUND_CONFIRMED');
    assert.equal(record.proofHex, undefined);

    const tokenAddress = (await context.token.getAddress()).toLowerCase();
    const aliceBalance = await context.token.balanceOf(context.alice.address);
    const bobBalance = await context.token.balanceOf(context.bob.address);
    const htlcBalance = await context.token.balanceOf(context.htlcAddress);

    assert.equal(aliceBalance.toString(), '0');
    assert.equal(bobBalance.toString(), ERC20_AMOUNT);
    assert.equal(htlcBalance.toString(), '0');

    console.log(JSON.stringify({
      ok: true,
      status: record.status,
      swapId: record.swapId,
      tokenAddress,
      htlcAddress: context.htlcAddress,
      evmLockTxHash: record.evmLockTxHash,
      evmRefundTxHash: record.evmRefundTxHash,
      symbolLockTxHash: record.symbolLockTxHash,
    }, null, 2));
  } finally {
    await context.cleanup();
  }
}

await main();
