import type { HtlcBytecodeCheckEnv } from '../config/env.js';
import { HtlcVerificationError, ValidationError } from '../domain/errors.js';
import type { EvmContractBytecodeStatus, EvmHtlcClient } from '../evm/client.js';
import { EXPECTED_ETC_ERC20_HTLC_RUNTIME_BYTECODE_HASH } from '../evm/htlc-bytecode.js';
import { createPreflightWarnings, type PreflightWarning } from '../preflight/warning-codes.js';

export async function checkHtlcBytecode(
  env: HtlcBytecodeCheckEnv,
  evmClient: Pick<EvmHtlcClient, 'assertExpectedContractBytecode'>,
): Promise<{
  rpcUrl: string;
  chainId: number;
  contractAddress: string;
  expectedBytecodeHash: string;
  actualBytecodeHash: string;
  warnings: PreflightWarning[];
  status: EvmContractBytecodeStatus;
}> {
  let status: EvmContractBytecodeStatus;
  try {
    status = await evmClient.assertExpectedContractBytecode();
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new HtlcVerificationError(`HTLC verification failed: ${error.message}`);
    }
    throw error;
  }

  return {
    rpcUrl: env.EVM_RPC_URL,
    chainId: env.EVM_CHAIN_ID,
    contractAddress: env.EVM_HTLC_CONTRACT_ADDRESS,
    expectedBytecodeHash: EXPECTED_ETC_ERC20_HTLC_RUNTIME_BYTECODE_HASH,
    actualBytecodeHash: status.actualBytecodeHash,
    warnings: createPreflightWarnings([]),
    status,
  };
}
