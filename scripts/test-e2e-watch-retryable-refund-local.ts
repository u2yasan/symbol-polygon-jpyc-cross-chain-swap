import assert from 'node:assert/strict';

import { network } from 'hardhat';

import { createSwap } from '../src/app/create-swap.js';
import { lockEvmSwap } from '../src/app/lock-evm.js';
import { lockSymbolSwap } from '../src/app/lock-symbol.js';
import { refundEvmSwap } from '../src/app/refund-evm.js';
import { runWatchers } from '../src/app/run-watchers.js';
import { RetryableSwapError } from '../src/domain/errors.js';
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
  try {
    const created = await createSwap(
      {
        symbolAmountRelative: SYMBOL_AMOUNT,
        erc20Amount: ERC20_AMOUNT,
        evmRefundSeconds: 3600,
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

    record = await lockEvmSwap(record.swapId, context.store, context.evmClient as never, context.clock, BOB_EVM_PRIVATE_KEY);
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
    assert.equal(record.status, 'EVM_HTLC_CONFIRMED');

    await ethers.provider.send('evm_setNextBlockTimestamp', [record.evmRefundTimestamp + 1]);
    await ethers.provider.send('evm_mine', []);

    record = await refundEvmSwap(record.swapId, context.store, context.evmClient as never, context.clock, BOB_EVM_PRIVATE_KEY);
    assert.equal(record.status, 'EVM_REFUND_BROADCAST');
    assert.ok(record.evmRefundTxHash);

    const retryableEvmClient = {
      assertExpectedContractBytecode: context.evmClient.assertExpectedContractBytecode.bind(context.evmClient),
      getSignerAddress: context.evmClient.getSignerAddress.bind(context.evmClient),
      getLockPrerequisiteStatus: context.evmClient.getLockPrerequisiteStatus.bind(context.evmClient),
      getClaimPrerequisiteStatus: context.evmClient.getClaimPrerequisiteStatus.bind(context.evmClient),
      getRefundPrerequisiteStatus: context.evmClient.getRefundPrerequisiteStatus.bind(context.evmClient),
      lock: context.evmClient.lock.bind(context.evmClient),
      claim: context.evmClient.claim.bind(context.evmClient),
      refund: context.evmClient.refund.bind(context.evmClient),
      async isTransactionConfirmed(txHash: string): Promise<{ confirmed: boolean; blockNumber?: number }> {
        throw new RetryableSwapError(
          'EVM_CONFIRMATION_CHECK_UNAVAILABLE',
          `Unable to check EVM transaction confirmation for ${txHash}: simulated e2e refund confirmation read failure`,
        );
      },
      getCurrentTimestamp: context.evmClient.getCurrentTimestamp.bind(context.evmClient),
      extractProofFromClaimTransaction: context.evmClient.extractProofFromClaimTransaction.bind(context.evmClient),
    };

    const result = await runWatchers(
      {
        swapId: record.swapId,
        evmMinConfirmations: 1,
        symbolMinConfirmations: 1,
      },
      context.store,
      retryableEvmClient as never,
      context.symbolWatcher,
      context.clock,
    );

    assert.equal(result.record.status, 'EVM_REFUND_BROADCAST');
    assert.deepEqual(result.retryable, {
      phase: 'evm_refund_confirmation',
      status: 'EVM_REFUND_BROADCAST',
      target: record.evmRefundTxHash,
      retryKey: `${record.swapId}:evm_refund_confirmation:EVM_CONFIRMATION_CHECK_UNAVAILABLE:${record.evmRefundTxHash}`,
      code: 'EVM_CONFIRMATION_CHECK_UNAVAILABLE',
      error: `Unable to check EVM transaction confirmation for ${record.evmRefundTxHash}: simulated e2e refund confirmation read failure`,
    });

    const persisted = await context.store.load(record.swapId);
    const bobBalance = await context.token.balanceOf(context.bob.address);
    const htlcBalance = await context.token.balanceOf(context.htlcAddress);

    assert.equal(persisted.status, 'EVM_REFUND_BROADCAST');
    assert.equal(persisted.error, undefined);
    assert.equal(bobBalance.toString(), ERC20_AMOUNT);
    assert.equal(htlcBalance.toString(), '0');

    console.log(JSON.stringify({
      ok: true,
      status: persisted.status,
      swapId: persisted.swapId,
      retryable: result.retryable,
      evmRefundTxHash: persisted.evmRefundTxHash,
    }, null, 2));
  } finally {
    await context.cleanup();
  }
}

await main();
