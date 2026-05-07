import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';

import { ValidationError } from '../domain/errors.js';
import { validateProofHex } from '../symbol/symbol-encoder.js';
import type { LocalProofStore } from './local-proof-store.js';

interface StoredLocalProof {
  swapId: string;
  proofHex: string;
}

export class FileLocalProofStore implements LocalProofStore {
  private readonly rootDir: string;

  public constructor(dataDir: string) {
    this.rootDir = resolve(dataDir, 'local-proofs');
  }

  public async saveProof(swapId: string, proofHex: string): Promise<void> {
    const normalizedProofHex = validateProofHex(proofHex);
    const filePath = this.getPath(swapId);
    const tempPath = `${filePath}.${randomUUID()}.tmp`;
    const payload = `${JSON.stringify({ swapId, proofHex: normalizedProofHex } satisfies StoredLocalProof, null, 2)}\n`;

    await fs.mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
    const handle = await fs.open(tempPath, 'w', 0o600);

    try {
      await handle.writeFile(payload, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }

    await fs.rename(tempPath, filePath);
    await fs.chmod(filePath, 0o600);
  }

  public async loadProof(swapId: string): Promise<string> {
    const filePath = this.getPath(swapId);
    let raw: string;

    try {
      raw = await fs.readFile(filePath, 'utf8');
    } catch (error) {
      const nodeError = error as NodeJS.ErrnoException;
      if (nodeError.code === 'ENOENT') {
        throw new ValidationError(`Local claim proof material is missing for swap ${swapId}`);
      }
      throw error;
    }

    if (raw === undefined) {
      throw new ValidationError(`Local claim proof material is missing for swap ${swapId}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown parse error';
      throw new ValidationError(`Local claim proof material for swap ${swapId} is unreadable: ${message}`);
    }

    if (
      typeof parsed !== 'object'
      || parsed === null
      || !('swapId' in parsed)
      || typeof parsed.swapId !== 'string'
      || !('proofHex' in parsed)
      || typeof parsed.proofHex !== 'string'
    ) {
      throw new ValidationError(`Local claim proof material for swap ${swapId} is malformed`);
    }

    if (parsed.swapId !== swapId) {
      throw new ValidationError(`Local claim proof material for swap ${swapId} points at ${parsed.swapId}`);
    }

    return validateProofHex(parsed.proofHex);
  }

  public async deleteProof(swapId: string): Promise<void> {
    await this.unlinkIfExists(this.getPath(swapId));
  }

  public getPath(swapId: string): string {
    return join(this.rootDir, `${swapId}.json`);
  }
  private async unlinkIfExists(filePath: string): Promise<void> {
    try {
      await fs.unlink(filePath);
    } catch (error) {
      const nodeError = error as NodeJS.ErrnoException;
      if (nodeError.code === 'ENOENT') {
        return;
      }
      throw error;
    }
  }
}
