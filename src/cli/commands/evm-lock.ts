import { lockEvmSwap } from '../../app/lock-evm.js';
import { loadEvmLockEnv } from '../../config/env.js';
import { parseFlagArgs, requireStringArg } from '../args.js';
import { createCliClock } from '../clock.js';
import { createCliEvmClient } from '../evm.js';
import { writeCommandResult } from '../output.js';
import { presentEvmLockResult } from '../presenters.js';
import { createCliStore } from '../store.js';

interface EvmLockCommandDependencies {
  createStore: typeof createCliStore;
  createEvmClient: typeof createCliEvmClient;
  createClock: typeof createCliClock;
}

const defaultEvmLockCommandDependencies: EvmLockCommandDependencies = {
  createStore: createCliStore,
  createEvmClient: createCliEvmClient,
  createClock: createCliClock,
};

export async function runEvmLockCommand(
  args: string[],
  dependencies: EvmLockCommandDependencies = defaultEvmLockCommandDependencies,
): Promise<void> {
  const options = parseFlagArgs(args);
  const env = loadEvmLockEnv();
  const store = dependencies.createStore(env.SWAP_DATA_DIR);
  const evmClient = dependencies.createEvmClient(env.EVM_RPC_URL, env.EVM_CHAIN_ID, env.EVM_HTLC_CONTRACT_ADDRESS);
  const record = await lockEvmSwap(requireStringArg(options, 'swap-id'), store, evmClient, dependencies.createClock(), env.BOB_EVM_PRIVATE_KEY);
  writeCommandResult('evm-lock', presentEvmLockResult(record));
}
