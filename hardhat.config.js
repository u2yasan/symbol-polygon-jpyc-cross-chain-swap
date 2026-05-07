import hardhatToolboxMochaEthersPlugin from '@nomicfoundation/hardhat-toolbox-mocha-ethers';
import { defineConfig } from 'hardhat/config';
import dotenv from 'dotenv';

dotenv.config();

export default defineConfig({
  plugins: [hardhatToolboxMochaEthersPlugin],
  solidity: {
    profiles: {
      default: {
        version: '0.8.24',
      },
      production: {
        version: '0.8.24',
        settings: {
          optimizer: {
            enabled: true,
            runs: 200,
          },
        },
      },
    },
  },
  networks: {
    hardhatMainnet: {
      type: 'edr-simulated',
      chainType: 'l1',
    },
    polygon: {
      type: 'http',
      chainType: 'l1',
      url: process.env.EVM_RPC_URL ?? 'http://127.0.0.1:8545',
      accounts: process.env.BOB_EVM_PRIVATE_KEY ? [process.env.BOB_EVM_PRIVATE_KEY] : [],
    },
  },
  paths: {
    sources: './contracts',
    tests: './test/contracts',
    cache: process.env.HARDHAT_CACHE_PATH ?? './cache/hardhat',
    artifacts: './artifacts',
  },
});
