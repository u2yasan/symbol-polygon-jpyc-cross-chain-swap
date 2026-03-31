import { announceSecretLockTransaction } from '../symbol/symbol-secret-lock.js';
import { ValidationError } from '../domain/errors.js';
import { transitionSwapRecord } from '../domain/swap.js';
import type { SwapRecord } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import { createModuleLogger } from '../infra/logger.js';
import type { SwapStore } from '../infra/swap-store.js';
import type { BuildSecretLockParams } from '../symbol/symbol-secret-lock.js';
import type { SignedSymbolTransaction } from '../symbol/symbol-client.js';
import { attachCommandFailureContext, buildCommandFailureLogContext } from './command-failure-log.js';
import { markSwapFailed } from './fail-swap.js';

type SecretLockAnnouncer = (params: BuildSecretLockParams) => Promise<SignedSymbolTransaction>;

export async function lockSymbolSwap(
  swapId: string,
  store: SwapStore,
  clock: Clock,
  announcer: SecretLockAnnouncer = announceSecretLockTransaction,
  runtimeSymbolPrivateKey?: string,
): Promise<SwapRecord> {
  let current = await store.load(swapId);
  const logger = createModuleLogger('app.lock-symbol', swapId);
  let phase = 'build_lock';

  try {
    phase = 'build_lock';
    logger.info({ event: 'symbol_lock_build_started' });
    current = transitionSwapRecord(
      current,
      'SYMBOL_LOCK_BUILT',
      {},
      clock.now().toISOString(),
    );
    await store.save(current);
    logger.info({ event: 'symbol_lock_built', status: current.status });

    const symbolPrivateKey = runtimeSymbolPrivateKey;
    phase = 'validate_private_key';
    if (!symbolPrivateKey) {
      throw new ValidationError('Symbol private key is required to announce SecretLock');
    }

    phase = 'announce_lock';
    const announced = await announcer({
      nodeUrl: current.symbolNodeUrl,
      networkType: current.symbolNetworkType,
      generationHash: current.symbolGenerationHash,
      epochAdjustment: current.symbolEpochAdjustment,
      privateKey: symbolPrivateKey,
      recipientAddress: current.symbolRecipientAddress,
      mosaicIdHex: current.symbolMosaicIdHex,
      amountRelative: current.symbolAmountRelative,
      durationBlocks: current.symbolDurationBlocks,
      secretHashHex: current.secretHashHex,
    });

    current = transitionSwapRecord(
      current,
      'SYMBOL_LOCK_ANNOUNCED',
      {
        symbolLockTxHash: announced.hash,
        error: undefined,
      },
      clock.now().toISOString(),
    );
    await store.save(current);
    logger.info({ event: 'symbol_lock_announced', status: current.status, symbolLockTxHash: current.symbolLockTxHash });

    return current;
  } catch (error) {
    const contextualError = attachCommandFailureContext(error, phase, current.status, {
      symbolNodeUrl: current.symbolNodeUrl,
      retryState: current.retryState,
    });
    logger.error(buildCommandFailureLogContext('symbol_lock_failed', phase, current.status, error, {
      symbolNodeUrl: current.symbolNodeUrl,
      retryState: current.retryState,
    }));
    await markSwapFailed(current, contextualError, store, clock);
    throw contextualError;
  }
}
