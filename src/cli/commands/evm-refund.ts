import { refundEvmSwap } from '../../app/refund-evm.js';
import { loadEvmRefundEnv } from '../../config/env.js';
import { parseFlagArgs, requireStringArg } from '../args.js';
import { createCliClock } from '../clock.js';
import { createCliEvmClient } from '../evm.js';
import { writeCommandResult } from '../output.js';
import { presentEvmRefundResult } from '../presenters.js';
import { createCliStore } from '../store.js';

interface EvmRefundCommandDependencies {
  createStore: typeof createCliStore;
  createEvmClient: typeof createCliEvmClient;
  createClock: typeof createCliClock;
}

const defaultEvmRefundCommandDependencies: EvmRefundCommandDependencies = {
  createStore: createCliStore,
  createEvmClient: createCliEvmClient,
  createClock: createCliClock,
};

export async function runEvmRefundCommand(
  args: string[],
  dependencies: EvmRefundCommandDependencies = defaultEvmRefundCommandDependencies,
): Promise<void> {
  const options = parseFlagArgs(args);
  const env = loadEvmRefundEnv();
  const store = dependencies.createStore(env.SWAP_DATA_DIR);
  const evmClient = dependencies.createEvmClient(env.EVM_RPC_URL, env.EVM_CHAIN_ID, env.EVM_HTLC_CONTRACT_ADDRESS);
  const record = await refundEvmSwap(requireStringArg(options, 'swap-id'), store, evmClient, dependencies.createClock(), env.BOB_EVM_PRIVATE_KEY);
  writeCommandResult('evm-refund', presentEvmRefundResult(record));
}
