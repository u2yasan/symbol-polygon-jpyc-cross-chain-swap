import { checkHtlcBytecode } from '../../app/check-htlc-bytecode.js';
import { loadCreateSwapEnv, loadEvmClaimEnv, loadEvmLockEnv, loadEvmRefundEnv, loadHtlcBytecodeCheckEnv, loadStoreEnv, loadSymbolLockEnv, loadSymbolProofEnv, loadWatchEnv } from '../../config/env.js';
import { createCliEvmClient } from '../evm.js';
import { CliUsageError } from '../error.js';
import { parseFlagArgs, requireStringArg } from '../args.js';
import { writeCommandResult } from '../output.js';

const targets = {
  create: { keys: ['SYMBOL_NODE_URL', 'SYMBOL_GENERATION_HASH', 'SYMBOL_EPOCH_ADJUSTMENT', 'SYMBOL_NETWORK_TYPE', 'BOB_SYMBOL_ADDRESS', 'EVM_RPC_URL', 'EVM_CHAIN_ID', 'EVM_HTLC_CONTRACT_ADDRESS', 'EVM_ERC20_TOKEN_ADDRESS', 'ALICE_EVM_ADDRESS', 'BOB_EVM_ADDRESS', 'EVM_MIN_CONFIRMATIONS', 'SYMBOL_MIN_CONFIRMATIONS', 'SYMBOL_MAX_ROLLBACK_BLOCKS', 'SWAP_DATA_DIR'], load: loadCreateSwapEnv },
  'htlc-bytecode': { keys: ['EVM_RPC_URL', 'EVM_CHAIN_ID', 'EVM_HTLC_CONTRACT_ADDRESS'], load: loadHtlcBytecodeCheckEnv },
  status: { keys: ['SWAP_DATA_DIR'], load: loadStoreEnv },
  'symbol-lock': { keys: ['ALICE_SYMBOL_PRIVATE_KEY', 'SWAP_DATA_DIR'], load: loadSymbolLockEnv },
  'symbol-proof': { keys: ['BOB_SYMBOL_PRIVATE_KEY', 'SWAP_DATA_DIR'], load: loadSymbolProofEnv },
  'evm-lock': { keys: ['EVM_RPC_URL', 'EVM_CHAIN_ID', 'EVM_HTLC_CONTRACT_ADDRESS', 'BOB_EVM_PRIVATE_KEY', 'SWAP_DATA_DIR'], load: loadEvmLockEnv },
  'evm-claim': { keys: ['EVM_RPC_URL', 'EVM_CHAIN_ID', 'EVM_HTLC_CONTRACT_ADDRESS', 'ALICE_EVM_PRIVATE_KEY', 'SWAP_DATA_DIR'], load: loadEvmClaimEnv },
  'evm-refund': { keys: ['EVM_RPC_URL', 'EVM_CHAIN_ID', 'EVM_HTLC_CONTRACT_ADDRESS', 'BOB_EVM_PRIVATE_KEY', 'SWAP_DATA_DIR'], load: loadEvmRefundEnv },
  watch: { keys: ['EVM_MIN_CONFIRMATIONS', 'SYMBOL_MIN_CONFIRMATIONS', 'SYMBOL_MAX_ROLLBACK_BLOCKS', 'SWAP_DATA_DIR'], load: loadWatchEnv },
} as const;

export async function runCheckEnvCommand(args: string[]): Promise<void> {
  const options = parseFlagArgs(args);
  const target = requireStringArg(options, 'for') as keyof typeof targets;
  const entry = targets[target];
  if (!entry) {
    throw new CliUsageError('INVALID_ARGUMENT', `Unsupported --for target: ${target}`);
  }

  if (target === 'htlc-bytecode') {
    const htlcEnv = loadHtlcBytecodeCheckEnv();
    const evmClient = createCliEvmClient(htlcEnv.EVM_RPC_URL, htlcEnv.EVM_CHAIN_ID, htlcEnv.EVM_HTLC_CONTRACT_ADDRESS);
    const result = await checkHtlcBytecode(htlcEnv, evmClient);
    writeCommandResult('check-env', {
      target,
      ok: true,
      requiredKeys: entry.keys,
      ...result,
    });
    return;
  }

  entry.load();
  writeCommandResult('check-env', {
    target,
    ok: true,
    requiredKeys: entry.keys,
  });
}
