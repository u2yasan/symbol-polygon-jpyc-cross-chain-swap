import { network } from 'hardhat';
import { writeJsonWithEnv } from './output-helpers.js';

const connection = await network.connect();
const { ethers } = connection;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const [deployer, bob] = await ethers.getSigners();
  if (!deployer || !bob) {
    throw new Error('At least two local signers are required');
  }

  const mintTo = args.mintTo ?? bob.address;
  const mintAmount = args.mintAmount ?? '1000000000000000000000';

  const token = await ethers.deployContract('MockErc20');
  await token.waitForDeployment();

  const mintTx = await token.mint(mintTo, BigInt(mintAmount));
  await mintTx.wait();

  writeJsonWithEnv(
    {
      ok: true,
      network: connection.networkName,
      deployer: deployer.address,
      token: 'MockErc20',
      tokenAddress: await token.getAddress(),
      mintedTo: mintTo,
      mintedAmount: mintAmount,
      deploymentTxHash: token.deploymentTransaction()?.hash ?? null,
      mintTxHash: mintTx.hash,
    },
    {
      EVM_ERC20_TOKEN_ADDRESS: await token.getAddress(),
    },
  );
}

function parseArgs(argv: string[]): { mintTo?: string; mintAmount?: string } {
  const parsed: { mintTo?: string; mintAmount?: string } = {};

  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key?.startsWith('--')) {
      continue;
    }

    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${key}`);
    }

    switch (key) {
      case '--mint-to':
        parsed.mintTo = value;
        break;
      case '--mint-amount':
        parsed.mintAmount = value;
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
