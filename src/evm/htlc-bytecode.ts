import { keccak256 } from 'ethers';

export const EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH =
  '0x827c8fd554d0234f8b51c355060e9cead7fe579335f73b896f9f5d41d1a9ffff';

export function getBytecodeHash(bytecode: string): string {
  const normalized = bytecode.startsWith('0x') ? bytecode : `0x${bytecode}`;
  return keccak256(normalized);
}
