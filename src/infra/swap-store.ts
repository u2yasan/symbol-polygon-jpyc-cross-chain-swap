import type { SwapRecord } from '../domain/types.js';

export interface SwapStore {
  save(record: SwapRecord): Promise<void>;
  load(swapId: string): Promise<SwapRecord>;
  list(): Promise<SwapRecord[]>;
}
