import { keccak256 } from 'ethers';

export const EXPECTED_ETC_ERC20_HTLC_RUNTIME_BYTECODE_HASH =
  '0x2849826441f9cc0509cb649f733229bd46e4d4dfab43e3ec0827a1060e0b2d46';

export function getBytecodeHash(bytecode: string): string {
  const normalized = bytecode.startsWith('0x') ? bytecode : `0x${bytecode}`;
  return keccak256(normalized);
}
