import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { claimEvmSwap } from '../src/app/claim-evm.js';
import { lockEvmSwap } from '../src/app/lock-evm.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { proveSymbolSwap } from '../src/app/prove-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import {
  ALICE_EVM_PRIVATE_KEY,
  ALICE_SYMBOL_PRIVATE_KEY,
  BOB_EVM_PRIVATE_KEY,
  BOB_SYMBOL_PRIVATE_KEY,
  ERC20_AMOUNT,
  SYMBOL_AMOUNT,
  SYMBOL_LOCK_TX_HASH,
  SYMBOL_PROOF_TX_HASH,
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
    const proofHex = created.proofHex;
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

    record = await claimEvmSwap(
      record.swapId,
      context.store,
      context.evmClient as never,
      context.clock,
      ALICE_EVM_PRIVATE_KEY,
      async () => proofHex,
    );
    assert.equal(record.status, 'EVM_CLAIM_BROADCAST');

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
    assert.equal(record.status, 'EVM_CLAIM_CONFIRMED');
    assert.equal(record.proofHex?.length, 64);

    record = await proveSymbolSwap(
      record.swapId,
      context.store,
      context.clock,
      async () => createSignedSymbolTx(SYMBOL_PROOF_TX_HASH),
      BOB_SYMBOL_PRIVATE_KEY,
    );
    assert.equal(record.status, 'SYMBOL_PROOF_ANNOUNCED');
    context.symbolWatcher.confirm(SYMBOL_PROOF_TX_HASH, 101);
    context.symbolWatcher.setChainHeight(101);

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
    assert.equal(record.status, 'COMPLETED');

    const tokenAddress = (await context.token.getAddress()).toLowerCase();
    const aliceBalance = await context.token.balanceOf(context.alice.address);
    const bobBalance = await context.token.balanceOf(context.bob.address);
    const htlcBalance = await context.token.balanceOf(context.htlcAddress);

    assert.equal(aliceBalance.toString(), ERC20_AMOUNT);
    assert.equal(bobBalance.toString(), '0');
    assert.equal(htlcBalance.toString(), '0');
    assert.equal(record.proofHex, undefined);

    console.log(JSON.stringify({
      ok: true,
      status: record.status,
      swapId: record.swapId,
      tokenAddress,
      htlcAddress: context.htlcAddress,
      evmLockTxHash: record.evmLockTxHash,
      evmClaimTxHash: record.evmClaimTxHash,
      symbolLockTxHash: record.symbolLockTxHash,
      symbolProofTxHash: record.symbolProofTxHash,
    }, null, 2));
  } finally {
    await context.cleanup();
  }
}

await main();
