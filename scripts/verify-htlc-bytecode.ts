import { network } from 'hardhat';
import { EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH, getBytecodeHash } from '../src/evm/htlc-bytecode.js';
import { writeJsonWithEnv } from './output-helpers.js';

const connection = await network.connect();
const { ethers } = connection;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const providerNetwork = await ethers.provider.getNetwork();
  const contractAddress = await resolveContractAddress(args);
  const actualBytecode = normalizeHex(await ethers.provider.getCode(contractAddress));

  if (actualBytecode === '0x') {
    throw new Error(`No contract bytecode found at address ${contractAddress}`);
  }

  const actualBytecodeHash = getBytecodeHash(actualBytecode);
  const matches = actualBytecodeHash === EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH;

  writeJsonWithEnv(
    {
      ok: true,
      network: connection.networkName,
      chainId: providerNetwork.chainId.toString(),
      contractAddress,
      deployedForVerification: args.deployLocal,
      matches,
      expectedBytecodeHash: EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH,
      actualBytecodeLength: actualBytecode.length,
      actualBytecodeHash,
    },
    {
      EVM_CHAIN_ID: providerNetwork.chainId.toString(),
      EVM_HTLC_CONTRACT_ADDRESS: contractAddress,
      EVM_HTLC_BYTECODE_MATCH: String(matches),
    },
  );

  if (!matches) {
    process.exitCode = 1;
  }
}

async function resolveContractAddress(args: ParsedArgs): Promise<string> {
  if (args.deployLocal) {
    const contract = await ethers.deployContract('PolygonJpycHtlc');
    await contract.waitForDeployment();
    return await contract.getAddress();
  }

  const contractAddress = args.address ?? process.env.EVM_HTLC_CONTRACT_ADDRESS;
  if (!contractAddress) {
    throw new Error(
      'Missing contract address. Pass --address or set EVM_HTLC_CONTRACT_ADDRESS. Use --deploy-local for ephemeral local verification.',
    );
  }

  return contractAddress;
}

function normalizeHex(value: string): string {
  const normalized = value.toLowerCase();
  return normalized.startsWith('0x') ? normalized : `0x${normalized}`;
}

type ParsedArgs = { address?: string; deployLocal: boolean };

function parseArgs(argv: string[]): ParsedArgs {
  const parsed: ParsedArgs = { deployLocal: process.env.VERIFY_DEPLOY_LOCAL === '1' };

  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key?.startsWith('--')) {
      continue;
    }

    if (key === '--deploy-local') {
      parsed.deployLocal = true;
      continue;
    }

    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${key}`);
    }

    switch (key) {
      case '--address':
        parsed.address = value;
        break;
      case '--network':
        break;
      default:
        if (key.startsWith('--')) {
          break;
        }
    }

    index += 1;
  }

  return parsed;
}

await main();
