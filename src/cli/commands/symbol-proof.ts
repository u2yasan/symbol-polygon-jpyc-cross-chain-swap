import { proveSymbolSwap } from '../../app/prove-symbol.js';
import { loadSymbolProofEnv } from '../../config/env.js';
import { parseFlagArgs, requireStringArg } from '../args.js';
import { createCliClock } from '../clock.js';
import { writeCommandResult } from '../output.js';
import { presentSymbolProofResult } from '../presenters.js';
import { createCliStore } from '../store.js';

export interface SymbolProofCommandDependencies {
  loadEnv: typeof loadSymbolProofEnv;
  createStore: typeof createCliStore;
  createClock: typeof createCliClock;
  proveSwap: typeof proveSymbolSwap;
}

const defaultSymbolProofCommandDependencies: SymbolProofCommandDependencies = {
  loadEnv: loadSymbolProofEnv,
  createStore: createCliStore,
  createClock: createCliClock,
  proveSwap: proveSymbolSwap,
};

export async function runSymbolProofCommand(
  args: string[],
  dependencies: SymbolProofCommandDependencies = defaultSymbolProofCommandDependencies,
): Promise<void> {
  const options = parseFlagArgs(args);
  const env = dependencies.loadEnv();
  const store = dependencies.createStore(env.SWAP_DATA_DIR);
  const record = await dependencies.proveSwap(
    requireStringArg(options, 'swap-id'),
    store,
    dependencies.createClock(),
    undefined,
    env.BOB_SYMBOL_PRIVATE_KEY,
  );
  writeCommandResult('symbol-proof', presentSymbolProofResult(record));
}
