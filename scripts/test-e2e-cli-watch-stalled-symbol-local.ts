import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { runWatchCommand } from '../src/cli/commands/watch.js';
import { RetryableSwapError } from '../src/domain/errors.js';
import { FileSwapStore } from '../src/infra/fs-store.js';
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
  const previousEvmMinConfirmations = process.env.EVM_MIN_CONFIRMATIONS;
  const previousSymbolMinConfirmations = process.env.SYMBOL_MIN_CONFIRMATIONS;
  const previousSymbolMaxRollbackBlocks = process.env.SYMBOL_MAX_ROLLBACK_BLOCKS;
  let output = '';
  const originalWrite = process.stdout.write;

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
          `Unable to fetch Symbol confirmed transaction: simulated cli watch stalled symbol read failure for ${hash}`,
        );
      },
      async getChainHeight(): Promise<number> {
        return 100;
      },
    };

    await runWatchers(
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

    await runWatchers(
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

    process.env.SWAP_DATA_DIR = context.tempDir;
    process.env.EVM_MIN_CONFIRMATIONS = '7';
    process.env.SYMBOL_MIN_CONFIRMATIONS = '40';
    process.env.SYMBOL_MAX_ROLLBACK_BLOCKS = '40';

    process.stdout.write = ((chunk: string | Uint8Array) => {
      output += String(chunk);
      return true;
    }) as typeof process.stdout.write;

    await runWatchCommand(
      ['--swap-id', record.swapId],
      {
        createStore: (dataDir: string) => new FileSwapStore(dataDir),
        createEvmClient: () => context.evmClient as never,
        createSymbolWatcher: () => retryableSymbolWatcher as never,
        createClock: () => context.clock,
      },
    );
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
    if (previousEvmMinConfirmations === undefined) {
      delete process.env.EVM_MIN_CONFIRMATIONS;
    } else {
      process.env.EVM_MIN_CONFIRMATIONS = previousEvmMinConfirmations;
    }
    if (previousSymbolMinConfirmations === undefined) {
      delete process.env.SYMBOL_MIN_CONFIRMATIONS;
    } else {
      process.env.SYMBOL_MIN_CONFIRMATIONS = previousSymbolMinConfirmations;
    }
    if (previousSymbolMaxRollbackBlocks === undefined) {
      delete process.env.SYMBOL_MAX_ROLLBACK_BLOCKS;
    } else {
      process.env.SYMBOL_MAX_ROLLBACK_BLOCKS = previousSymbolMaxRollbackBlocks;
    }
    await context.cleanup();
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, 'watch');
  assert.equal(parsed.data.status, 'SYMBOL_LOCK_ANNOUNCED');
  assert.deepEqual(parsed.data.warnings, ['WATCH_RETRY_STALLED']);
  assert.equal(parsed.data.retrySummary.active, true);
  assert.equal(parsed.data.retrySummary.stalled, true);
  assert.equal(parsed.data.retrySummary.warningCode, 'WATCH_RETRY_STALLED');
  assert.equal(parsed.data.retrySummary.phase, 'symbol_lock_confirmation');
  assert.equal(parsed.data.retryState.count, 3);
  assert.equal(parsed.data.retryable.code, 'SYMBOL_CONFIRMED_TX_UNAVAILABLE');
  assert.equal(parsed.data.retryable.target, SYMBOL_LOCK_TX_HASH);

  console.log(JSON.stringify({
    ok: true,
    command: parsed.command,
    swapId: parsed.data.swapId,
    warnings: parsed.data.warnings,
    retrySummary: parsed.data.retrySummary,
  }, null, 2));
}

await main();
