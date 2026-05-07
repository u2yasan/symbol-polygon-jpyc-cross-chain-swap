import { network } from 'hardhat';
import { Contract, Interface } from 'ethers';
import { writeJsonWithEnv } from './output-helpers.js';

const erc20Abi = [
  'function approve(address spender,uint256 amount) returns (bool)',
  'function allowance(address owner,address spender) view returns (uint256)',
] as const;

const connection = await network.connect({ network: 'hardhatMainnet', chainType: 'l1' });
const { ethers } = connection;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const [deployer, bob, alice] = await ethers.getSigners();
  if (!deployer || !bob || !alice) {
    throw new Error('At least three local signers are required');
  }

  const mintAmount = args.mintAmount ?? '1000000000000000000000';
  const approveAmount = args.approveAmount ?? '500000000000000000';

  const token = await ethers.deployContract('MockErc20');
  await token.waitForDeployment();
  await (await token.mint(bob.address, BigInt(mintAmount))).wait();

  const htlc = await ethers.deployContract('PolygonJpycHtlc');
  await htlc.waitForDeployment();

  const bobToken = new Contract(await token.getAddress(), new Interface(erc20Abi), bob);
  const allowanceBefore = await bobToken.allowance(bob.address, await htlc.getAddress());
  const approveTx = await bobToken.approve(await htlc.getAddress(), BigInt(approveAmount));
  await approveTx.wait();
  const allowanceAfter = await bobToken.allowance(bob.address, await htlc.getAddress());

  writeJsonWithEnv(
    {
      ok: true,
      network: connection.networkName,
      deployer: deployer.address,
      bob: bob.address,
      alice: alice.address,
      tokenAddress: await token.getAddress(),
      htlcAddress: await htlc.getAddress(),
      mintedTo: bob.address,
      mintedAmount: mintAmount,
      approveAmount,
      allowanceBefore: allowanceBefore.toString(),
      allowanceAfter: allowanceAfter.toString(),
    },
    {
      EVM_ERC20_TOKEN_ADDRESS: await token.getAddress(),
      EVM_HTLC_CONTRACT_ADDRESS: await htlc.getAddress(),
      BOB_EVM_ADDRESS: bob.address,
      ALICE_EVM_ADDRESS: alice.address,
    },
  );
}

function parseArgs(argv: string[]): { mintAmount?: string; approveAmount?: string } {
  const parsed: { mintAmount?: string; approveAmount?: string } = {};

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
      case '--mint-amount':
        parsed.mintAmount = value;
        break;
      case '--approve-amount':
        parsed.approveAmount = value;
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
