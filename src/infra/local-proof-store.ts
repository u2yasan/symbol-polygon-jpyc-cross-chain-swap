export interface LocalProofStore {
  saveProof(swapId: string, proofHex: string): Promise<void>;
  loadProof(swapId: string): Promise<string>;
  deleteProof(swapId: string): Promise<void>;
  getPath(swapId: string): string;
}
