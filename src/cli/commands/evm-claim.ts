import { claimEvmSwap } from '../../app/claim-evm.js';
import { loadEvmClaimEnv } from '../../config/env.js';
import { parseFlagArgs, requireStringArg } from '../args.js';
import { createCliClock } from '../clock.js';
import { createCliEvmClient } from '../evm.js';
import { writeCommandResult } from '../output.js';
import { presentEvmClaimResult } from '../presenters.js';
import { createCliStore } from '../store.js';

export interface EvmClaimCommandDependencies {
  loadEnv: typeof loadEvmClaimEnv;
  createStore: typeof createCliStore;
  createEvmClient: typeof createCliEvmClient;
  createClock: typeof createCliClock;
}

const defaultEvmClaimCommandDependencies: EvmClaimCommandDependencies = {
  loadEnv: loadEvmClaimEnv,
  createStore: createCliStore,
  createEvmClient: createCliEvmClient,
  createClock: createCliClock,
};

export async function runEvmClaimCommand(
  args: string[],
  dependencies: EvmClaimCommandDependencies = defaultEvmClaimCommandDependencies,
): Promise<void> {
  const options = parseFlagArgs(args);
  const env = dependencies.loadEnv();
  const store = dependencies.createStore(env.SWAP_DATA_DIR);
  const evmClient = dependencies.createEvmClient(env.EVM_RPC_URL, env.EVM_CHAIN_ID, env.EVM_HTLC_CONTRACT_ADDRESS);
  const record = await claimEvmSwap(
    requireStringArg(options, 'swap-id'),
    store,
    evmClient,
    dependencies.createClock(),
    env.ALICE_EVM_PRIVATE_KEY,
  );
  writeCommandResult('evm-claim', presentEvmClaimResult(record));
}
