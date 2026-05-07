import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { runEvmLockCommand } from '../src/cli/commands/evm-lock.js';
import { formatCliError } from '../src/cli/error.js';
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
  const previousEnv = {
    SWAP_DATA_DIR: process.env.SWAP_DATA_DIR,
    EVM_RPC_URL: process.env.EVM_RPC_URL,
    EVM_CHAIN_ID: process.env.EVM_CHAIN_ID,
    EVM_HTLC_CONTRACT_ADDRESS: process.env.EVM_HTLC_CONTRACT_ADDRESS,
    BOB_EVM_PRIVATE_KEY: process.env.BOB_EVM_PRIVATE_KEY,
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

    process.env.SWAP_DATA_DIR = context.tempDir;
    delete process.env.EVM_RPC_URL;
    process.env.EVM_CHAIN_ID = String(context.env.EVM_CHAIN_ID);
    process.env.EVM_HTLC_CONTRACT_ADDRESS = context.env.EVM_HTLC_CONTRACT_ADDRESS;
    process.env.BOB_EVM_PRIVATE_KEY = BOB_EVM_PRIVATE_KEY;

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runEvmLockCommand(['--swap-id', record.swapId]);
      assert.fail('runEvmLockCommand should have thrown on missing EVM_RPC_URL');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const persisted = await context.store.load(record.swapId);
    assert.equal(persisted.status, 'SYMBOL_LOCK_CONFIRMED');
    assert.equal(persisted.evmLockTxHash, undefined);
    assert.equal(persisted.error, undefined);

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'CONFIG_ERROR');
    assert.equal(parsed.name, 'ConfigError');
    assert.equal(parsed.message, 'Invalid evm-lock environment configuration');
    assert.equal(parsed.context.schema, 'evm-lock');
    assert.ok(Array.isArray(parsed.context.issues));
    assert.equal(parsed.context.issues[0].path, 'EVM_RPC_URL');

    console.log(JSON.stringify({
      ok: true,
      command: 'evm-lock',
      errorCode: parsed.code,
      schema: parsed.context.schema,
      issuePath: parsed.context.issues[0].path,
    }, null, 2));
  } finally {
    process.stderr.write = originalWrite;
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await context.cleanup();
  }
}

await main();
