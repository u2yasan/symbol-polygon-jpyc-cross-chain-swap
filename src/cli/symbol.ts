import { SymbolHttpWatcherClient } from '../symbol/symbol-watcher.js';

export function createCliSymbolWatcher(nodeUrl: string): SymbolHttpWatcherClient {
  return new SymbolHttpWatcherClient(nodeUrl);
}
