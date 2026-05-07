import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { claimEvmSwap } from '../src/app/claim-evm.js';
import { lockEvmSwap } from '../src/app/lock-evm.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { runListStalledCommand } from '../src/cli/commands/list-stalled.js';
import { RetryableSwapError } from '../src/domain/errors.js';
import { FileSwapStore } from '../src/infra/fs-store.js';
import {
  ALICE_EVM_PRIVATE_KEY,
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
  const previousSwapDataDir = process.env.SWAP_DATA_DIR;
  let output = '';
  const originalWrite = process.stdout.write;

  try {
    const normalCreated = await createSwap(
      {
        symbolAmountRelative: SYMBOL_AMOUNT,
        erc20Amount: ERC20_AMOUNT,
      },
      context.env,
      context.clock,
    );
    const normalRecord = normalCreated.record;
    await context.store.save(normalRecord);

    const stalledCreated = await createSwap(
      {
        symbolAmountRelative: SYMBOL_AMOUNT,
        erc20Amount: ERC20_AMOUNT,
      },
      context.env,
      context.clock,
    );
    let stalledRecord = stalledCreated.record;
    const stalledProofHex = stalledCreated.proofHex;
    await context.store.save(stalledRecord);

    stalledRecord = await lockSymbolSwap(
      stalledRecord.swapId,
      context.store,
      context.clock,
      async () => createSignedSymbolTx(SYMBOL_LOCK_TX_HASH),
      ALICE_SYMBOL_PRIVATE_KEY,
    );
    context.symbolWatcher.confirm(SYMBOL_LOCK_TX_HASH, 100);
    context.symbolWatcher.setChainHeight(100);

    ({ record: stalledRecord } = await runWatchers(
      {
        swapId: stalledRecord.swapId,
        evmMinConfirmations: 1,
        symbolMinConfirmations: 1,
      },
      context.store,
      context.evmClient as never,
      context.symbolWatcher,
      context.clock,
    ));

    stalledRecord = await lockEvmSwap(
      stalledRecord.swapId,
      context.store,
      context.evmClient as never,
      context.clock,
      BOB_EVM_PRIVATE_KEY,
    );
    ({ record: stalledRecord } = await runWatchers(
      {
        swapId: stalledRecord.swapId,
        evmMinConfirmations: 1,
        symbolMinConfirmations: 1,
      },
      context.store,
      context.evmClient as never,
      context.symbolWatcher,
      context.clock,
    ));

    stalledRecord = await claimEvmSwap(
      stalledRecord.swapId,
      context.store,
      context.evmClient as never,
      context.clock,
      ALICE_EVM_PRIVATE_KEY,
      async () => stalledProofHex,
    );

    const retryableEvmClient = {
      assertExpectedContractBytecode: context.evmClient.assertExpectedContractBytecode.bind(context.evmClient),
      getSignerAddress: context.evmClient.getSignerAddress.bind(context.evmClient),
      getLockPrerequisiteStatus: context.evmClient.getLockPrerequisiteStatus.bind(context.evmClient),
      getClaimPrerequisiteStatus: context.evmClient.getClaimPrerequisiteStatus.bind(context.evmClient),
      getRefundPrerequisiteStatus: context.evmClient.getRefundPrerequisiteStatus.bind(context.evmClient),
      lock: context.evmClient.lock.bind(context.evmClient),
      claim: context.evmClient.claim.bind(context.evmClient),
      refund: context.evmClient.refund.bind(context.evmClient),
      isTransactionConfirmed: context.evmClient.isTransactionConfirmed.bind(context.evmClient),
      getCurrentTimestamp: context.evmClient.getCurrentTimestamp.bind(context.evmClient),
      async extractProofFromClaimTransaction(txHash: string): Promise<string> {
        throw new RetryableSwapError(
          'EVM_CLAIM_READ_UNAVAILABLE',
          `Unable to read claim transaction ${txHash}: simulated list-stalled e2e read failure`,
        );
      },
    };

    for (let index = 0; index < 3; index += 1) {
      ({ record: stalledRecord } = await runWatchers(
        {
          swapId: stalledRecord.swapId,
          evmMinConfirmations: 1,
          symbolMinConfirmations: 1,
        },
        context.store,
        retryableEvmClient as never,
        context.symbolWatcher,
        context.clock,
      ));
    }

    assert.equal(normalRecord.status, 'INIT');
    assert.equal(stalledRecord.status, 'EVM_CLAIM_BROADCAST');

    const cliStore = new FileSwapStore(context.tempDir);
    writeFileSync(cliStore.getPath('swap-corrupted'), '{"swapId":', 'utf8');

    process.env.SWAP_DATA_DIR = context.tempDir;
    process.stdout.write = ((chunk: string | Uint8Array) => {
      output += String(chunk);
      return true;
    }) as typeof process.stdout.write;

    await runListStalledCommand();
  } finally {
    process.stdout.write = originalWrite;
    if (previousSwapDataDir === undefined) {
      delete process.env.SWAP_DATA_DIR;
    } else {
      process.env.SWAP_DATA_DIR = previousSwapDataDir;
    }
    await context.cleanup();
  }

  const parsed = JSON.parse(output);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, 'list-stalled');
  assert.match(parsed.data.generatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.deepEqual(parsed.data.storeStats, {
    scannedRecords: 2,
    corruptFiles: 1,
    matchedBeforeLimit: 1,
    oldestRetryFirstSeenAt: parsed.data.swaps[0].retrySummary.firstSeenAt,
    newestRetryLastSeenAt: parsed.data.swaps[0].retrySummary.lastSeenAt,
    oldestRetryPhase: parsed.data.swaps[0].retrySummary.phase,
    newestRetryPhase: parsed.data.swaps[0].retrySummary.phase,
    distinctRetryPhases: [parsed.data.swaps[0].retrySummary.phase],
    distinctRetryStatuses: [parsed.data.swaps[0].status],
    hasMultiPhaseBacklog: false,
    hasMultiStatusBacklog: false,
    minRetryCount: parsed.data.swaps[0].retrySummary.count,
    maxRetryCount: parsed.data.swaps[0].retrySummary.count,
    oldestRetryStatus: parsed.data.swaps[0].status,
    newestRetryStatus: parsed.data.swaps[0].status,
    oldestRetryAgeSeconds: Math.floor(
      (Date.parse(parsed.data.generatedAt) - Date.parse(parsed.data.swaps[0].retrySummary.firstSeenAt)) / 1000,
    ),
    newestRetryAgeSeconds: Math.floor(
      (Date.parse(parsed.data.generatedAt) - Date.parse(parsed.data.swaps[0].retrySummary.lastSeenAt)) / 1000,
    ),
    oldestUpdatedAt: parsed.data.swaps[0].updatedAt,
    newestUpdatedAt: parsed.data.swaps[0].updatedAt,
    oldestUpdatedAgeSeconds: Math.floor(
      (Date.parse(parsed.data.generatedAt) - Date.parse(parsed.data.swaps[0].updatedAt)) / 1000,
    ),
    newestUpdatedAgeSeconds: Math.floor(
      (Date.parse(parsed.data.generatedAt) - Date.parse(parsed.data.swaps[0].updatedAt)) / 1000,
    ),
  });
  assert.equal(parsed.data.count, 1);
  assert.equal(parsed.data.swaps[0].status, 'EVM_CLAIM_BROADCAST');
  assert.deepEqual(parsed.data.swaps[0].warnings, ['WATCH_RETRY_STALLED']);
  assert.equal(parsed.data.swaps[0].retrySummary.stalled, true);
  assert.equal(parsed.data.swaps[0].retrySummary.warningCode, 'WATCH_RETRY_STALLED');
  assert.equal(parsed.data.errors.length, 1);
  assert.equal(parsed.data.errors[0].code, 'STORE_CORRUPTION');
  assert.equal(parsed.data.errors[0].swapId, 'swap-corrupted');
  assert.match(parsed.data.errors[0].path, /swap-corrupted\.json$/);

  console.log(
    JSON.stringify(
      {
        ok: true,
        command: parsed.command,
        count: parsed.data.count,
        generatedAt: parsed.data.generatedAt,
        storeStats: parsed.data.storeStats,
        swapId: parsed.data.swaps[0].swapId,
        warningCode: parsed.data.swaps[0].retrySummary.warningCode,
        errorCode: parsed.data.errors[0].code,
        errorSwapId: parsed.data.errors[0].swapId,
      },
      null,
      2,
    ),
  );
}

await main();
