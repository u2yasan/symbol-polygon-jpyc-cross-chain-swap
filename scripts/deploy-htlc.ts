import { network } from 'hardhat';
import { writeJsonWithEnv } from './output-helpers.js';

const connection = await network.connect();
const { ethers } = connection;

async function main(): Promise<void> {
  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error('No deployer account is available for the selected network');
  }
  const providerNetwork = await ethers.provider.getNetwork();

  const balanceBefore = await ethers.provider.getBalance(deployer.address);
  const contract = await ethers.deployContract('PolygonJpycHtlc');
  await contract.waitForDeployment();

  const deploymentTx = contract.deploymentTransaction();
  const balanceAfter = await ethers.provider.getBalance(deployer.address);

  writeJsonWithEnv(
    {
      ok: true,
      network: connection.networkName,
      chainId: providerNetwork.chainId.toString(),
      deployer: deployer.address,
      deployerBalanceBeforeWei: balanceBefore.toString(),
      deployerBalanceAfterWei: balanceAfter.toString(),
      contract: 'PolygonJpycHtlc',
      contractAddress: await contract.getAddress(),
      deploymentTxHash: deploymentTx?.hash ?? null,
    },
    {
      EVM_CHAIN_ID: providerNetwork.chainId.toString(),
      EVM_HTLC_CONTRACT_ADDRESS: await contract.getAddress(),
    },
  );
}

await main();
