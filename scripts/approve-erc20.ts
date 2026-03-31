import { network } from 'hardhat';
import { Interface } from 'ethers';
import { writeJsonWithEnv } from './output-helpers.js';

const erc20Abi = [
  'function approve(address spender,uint256 amount) returns (bool)',
  'function allowance(address owner,address spender) view returns (uint256)',
  'function balanceOf(address account) view returns (uint256)',
] as const;

const connection = await network.connect();
const { ethers } = connection;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const tokenAddress = args.token ?? process.env.EVM_ERC20_TOKEN_ADDRESS;
  const spenderAddress = args.spender ?? process.env.EVM_HTLC_CONTRACT_ADDRESS;
  const amount = args.amount;

  if (!tokenAddress) {
    throw new Error('Missing token address. Pass --token or set EVM_ERC20_TOKEN_ADDRESS');
  }
  if (!spenderAddress) {
    throw new Error('Missing spender address. Pass --spender or set EVM_HTLC_CONTRACT_ADDRESS');
  }
  if (!amount) {
    throw new Error('Missing approval amount. Pass --amount in token base units');
  }

  const [owner] = await ethers.getSigners();
  if (!owner) {
    throw new Error('No signer account is available for the selected network');
  }

  const contract = new ethers.Contract(tokenAddress, new Interface(erc20Abi), owner);
  const requiredAmount = BigInt(amount);
  const [allowanceBefore, balanceBefore] = await Promise.all([
    contract.allowance(owner.address, spenderAddress) as Promise<bigint>,
    contract.balanceOf(owner.address) as Promise<bigint>,
  ]);
  if (balanceBefore < requiredAmount) {
    throw new Error(
      `Insufficient ERC20 balance for approval target: required=${amount} balance=${balanceBefore.toString()}`,
    );
  }

  const tx = await contract.approve(spenderAddress, requiredAmount);
  await tx.wait();
  const [allowanceAfter, balanceAfter] = await Promise.all([
    contract.allowance(owner.address, spenderAddress) as Promise<bigint>,
    contract.balanceOf(owner.address) as Promise<bigint>,
  ]);

  writeJsonWithEnv(
    {
      ok: true,
      network: connection.networkName,
      owner: owner.address,
      tokenAddress,
      spenderAddress,
      amount,
      balanceBefore: balanceBefore.toString(),
      balanceAfter: balanceAfter.toString(),
      allowanceBefore: allowanceBefore.toString(),
      allowanceAfter: allowanceAfter.toString(),
      approvalTxHash: tx.hash,
    },
    {
      EVM_ERC20_TOKEN_ADDRESS: tokenAddress,
      EVM_HTLC_CONTRACT_ADDRESS: spenderAddress,
      LAST_ERC20_APPROVE_AMOUNT: amount,
      LAST_ERC20_APPROVE_OWNER: owner.address,
    },
  );
}

function parseArgs(argv: string[]): { token?: string; spender?: string; amount?: string } {
  const parsed: { token?: string; spender?: string; amount?: string } = {};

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
      case '--token':
        parsed.token = value;
        break;
      case '--spender':
        parsed.spender = value;
        break;
      case '--amount':
        parsed.amount = value;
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
