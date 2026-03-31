import { FileSwapStore } from '../infra/fs-store.js';

export function createCliStore(dataDir: string): FileSwapStore {
  return new FileSwapStore(dataDir);
}
