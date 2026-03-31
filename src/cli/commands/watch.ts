import { runWatchers } from '../../app/run-watchers.js';
import { loadWatchEnv } from '../../config/env.js';
import { parseFlagArgs, requireStringArg } from '../args.js';
import { createCliClock } from '../clock.js';
import { createCliEvmClient } from '../evm.js';
import { writeCommandResult } from '../output.js';
import { presentWatchResult } from '../presenters.js';
import { createCliStore } from '../store.js';
import { createCliSymbolWatcher } from '../symbol.js';

interface WatchCommandDependencies {
  createStore: typeof createCliStore;
  createEvmClient: typeof createCliEvmClient;
  createSymbolWatcher: typeof createCliSymbolWatcher;
  createClock: typeof createCliClock;
}

const defaultWatchCommandDependencies: WatchCommandDependencies = {
  createStore: createCliStore,
  createEvmClient: createCliEvmClient,
  createSymbolWatcher: createCliSymbolWatcher,
  createClock: createCliClock,
};

export async function runWatchCommand(
  args: string[],
  dependencies: WatchCommandDependencies = defaultWatchCommandDependencies,
): Promise<void> {
  const options = parseFlagArgs(args);
  const env = loadWatchEnv();
  const store = dependencies.createStore(env.SWAP_DATA_DIR);
  const swapId = requireStringArg(options, 'swap-id');
  const record = await store.load(swapId);
  const evmClient = dependencies.createEvmClient(record.evmRpcUrl, record.evmChainId, record.evmHtlcContractAddress);
  const symbolClient = dependencies.createSymbolWatcher(record.symbolNodeUrl);

  const result = await runWatchers(
    {
      swapId,
      evmMinConfirmations: env.EVM_MIN_CONFIRMATIONS,
      symbolMinConfirmations: env.SYMBOL_MIN_CONFIRMATIONS,
    },
    store,
    evmClient,
    symbolClient,
    dependencies.createClock(),
  );

  writeCommandResult('watch', presentWatchResult(record, result.record, result.retryable));
}
