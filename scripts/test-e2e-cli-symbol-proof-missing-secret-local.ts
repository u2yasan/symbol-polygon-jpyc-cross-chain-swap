import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { claimEvmSwap } from '../src/app/claim-evm.js';
import { createSwap } from '../src/app/create-swap.js';
import { lockEvmSwap } from '../src/app/lock-evm.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { runSymbolProofCommand } from '../src/cli/commands/symbol-proof.js';
import { formatCliError } from '../src/cli/error.js';
import {
  ALICE_EVM_PRIVATE_KEY,
  ALICE_SYMBOL_PRIVATE_KEY,
  BOB_EVM_PRIVATE_KEY,
  BOB_SYMBOL_PRIVATE_KEY,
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
  const previousEnv = {
    SWAP_DATA_DIR: process.env.SWAP_DATA_DIR,
    BOB_SYMBOL_PRIVATE_KEY: process.env.BOB_SYMBOL_PRIVATE_KEY,
  };
  let stderrOutput = '';
  const originalWrite = process.stderr.write;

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

    record = await claimEvmSwap(
      record.swapId,
      context.store,
      context.evmClient as never,
      context.clock,
      ALICE_EVM_PRIVATE_KEY,
      async () => proofHex,
    );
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
    assert.ok(record.proofHex);

    await context.store.save({
      ...record,
      proofHex: undefined,
    });

    process.env.SWAP_DATA_DIR = context.tempDir;
    process.env.BOB_SYMBOL_PRIVATE_KEY = BOB_SYMBOL_PRIVATE_KEY;

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runSymbolProofCommand(['--swap-id', record.swapId]);
      assert.fail('runSymbolProofCommand should have thrown on missing secret');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const persisted = await context.store.load(record.swapId);
    assert.equal(persisted.status, 'FAILED');
    assert.equal(persisted.symbolProofTxHash, undefined);
    assert.match(String(persisted.error), /requires a private key and the revealed EVM claim proof/);

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'VALIDATION_ERROR');
    assert.equal(parsed.name, 'ValidationError');
    assert.match(parsed.message, /Symbol proof requires a private key and the revealed EVM claim proof/);
    assert.equal(parsed.context.phase, 'validate_inputs');
    assert.equal(parsed.context.status, 'EVM_CLAIM_CONFIRMED');
    assert.equal(parsed.context.symbolNodeUrl, context.env.SYMBOL_NODE_URL);

    console.log(JSON.stringify({
      ok: true,
      command: 'symbol-proof',
      errorCode: parsed.code,
      phase: parsed.context.phase,
      status: parsed.context.status,
    }, null, 2));
  } finally {
    process.stderr.write = originalWrite;
    if (previousEnv.SWAP_DATA_DIR === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousEnv.SWAP_DATA_DIR;
    }
    if (previousEnv.BOB_SYMBOL_PRIVATE_KEY === undefined) {
      delete process.env.BOB_SYMBOL_PRIVATE_KEY;
    } else {
      process.env.BOB_SYMBOL_PRIVATE_KEY = previousEnv.BOB_SYMBOL_PRIVATE_KEY;
    }
    await context.cleanup();
  }
}

await main();
