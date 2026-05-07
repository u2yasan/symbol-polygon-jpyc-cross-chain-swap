import { transitionSwapRecord } from '../domain/swap.js';
import { ValidationError } from '../domain/errors.js';
import type { SwapRecord } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import { createModuleLogger } from '../infra/logger.js';
import type { SwapStore } from '../infra/swap-store.js';
import { announceSecretProofTransaction } from '../symbol/symbol-secret-proof.js';
import type { BuildSecretProofParams } from '../symbol/symbol-secret-proof.js';
import type { SignedSymbolTransaction } from '../symbol/symbol-client.js';
import { attachCommandFailureContext, buildCommandFailureLogContext } from './command-failure-log.js';
import { markSwapFailed } from './fail-swap.js';

type SecretProofAnnouncer = (params: BuildSecretProofParams) => Promise<SignedSymbolTransaction>;

export async function proveSymbolSwap(
  swapId: string,
  store: SwapStore,
  clock: Clock,
  announcer: SecretProofAnnouncer = announceSecretProofTransaction,
  runtimeSymbolPrivateKey?: string,
): Promise<SwapRecord> {
  let current = await store.load(swapId);
  const logger = createModuleLogger('app.prove-symbol', swapId);
  let phase = 'validate_inputs';

  try {
    phase = 'validate_inputs';
    const symbolPrivateKey = runtimeSymbolPrivateKey;
    const proofHex = current.proofHex;
    if (!symbolPrivateKey || !proofHex) {
      throw new ValidationError('Symbol proof requires a private key and the revealed EVM claim proof');
    }

    phase = 'announce_proof';
    const announced = await announcer({
      nodeUrl: current.symbolNodeUrl,
      networkType: current.symbolNetworkType,
      generationHash: current.symbolGenerationHash,
      epochAdjustment: current.symbolEpochAdjustment,
      privateKey: symbolPrivateKey,
      recipientAddress: current.symbolRecipientAddress,
      secretHashHex: current.secretHashHex,
      proofHex,
    });

    current = transitionSwapRecord(
      current,
      'SYMBOL_PROOF_ANNOUNCED',
      {
        symbolProofTxHash: announced.hash,
        error: undefined,
      },
      clock.now().toISOString(),
    );
    await store.save(current);
    logger.info({ event: 'symbol_proof_announced', status: current.status, symbolProofTxHash: current.symbolProofTxHash });

    return current;
  } catch (error) {
    const contextualError = attachCommandFailureContext(error, phase, current.status, {
      symbolNodeUrl: current.symbolNodeUrl,
      retryState: current.retryState,
    });
    logger.error(buildCommandFailureLogContext('symbol_proof_failed', phase, current.status, error, {
      symbolNodeUrl: current.symbolNodeUrl,
      retryState: current.retryState,
    }));
    await markSwapFailed(current, contextualError, store, clock);
    throw contextualError;
  }
}
