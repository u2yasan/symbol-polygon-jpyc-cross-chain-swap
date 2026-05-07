import { z } from 'zod';
import {
  evmAddressSchema,
  hash256HexSchema,
  mosaicIdHexSchema,
  normalizedGenerationHashHexSchema,
  persistedErrorSchema,
  positiveIntegerStringSchema,
  prefixedHex32Schema,
  proofHexSchema,
  symbolAddressSchema,
  txHashHexSchema,
} from './validators.js';

export const swapStatuses = [
  'INIT',
  'SYMBOL_LOCK_BUILT',
  'SYMBOL_LOCK_ANNOUNCED',
  'SYMBOL_LOCK_CONFIRMED',
  'EVM_HTLC_PREPARED',
  'EVM_HTLC_LOCKED',
  'EVM_HTLC_CONFIRMED',
  'EVM_CLAIM_BROADCAST',
  'EVM_CLAIM_CONFIRMED',
  'SYMBOL_PROOF_ANNOUNCED',
  'SYMBOL_PROOF_CONFIRMED',
  'COMPLETED',
  'EVM_REFUND_BROADCAST',
  'EVM_REFUND_CONFIRMED',
  'SYMBOL_EXPIRED',
  'FAILED',
] as const;

export type SwapStatus = (typeof swapStatuses)[number];

export const swapStatusSchema = z.enum(swapStatuses);

export const watcherPhaseSchema = z.enum([
  'symbol_lock_confirmation',
  'symbol_expiration',
  'evm_lock_confirmation',
  'evm_claim_confirmation',
  'evm_refund_confirmation',
  'symbol_proof_confirmation',
]);

export const retryStateSchema = z.object({
  retryKey: z.string().min(1),
  phase: watcherPhaseSchema,
  status: swapStatusSchema,
  target: z.string().min(1).optional(),
  code: z.string().min(1),
  error: z.string().min(1),
  count: z.number().int().positive(),
  firstSeenAt: z.string().datetime(),
  lastSeenAt: z.string().datetime(),
});

const rawSwapRecordSchema = z.object({
  swapId: z.string().min(1),
  status: swapStatusSchema,
  proofHex: proofHexSchema.optional(),
  secretHashHex: hash256HexSchema,
  evmSwapIdHex: prefixedHex32Schema,
  symbolNodeUrl: z.string().url(),
  symbolNetworkType: z.number().int().nonnegative(),
  symbolGenerationHash: normalizedGenerationHashHexSchema,
  symbolEpochAdjustment: z.number().int().nonnegative(),
  symbolRecipientAddress: symbolAddressSchema,
  symbolMosaicIdHex: mosaicIdHexSchema,
  symbolAmountRelative: positiveIntegerStringSchema,
  symbolDurationBlocks: z.number().int().positive(),
  symbolLockTxHash: txHashHexSchema.optional(),
  symbolProofTxHash: txHashHexSchema.optional(),
  symbolLockConfirmedHeight: z.number().int().positive().optional(),
  symbolProofConfirmedHeight: z.number().int().positive().optional(),
  evmRpcUrl: z.string().url(),
  evmChainId: z.number().int().positive(),
  evmHtlcContractAddress: evmAddressSchema,
  evmTokenAddress: evmAddressSchema,
  evmAmount: positiveIntegerStringSchema,
  evmRefundSeconds: z.number().int().positive().optional(),
  evmRefundTimestamp: z.number().int().positive().optional(),
  evmAliceAddress: evmAddressSchema,
  evmBobAddress: evmAddressSchema,
  evmLockTxHash: prefixedHex32Schema.optional(),
  evmClaimTxHash: prefixedHex32Schema.optional(),
  evmRefundTxHash: prefixedHex32Schema.optional(),
  evmLockConfirmedBlock: z.number().int().positive().optional(),
  evmClaimConfirmedBlock: z.number().int().positive().optional(),
  evmRefundConfirmedBlock: z.number().int().positive().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  error: persistedErrorSchema.optional(),
  retryState: retryStateSchema.optional(),
});

export const swapRecordSchema = rawSwapRecordSchema;

export type SwapRecord = z.infer<typeof swapRecordSchema>;
export type WatcherPhase = z.infer<typeof watcherPhaseSchema>;
export type RetryState = z.infer<typeof retryStateSchema>;
