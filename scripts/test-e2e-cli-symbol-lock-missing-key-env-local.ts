import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { runSymbolLockCommand } from '../src/cli/commands/symbol-lock.js';
import { formatCliError } from '../src/cli/error.js';
import {
  ALICE_SYMBOL_PRIVATE_KEY,
  ERC20_AMOUNT,
  SYMBOL_AMOUNT,
  setupLocalE2eContext,
} from './e2e-local-helpers.ts';

const connection = await network.connect({ network: 'hardhatMainnet', chainType: 'l1' });
const { ethers } = connection;

async function main(): Promise<void> {
  const context = await setupLocalE2eContext(ethers);
  const previousEnv = {
    SWAP_DATA_DIR: process.env.SWAP_DATA_DIR,
    ALICE_SYMBOL_PRIVATE_KEY: process.env.ALICE_SYMBOL_PRIVATE_KEY,
  };
  let stderrOutput = '';
  const originalWrite = process.stderr.write;

  try {
    const { record } = await createSwap(
      {
        symbolAmountRelative: SYMBOL_AMOUNT,
        erc20Amount: ERC20_AMOUNT,
      },
      context.env,
      context.clock,
    );
    await context.store.save(record);
    assert.equal(record.status, 'INIT');

    process.env.SWAP_DATA_DIR = context.tempDir;
    delete process.env.ALICE_SYMBOL_PRIVATE_KEY;

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runSymbolLockCommand(['--swap-id', record.swapId]);
      assert.fail('runSymbolLockCommand should have thrown on missing env private key');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const persisted = await context.store.load(record.swapId);
    assert.equal(persisted.status, 'INIT');
    assert.equal(persisted.symbolLockTxHash, undefined);
    assert.equal(persisted.error, undefined);

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'CONFIG_ERROR');
    assert.equal(parsed.name, 'ConfigError');
    assert.equal(parsed.message, 'Invalid symbol-lock environment configuration');
    assert.equal(parsed.context.schema, 'symbol-lock');
    assert.ok(Array.isArray(parsed.context.issues));
    assert.equal(parsed.context.issues[0].path, 'ALICE_SYMBOL_PRIVATE_KEY');

    console.log(JSON.stringify({
      ok: true,
      command: 'symbol-lock',
      errorCode: parsed.code,
      schema: parsed.context.schema,
      issuePath: parsed.context.issues[0].path,
    }, null, 2));
  } finally {
    process.stderr.write = originalWrite;
    if (previousEnv.SWAP_DATA_DIR === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousEnv.SWAP_DATA_DIR;
    }
    if (previousEnv.ALICE_SYMBOL_PRIVATE_KEY === undefined) {
      delete process.env.ALICE_SYMBOL_PRIVATE_KEY;
    } else {
      process.env.ALICE_SYMBOL_PRIVATE_KEY = previousEnv.ALICE_SYMBOL_PRIVATE_KEY;
    }
    await context.cleanup();
  }
}

await main();
