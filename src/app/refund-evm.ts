import type { EvmHtlcClient } from '../evm/client.js';
import { RetryableSwapError, ValidationError } from '../domain/errors.js';
import { transitionSwapRecord } from '../domain/swap.js';
import type { SwapRecord } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import { createModuleLogger } from '../infra/logger.js';
import type { SwapStore } from '../infra/swap-store.js';
import { attachCommandFailureContext, buildCommandFailureLogContext } from './command-failure-log.js';
import { markSwapFailed } from './fail-swap.js';

export async function refundEvmSwap(
  swapId: string,
  store: SwapStore,
  evmClient: EvmHtlcClient,
  clock: Clock,
  bobPrivateKey: string,
): Promise<SwapRecord> {
  let current = await store.load(swapId);
  const logger = createModuleLogger('app.refund-evm', swapId);
  let phase = 'check_refund_eligibility';

  try {
    phase = 'check_refund_eligibility';
    if (current.evmRefundTimestamp === undefined) {
      throw new ValidationError(`Swap ${swapId} does not have an EVM refund deadline because the EVM lock has not been broadcast`);
    }
    const currentTimestamp = await evmClient.getCurrentTimestamp();
    if (currentTimestamp < current.evmRefundTimestamp) {
      throw new RetryableSwapError(
        'EVM_REFUND_NOT_YET_ELIGIBLE',
        `EVM refund is not yet eligible before unix timestamp ${current.evmRefundTimestamp}`,
      );
    }

    phase = 'verify_htlc_bytecode';
    await evmClient.assertExpectedContractBytecode();
    phase = 'resolve_signer';
    const ownerAddress = await evmClient.getSignerAddress(bobPrivateKey);
    phase = 'check_prerequisites';
    const prerequisites = await evmClient.getRefundPrerequisiteStatus({
      ownerAddress,
      signerPrivateKey: bobPrivateKey,
      swapIdHex: current.evmSwapIdHex,
    });
    if (!prerequisites.hasEnoughNativeGas) {
      throw new ValidationError(
        `Insufficient native gas balance for refund: estimatedGasCostWei=${prerequisites.estimatedGasCostWei} nativeBalanceWei=${prerequisites.nativeBalanceWei}`,
      );
    }

    phase = 'broadcast_refund';
    const txHash = await evmClient.refund({
      rpcUrl: current.evmRpcUrl,
      chainId: current.evmChainId,
      contractAddress: current.evmHtlcContractAddress,
      signerPrivateKey: bobPrivateKey,
      swapIdHex: current.evmSwapIdHex,
    });

    current = transitionSwapRecord(
      current,
      'EVM_REFUND_BROADCAST',
      {
        evmRefundTxHash: txHash,
        error: undefined,
      },
      clock.now().toISOString(),
    );
    await store.save(current);
    logger.info({ event: 'evm_refund_broadcast', status: current.status, evmRefundTxHash: current.evmRefundTxHash });
    return current;
  } catch (error) {
    const contextualError = attachCommandFailureContext(error, phase, current.status, {
      evmChainId: current.evmChainId,
      evmHtlcContractAddress: current.evmHtlcContractAddress,
      retryState: current.retryState,
    });
    logger.error(buildCommandFailureLogContext('evm_refund_failed', phase, current.status, error, {
      evmChainId: current.evmChainId,
      evmHtlcContractAddress: current.evmHtlcContractAddress,
      retryState: current.retryState,
    }));
    await markSwapFailed(current, contextualError, store, clock);
    throw contextualError;
  }
}
