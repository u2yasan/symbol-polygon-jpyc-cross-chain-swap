import crypto from 'node:crypto';
import {
  DEFAULT_ETC_MIN_CONFIRMATIONS,
  DEFAULT_EVM_REFUND_SECONDS,
  DEFAULT_SYMBOL_MAX_ROLLBACK_BLOCKS,
  DEFAULT_SYMBOL_MIN_CONFIRMATIONS,
  DEFAULT_SYMBOL_DURATION_BLOCKS,
  DEFAULT_SYMBOL_MOSAIC_ID_HEX,
  ETC_AVERAGE_BLOCK_SECONDS,
  MIN_SYMBOL_PROOF_WINDOW_BLOCKS,
  SYMBOL_AVERAGE_BLOCK_SECONDS,
} from '../config/constants.js';
import type { CreateSwapEnv } from '../config/env.js';
import { ValidationError } from '../domain/errors.js';
import { generateSwapId, validateSwapRecord } from '../domain/swap.js';
import type { SwapRecord } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import { hash256Hex } from '../symbol/symbol-encoder.js';

export interface CreateSwapInput {
  symbolAmountRelative: string;
  erc20Amount: string;
  symbolRecipientAddress?: string;
  evmAliceAddress?: string;
  evmBobAddress?: string;
  symbolMosaicIdHex?: string;
  symbolDurationBlocks?: number;
  evmRefundSeconds?: number;
}

export interface CreateSwapResult {
  record: SwapRecord;
  proofHex: string;
}

export async function createSwap(
  input: CreateSwapInput,
  env: CreateSwapEnv,
  clock: Clock,
): Promise<CreateSwapResult> {
  const now = clock.now();
  const nowIso = now.toISOString();
  const proofHex = crypto.randomBytes(32).toString('hex');
  const swapId = generateSwapId();
  const symbolDurationBlocks = input.symbolDurationBlocks ?? DEFAULT_SYMBOL_DURATION_BLOCKS;
  const evmRefundSeconds = input.evmRefundSeconds ?? DEFAULT_EVM_REFUND_SECONDS;
  const evmMinConfirmations = env.EVM_MIN_CONFIRMATIONS ?? DEFAULT_ETC_MIN_CONFIRMATIONS;
  const symbolMinConfirmations = env.SYMBOL_MIN_CONFIRMATIONS ?? DEFAULT_SYMBOL_MIN_CONFIRMATIONS;
  const symbolRollbackBlocks = env.SYMBOL_MAX_ROLLBACK_BLOCKS ?? DEFAULT_SYMBOL_MAX_ROLLBACK_BLOCKS;

  assertSafeTimeoutWindow({
    symbolDurationBlocks,
    evmRefundSeconds,
    evmMinConfirmations,
    symbolMinConfirmations,
    symbolRollbackBlocks,
  });

  const record = validateSwapRecord({
    swapId,
    status: 'INIT',
    secretHashHex: hash256Hex(proofHex),
    evmSwapIdHex: `0x${crypto.createHash('sha256').update(swapId).digest('hex')}`,
    symbolNodeUrl: env.SYMBOL_NODE_URL,
    symbolNetworkType: env.SYMBOL_NETWORK_TYPE,
    symbolGenerationHash: env.SYMBOL_GENERATION_HASH,
    symbolEpochAdjustment: env.SYMBOL_EPOCH_ADJUSTMENT,
    symbolRecipientAddress: input.symbolRecipientAddress ?? env.BOB_SYMBOL_ADDRESS,
    symbolMosaicIdHex: input.symbolMosaicIdHex ?? DEFAULT_SYMBOL_MOSAIC_ID_HEX,
    symbolAmountRelative: input.symbolAmountRelative,
    symbolDurationBlocks,
    evmRpcUrl: env.EVM_RPC_URL,
    evmChainId: env.EVM_CHAIN_ID,
    evmHtlcContractAddress: env.EVM_HTLC_CONTRACT_ADDRESS,
    evmTokenAddress: env.EVM_ERC20_TOKEN_ADDRESS,
    evmAmount: input.erc20Amount,
    evmRefundSeconds,
    evmAliceAddress: input.evmAliceAddress ?? env.ALICE_EVM_ADDRESS,
    evmBobAddress: input.evmBobAddress ?? env.BOB_EVM_ADDRESS,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  return { record, proofHex };
}

interface TimeoutWindowOptions {
  symbolDurationBlocks: number;
  evmRefundSeconds: number;
  evmMinConfirmations: number;
  symbolMinConfirmations: number;
  symbolRollbackBlocks: number;
}

function assertSafeTimeoutWindow(options: TimeoutWindowOptions): void {
  const symbolDurationSeconds = options.symbolDurationBlocks * SYMBOL_AVERAGE_BLOCK_SECONDS;
  const proofWindowSeconds = MIN_SYMBOL_PROOF_WINDOW_BLOCKS * SYMBOL_AVERAGE_BLOCK_SECONDS;
  const evmFinalitySeconds = options.evmMinConfirmations * ETC_AVERAGE_BLOCK_SECONDS;
  const symbolRollbackConfirmationFloor = Math.max(1, options.symbolRollbackBlocks);
  const symbolPreLockFinalitySeconds = Math.max(options.symbolMinConfirmations, symbolRollbackConfirmationFloor)
    * SYMBOL_AVERAGE_BLOCK_SECONDS;
  const minimumEvmRefundSeconds = symbolPreLockFinalitySeconds + evmFinalitySeconds;
  const minimumSymbolDurationSeconds = options.evmRefundSeconds + evmFinalitySeconds + proofWindowSeconds;

  if (options.evmRefundSeconds < minimumEvmRefundSeconds) {
    throw new ValidationError(
      `Unsafe swap timeout configuration: evmRefundSeconds=${options.evmRefundSeconds} must be at least the Symbol pre-lock finality wait (${Math.max(options.symbolMinConfirmations, symbolRollbackConfirmationFloor)} blocks, ~${symbolPreLockFinalitySeconds}s) plus the EVM lock finality wait (${options.evmMinConfirmations} blocks, ~${evmFinalitySeconds}s)`,
    );
  }

  if (symbolDurationSeconds < minimumSymbolDurationSeconds) {
    throw new ValidationError(
      `Unsafe swap timeout configuration: symbolDurationBlocks=${options.symbolDurationBlocks} (~${symbolDurationSeconds}s) must be at least evmRefundSeconds=${options.evmRefundSeconds} plus the EVM claim finality wait (${options.evmMinConfirmations} blocks, ~${evmFinalitySeconds}s) and a ${MIN_SYMBOL_PROOF_WINDOW_BLOCKS}-block Symbol proof window (~${proofWindowSeconds}s)`,
    );
  }
}
