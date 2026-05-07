import dotenv from 'dotenv';
import { z } from 'zod';
import { ConfigError } from '../domain/errors.js';
import {
  DEFAULT_ETC_MIN_CONFIRMATIONS,
  DEFAULT_SYMBOL_MAX_ROLLBACK_BLOCKS,
  DEFAULT_SYMBOL_MIN_CONFIRMATIONS,
} from './constants.js';
import {
  normalizedEvmAddressSchema,
  normalizedEvmPrivateKeySchema,
  normalizedGenerationHashHexSchema,
  normalizedPrivateKeyHexSchema,
  normalizedSymbolAddressSchema,
} from '../domain/validators.js';

dotenv.config();

const watchConfirmationBaseSchema = z.object({
  EVM_MIN_CONFIRMATIONS: z.coerce.number().int().min(DEFAULT_ETC_MIN_CONFIRMATIONS).default(DEFAULT_ETC_MIN_CONFIRMATIONS),
  SYMBOL_MIN_CONFIRMATIONS: z.coerce.number().int().positive().default(DEFAULT_SYMBOL_MIN_CONFIRMATIONS),
  SYMBOL_MAX_ROLLBACK_BLOCKS: z.coerce.number().int().nonnegative().default(DEFAULT_SYMBOL_MAX_ROLLBACK_BLOCKS),
});

const watchConfirmationSchema = watchConfirmationBaseSchema.superRefine((value, ctx) => {
  const minimumSymbolConfirmations = Math.max(1, value.SYMBOL_MAX_ROLLBACK_BLOCKS);
  if (value.SYMBOL_MIN_CONFIRMATIONS < minimumSymbolConfirmations) {
    ctx.addIssue({
      code: 'custom',
      path: ['SYMBOL_MIN_CONFIRMATIONS'],
      message: `SYMBOL_MIN_CONFIRMATIONS must be at least max(1, SYMBOL_MAX_ROLLBACK_BLOCKS=${value.SYMBOL_MAX_ROLLBACK_BLOCKS})`,
    });
  }
});

const envSchema = z.object({
  SYMBOL_NODE_URL: z.string().url(),
  SYMBOL_GENERATION_HASH: normalizedGenerationHashHexSchema,
  SYMBOL_EPOCH_ADJUSTMENT: z.coerce.number().int().nonnegative(),
  SYMBOL_NETWORK_TYPE: z.coerce.number().int().nonnegative(),
  ALICE_SYMBOL_PRIVATE_KEY: normalizedPrivateKeyHexSchema,
  BOB_SYMBOL_PRIVATE_KEY: normalizedPrivateKeyHexSchema,
  BOB_SYMBOL_ADDRESS: normalizedSymbolAddressSchema,
  EVM_RPC_URL: z.string().url(),
  EVM_CHAIN_ID: z.coerce.number().int().positive(),
  EVM_HTLC_CONTRACT_ADDRESS: normalizedEvmAddressSchema,
  EVM_ERC20_TOKEN_ADDRESS: normalizedEvmAddressSchema,
  ALICE_EVM_PRIVATE_KEY: normalizedEvmPrivateKeySchema,
  BOB_EVM_PRIVATE_KEY: normalizedEvmPrivateKeySchema,
  ALICE_EVM_ADDRESS: normalizedEvmAddressSchema,
  BOB_EVM_ADDRESS: normalizedEvmAddressSchema,
  SWAP_DATA_DIR: z.string().min(1).default('./data'),
  LOG_LEVEL: z.string().min(1).default('info'),
}).and(watchConfirmationSchema);

const storeEnvSchema = z.object({
  SWAP_DATA_DIR: z.string().min(1).default('./data'),
});

const watchEnvSchema = watchConfirmationBaseSchema.extend({
  SWAP_DATA_DIR: z.string().min(1).default('./data'),
}).superRefine((value, ctx) => {
  const minimumSymbolConfirmations = Math.max(1, value.SYMBOL_MAX_ROLLBACK_BLOCKS);
  if (value.SYMBOL_MIN_CONFIRMATIONS < minimumSymbolConfirmations) {
    ctx.addIssue({
      code: 'custom',
      path: ['SYMBOL_MIN_CONFIRMATIONS'],
      message: `SYMBOL_MIN_CONFIRMATIONS must be at least max(1, SYMBOL_MAX_ROLLBACK_BLOCKS=${value.SYMBOL_MAX_ROLLBACK_BLOCKS})`,
    });
  }
});

const evmSigningEnvSchema = z.object({
  SWAP_DATA_DIR: z.string().min(1).default('./data'),
  EVM_RPC_URL: z.string().url(),
  EVM_CHAIN_ID: z.coerce.number().int().positive(),
  EVM_HTLC_CONTRACT_ADDRESS: normalizedEvmAddressSchema,
});

const htlcBytecodeCheckEnvSchema = z.object({
  EVM_RPC_URL: z.string().url(),
  EVM_CHAIN_ID: z.coerce.number().int().positive(),
  EVM_HTLC_CONTRACT_ADDRESS: normalizedEvmAddressSchema,
});

