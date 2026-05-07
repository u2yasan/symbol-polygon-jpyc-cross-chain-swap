import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runSymbolLockCommand } from '../src/cli/commands/symbol-lock.js';
import { formatCliError } from '../src/cli/error.js';
import { FileSwapStore } from '../src/infra/fs-store.js';
import {
  ERC20_AMOUNT,
  SYMBOL_AMOUNT,
  setupLocalE2eContext,
} from './e2e-local-helpers.ts';

const connection = await network.connect({ network: 'hardhatMainnet', chainType: 'l1' });
const { ethers } = connection;

async function main(): Promise<void> {
  const context = await setupLocalE2eContext(ethers);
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

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runSymbolLockCommand(
        ['--swap-id', record.swapId],
        {
          loadEnv: () => ({
            SWAP_DATA_DIR: context.tempDir,
            ALICE_SYMBOL_PRIVATE_KEY: undefined as never,
          }),
          createStore: (dataDir: string) => new FileSwapStore(dataDir),
          createClock: () => context.clock,
          lockSwap: lockSymbolSwap,
        },
      );
      assert.fail('runSymbolLockCommand should have thrown on missing private key');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const persisted = await context.store.load(record.swapId);
    assert.equal(persisted.status, 'FAILED');
    assert.equal(persisted.symbolLockTxHash, undefined);
    assert.match(String(persisted.error), /Symbol private key is required to announce SecretLock/);

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'VALIDATION_ERROR');
    assert.equal(parsed.name, 'ValidationError');
    assert.match(parsed.message, /Symbol private key is required to announce SecretLock/);
    assert.equal(parsed.context.phase, 'validate_private_key');
    assert.equal(parsed.context.status, 'SYMBOL_LOCK_BUILT');
    assert.equal(parsed.context.symbolNodeUrl, context.env.SYMBOL_NODE_URL);

    console.log(JSON.stringify({
      ok: true,
      command: 'symbol-lock',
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
