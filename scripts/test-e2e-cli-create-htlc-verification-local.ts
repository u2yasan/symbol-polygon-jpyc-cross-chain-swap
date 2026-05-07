import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';

import { network } from 'hardhat';

import { runCreateCommand } from '../src/cli/commands/create.js';
import { formatCliError } from '../src/cli/error.js';
import { FileSwapStore } from '../src/infra/fs-store.js';
import { createCliLocalProofStore } from '../src/cli/proof-store.js';
import {
  ALICE_EVM_PRIVATE_KEY,
  BOB_EVM_PRIVATE_KEY,
  ERC20_AMOUNT,
  SYMBOL_AMOUNT,
  LocalE2eEvmClient,
  setupLocalE2eContext,
} from './e2e-local-helpers.ts';

const connection = await network.connect({ network: 'hardhatMainnet', chainType: 'l1' });
const { ethers } = connection;

async function main(): Promise<void> {
  const context = await setupLocalE2eContext(ethers);
  let stderrOutput = '';
  const originalWrite = process.stderr.write;
  const invalidContractAddress = context.bob.address.toLowerCase();
  const invalidEnv = {
    ...context.env,
    EVM_HTLC_CONTRACT_ADDRESS: invalidContractAddress,
  };
  const invalidClient = new LocalE2eEvmClient(
    ethers.provider,
    invalidContractAddress,
    new Map([
      [ALICE_EVM_PRIVATE_KEY, context.alice],
      [BOB_EVM_PRIVATE_KEY, context.bob],
    ]),
  );

  try {
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runCreateCommand(
        [
          '--symbol-amount',
          SYMBOL_AMOUNT,
          '--erc20-amount',
          ERC20_AMOUNT,
          '--require-htlc-verification',
        ],
        {
          loadEnv: () => invalidEnv,
          createStore: (dataDir: string) => new FileSwapStore(dataDir),
          createProofStore: (dataDir: string) => createCliLocalProofStore(dataDir),
          createClock: () => context.clock,
          createEvmClient: () => invalidClient as never,
        },
      );
      assert.fail('runCreateCommand should have thrown on invalid HTLC verification target');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }
  } finally {
    process.stderr.write = originalWrite;
  }

  try {
    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'CREATE_HTLC_VERIFICATION_FAILED');
    assert.equal(parsed.name, 'HtlcVerificationError');
    assert.match(parsed.message, /Create blocked by HTLC verification \(requested by CLI flag\):/);
    assert.match(parsed.message, /No contract bytecode found at configured HTLC address/);

    const persistedFiles = await readdir(context.tempDir);
    assert.deepEqual(persistedFiles, []);

    console.log(JSON.stringify({
      ok: true,
      command: 'create',
      errorCode: parsed.code,
      persistedFiles: persistedFiles.length,
    }, null, 2));
  } finally {
    await context.cleanup();
  }
}

await main();
