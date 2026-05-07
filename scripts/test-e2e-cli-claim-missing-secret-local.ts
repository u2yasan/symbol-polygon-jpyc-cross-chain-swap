import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockEvmSwap } from '../src/app/lock-evm.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { runEvmClaimCommand } from '../src/cli/commands/evm-claim.js';
import { formatCliError } from '../src/cli/error.js';
import { FileSwapStore } from '../src/infra/fs-store.js';
import {
  ALICE_EVM_PRIVATE_KEY,
  ALICE_SYMBOL_PRIVATE_KEY,
  BOB_EVM_PRIVATE_KEY,
  ERC20_AMOUNT,
  SYMBOL_AMOUNT,
  SYMBOL_LOCK_TX_HASH,
  createLocalProofStore,
  createSignedSymbolTx,
  setupLocalE2eContext,
} from './e2e-local-helpers.ts';

const connection = await network.connect({ network: 'hardhatMainnet', chainType: 'l1' });
const { ethers } = connection;

async function main(): Promise<void> {
  const context = await setupLocalE2eContext(ethers);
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

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runEvmClaimCommand(
        ['--swap-id', record.swapId],
        {
          loadEnv: () => ({
            SWAP_DATA_DIR: context.tempDir,
            EVM_RPC_URL: context.env.EVM_RPC_URL,
            EVM_CHAIN_ID: context.env.EVM_CHAIN_ID,
            EVM_HTLC_CONTRACT_ADDRESS: context.env.EVM_HTLC_CONTRACT_ADDRESS,
            ALICE_EVM_PRIVATE_KEY,
          }),
          createStore: (dataDir: string) => new FileSwapStore(dataDir),
          createProofStore: (dataDir: string) => createLocalProofStore(dataDir),
          createEvmClient: () => context.evmClient as never,
          createClock: () => context.clock,
        },
      );
      assert.fail('runEvmClaimCommand should have thrown on missing secret');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const persisted = await context.store.load(record.swapId);
    assert.equal(persisted.status, 'FAILED');
    assert.equal(persisted.evmClaimTxHash, undefined);
    assert.match(String(persisted.error), /Local claim proof material is missing/);

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'VALIDATION_ERROR');
    assert.equal(parsed.name, 'ValidationError');
    assert.match(parsed.message, /Local claim proof material is missing/);
    assert.equal(parsed.context.phase, 'load_claim_proof');
    assert.equal(parsed.context.status, 'EVM_HTLC_CONFIRMED');
    assert.equal(parsed.context.evmChainId, 31337);
    assert.ok(typeof parsed.context.evmHtlcContractAddress === 'string');

    console.log(JSON.stringify({
      ok: true,
      command: 'evm-claim',
      errorCode: parsed.code,
      phase: parsed.context.phase,
      status: parsed.context.status,
    }, null, 2));
  } finally {
    process.stderr.write = originalWrite;
    await context.cleanup();
  }
}

await main();
