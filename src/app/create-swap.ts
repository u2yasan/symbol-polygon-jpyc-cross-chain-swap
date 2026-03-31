import crypto from 'node:crypto';
import {
  DEFAULT_EVM_REFUND_SECONDS,
  DEFAULT_SYMBOL_DURATION_BLOCKS,
  DEFAULT_SYMBOL_MOSAIC_ID_HEX,
} from '../config/constants.js';
import type { CreateSwapEnv } from '../config/env.js';
import { generateSwapId, validateSwapRecord } from '../domain/swap.js';
import type { SwapRecord } from '../domain/types.js';
import type { Clock } from '../infra/clock.js';
import type { SwapStore } from '../infra/swap-store.js';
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

export async function createSwap(
  input: CreateSwapInput,
  env: CreateSwapEnv,
  store: SwapStore,
  clock: Clock,
): Promise<SwapRecord> {
  const now = clock.now();
  const nowIso = now.toISOString();
  const secretHex = crypto.randomBytes(32).toString('hex');
  const swapId = generateSwapId();

  const record = validateSwapRecord({
    swapId,
    status: 'INIT',
    secretHex,
    secretHashHex: hash256Hex(secretHex),
    evmSwapIdHex: `0x${crypto.createHash('sha256').update(swapId).digest('hex')}`,
    symbolNodeUrl: env.SYMBOL_NODE_URL,
    symbolNetworkType: env.SYMBOL_NETWORK_TYPE,
    symbolGenerationHash: env.SYMBOL_GENERATION_HASH,
    symbolEpochAdjustment: env.SYMBOL_EPOCH_ADJUSTMENT,
    symbolRecipientAddress: input.symbolRecipientAddress ?? env.BOB_SYMBOL_ADDRESS,
    symbolMosaicIdHex: input.symbolMosaicIdHex ?? DEFAULT_SYMBOL_MOSAIC_ID_HEX,
    symbolAmountRelative: input.symbolAmountRelative,
    symbolDurationBlocks: input.symbolDurationBlocks ?? DEFAULT_SYMBOL_DURATION_BLOCKS,
    evmRpcUrl: env.EVM_RPC_URL,
    evmChainId: env.EVM_CHAIN_ID,
    evmHtlcContractAddress: env.EVM_HTLC_CONTRACT_ADDRESS,
    evmTokenAddress: env.EVM_ERC20_TOKEN_ADDRESS,
    evmAmount: input.erc20Amount,
    evmRefundTimestamp: Math.floor(now.getTime() / 1000) + (input.evmRefundSeconds ?? DEFAULT_EVM_REFUND_SECONDS),
    evmAliceAddress: input.evmAliceAddress ?? env.ALICE_EVM_ADDRESS,
    evmBobAddress: input.evmBobAddress ?? env.BOB_EVM_ADDRESS,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  await store.save(record);
  return record;
}
