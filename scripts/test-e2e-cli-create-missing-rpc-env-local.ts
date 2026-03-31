import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';

import { network } from 'hardhat';

import { runCreateCommand } from '../src/cli/commands/create.js';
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
    SYMBOL_NODE_URL: process.env.SYMBOL_NODE_URL,
    SYMBOL_GENERATION_HASH: process.env.SYMBOL_GENERATION_HASH,
    SYMBOL_EPOCH_ADJUSTMENT: process.env.SYMBOL_EPOCH_ADJUSTMENT,
    SYMBOL_NETWORK_TYPE: process.env.SYMBOL_NETWORK_TYPE,
    BOB_SYMBOL_ADDRESS: process.env.BOB_SYMBOL_ADDRESS,
    EVM_RPC_URL: process.env.EVM_RPC_URL,
    EVM_CHAIN_ID: process.env.EVM_CHAIN_ID,
    EVM_HTLC_CONTRACT_ADDRESS: process.env.EVM_HTLC_CONTRACT_ADDRESS,
    EVM_ERC20_TOKEN_ADDRESS: process.env.EVM_ERC20_TOKEN_ADDRESS,
    ALICE_EVM_ADDRESS: process.env.ALICE_EVM_ADDRESS,
    BOB_EVM_ADDRESS: process.env.BOB_EVM_ADDRESS,
    CREATE_REQUIRE_HTLC_VERIFICATION: process.env.CREATE_REQUIRE_HTLC_VERIFICATION,
    SWAP_DATA_DIR: process.env.SWAP_DATA_DIR,
  };
  let stderrOutput = '';
  const originalWrite = process.stderr.write;

  try {
    process.env.SYMBOL_NODE_URL = context.env.SYMBOL_NODE_URL;
    process.env.SYMBOL_GENERATION_HASH = context.env.SYMBOL_GENERATION_HASH;
    process.env.SYMBOL_EPOCH_ADJUSTMENT = String(context.env.SYMBOL_EPOCH_ADJUSTMENT);
    process.env.SYMBOL_NETWORK_TYPE = String(context.env.SYMBOL_NETWORK_TYPE);
    process.env.BOB_SYMBOL_ADDRESS = context.env.BOB_SYMBOL_ADDRESS;
    delete process.env.EVM_RPC_URL;
    process.env.EVM_CHAIN_ID = String(context.env.EVM_CHAIN_ID);
    process.env.EVM_HTLC_CONTRACT_ADDRESS = context.env.EVM_HTLC_CONTRACT_ADDRESS;
    process.env.EVM_ERC20_TOKEN_ADDRESS = context.env.EVM_ERC20_TOKEN_ADDRESS;
    process.env.ALICE_EVM_ADDRESS = context.env.ALICE_EVM_ADDRESS;
    process.env.BOB_EVM_ADDRESS = context.env.BOB_EVM_ADDRESS;
    process.env.CREATE_REQUIRE_HTLC_VERIFICATION = 'false';
    process.env.SWAP_DATA_DIR = context.tempDir;

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runCreateCommand([
        '--symbol-amount',
        SYMBOL_AMOUNT,
        '--erc20-amount',
        ERC20_AMOUNT,
      ]);
      assert.fail('runCreateCommand should have thrown on missing EVM_RPC_URL');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const persistedFiles = await readdir(context.tempDir);
    assert.deepEqual(persistedFiles, []);

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'CONFIG_ERROR');
    assert.equal(parsed.name, 'ConfigError');
    assert.equal(parsed.message, 'Invalid create environment configuration');
    assert.equal(parsed.context.schema, 'create');
    assert.ok(Array.isArray(parsed.context.issues));
    assert.equal(parsed.context.issues[0].path, 'EVM_RPC_URL');

    console.log(JSON.stringify({
      ok: true,
      command: 'create',
      errorCode: parsed.code,
      schema: parsed.context.schema,
      issuePath: parsed.context.issues[0].path,
      persistedFiles: persistedFiles.length,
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
