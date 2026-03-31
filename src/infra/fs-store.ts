import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';

import { StoreCorruptionError } from '../domain/errors.js';
import { validateSwapRecord } from '../domain/swap.js';
import type { SwapRecord } from '../domain/types.js';
import type { SwapStore } from './swap-store.js';

export interface SwapStoreReadError {
  swapId: string;
  path: string;
  code: string;
  message: string;
}

export class FileSwapStore implements SwapStore {
  private readonly rootDir: string;

  public constructor(dataDir: string) {
    this.rootDir = resolve(dataDir, 'swaps');
  }

  public async save(record: SwapRecord): Promise<void> {
    const filePath = this.getPath(record.swapId);
    const tempPath = `${filePath}.${randomUUID()}.tmp`;
    const payload = `${JSON.stringify(record, null, 2)}\n`;

    await fs.mkdir(dirname(filePath), { recursive: true });
    const handle = await fs.open(tempPath, 'w');

    try {
      await handle.writeFile(payload, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }

    await fs.rename(tempPath, filePath);
  }

  public async load(swapId: string): Promise<SwapRecord> {
    const filePath = this.getPath(swapId);
    return this.readRecordFile(filePath);
  }

  public async listWithErrors(): Promise<{ records: SwapRecord[]; errors: SwapStoreReadError[] }> {
    let entries: string[];
    try {
      entries = await fs.readdir(this.rootDir);
    } catch (error) {
      const nodeError = error as NodeJS.ErrnoException;
      if (nodeError.code === 'ENOENT') {
        return { records: [], errors: [] };
      }

      throw error;
    }

    const fileNames = entries.filter((entry) => entry.endsWith('.json')).sort();
    const records: SwapRecord[] = [];
    const errors: SwapStoreReadError[] = [];

    for (const fileName of fileNames) {
      const filePath = join(this.rootDir, fileName);
      try {
        records.push(await this.readRecordFile(filePath));
      } catch (error) {
        if (error instanceof StoreCorruptionError) {
          errors.push({
            swapId: fileName.slice(0, -5),
            path: filePath,
            code: error.code,
            message: error.message,
          });
          continue;
        }

        throw error;
      }
    }

    records.sort((left, right) => left.swapId.localeCompare(right.swapId));
    errors.sort((left, right) => left.path.localeCompare(right.path));
    return { records, errors };
  }

  private async readRecordFile(filePath: string): Promise<SwapRecord> {
    const raw = await fs.readFile(filePath, 'utf8');

    try {
      return validateSwapRecord(JSON.parse(raw));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown parse error';
      throw new StoreCorruptionError(filePath, message);
    }
  }

  public async list(): Promise<SwapRecord[]> {
    let entries: string[];
    try {
      entries = await fs.readdir(this.rootDir);
    } catch (error) {
      const nodeError = error as NodeJS.ErrnoException;
      if (nodeError.code === 'ENOENT') {
        return [];
      }

      throw error;
    }

    const fileNames = entries.filter((entry) => entry.endsWith('.json')).sort();
    const records = await Promise.all(fileNames.map(async (fileName) => this.load(fileName.slice(0, -5))));
    return records.sort((left, right) => left.swapId.localeCompare(right.swapId));
  }

  public getPath(swapId: string): string {
    return join(this.rootDir, `${swapId}.json`);
  }
}
