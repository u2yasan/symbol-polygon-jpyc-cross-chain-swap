import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { runStatusCommand } from '../src/cli/commands/status.js';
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
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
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

    process.env.SWAP_DATA_DIR = '';
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runStatusCommand(['--swap-id', record.swapId]);
      assert.fail('runStatusCommand should have thrown on invalid SWAP_DATA_DIR');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'CONFIG_ERROR');
    assert.equal(parsed.name, 'ConfigError');
    assert.equal(parsed.message, 'Invalid store environment configuration');
    assert.equal(parsed.context.schema, 'store');
    assert.equal(parsed.context.issues[0].path, 'SWAP_DATA_DIR');

    console.log(JSON.stringify({
      ok: true,
      command: 'status',
      errorCode: parsed.code,
      schema: parsed.context.schema,
      issuePath: parsed.context.issues[0].path,
    }, null, 2));
  } finally {
    process.stderr.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
    await context.cleanup();
  }
}

await main();
