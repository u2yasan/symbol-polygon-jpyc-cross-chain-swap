import assert from 'node:assert/strict';

import { network } from 'hardhat';
import { Contract, Interface } from 'ethers';

import { createSwap } from '../src/app/create-swap.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { runEvmLockCommand } from '../src/cli/commands/evm-lock.js';
import { formatCliError } from '../src/cli/error.js';
import { FileSwapStore } from '../src/infra/fs-store.js';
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

const erc20ApproveAbi = [
  'function approve(address spender,uint256 amount) returns (bool)',
] as const;

async function main(): Promise<void> {
  const context = await setupLocalE2eContext(ethers);
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  const previousRpcUrl = process.env.EVM_RPC_URL;
  const previousChainId = process.env.EVM_CHAIN_ID;
  const previousHtlcAddress = process.env.EVM_HTLC_CONTRACT_ADDRESS;
  const previousBobKey = process.env.BOB_EVM_PRIVATE_KEY;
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

    const bobToken = new Contract(
      (await context.token.getAddress()).toLowerCase(),
      new Interface(erc20ApproveAbi),
      context.bob,
    );
    await (await bobToken.approve(context.htlcAddress, 0n)).wait();

    process.env.SWAP_DATA_DIR = context.tempDir;
    process.env.EVM_RPC_URL = context.env.EVM_RPC_URL;
    process.env.EVM_CHAIN_ID = String(context.env.EVM_CHAIN_ID);
    process.env.EVM_HTLC_CONTRACT_ADDRESS = context.env.EVM_HTLC_CONTRACT_ADDRESS;
    process.env.BOB_EVM_PRIVATE_KEY = BOB_EVM_PRIVATE_KEY;

    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrOutput += String(chunk);
      return true;
    }) as typeof process.stderr.write;

    try {
      await runEvmLockCommand(
        ['--swap-id', record.swapId],
        {
          createStore: (dataDir: string) => new FileSwapStore(dataDir),
          createEvmClient: () => context.evmClient as never,
          createClock: () => context.clock,
        },
      );
      assert.fail('runEvmLockCommand should have thrown on insufficient allowance');
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
    }
  } finally {
    process.stderr.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
    if (previousRpcUrl === undefined) {
      delete process.env.EVM_RPC_URL;
    } else {
      process.env.EVM_RPC_URL = previousRpcUrl;
    }
    if (previousChainId === undefined) {
      delete process.env.EVM_CHAIN_ID;
    } else {
      process.env.EVM_CHAIN_ID = previousChainId;
    }
    if (previousHtlcAddress === undefined) {
      delete process.env.EVM_HTLC_CONTRACT_ADDRESS;
    } else {
      process.env.EVM_HTLC_CONTRACT_ADDRESS = previousHtlcAddress;
    }
    if (previousBobKey === undefined) {
      delete process.env.BOB_EVM_PRIVATE_KEY;
    } else {
      process.env.BOB_EVM_PRIVATE_KEY = previousBobKey;
    }
    await context.cleanup();
  }

  const parsed = JSON.parse(stderrOutput);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.retryable, false);
  assert.equal(parsed.code, 'VALIDATION_ERROR');
  assert.equal(parsed.name, 'ValidationError');
  assert.match(parsed.message, /Insufficient ERC20 allowance for lock/);
  assert.equal(parsed.context.phase, 'check_prerequisites');
  assert.equal(parsed.context.status, 'EVM_HTLC_PREPARED');
  assert.equal(parsed.context.evmChainId, 31337);
  assert.ok(typeof parsed.context.evmHtlcContractAddress === 'string');

  console.log(JSON.stringify({
    ok: true,
    command: 'evm-lock',
    errorCode: parsed.code,
    phase: parsed.context.phase,
    status: parsed.context.status,
  }, null, 2));
}

await main();