const evmLockEnvSchema = evmSigningEnvSchema.extend({
  BOB_EVM_PRIVATE_KEY: normalizedEvmPrivateKeySchema,
});

const evmClaimEnvSchema = evmSigningEnvSchema.extend({
  ALICE_EVM_PRIVATE_KEY: normalizedEvmPrivateKeySchema,
});

const evmRefundEnvSchema = evmSigningEnvSchema.extend({
  BOB_EVM_PRIVATE_KEY: normalizedEvmPrivateKeySchema,
});

const symbolLockEnvSchema = z.object({
  ALICE_SYMBOL_PRIVATE_KEY: normalizedPrivateKeyHexSchema,
  SWAP_DATA_DIR: z.string().min(1).default('./data'),
});

const symbolProofEnvSchema = z.object({
  BOB_SYMBOL_PRIVATE_KEY: normalizedPrivateKeyHexSchema,
  SWAP_DATA_DIR: z.string().min(1).default('./data'),
});

const createSwapEnvSchema = z.object({
  SYMBOL_NODE_URL: z.string().url(),
  SYMBOL_GENERATION_HASH: normalizedGenerationHashHexSchema,
  SYMBOL_EPOCH_ADJUSTMENT: z.coerce.number().int().nonnegative(),
  SYMBOL_NETWORK_TYPE: z.coerce.number().int().nonnegative(),
  BOB_SYMBOL_ADDRESS: normalizedSymbolAddressSchema,
  EVM_RPC_URL: z.string().url(),
  EVM_CHAIN_ID: z.coerce.number().int().positive(),
  EVM_HTLC_CONTRACT_ADDRESS: normalizedEvmAddressSchema,
  EVM_ERC20_TOKEN_ADDRESS: normalizedEvmAddressSchema,
  ALICE_EVM_ADDRESS: normalizedEvmAddressSchema,
  BOB_EVM_ADDRESS: normalizedEvmAddressSchema,
  CREATE_REQUIRE_HTLC_VERIFICATION: z.coerce.boolean().default(false),
  SWAP_DATA_DIR: z.string().min(1).default('./data'),
}).and(watchConfirmationSchema);

export type Env = z.infer<typeof envSchema>;
export type StoreEnv = z.infer<typeof storeEnvSchema>;
export type WatchEnv = z.infer<typeof watchEnvSchema>;
export type EvmLockEnv = z.infer<typeof evmLockEnvSchema>;
export type EvmClaimEnv = z.infer<typeof evmClaimEnvSchema>;
export type EvmRefundEnv = z.infer<typeof evmRefundEnvSchema>;
export type HtlcBytecodeCheckEnv = z.infer<typeof htlcBytecodeCheckEnvSchema>;
export type SymbolLockEnv = z.infer<typeof symbolLockEnvSchema>;
export type SymbolProofEnv = z.infer<typeof symbolProofEnvSchema>;
export type CreateSwapEnv = z.infer<typeof createSwapEnvSchema>;

function parseEnv<TSchema extends z.ZodTypeAny>(
  schemaName: string,
  schema: TSchema,
  source: NodeJS.ProcessEnv,
): z.infer<TSchema> {
  const result = schema.safeParse(source);
  if (result.success) {
    return result.data;
  }

  throw new ConfigError(`Invalid ${schemaName} environment configuration`, {
    schema: schemaName,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join('.') || '<root>',
      message: issue.message,
    })),
  });
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return parseEnv('app', envSchema, source);
}

export function loadStoreEnv(source: NodeJS.ProcessEnv = process.env): StoreEnv {
  return parseEnv('store', storeEnvSchema, source);
}

export function loadWatchEnv(source: NodeJS.ProcessEnv = process.env): WatchEnv {
  return parseEnv('watch', watchEnvSchema, source);
}

export function loadEvmLockEnv(source: NodeJS.ProcessEnv = process.env): EvmLockEnv {
  return parseEnv('evm-lock', evmLockEnvSchema, source);
}

export function loadEvmClaimEnv(source: NodeJS.ProcessEnv = process.env): EvmClaimEnv {
  return parseEnv('evm-claim', evmClaimEnvSchema, source);
}

export function loadEvmRefundEnv(source: NodeJS.ProcessEnv = process.env): EvmRefundEnv {
  return parseEnv('evm-refund', evmRefundEnvSchema, source);
}

export function loadHtlcBytecodeCheckEnv(source: NodeJS.ProcessEnv = process.env): HtlcBytecodeCheckEnv {
  return parseEnv('htlc-bytecode', htlcBytecodeCheckEnvSchema, source);
}

export function loadSymbolLockEnv(source: NodeJS.ProcessEnv = process.env): SymbolLockEnv {
  return parseEnv('symbol-lock', symbolLockEnvSchema, source);
}

export function loadSymbolProofEnv(source: NodeJS.ProcessEnv = process.env): SymbolProofEnv {
  return parseEnv('symbol-proof', symbolProofEnvSchema, source);
}

export function loadCreateSwapEnv(source: NodeJS.ProcessEnv = process.env): CreateSwapEnv {
  return parseEnv('create', createSwapEnvSchema, source);
}
