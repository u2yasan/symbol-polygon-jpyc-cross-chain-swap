import type { EvmHtlcClient } from '../evm/client.js';
import { ValidationError } from '../domain/errors.js';
import { transitionSwapRecord } from '../domain/swap.js';
import type { SwapRecord } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import { createModuleLogger } from '../infra/logger.js';
import type { SwapStore } from '../infra/swap-store.js';
import { attachCommandFailureContext, buildCommandFailureLogContext } from './command-failure-log.js';
import { markSwapFailed } from './fail-swap.js';

export async function lockEvmSwap(
  swapId: string,
  store: SwapStore,
  evmClient: EvmHtlcClient,
  clock: Clock,
  bobPrivateKey: string,
): Promise<SwapRecord> {
  let current = await store.load(swapId);
  const logger = createModuleLogger('app.lock-evm', swapId);
  let phase = 'prepare';

  try {
    phase = 'prepare';
    current = transitionSwapRecord(current, 'EVM_HTLC_PREPARED', {}, clock.now().toISOString());
    await store.save(current);

    if (current.evmRefundSeconds === undefined) {
      throw new ValidationError(`Swap ${swapId} is missing evmRefundSeconds and cannot derive a secure refund deadline`);
    }

    const refundTimestamp = Math.floor(clock.now().getTime() / 1000) + current.evmRefundSeconds;

    phase = 'verify_htlc_bytecode';
    await evmClient.assertExpectedContractBytecode();
    phase = 'resolve_signer';
    const ownerAddress = await evmClient.getSignerAddress(bobPrivateKey);
    phase = 'check_prerequisites';
    const prerequisites = await evmClient.getLockPrerequisiteStatus({
      ownerAddress,
      tokenAddress: current.evmTokenAddress,
      spenderAddress: current.evmHtlcContractAddress,
      signerPrivateKey: bobPrivateKey,
      swapIdHex: current.evmSwapIdHex,
      receiverAddress: current.evmAliceAddress,
      secretHashHex: current.secretHashHex,
      amount: current.evmAmount,
      refundTimestamp,
    });
    if (!prerequisites.hasEnoughBalance) {
      throw new ValidationError(
        `Insufficient ERC20 balance for lock: required=${prerequisites.amount} balance=${prerequisites.balance}`,
      );
    }
    if (!prerequisites.hasEnoughAllowance) {
      throw new ValidationError(
        `Insufficient ERC20 allowance for lock: required=${prerequisites.amount} allowance=${prerequisites.allowance} spender=${prerequisites.spenderAddress}`,
      );
    }
    if (!prerequisites.hasEnoughNativeGas) {
      throw new ValidationError(
        `Insufficient native gas balance for lock: estimatedGasCostWei=${prerequisites.estimatedGasCostWei} nativeBalanceWei=${prerequisites.nativeBalanceWei}`,
      );
    }

    phase = 'broadcast_lock';
    const txHash = await evmClient.lock({
      rpcUrl: current.evmRpcUrl,
      chainId: current.evmChainId,
      contractAddress: current.evmHtlcContractAddress,
      signerPrivateKey: bobPrivateKey,
      swapIdHex: current.evmSwapIdHex,
      tokenAddress: current.evmTokenAddress,
      receiverAddress: current.evmAliceAddress,
      secretHashHex: current.secretHashHex,
      amount: current.evmAmount,
      refundTimestamp,
    });

    current = transitionSwapRecord(
      current,
      'EVM_HTLC_LOCKED',
      {
        evmRefundTimestamp: refundTimestamp,
        evmLockTxHash: txHash,
        error: undefined,
      },
      clock.now().toISOString(),
    );
    await store.save(current);
    logger.info({ event: 'evm_htlc_locked', status: current.status, evmLockTxHash: current.evmLockTxHash });
    return current;
  } catch (error) {
    const contextualError = attachCommandFailureContext(error, phase, current.status, {
      evmChainId: current.evmChainId,
      evmHtlcContractAddress: current.evmHtlcContractAddress,
      retryState: current.retryState,
    });
    logger.error(buildCommandFailureLogContext('evm_lock_failed', phase, current.status, error, {
      evmChainId: current.evmChainId,
      evmHtlcContractAddress: current.evmHtlcContractAddress,
      retryState: current.retryState,
    }));
    await markSwapFailed(current, contextualError, store, clock);
    throw contextualError;
  }
}
