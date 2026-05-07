import { createSwap } from '../../app/create-swap.js';
import { checkHtlcBytecode } from '../../app/check-htlc-bytecode.js';
import { loadCreateSwapEnv } from '../../config/env.js';
import { HtlcVerificationError, ValidationError } from '../../domain/errors.js';
import {
  hasBooleanFlag,
  optionalNumberArg,
  optionalSymbolAddressArg,
  parseFlagArgs,
  requirePositiveIntegerStringArg,
} from '../args.js';
import { createCliClock } from '../clock.js';
import { createCliEvmClient } from '../evm.js';
import { writeCommandResult } from '../output.js';
import { presentCreateResult } from '../presenters.js';
import { createCliLocalProofStore } from '../proof-store.js';
import { createCliStore } from '../store.js';

export interface CreateCommandDependencies {
  loadEnv: typeof loadCreateSwapEnv;
  createStore: typeof createCliStore;
  createProofStore: typeof createCliLocalProofStore;
  createClock: typeof createCliClock;
  createEvmClient: typeof createCliEvmClient;
}

const defaultCreateCommandDependencies: CreateCommandDependencies = {
  loadEnv: loadCreateSwapEnv,
  createStore: createCliStore,
  createProofStore: createCliLocalProofStore,
  createClock: createCliClock,
  createEvmClient: createCliEvmClient,
};

export async function runCreateCommand(
  args: string[],
  dependencies: CreateCommandDependencies = defaultCreateCommandDependencies,
): Promise<void> {
  const options = parseFlagArgs(args);
  const env = dependencies.loadEnv();
  const store = dependencies.createStore(env.SWAP_DATA_DIR);
  const proofStore = dependencies.createProofStore(env.SWAP_DATA_DIR);
  const verificationSource = getHtlcVerificationSource(options, env.CREATE_REQUIRE_HTLC_VERIFICATION);
  const verifyHtlcBytecode = verificationSource !== 'none';

  const htlcBytecodeCheck = verifyHtlcBytecode
    ? await runCreateHtlcBytecodeCheck(
      env,
      verificationSource,
      dependencies.createEvmClient(env.EVM_RPC_URL, env.EVM_CHAIN_ID, env.EVM_HTLC_CONTRACT_ADDRESS),
    )
    : undefined;

  const { record, proofHex } = await createSwap(
    {
      symbolAmountRelative: requirePositiveIntegerStringArg(options, 'symbol-amount'),
      erc20Amount: requirePositiveIntegerStringArg(options, 'erc20-amount'),
      symbolRecipientAddress: optionalSymbolAddressArg(options, 'symbol-recipient'),
      symbolDurationBlocks: optionalNumberArg(options, 'symbol-duration-blocks'),
      evmAliceAddress: requireOptionalAddress(options, 'evm-alice-address'),
      evmBobAddress: requireOptionalAddress(options, 'evm-bob-address'),
      evmRefundSeconds: optionalNumberArg(options, 'evm-refund-seconds'),
    },
    env,
    dependencies.createClock(),
  );
  await proofStore.saveProof(record.swapId, proofHex);
  await store.save(record);

  writeCommandResult(
    'create',
    presentCreateResult(
      record,
      store.getPath(record.swapId),
      {
        verificationRequired: env.CREATE_REQUIRE_HTLC_VERIFICATION || hasBooleanFlag(options, 'require-htlc-verification'),
        verificationPerformed: verifyHtlcBytecode,
        verificationSource,
      },
      htlcBytecodeCheck,
    ),
  );
}

export function shouldVerifyHtlcBytecode(parsedArgs: Record<string, string>, requireVerificationByDefault: boolean): boolean {
  return requireVerificationByDefault || hasBooleanFlag(parsedArgs, 'verify-htlc-bytecode') || hasBooleanFlag(parsedArgs, 'require-htlc-verification');
}

export function getHtlcVerificationSource(
  parsedArgs: Record<string, string>,
  requireVerificationByDefault: boolean,
): 'none' | 'cli' | 'env' | 'env+cli' {
  const cliRequested = hasBooleanFlag(parsedArgs, 'verify-htlc-bytecode') || hasBooleanFlag(parsedArgs, 'require-htlc-verification');
  if (requireVerificationByDefault && cliRequested) {
    return 'env+cli';
  }
  if (requireVerificationByDefault) {
    return 'env';
  }
  if (cliRequested) {
    return 'cli';
  }
  return 'none';
}

export async function runCreateHtlcBytecodeCheck(
  env: Parameters<typeof checkHtlcBytecode>[0],
  verificationSource: ReturnType<typeof getHtlcVerificationSource>,
  evmClient = createCliEvmClient(env.EVM_RPC_URL, env.EVM_CHAIN_ID, env.EVM_HTLC_CONTRACT_ADDRESS),
) {
  try {
    return await checkHtlcBytecode(env, evmClient);
  } catch (error) {
    if (error instanceof ValidationError || error instanceof HtlcVerificationError) {
      throw new HtlcVerificationError(
        `Create blocked by HTLC verification (${describeVerificationSource(verificationSource)}): ${error.message}`,
      );
    }
    throw error;
  }
}

export function describeVerificationSource(
  verificationSource: ReturnType<typeof getHtlcVerificationSource>,
): string {
  switch (verificationSource) {
    case 'env':
      return 'required by environment policy';
    case 'cli':
      return 'requested by CLI flag';
    case 'env+cli':
      return 'required by environment policy and requested by CLI flag';
    case 'none':
      return 'not requested';
  }
}

function requireOptionalAddress(parsedArgs: Record<string, string>, name: string): string | undefined {
  const value = parsedArgs[name];
  if (value === undefined || value === 'true') {
    return undefined;
  }

  const normalized = value.toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(normalized)) {
    throw new Error(`--${name} must be a 20-byte EVM address`);
  }

  return normalized;
}
