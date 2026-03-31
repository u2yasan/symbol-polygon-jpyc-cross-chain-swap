import { lockSymbolSwap } from '../../app/lock-symbol.js';
import { loadSymbolLockEnv } from '../../config/env.js';
import { parseFlagArgs, requireStringArg } from '../args.js';
import { createCliClock } from '../clock.js';
import { writeCommandResult } from '../output.js';
import { presentSymbolLockResult } from '../presenters.js';
import { createCliStore } from '../store.js';

export interface SymbolLockCommandDependencies {
  loadEnv: typeof loadSymbolLockEnv;
  createStore: typeof createCliStore;
  createClock: typeof createCliClock;
  lockSwap: typeof lockSymbolSwap;
}

const defaultSymbolLockCommandDependencies: SymbolLockCommandDependencies = {
  loadEnv: loadSymbolLockEnv,
  createStore: createCliStore,
  createClock: createCliClock,
  lockSwap: lockSymbolSwap,
};

export async function runSymbolLockCommand(
  args: string[],
  dependencies: SymbolLockCommandDependencies = defaultSymbolLockCommandDependencies,
): Promise<void> {
  const options = parseFlagArgs(args);
  const env = dependencies.loadEnv();
  const store = dependencies.createStore(env.SWAP_DATA_DIR);
  const record = await dependencies.lockSwap(
    requireStringArg(options, 'swap-id'),
    store,
    dependencies.createClock(),
    undefined,
    env.ALICE_SYMBOL_PRIVATE_KEY,
  );
  writeCommandResult('symbol-lock', presentSymbolLockResult(record));
}
