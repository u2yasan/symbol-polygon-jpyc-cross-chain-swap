import { EvmHtlcClient } from '../evm/client.js';

export function createCliEvmClient(rpcUrl: string, chainId: number, contractAddress: string): EvmHtlcClient {
  return new EvmHtlcClient({
    rpcUrl,
    chainId,
    contractAddress,
  });
}
