import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { runCheckEnvCommand } from '../src/cli/commands/check-env.js';
import { formatCliError } from '../src/cli/error.js';

const connection = await network.connect({ network: 'hardhatMainnet', chainType: 'l1' });
void connection;

async function main(): Promise<void> {
  const previousEnv = {
    EVM_RPC_URL: process.env.EVM_RPC_URL,
    EVM_CHAIN_ID: process.env.EVM_CHAIN_ID,
    EVM_HTLC_CONTRACT_ADDRESS: process.env.EVM_HTLC_CONTRACT_ADDRESS,
    BOB_EVM_PRIVATE_KEY: process.env.BOB_EVM_PRIVATE_KEY,
    SWAP_DATA_DIR: process.env.SWAP_DATA_DIR,
  };
  let stderrOutput = '';
  const originalWrite = process.stderr.write;

  try {
    delete process.env.EVM_RPC_URL;
    process.env.EVM_CHAIN_ID = '31337';
    process.env.EVM_HTLC_CONTRACT_ADDRESS = '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512';
    process.env.BOB_EVM_PRIVATE_KEY = `0x${'22'.repeat(32)}`;
    process.env.SWAP_DATA_DIR = './data';

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runCheckEnvCommand(['--for', 'evm-lock']);
      assert.fail('runCheckEnvCommand should have thrown on missing EVM_RPC_URL');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }

    const parsed = JSON.parse(stderrOutput);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.retryable, false);
    assert.equal(parsed.code, 'CONFIG_ERROR');
    assert.equal(parsed.name, 'ConfigError');
    assert.equal(parsed.message, 'Invalid evm-lock environment configuration');
    assert.equal(parsed.context.schema, 'evm-lock');
    assert.equal(parsed.context.issues[0].path, 'EVM_RPC_URL');

    console.log(JSON.stringify({
      ok: true,
      command: 'check-env',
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
  }
}

await main();
