import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { claimEvmSwap } from '../src/app/claim-evm.js';
import { lockEvmSwap } from '../src/app/lock-evm.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { runWatchCommand } from '../src/cli/commands/watch.js';
import { RetryableSwapError } from '../src/domain/errors.js';
import { FileSwapStore } from '../src/infra/fs-store.js';
import {
  ALICE_EVM_PRIVATE_KEY,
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
    assert.equal(record.status, 'EVM_CLAIM_BROADCAST');
    assert.ok(record.evmClaimTxHash);
    for (let i = 0; i < 6; i += 1) {
      await ethers.provider.send('evm_mine', []);
    }

    const retryableEvmClient = {
      assertExpectedContractBytecode: context.evmClient.assertExpectedContractBytecode.bind(context.evmClient),
      getSignerAddress: context.evmClient.getSignerAddress.bind(context.evmClient),
      getLockPrerequisiteStatus: context.evmClient.getLockPrerequisiteStatus.bind(context.evmClient),
      getClaimPrerequisiteStatus: context.evmClient.getClaimPrerequisiteStatus.bind(context.evmClient),
      getRefundPrerequisiteStatus: context.evmClient.getRefundPrerequisiteStatus.bind(context.evmClient),
      lock: context.evmClient.lock.bind(context.evmClient),
      claim: context.evmClient.claim.bind(context.evmClient),
      refund: context.evmClient.refund.bind(context.evmClient),
      isTransactionConfirmed: context.evmClient.isTransactionConfirmed.bind(context.evmClient),
      getCurrentTimestamp: context.evmClient.getCurrentTimestamp.bind(context.evmClient),
      async extractProofFromClaimTransaction(txHash: string): Promise<string> {
        throw new RetryableSwapError(
          'EVM_CLAIM_READ_UNAVAILABLE',
          `Unable to read claim transaction ${txHash}: simulated cli watch stalled e2e read failure`,
        );
      },
    };

    await runWatchers(
      {
        swapId: record.swapId,
        evmMinConfirmations: 1,
        symbolMinConfirmations: 1,
      },
      context.store,
      retryableEvmClient as never,
      context.symbolWatcher,
      context.clock,
    );

    await runWatchers(
      {
        swapId: record.swapId,
        evmMinConfirmations: 1,
        symbolMinConfirmations: 1,
      },
      context.store,
      retryableEvmClient as never,
      context.symbolWatcher,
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
        createEvmClient: () => retryableEvmClient as never,
        createSymbolWatcher: () => context.symbolWatcher as never,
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
  assert.equal(parsed.data.status, 'EVM_CLAIM_BROADCAST');
  assert.deepEqual(parsed.data.warnings, ['WATCH_RETRY_STALLED']);
  assert.equal(parsed.data.retrySummary.active, true);
  assert.equal(parsed.data.retrySummary.stalled, true);
  assert.equal(parsed.data.retrySummary.warningCode, 'WATCH_RETRY_STALLED');
  assert.equal(parsed.data.retryState.count, 3);
  assert.equal(parsed.data.retryable.code, 'EVM_CLAIM_READ_UNAVAILABLE');

  console.log(JSON.stringify({
    ok: true,
    command: parsed.command,
    swapId: parsed.data.swapId,
    warnings: parsed.data.warnings,
    retrySummary: parsed.data.retrySummary,
  }, null, 2));
}

await main();
