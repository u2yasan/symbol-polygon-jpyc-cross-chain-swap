import type { EvmHtlcClient } from '../evm/client.js';
import { ValidationError } from '../domain/errors.js';
import { transitionSwapRecord } from '../domain/swap.js';
import type { SwapRecord } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import { createModuleLogger } from '../infra/logger.js';
import type { SwapStore } from '../infra/swap-store.js';
import { attachCommandFailureContext, buildCommandFailureLogContext } from './command-failure-log.js';
import { markSwapFailed } from './fail-swap.js';

export async function claimEvmSwap(
  swapId: string,
  store: SwapStore,
  evmClient: EvmHtlcClient,
  clock: Clock,
  alicePrivateKey: string,
): Promise<SwapRecord> {
  let current = await store.load(swapId);
  const logger = createModuleLogger('app.claim-evm', swapId);
  let phase = 'validate_secret';

  try {
    phase = 'validate_secret';
    if (!current.secretHex) {
      throw new ValidationError('Swap record is missing the secret required for EVM claim');
    }

    phase = 'verify_htlc_bytecode';
    await evmClient.assertExpectedContractBytecode();
    phase = 'resolve_signer';
    const ownerAddress = await evmClient.getSignerAddress(alicePrivateKey);
    phase = 'check_prerequisites';
    const prerequisites = await evmClient.getClaimPrerequisiteStatus({
      ownerAddress,
      signerPrivateKey: alicePrivateKey,
      swapIdHex: current.evmSwapIdHex,
      secretHex: current.secretHex,
    });
    if (!prerequisites.hasEnoughNativeGas) {
      throw new ValidationError(
        `Insufficient native gas balance for claim: estimatedGasCostWei=${prerequisites.estimatedGasCostWei} nativeBalanceWei=${prerequisites.nativeBalanceWei}`,
      );
    }

    phase = 'broadcast_claim';
    const txHash = await evmClient.claim({
      rpcUrl: current.evmRpcUrl,
      chainId: current.evmChainId,
      contractAddress: current.evmHtlcContractAddress,
      signerPrivateKey: alicePrivateKey,
      swapIdHex: current.evmSwapIdHex,
      secretHex: current.secretHex,
    });

    current = transitionSwapRecord(
      current,
      'EVM_CLAIM_BROADCAST',
      {
        evmClaimTxHash: txHash,
        error: undefined,
      },
      clock.now().toISOString(),
    );
    await store.save(current);
    logger.info({ event: 'evm_claim_broadcast', status: current.status, evmClaimTxHash: current.evmClaimTxHash });
    return current;
  } catch (error) {
    const contextualError = attachCommandFailureContext(error, phase, current.status, {
      evmChainId: current.evmChainId,
      evmHtlcContractAddress: current.evmHtlcContractAddress,
      retryState: current.retryState,
    });
    logger.error(buildCommandFailureLogContext('evm_claim_failed', phase, current.status, error, {
      evmChainId: current.evmChainId,
      evmHtlcContractAddress: current.evmHtlcContractAddress,
      retryState: current.retryState,
    }));
    await markSwapFailed(current, contextualError, store, clock);
    throw contextualError;
  }
}
