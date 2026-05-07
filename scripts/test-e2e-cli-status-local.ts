import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { runStatusCommand } from '../src/cli/commands/status.js';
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
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  let output = '';
  const originalWrite = process.stdout.write;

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

    process.env.SWAP_DATA_DIR = context.tempDir;
    process.stdout.write = ((chunk: string | Uint8Array) => {
      output += String(chunk);
      return true;
    }) as typeof process.stdout.write;

    await runStatusCommand(['--swap-id', record.swapId]);
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
    await context.cleanup();
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, 'status');
  assert.equal(parsed.data.status, 'SYMBOL_EXPIRED');
  assert.equal(parsed.data.phase, 'terminal');
  assert.equal(parsed.data.nextAction, 'none');
  assert.equal(parsed.data.terminal, true);
    assert.equal(parsed.data.outcome, 'expired');
    assert.equal(parsed.data.watchRecommended, false);
    assert.equal(parsed.data.manualActionRequired, false);

  console.log(JSON.stringify({
    ok: true,
    command: parsed.command,
    swapId: parsed.data.swapId,
    status: parsed.data.status,
    outcome: parsed.data.outcome,
    terminal: parsed.data.terminal,
  }, null, 2));
}

await main();
