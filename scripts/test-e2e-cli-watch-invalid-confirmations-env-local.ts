import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { runWatchCommand } from '../src/cli/commands/watch.js';
import { formatCliError } from '../src/cli/error.js';
import {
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
    EVM_MIN_CONFIRMATIONS: process.env.EVM_MIN_CONFIRMATIONS,
    SYMBOL_MIN_CONFIRMATIONS: process.env.SYMBOL_MIN_CONFIRMATIONS,
    SYMBOL_MAX_ROLLBACK_BLOCKS: process.env.SYMBOL_MAX_ROLLBACK_BLOCKS,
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

    process.env.SWAP_DATA_DIR = context.tempDir;
    process.env.EVM_MIN_CONFIRMATIONS = '0';
    process.env.SYMBOL_MIN_CONFIRMATIONS = '40';
    process.env.SYMBOL_MAX_ROLLBACK_BLOCKS = '40';

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runWatchCommand(['--swap-id', record.swapId]);
      assert.fail('runWatchCommand should have thrown on invalid EVM_MIN_CONFIRMATIONS');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'CONFIG_ERROR');
    assert.equal(parsed.name, 'ConfigError');
    assert.equal(parsed.message, 'Invalid watch environment configuration');
    assert.equal(parsed.context.schema, 'watch');
    assert.equal(parsed.context.issues[0].path, 'EVM_MIN_CONFIRMATIONS');

    console.log(JSON.stringify({
      ok: true,
      command: 'watch',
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
