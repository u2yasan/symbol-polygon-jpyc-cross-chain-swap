import { FileLocalProofStore } from '../infra/fs-local-proof-store.js';

export function createCliLocalProofStore(dataDir: string): FileLocalProofStore {
  return new FileLocalProofStore(dataDir);
}
